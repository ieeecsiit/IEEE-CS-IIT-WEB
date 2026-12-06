import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSiteEditor } from "../../../_lib/auth";

/**
 * Committee sections on the About page (e.g. "Executive Committee").
 *   POST    { title }        add a section at the end
 *   PATCH   { id, title?, move? }  rename, or move up (-1) / down (1)
 *   DELETE  { id }           remove an empty section
 */
export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const body = await readJson<{ title?: string }>(request);
    const title = String(body.title ?? "").trim().slice(0, 80);
    if (!title) throw new HttpError(400, "Give the section a title.");
    const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || crypto.randomUUID().slice(0, 8);
    if (await env.DB.prepare("SELECT 1 FROM team_groups WHERE id = ?").bind(id).first()) throw new HttpError(409, "A section with that name already exists.");
    const max = await env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS s FROM team_groups").first<{ s: number }>();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO team_groups (id, title, sort) VALUES (?, ?, ?)").bind(id, title, (max?.s ?? 0) + 1),
      audit(env.DB, data.actor.email, "site.group.add", id, title),
    ]);
    return json({ ok: true, id }, 201);
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPatch = async ({ env, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const body = await readJson<{ id?: string; title?: string; move?: number }>(request);
    const { results } = await env.DB.prepare("SELECT id, title, sort FROM team_groups ORDER BY sort, title").all<{ id: string; title: string; sort: number }>();
    const index = results.findIndex((g) => g.id === body.id);
    if (index < 0) throw new HttpError(404, "Section not found.");
    const statements: D1PreparedStatement[] = [];
    if (typeof body.title === "string" && body.title.trim()) {
      statements.push(env.DB.prepare("UPDATE team_groups SET title = ? WHERE id = ?").bind(body.title.trim().slice(0, 80), body.id));
    }
    if (body.move === -1 || body.move === 1) {
      const order = results.map((g) => g.id);
      const target = index + body.move;
      if (target >= 0 && target < order.length) [order[index], order[target]] = [order[target], order[index]];
      order.forEach((id, i) => statements.push(env.DB.prepare("UPDATE team_groups SET sort = ? WHERE id = ?").bind(i + 1, id)));
    }
    if (statements.length === 0) throw new HttpError(400, "Nothing to change.");
    statements.push(audit(env.DB, data.actor.email, "site.group.update", String(body.id)));
    await env.DB.batch(statements);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestDelete = async ({ env, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const body = await readJson<{ id?: string }>(request);
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM team_members WHERE group_id = ?").bind(body.id ?? "").first<{ n: number }>();
    if ((used?.n ?? 0) > 0) throw new HttpError(400, "Move or remove the people in this section first.");
    await env.DB.batch([env.DB.prepare("DELETE FROM team_groups WHERE id = ?").bind(body.id ?? ""), audit(env.DB, data.actor.email, "site.group.remove", String(body.id))]);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
