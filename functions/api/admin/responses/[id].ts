import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../_lib/http";
import { audit, deleteFiles, RESPONSE_STATUSES, responseFromRow, type ResponseRow } from "../../../_lib/forms-db";
import { CONTACT_STAGES } from "../../../../shared/forms";
import { recordStorage } from "../../../_lib/budget";
import { requireFormPermission } from "../../../_lib/auth";

async function getResponse(db: D1Database, id: string) {
  const row = await db.prepare("SELECT * FROM responses WHERE id = ?").bind(id).first<ResponseRow>();
  if (!row) throw new HttpError(404, "Response not found. It may have been deleted.");
  return row;
}

/** PATCH /api/admin/responses/:id { status?, contactStatus?, notes? } */
export const onRequestPatch = async ({ env, params, request, data }: AdminContext) => {
  try {
    const row = await getResponse(env.DB, String(params.id));
    await requireFormPermission(env.DB, data.actor, row.form_id, "responses.update");
    const body = await readJson<{ status?: string; contactStatus?: string; notes?: string }>(request);
    const status = body.status ?? row.status;
    if (!RESPONSE_STATUSES.includes(status as (typeof RESPONSE_STATUSES)[number])) throw new HttpError(400, "Unknown status.");
    const contact = body.contactStatus ?? row.contact_status;
    if (!CONTACT_STAGES.includes(contact as (typeof CONTACT_STAGES)[number])) throw new HttpError(400, "Unknown contact stage.");
    const notes = typeof body.notes === "string" ? body.notes.slice(0, 5000) : row.notes;
    const statements = [
      env.DB.prepare("UPDATE responses SET status = ?, contact_status = ?, notes = ?, updated_at = ?, updated_by = ? WHERE id = ?").bind(
        status,
        contact,
        notes,
        now(),
        data.email,
        row.id,
      ),
    ];
    if (status !== row.status) statements.push(audit(env.DB, data.email, "response.status", row.id, `${row.status} -> ${status}`));
    if (contact !== row.contact_status) statements.push(audit(env.DB, data.email, "response.contact", row.id, `${row.contact_status} -> ${contact}`));
    await env.DB.batch(statements);
    return json({ response: responseFromRow(await getResponse(env.DB, row.id)) });
  } catch (error) {
    return errorResponse(error);
  }
};

/** DELETE /api/admin/responses/:id: the response and its files. */
export const onRequestDelete = async ({ env, params, data }: AdminContext) => {
  try {
    const row = await getResponse(env.DB, String(params.id));
    await requireFormPermission(env.DB, data.actor, row.form_id, "responses.delete");
    const files = responseFromRow(row).files;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM responses WHERE id = ?").bind(row.id),
      audit(env.DB, data.email, "response.delete", row.id, row.form_id),
    ]);
    await deleteFiles(
      env.FILES,
      Object.values(files).map((f) => f.key),
    );
    await recordStorage(env.DB, -Object.values(files).reduce((sum, f) => sum + f.size, 0));
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
