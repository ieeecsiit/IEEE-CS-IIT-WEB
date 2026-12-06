import { cleanPermissions, isAllowedEmail, type Permission } from "../../shared/permissions";
import type { Actor } from "./auth";
import { HttpError, now, parseJson } from "./http";

export type UserRow = {
  email: string;
  name: string;
  is_super_admin: number;
  can_edit_site?: number;
  status: string;
  teams: string;
  invited_by: string;
  invited_at: string;
  first_seen_at: string | null;
  last_seen_at: string | null;
  updated_at: string | null;
};

export type RoleRow = { id: string; name: string; description: string; permissions: string; sort: number };

export const userFromRow = (row: UserRow) => ({
  email: row.email,
  name: row.name,
  isSuperAdmin: row.is_super_admin === 1,
  canEditSite: row.can_edit_site === 1,
  status: row.status as "active" | "revoked",
  teams: parseJson<string[]>(row.teams, []),
  invitedBy: row.invited_by,
  invitedAt: row.invited_at,
  firstSeenAt: row.first_seen_at,
  lastSeenAt: row.last_seen_at,
});

export const roleFromRow = (row: RoleRow) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  permissions: cleanPermissions(parseJson(row.permissions, [])),
});

/** Lowercases, de-duplicates and checks a list of invitee emails. */
export function cleanEmails(input: unknown): string[] {
  const list = (Array.isArray(input) ? input : String(input ?? "").split(/[\s,;]+/))
    .map((e) => String(e).trim().toLowerCase())
    .filter(Boolean);
  const unique = [...new Set(list)];
  const bad = unique.filter((e) => !isAllowedEmail(e));
  if (bad.length) throw new HttpError(400, `Only @iit.ac.lk accounts can be invited: ${bad.slice(0, 5).join(", ")}`);
  if (unique.length === 0) throw new HttpError(400, "Add at least one @iit.ac.lk email.");
  if (unique.length > 200) throw new HttpError(400, "Invite at most 200 people at a time.");
  return unique;
}

export async function cleanTeams(db: D1Database, input: unknown): Promise<string[]> {
  if (!Array.isArray(input)) return [];
  const { results } = await db.prepare("SELECT id FROM teams").all<{ id: string }>();
  const known = new Set(results.map((t) => t.id));
  return [...new Set(input.map(String))].filter((t) => known.has(t));
}

export async function getRole(db: D1Database, id: string) {
  const row = await db.prepare("SELECT * FROM roles WHERE id = ?").bind(id).first<RoleRow>();
  if (!row) throw new HttpError(400, "That role doesn't exist.");
  return roleFromRow(row);
}

/**
 * Stops privilege escalation: someone who can share a form may only hand out roles whose
 * permissions they already have on that form.
 */
export function assertCanGrant(actor: Actor, own: Set<Permission>, rolePermissions: Permission[]) {
  if (actor.isSuper) return;
  const extra = rolePermissions.filter((p) => !own.has(p));
  if (extra.length) throw new HttpError(403, "You can only give people a role with permissions you have yourself on this form.");
}

/** Prevents locking everyone out: there must always be at least one active super admin. */
export async function assertSuperAdminsRemain(db: D1Database, losing: string[]) {
  if (losing.length === 0) return;
  const placeholders = losing.map(() => "?").join(",");
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM users WHERE is_super_admin = 1 AND status = 'active' AND email NOT IN (${placeholders})`)
    .bind(...losing)
    .first<{ n: number }>();
  if (!row || row.n < 1) throw new HttpError(400, "There must always be at least one active super admin.");
}

/** Adds people who aren't in the users table yet (others are left as they are). */
export function insertUsersStatements(db: D1Database, emails: string[], teams: string[], invitedBy: string, superAdmin = false) {
  const at = now();
  return emails.map((email) =>
    db
      .prepare("INSERT INTO users (email, is_super_admin, teams, invited_by, invited_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING")
      .bind(email, superAdmin ? 1 : 0, JSON.stringify(teams), invitedBy, at),
  );
}

export function queueEmailStatement(db: D1Database, to: string, email: { subject: string; html: string; text: string }) {
  return db.prepare("INSERT INTO outbox (to_email, subject, html, text, created_at) VALUES (?, ?, ?, ?, ?)").bind(to, email.subject, email.html, email.text, now());
}
