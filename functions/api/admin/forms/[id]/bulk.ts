import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../../_lib/http";
import { audit, getFormRow, RESPONSE_STATUSES } from "../../../../_lib/forms-db";
import { CONTACT_STAGES } from "../../../../../shared/forms";
import { requireFormPermission } from "../../../../_lib/auth";

/** POST /api/admin/forms/:id/bulk { ids: string[], status?, contactStatus? }: update many responses at once. */
export const onRequestPost = async ({ env, params, request, data }: AdminContext) => {
  try {
    await requireFormPermission(env.DB, data.actor, String(params.id), "responses.update");
    const form = await getFormRow(env.DB, String(params.id));
    const body = await readJson<{ ids?: unknown; status?: string; contactStatus?: string }>(request);
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((id): id is string => typeof id === "string"))].slice(0, 2000) : [];
    if (ids.length === 0) throw new HttpError(400, "Select at least one response.");
    if (body.status && !RESPONSE_STATUSES.includes(body.status as (typeof RESPONSE_STATUSES)[number])) throw new HttpError(400, "Unknown status.");
    if (body.contactStatus && !CONTACT_STAGES.includes(body.contactStatus as (typeof CONTACT_STAGES)[number])) {
      throw new HttpError(400, "Unknown contact stage.");
    }
    if (!body.status && !body.contactStatus) throw new HttpError(400, "Nothing to change.");

    const at = now();
    const statements = ids.map((id) =>
      env.DB.prepare(
        "UPDATE responses SET status = COALESCE(?, status), contact_status = COALESCE(?, contact_status), updated_at = ?, updated_by = ? WHERE id = ? AND form_id = ?",
      ).bind(body.status ?? null, body.contactStatus ?? null, at, data.email, id, form.id),
    );
    const detail = `${ids.length} responses${body.status ? ` -> ${body.status}` : ""}${body.contactStatus ? ` -> ${body.contactStatus}` : ""}`;
    statements.push(audit(env.DB, data.email, "responses.bulk", form.id, detail));
    const results = await env.DB.batch(statements);
    const changed = results.slice(0, ids.length).reduce((sum, r) => sum + (r.meta.changes ?? 0), 0);
    return json({ ok: true, changed });
  } catch (error) {
    return errorResponse(error);
  }
};
