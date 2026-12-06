import type { AdminContext } from "../../../_lib/env";
import { errorResponse, json, now, readJson } from "../../../_lib/http";
import { audit, formFromRow, type FormRow } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";
import { composeInvite } from "../../../_lib/invite-email";
import { cleanEmails, cleanTeams, getRole, insertUsersStatements, queueEmailStatement, userFromRow, type UserRow } from "../../../_lib/people";

/**
 * People (super admins only).
 *   GET   everyone, with their teams and how many forms they can access
 *   POST  { emails, teams?, superAdmin?, forms?: [{ formId, roleId }], message?, notify? }  invite people
 */
export const onRequestGet = async ({ env, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const [users, counts] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM users ORDER BY is_super_admin DESC, status, COALESCE(NULLIF(name, ''), email)"),
      env.DB.prepare("SELECT email, COUNT(*) AS n FROM form_access GROUP BY email"),
    ]);
    const formCount = new Map((counts.results as { email: string; n: number }[]).map((r) => [r.email, r.n]));
    return json({ users: (users.results as UserRow[]).map((row) => ({ ...userFromRow(row), formCount: formCount.get(row.email) ?? 0 })) });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const body = await readJson<{ emails?: unknown; teams?: unknown; superAdmin?: boolean; forms?: unknown; message?: string; notify?: boolean }>(request);
    const emails = cleanEmails(body.emails);
    const teams = await cleanTeams(env.DB, body.teams);
    const superAdmin = body.superAdmin === true;
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1000) : "";

    // Forms to share straight away, each with a role.
    const grants: { form: ReturnType<typeof formFromRow>; role: Awaited<ReturnType<typeof getRole>> }[] = [];
    for (const item of Array.isArray(body.forms) ? body.forms.slice(0, 50) : []) {
      const { formId, roleId } = item as { formId?: string; roleId?: string };
      const row = await env.DB.prepare("SELECT * FROM forms WHERE id = ?").bind(String(formId)).first<FormRow>();
      if (!row) continue;
      grants.push({ form: formFromRow(row), role: await getRole(env.DB, String(roleId)) });
    }

    const at = now();
    const statements = [
      ...insertUsersStatements(env.DB, emails, teams, data.actor.email, superAdmin),
      // Re-inviting someone who already exists updates their teams (and super admin flag, if asked).
      ...emails.map((email) =>
        env.DB.prepare(
          `UPDATE users SET teams = CASE WHEN ? = '[]' THEN teams ELSE ? END, is_super_admin = MAX(is_super_admin, ?), status = 'active', updated_at = ? WHERE email = ?`,
        ).bind(JSON.stringify(teams), JSON.stringify(teams), superAdmin ? 1 : 0, at, email),
      ),
      ...emails.flatMap((email) =>
        grants.map(({ form, role }) =>
          env.DB.prepare(
            `INSERT INTO form_access (form_id, email, role_id, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(form_id, email) DO UPDATE SET role_id = excluded.role_id, granted_by = excluded.granted_by, granted_at = excluded.granted_at`,
          ).bind(form.id, email, role.id, data.actor.email, at),
        ),
      ),
      ...emails.map((email) =>
        audit(env.DB, data.actor.email, "user.invite", email, [superAdmin ? "super admin" : "", ...teams, ...grants.map((g) => `${g.form.definition.settings.title}: ${g.role.name}`)].filter(Boolean).join(", ")),
      ),
    ];

    if (body.notify !== false) {
      const { results: teamRows } = await env.DB.prepare("SELECT id, name FROM teams").all<{ id: string; name: string }>();
      const teamName = new Map(teamRows.map((t) => [t.id, t.name]));
      for (const email of emails) {
        statements.push(
          queueEmailStatement(
            env.DB,
            email,
            composeInvite({
              siteUrl: new URL(request.url).origin,
              to: email,
              inviter: data.actor.name || data.actor.email,
              forms: grants.map(({ form, role }) => ({ id: form.id, title: form.definition.settings.title, role: role.name, roleDescription: role.description })),
              teams: teams.map((t) => teamName.get(t) ?? t),
              message,
              superAdmin,
            }),
          ),
        );
      }
    }
    await env.DB.batch(statements);
    return json({ ok: true, invited: emails.length });
  } catch (error) {
    return errorResponse(error);
  }
};
