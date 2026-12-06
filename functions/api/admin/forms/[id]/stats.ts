import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, json } from "../../../../_lib/http";
import { getFormRow } from "../../../../_lib/forms-db";
import { requireFormPermission } from "../../../../_lib/auth";
import { slDay } from "../../../../_lib/stats";

/** GET /api/admin/forms/:id/stats: visits, starts and submissions per day and per source (last 90 days). */
export const onRequestGet = async ({ env, params, data }: AdminContext) => {
  try {
    await requireFormPermission(
      env.DB,
      data.actor,
      String(params.id),
      "responses.view",
    );
    const row = await getFormRow(env.DB, String(params.id));
    const since = slDay(new Date(Date.now() - 89 * 86_400_000));
    const [stats, responses] = await env.DB.batch<{
      day: string;
      source?: string;
      visits?: number;
      starts?: number;
      submits?: number;
      count?: number;
    }>([
      env.DB.prepare(
        "SELECT day, source, visits, starts, submits FROM form_stats WHERE form_id = ? AND day >= ? ORDER BY day",
      ).bind(row.id, since),
      // Stored responses are the true count (the submit event can be lost if the tab closes).
      env.DB.prepare(
        "SELECT substr(datetime(created_at, '+330 minutes'), 1, 10) AS day, COUNT(*) AS count FROM responses WHERE form_id = ? GROUP BY day ORDER BY day",
      ).bind(row.id),
    ]);
    return json({
      since,
      rows: stats.results,
      responsesByDay: responses.results,
    });
  } catch (error) {
    return errorResponse(error);
  }
};
