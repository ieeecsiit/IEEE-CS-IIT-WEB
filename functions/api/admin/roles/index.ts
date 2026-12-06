import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";
import { roleFromRow, type RoleRow } from "../../../_lib/people";
import { cleanPermissions } from "../../../../shared/permissions";

/** GET: all roles (anyone signed in, for the share dialog). POST { name, description, permissions }: super admins. */
export const onRequestGet = async ({ env }: AdminContext) => {
  try {
    const [roles, usage] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM roles ORDER BY sort, name"),
      env.DB.prepare("SELECT role_id, COUNT(*) AS n FROM form_access GROUP BY role_id"),
    ]);
    const used = new Map((usage.results as { role_id: string; n: number }[]).map((r) => [r.role_id, r.n]));
    return json({ roles: (roles.results as RoleRow[]).map((r) => ({ ...roleFromRow(r), inUse: used.get(r.id) ?? 0 })) });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const body = await readJson<{ name?: string; description?: string; permissions?: unknown }>(request);
    const name = String(body.name ?? "").trim().slice(0, 40);
    if (!name) throw new HttpError(400, "Give the role a name.");
    const permissions = cleanPermissions(body.permissions);
    if (permissions.length === 0) throw new HttpError(400, "Pick at least one permission.");
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || crypto.randomUUID().slice(0, 8);
    const exists = await env.DB.prepare("SELECT 1 FROM roles WHERE id = ?").bind(id).first();
    if (exists) throw new HttpError(409, "A role with that name already exists.");
    const max = await env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS s FROM roles").first<{ s: number }>();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO roles (id, name, description, permissions, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
        id,
        name,
        String(body.description ?? "").trim().slice(0, 300),
        JSON.stringify(permissions),
        (max?.s ?? 0) + 1,
        now(),
      ),
      audit(env.DB, data.actor.email, "role.create", id, `${name}: ${permissions.join(", ")}`),
    ]);
    return json({ ok: true, id }, 201);
  } catch (error) {
    return errorResponse(error);
  }
};
