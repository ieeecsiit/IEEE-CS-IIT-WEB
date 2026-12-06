import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSuper } from "../../../_lib/auth";

/** GET: committee teams (anyone signed in). POST { id, name }: super admins. */
export const onRequestGet = async ({ env }: AdminContext) => {
  try {
    const { results } = await env.DB.prepare("SELECT id, name FROM teams ORDER BY sort, name").all();
    return json({ teams: results });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const body = await readJson<{ id?: string; name?: string }>(request);
    const id = String(body.id ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    const name = String(body.name ?? "").trim().slice(0, 60);
    if (!id || !name) throw new HttpError(400, "Give the team a short code (like PV) and a name.");
    const exists = await env.DB.prepare("SELECT 1 FROM teams WHERE id = ?").bind(id).first();
    if (exists) throw new HttpError(409, `A team with the code ${id} already exists.`);
    const max = await env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS s FROM teams").first<{ s: number }>();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO teams (id, name, sort) VALUES (?, ?, ?)").bind(id, name, (max?.s ?? 0) + 1),
      audit(env.DB, data.actor.email, "team.create", id, name),
    ]);
    return json({ ok: true, id }, 201);
  } catch (error) {
    return errorResponse(error);
  }
};
