import { ALL_PERMISSIONS, cleanPermissions, isAllowedEmail, isPersonalField, type Permission } from "../../shared/permissions";
import type { Env } from "./env";
import { HttpError, now, parseJson } from "./http";

/**
 * Who is making an admin request, and what they may do. Deny by default: a signed-in Google
 * account only gets in if a super admin has added it, and every endpoint checks the specific
 * permission it needs on the specific form.
 */
export type Actor = { email: string; name: string; isSuper: boolean; teams: string[]; canEditSite: boolean };

type UserRow = {
  email: string;
  name: string;
  is_super_admin: number;
  can_edit_site?: number;
  status: string;
  teams: string;
  first_seen_at: string | null;
  last_seen_at: string | null;
};

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Local development only: tests can act as another person with the x-dev-user header. */
export function devUser(request: Request, env: Env) {
  if (!env.DEV_ADMIN_EMAIL || !LOCAL.has(new URL(request.url).hostname)) return null;
  return request.headers.get("x-dev-user")?.trim().toLowerCase() || null;
}

export async function loadActor(env: Env, email: string, request: Request): Promise<Actor> {
  const lower = email.toLowerCase();
  // Local development: the developer is a super admin without a database row.
  if (env.DEV_ADMIN_EMAIL && lower === env.DEV_ADMIN_EMAIL.toLowerCase() && LOCAL.has(new URL(request.url).hostname)) {
    return { email: lower, name: "Developer", isSuper: true, teams: [], canEditSite: true };
  }

  const row = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(lower).first<UserRow>();
  if (!row || row.status !== "active" || (!row.is_super_admin && !isAllowedEmail(lower))) {
    await logDenied(env, lower, row ? "revoked" : "not invited");
    throw new HttpError(403, "You don't have access to this admin panel.", { notAllowed: true, email: lower });
  }

  // First sign-in, and "last seen" (at most once every 10 minutes, to keep writes low).
  const at = now();
  if (!row.first_seen_at || !row.last_seen_at || Date.parse(at) - Date.parse(row.last_seen_at) > 10 * 60_000) {
    const statements = [env.DB.prepare("UPDATE users SET last_seen_at = ?, first_seen_at = COALESCE(first_seen_at, ?) WHERE email = ?").bind(at, at, lower)];
    if (!row.first_seen_at) {
      statements.push(env.DB.prepare("INSERT INTO audit_log (at, actor, action, target, detail) VALUES (?, ?, 'auth.first_signin', ?, '')").bind(at, lower, lower));
    }
    await env.DB.batch(statements).catch(() => {});
  }

  const isSuper = row.is_super_admin === 1;
  return { email: lower, name: row.name, isSuper, teams: parseJson<string[]>(row.teams, []), canEditSite: isSuper || row.can_edit_site === 1 };
}

/** Records refused sign-ins (once an hour per address, so a refresh loop can't flood the log). */
async function logDenied(env: Env, email: string, reason: string) {
  try {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const recent = await env.DB.prepare("SELECT 1 FROM audit_log WHERE action = 'access.denied' AND actor = ? AND at > ? LIMIT 1").bind(email, since).first();
    if (!recent) {
      await env.DB.prepare("INSERT INTO audit_log (at, actor, action, target, detail) VALUES (?, ?, 'access.denied', '', ?)").bind(now(), email, reason).run();
    }
  } catch {
    // Logging must never turn a refusal into an error page.
  }
}

export function requireSuper(actor: Actor) {
  if (!actor.isSuper) throw new HttpError(403, "Only super admins can do this.");
}

/** The About page's committee: super admins and people marked as website editors. */
export function requireSiteEditor(actor: Actor) {
  if (!actor.canEditSite) throw new HttpError(403, "Only website editors can change the About page.");
}

/** The permissions this person has on one form (all of them for super admins). */
export async function formPermissions(db: D1Database, actor: Actor, formId: string): Promise<Set<Permission>> {
  if (actor.isSuper) return new Set(ALL_PERMISSIONS);
  const row = await db
    .prepare("SELECT r.permissions FROM form_access a JOIN roles r ON r.id = a.role_id WHERE a.form_id = ? AND a.email = ?")
    .bind(formId, actor.email)
    .first<{ permissions: string }>();
  return new Set(row ? cleanPermissions(parseJson(row.permissions, [])) : []);
}

/** Throws unless the person has `permission` on the form. A form they can't see at all looks like it doesn't exist. */
export async function requireFormPermission(db: D1Database, actor: Actor, formId: string, permission: Permission) {
  const permissions = await formPermissions(db, actor, formId);
  if (permissions.size === 0) throw new HttpError(404, "Form not found.");
  if (!permissions.has(permission)) throw new HttpError(403, "Your role on this form doesn't allow that.");
  return permissions;
}

/** Every form's permissions for a non-super-admin, in one query (for the forms list). */
export async function allFormPermissions(db: D1Database, actor: Actor) {
  const map = new Map<string, { permissions: Permission[]; roleName: string }>();
  if (actor.isSuper) return map;
  const { results } = await db
    .prepare("SELECT a.form_id, a.role_id, r.name AS role_name, r.permissions FROM form_access a JOIN roles r ON r.id = a.role_id WHERE a.email = ?")
    .bind(actor.email)
    .all<{ form_id: string; role_id: string; role_name: string; permissions: string }>();
  for (const row of results) map.set(row.form_id, { permissions: cleanPermissions(parseJson(row.permissions, [])), roleName: row.role_name });
  return map;
}

/** Removes personal answers and files from responses for people without responses.personal. */
export function redactPersonal<R extends { answers: Record<string, unknown>; files: Record<string, unknown> }>(
  responses: R[],
  columns: { id: string; type: string; label: string }[],
) {
  const hidden = new Set(columns.filter(isPersonalField).map((c) => c.id));
  return responses.map((r) => {
    const answers = { ...r.answers };
    const files = { ...r.files };
    for (const id of hidden) {
      if (id in answers) answers[id] = "(hidden)";
      delete files[id];
    }
    return { ...r, answers, files };
  });
}
