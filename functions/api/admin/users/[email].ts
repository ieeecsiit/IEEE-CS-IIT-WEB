import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";
import { assertSuperAdminsRemain, cleanTeams, userFromRow, type UserRow } from "../../../_lib/people";

/**
 * A person's profile.
 *   GET    profile, forms they can access, and their history (super admins, or the person themself)
 *   PATCH  { name?, teams?, superAdmin?, status? }  super admins; anyone may change their own name
 */
export const onRequestGet = async ({ env, params, data }: AdminContext) => {
  try {
    const email = decodeURIComponent(String(params.email)).toLowerCase();
    if (!data.actor.isSuper && email !== data.actor.email) throw new HttpError(403, "You can only see your own profile.");

    const [user, access, did, done] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email),
      env.DB.prepare(
        `SELECT a.form_id, a.role_id, a.granted_by, a.granted_at, r.name AS role_name, f.slug, f.definition
         FROM form_access a JOIN roles r ON r.id = a.role_id JOIN forms f ON f.id = a.form_id WHERE a.email = ? ORDER BY a.granted_at DESC`,
      ).bind(email),
      // What they did.
      env.DB.prepare("SELECT at, actor, action, target, detail FROM audit_log WHERE actor = ? ORDER BY id DESC LIMIT 200").bind(email),
      // What was done to their access.
      env.DB.prepare("SELECT at, actor, action, target, detail FROM audit_log WHERE target = ? AND actor != ? ORDER BY id DESC LIMIT 100").bind(email, email),
    ]);
    const row = user.results[0] as UserRow | undefined;
    if (!row) throw new HttpError(404, "Person not found.");

    return json({
      user: userFromRow(row),
      access: (access.results as { form_id: string; role_id: string; role_name: string; granted_by: string; granted_at: string; slug: string; definition: string }[]).map((a) => ({
        formId: a.form_id,
        formTitle: (JSON.parse(a.definition).settings?.title as string) || a.slug,
        roleId: a.role_id,
        roleName: a.role_name,
        grantedBy: a.granted_by,
        grantedAt: a.granted_at,
      })),
      activity: did.results,
      changes: done.results,
    });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPatch = async ({ env, params, request, data }: AdminContext) => {
  try {
    const email = decodeURIComponent(String(params.email)).toLowerCase();
    const body = await readJson<{ name?: string; teams?: unknown; superAdmin?: boolean; status?: string; canEditSite?: boolean }>(request);
    const self = email === data.actor.email;
    const onlyName = Object.keys(body).every((k) => k === "name");
    if (!(self && onlyName)) requireSuper(data.actor);

    const row = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>();
    if (!row) throw new HttpError(404, "Person not found.");

    const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : row.name;
    const teams = body.teams !== undefined ? await cleanTeams(env.DB, body.teams) : JSON.parse(row.teams);
    const superAdmin = typeof body.superAdmin === "boolean" ? body.superAdmin : row.is_super_admin === 1;
    const status = body.status === "revoked" || body.status === "active" ? body.status : row.status;
    const canEditSite = typeof body.canEditSite === "boolean" ? body.canEditSite : row.can_edit_site === 1;

    if (self && (status !== "active" || !superAdmin) && row.is_super_admin === 1) throw new HttpError(400, "You can't remove your own super admin access.");
    if (row.is_super_admin === 1 && (!superAdmin || status !== "active")) await assertSuperAdminsRemain(env.DB, [email]);

    const changes: string[] = [];
    if (name !== row.name) changes.push(`name: ${name}`);
    if (JSON.stringify(teams) !== row.teams) changes.push(`teams: ${teams.join(", ") || "none"}`);
    if (superAdmin !== (row.is_super_admin === 1)) changes.push(superAdmin ? "made super admin" : "removed super admin");
    if (status !== row.status) changes.push(status === "revoked" ? "access revoked" : "access restored");
    if (canEditSite !== (row.can_edit_site === 1)) changes.push(canEditSite ? "made website editor" : "removed website editor");

    await env.DB.batch([
      env.DB.prepare("UPDATE users SET name = ?, teams = ?, is_super_admin = ?, status = ?, can_edit_site = ?, updated_at = ? WHERE email = ?").bind(
        name,
        JSON.stringify(teams),
        superAdmin ? 1 : 0,
        status,
        canEditSite ? 1 : 0,
        now(),
        email,
      ),
      ...(changes.length ? [audit(env.DB, data.actor.email, status !== row.status ? (status === "revoked" ? "user.revoke" : "user.restore") : "user.update", email, changes.join("; "))] : []),
    ]);
    const updated = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>();
    return json({ user: userFromRow(updated!) });
  } catch (error) {
    return errorResponse(error);
  }
};
