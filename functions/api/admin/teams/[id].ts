import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";

/** PATCH { name }; DELETE (also removes the team from everyone's profile). Super admins. */
export const onRequestPatch = async ({ env, params, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const id = String(params.id);
    const body = await readJson<{ name?: string }>(request);
    const name = String(body.name ?? "").trim().slice(0, 60);
    if (!name) throw new HttpError(400, "Give the team a name.");
    const result = await env.DB.prepare("UPDATE teams SET name = ? WHERE id = ?").bind(name, id).run();
    if (!result.meta.changes) throw new HttpError(404, "Team not found.");
    await audit(env.DB, data.actor.email, "team.update", id, name).run();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestDelete = async ({ env, params, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const id = String(params.id);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM teams WHERE id = ?").bind(id),
      env.DB.prepare(
        "UPDATE users SET teams = (SELECT json_group_array(value) FROM json_each(users.teams) WHERE value != ?) WHERE EXISTS (SELECT 1 FROM json_each(users.teams) WHERE value = ?)",
      ).bind(id, id),
      audit(env.DB, data.actor.email, "team.delete", id),
    ]);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
