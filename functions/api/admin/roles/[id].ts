import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";
import { getRole } from "../../../_lib/people";
import { cleanPermissions } from "../../../../shared/permissions";

/** PATCH { name?, description?, permissions? }; DELETE { replaceWith? } (needed if people have the role). Super admins. */
export const onRequestPatch = async ({ env, params, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const role = await getRole(env.DB, String(params.id));
    const body = await readJson<{ name?: string; description?: string; permissions?: unknown }>(request);
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 40) : role.name;
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 300) : role.description;
    const permissions = body.permissions !== undefined ? cleanPermissions(body.permissions) : role.permissions;
    if (permissions.length === 0) throw new HttpError(400, "A role needs at least one permission.");
    await env.DB.batch([
      env.DB.prepare("UPDATE roles SET name = ?, description = ?, permissions = ?, updated_at = ? WHERE id = ?").bind(name, description, JSON.stringify(permissions), now(), role.id),
      audit(env.DB, data.actor.email, "role.update", role.id, `${name}: ${permissions.join(", ")}`),
    ]);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestDelete = async ({ env, params, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const role = await getRole(env.DB, String(params.id));
    const body = await readJson<{ replaceWith?: string }>(request).catch(() => ({}) as { replaceWith?: string });
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM form_access WHERE role_id = ?").bind(role.id).first<{ n: number }>();
    const statements: D1PreparedStatement[] = [];
    if (used && used.n > 0) {
      if (!body.replaceWith || body.replaceWith === role.id) throw new HttpError(400, `${used.n} people have this role. Choose a role to move them to.`);
      const replacement = await getRole(env.DB, body.replaceWith);
      statements.push(env.DB.prepare("UPDATE form_access SET role_id = ? WHERE role_id = ?").bind(replacement.id, role.id));
    }
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM roles").first<{ n: number }>();
    if ((left?.n ?? 0) <= 1) throw new HttpError(400, "Keep at least one role.");
    statements.push(env.DB.prepare("DELETE FROM roles WHERE id = ?").bind(role.id), audit(env.DB, data.actor.email, "role.delete", role.id, role.name));
    await env.DB.batch(statements);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
