import type { PublicContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, readJson } from "../../../_lib/http";
import { requireSameOrigin } from "../../../_lib/submission";
import { slDay, STAT_SOURCES } from "../../../_lib/stats";

const COLUMNS = {
  visit: "visits",
  start: "starts",
  submit: "submits",
} as const;

/**
 * POST /api/forms/:slug/event { type: "visit" | "start" | "submit", source }
 * Anonymous counts for the form's stats: no cookies, no IP, nothing about the person.
 */
export const onRequestPost = async ({
  request,
  env,
  params,
}: PublicContext) => {
  try {
    requireSameOrigin(request);
    const body = await readJson<{ type?: string; source?: string }>(request);
    const column = COLUMNS[body.type as keyof typeof COLUMNS];
    if (!column) throw new HttpError(400, "Unknown event.");
    const source = STAT_SOURCES.includes(
      body.source as (typeof STAT_SOURCES)[number],
    )
      ? body.source!
      : "direct";
    const row = await env.DB.prepare("SELECT id FROM forms WHERE slug = ?")
      .bind(String(params.slug))
      .first<{ id: string }>();
    if (!row) throw new HttpError(404, "Form not found.");
    await env.DB.prepare(
      `INSERT INTO form_stats (form_id, day, source, ${column}) VALUES (?, ?, ?, 1)
       ON CONFLICT(form_id, day, source) DO UPDATE SET ${column} = ${column} + 1`,
    )
      .bind(row.id, slDay(new Date()), source)
      .run();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
