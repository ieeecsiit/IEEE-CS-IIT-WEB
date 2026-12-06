import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../../_lib/http";
import { audit, formFromRow, getFormRow } from "../../../../_lib/forms-db";
import { requireFormPermission } from "../../../../_lib/auth";
import { composeInvite } from "../../../../_lib/invite-email";
import {
  assertCanGrant,
  cleanEmails,
  cleanTeams,
  getRole,
  insertUsersStatements,
  queueEmailStatement,
  roleFromRow,
  type RoleRow,
} from "../../../../_lib/people";

/**
 * Sharing a form, like Google Forms' "Share" dialog.
 *   GET     who has access, and the roles that can be given
 *   POST    { emails, roleId, teams?, message?, notify? }  invite people (new people are added)
 *   PATCH   { email, roleId }                               change someone's role
 *   DELETE  { emails }                                      remove access
 * Needs the form.share permission (super admins always have it).
 */

type AccessRow = {
  email: string;
  role_id: string;
  granted_by: string;
  granted_at: string;
  name: string | null;
  status: string | null;
  is_super_admin: number | null;
  teams: string | null;
  last_seen_at: string | null;
};

export const onRequestGet = async ({ env, params, data }: AdminContext) => {
  try {
    const formId = String(params.id);
    const own = await requireFormPermission(env.DB, data.actor, formId, "form.share");
    const [people, roles, supers] = await env.DB.batch([
      env.DB.prepare(
        `SELECT a.email, a.role_id, a.granted_by, a.granted_at, u.name, u.status, u.is_super_admin, u.teams, u.last_seen_at
         FROM form_access a LEFT JOIN users u ON u.email = a.email WHERE a.form_id = ? ORDER BY a.granted_at`,
      ).bind(formId),
      env.DB.prepare("SELECT * FROM roles ORDER BY sort, name"),
      env.DB.prepare("SELECT email, name FROM users WHERE is_super_admin = 1 AND status = 'active' ORDER BY email"),
    ]);
    const roleList = (roles.results as RoleRow[]).map(roleFromRow);
    return json({
      people: (people.results as AccessRow[]).map((r) => ({
        email: r.email,
        name: r.name ?? "",
        roleId: r.role_id,
        grantedBy: r.granted_by,
        grantedAt: r.granted_at,
        status: r.status ?? "active",
        teams: JSON.parse(r.teams ?? "[]"),
        lastSeenAt: r.last_seen_at,
      })),
      // Super admins see every form anyway; listed so the dialog can show them.
      superAdmins: supers.results,
      // Roles this person is allowed to hand out.
      roles: roleList.map((role) => ({ ...role, grantable: data.actor.isSuper || role.permissions.every((p) => own.has(p)) })),
    });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPost = async ({ env, params, request, data }: AdminContext) => {
  try {
    const formId = String(params.id);
    const own = await requireFormPermission(env.DB, data.actor, formId, "form.share");
    const body = await readJson<{ emails?: unknown; roleId?: string; teams?: unknown; message?: string; notify?: boolean }>(request);
    const emails = cleanEmails(body.emails);
    const role = await getRole(env.DB, String(body.roleId ?? ""));
    assertCanGrant(data.actor, own, role.permissions);
    const teams = await cleanTeams(env.DB, body.teams);
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1000) : "";

    // Revoked people stay revoked: only a super admin can bring them back (from People).
    const placeholders = emails.map(() => "?").join(",");
    const { results: existing } = await env.DB.prepare(`SELECT email, status, is_super_admin FROM users WHERE email IN (${placeholders})`)
      .bind(...emails)
      .all<{ email: string; status: string; is_super_admin: number }>();
    const revoked = existing.filter((u) => u.status !== "active").map((u) => u.email);
    if (revoked.length) throw new HttpError(400, `Access was revoked for ${revoked.join(", ")}. A super admin has to restore them first, under People.`);
    const supers = new Set(existing.filter((u) => u.is_super_admin === 1).map((u) => u.email));
    const targets = emails.filter((e) => !supers.has(e)); // super admins already see everything

    const form = formFromRow(await getFormRow(env.DB, formId));
    const at = now();
    const statements = [
      ...insertUsersStatements(env.DB, targets, teams, data.actor.email),
      ...targets.map((email) =>
        env.DB.prepare(
          `INSERT INTO form_access (form_id, email, role_id, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(form_id, email) DO UPDATE SET role_id = excluded.role_id, granted_by = excluded.granted_by, granted_at = excluded.granted_at`,
        ).bind(formId, email, role.id, data.actor.email, at),
      ),
      ...targets.map((email) => audit(env.DB, data.actor.email, "access.grant", email, `${form.definition.settings.title}: ${role.name}`)),
    ];

    if (body.notify !== false && targets.length) {
      const { results: teamRows } = await env.DB.prepare("SELECT id, name FROM teams").all<{ id: string; name: string }>();
      const teamName = new Map(teamRows.map((t) => [t.id, t.name]));
      const siteUrl = new URL(request.url).origin;
      for (const email of targets) {
        const invite = composeInvite({
          siteUrl,
          to: email,
          inviter: data.actor.name || data.actor.email,
          forms: [{ id: form.id, title: form.definition.settings.title, role: role.name, roleDescription: role.description }],
          teams: teams.map((t) => teamName.get(t) ?? t),
          message,
        });
        statements.push(queueEmailStatement(env.DB, email, invite));
      }
    }
    if (statements.length) await env.DB.batch(statements);

    return json({ ok: true, shared: targets.length, skippedSuperAdmins: [...supers] });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPatch = async ({ env, params, request, data }: AdminContext) => {
  try {
    const formId = String(params.id);
    const own = await requireFormPermission(env.DB, data.actor, formId, "form.share");
    const body = await readJson<{ email?: string; roleId?: string }>(request);
    const email = String(body.email ?? "").toLowerCase();
    if (email === data.actor.email && !data.actor.isSuper) throw new HttpError(400, "You can't change your own role.");
    const role = await getRole(env.DB, String(body.roleId ?? ""));
    assertCanGrant(data.actor, own, role.permissions);

    const current = await env.DB.prepare("SELECT r.permissions FROM form_access a JOIN roles r ON r.id = a.role_id WHERE a.form_id = ? AND a.email = ?")
      .bind(formId, email)
      .first<{ permissions: string }>();
    if (!current) throw new HttpError(404, "That person doesn't have access to this form.");
    // Non-super admins can't demote someone who has more access than they do.
    assertCanGrant(data.actor, own, JSON.parse(current.permissions));

    await env.DB.batch([
      env.DB.prepare("UPDATE form_access SET role_id = ?, granted_by = ?, granted_at = ? WHERE form_id = ? AND email = ?").bind(role.id, data.actor.email, now(), formId, email),
      audit(env.DB, data.actor.email, "access.change", email, `${formId}: ${role.name}`),
    ]);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestDelete = async ({ env, params, request, data }: AdminContext) => {
  try {
    const formId = String(params.id);
    const own = await requireFormPermission(env.DB, data.actor, formId, "form.share");
    const body = await readJson<{ emails?: unknown }>(request);
    const emails = (Array.isArray(body.emails) ? body.emails : []).map((e) => String(e).toLowerCase()).slice(0, 500);
    if (emails.length === 0) throw new HttpError(400, "Choose who to remove.");

    if (!data.actor.isSuper) {
      // Only remove people whose access doesn't exceed your own.
      const placeholders = emails.map(() => "?").join(",");
      const { results } = await env.DB.prepare(
        `SELECT a.email, r.permissions FROM form_access a JOIN roles r ON r.id = a.role_id WHERE a.form_id = ? AND a.email IN (${placeholders})`,
      )
        .bind(formId, ...emails)
        .all<{ email: string; permissions: string }>();
      for (const row of results) assertCanGrant(data.actor, own, JSON.parse(row.permissions));
    }

    await env.DB.batch([
      ...emails.map((email) => env.DB.prepare("DELETE FROM form_access WHERE form_id = ? AND email = ?").bind(formId, email)),
      ...emails.map((email) => audit(env.DB, data.actor.email, "access.revoke", email, formId)),
    ]);
    return json({ ok: true, removed: emails.length });
  } catch (error) {
    return errorResponse(error);
  }
};
