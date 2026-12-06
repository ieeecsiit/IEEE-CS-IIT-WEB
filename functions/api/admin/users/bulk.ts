import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";
import { assertSuperAdminsRemain, cleanTeams } from "../../../_lib/people";

/**
 * POST /api/admin/users/bulk { emails, action, teams? }  (super admins)
 *   revoke        block sign-in (their shares are kept, so restoring brings everything back)
 *   restore       allow sign-in again
 *   removeAccess  remove them from every form they were shared on
 *   addTeams / removeTeams / setTeams   change committee teams
 */
const ACTIONS = ["revoke", "restore", "removeAccess", "addTeams", "removeTeams", "setTeams"] as const;

export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const body = await readJson<{ emails?: unknown; action?: string; teams?: unknown }>(request);
    const action = ACTIONS.find((a) => a === body.action);
    if (!action) throw new HttpError(400, "Unknown action.");
    const emails = [...new Set((Array.isArray(body.emails) ? body.emails : []).map((e) => String(e).toLowerCase()))].slice(0, 500);
    if (emails.length === 0) throw new HttpError(400, "Select at least one person.");

    if (action === "revoke") {
      if (emails.includes(data.actor.email)) throw new HttpError(400, "You can't revoke your own access.");
      await assertSuperAdminsRemain(env.DB, emails);
    }

    const at = now();
    const teams = action.endsWith("Teams") ? await cleanTeams(env.DB, body.teams) : [];
    const statements: D1PreparedStatement[] = [];
    for (const email of emails) {
      switch (action) {
        case "revoke":
        case "restore":
          statements.push(env.DB.prepare("UPDATE users SET status = ?, updated_at = ? WHERE email = ?").bind(action === "revoke" ? "revoked" : "active", at, email));
          statements.push(audit(env.DB, data.actor.email, action === "revoke" ? "user.revoke" : "user.restore", email, "bulk"));
          break;
        case "removeAccess":
          statements.push(env.DB.prepare("DELETE FROM form_access WHERE email = ?").bind(email));
          statements.push(audit(env.DB, data.actor.email, "access.revoke", email, "all forms (bulk)"));
          break;
        default: {
          // Team changes are done in SQL on the JSON array, so concurrent edits to other people don't clash.
          const sql =
            action === "setTeams"
              ? "UPDATE users SET teams = ?, updated_at = ? WHERE email = ?"
              : action === "addTeams"
                ? `UPDATE users SET teams = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(users.teams) UNION SELECT value FROM json_each(?))), updated_at = ? WHERE email = ?`
                : `UPDATE users SET teams = (SELECT json_group_array(value) FROM json_each(users.teams) WHERE value NOT IN (SELECT value FROM json_each(?))), updated_at = ? WHERE email = ?`;
          statements.push(env.DB.prepare(sql).bind(JSON.stringify(teams), at, email));
          statements.push(audit(env.DB, data.actor.email, "user.update", email, `${action}: ${teams.join(", ")} (bulk)`));
        }
      }
    }
    await env.DB.batch(statements);
    return json({ ok: true, changed: emails.length });
  } catch (error) {
    return errorResponse(error);
  }
};
