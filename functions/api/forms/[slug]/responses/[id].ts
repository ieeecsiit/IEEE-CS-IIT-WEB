import type { PublicContext } from "../../../../_lib/env";
import { errorResponse, HttpError, json, now } from "../../../../_lib/http";
import { audit, deleteFiles, formFromRow, safeEqual, sha256, type FormRow, type ResponseRow } from "../../../../_lib/forms-db";
import { DUPLICATE_MESSAGE, prepare, readBody, requireSameOrigin, uploadFiles } from "../../../../_lib/submission";
import { parseJson } from "../../../../_lib/http";
import { recordStorage } from "../../../../_lib/budget";
import type { Answers, StoredFile } from "../../../../../shared/forms";

/**
 * An applicant's own response, reached with the private edit token they got after submitting
 * (sent in the x-edit-token header, never in the URL).
 *   GET     their answers
 *   PUT     change them (multipart, same fields as submit) while the form is open
 *   DELETE  withdraw the application, with its files
 */
async function load(env: PublicContext["env"], slug: string, id: string, request: Request) {
  const token = request.headers.get("x-edit-token") ?? "";
  const notFound = new HttpError(404, "We couldn't find this application. It may have been withdrawn or removed by the committee.");
  if (token.length < 20 || token.length > 100) throw notFound;
  const [formRow, row] = await Promise.all([
    env.DB.prepare("SELECT * FROM forms WHERE slug = ?").bind(slug).first<FormRow>(),
    env.DB.prepare("SELECT * FROM responses WHERE id = ?").bind(id).first<ResponseRow>(),
  ]);
  if (!formRow || !row || row.form_id !== formRow.id || !row.edit_token_hash) throw notFound;
  if (!safeEqual(await sha256(token), row.edit_token_hash)) throw notFound;
  return { form: formFromRow(formRow), row };
}

const publicFiles = (files: Record<string, StoredFile>) =>
  Object.fromEntries(Object.entries(files).map(([id, f]) => [id, { name: f.name, size: f.size, contentType: f.contentType }]));

export const onRequestGet = async ({ env, params, request }: PublicContext) => {
  try {
    const { form, row } = await load(env, String(params.slug), String(params.id), request);
    return json({
      id: row.id,
      answers: parseJson<Answers>(row.answers, {}),
      files: publicFiles(parseJson(row.files, {})),
      createdAt: row.created_at,
      editedAt: row.edited_at,
      canEdit: form.acceptingResponses && form.definition.settings.allowEdits,
    });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPut = async ({ env, params, request }: PublicContext) => {
  const uploaded: string[] = [];
  try {
    requireSameOrigin(request);
    const { form, row } = await load(env, String(params.slug), String(params.id), request);
    if (!form.definition.settings.allowEdits) throw new HttpError(403, "This form doesn't allow changes after submitting.");
    if (!form.acceptingResponses) throw new HttpError(403, "This form is closed, so applications can't be changed anymore. You can still withdraw yours.");

    const body = await readBody(request);
    const oldFiles = parseJson<Record<string, StoredFile>>(row.files, {});
    const prepared = await prepare(form.definition, body, form.version, oldFiles);

    if (prepared.dedupe) {
      const duplicate = await env.DB.prepare("SELECT id FROM responses WHERE form_id = ? AND dedupe_key = ? AND id != ?")
        .bind(form.id, prepared.dedupe, row.id)
        .first();
      if (duplicate) throw new HttpError(409, DUPLICATE_MESSAGE);
    }

    const added = await uploadFiles(env, form.id, row.id, prepared.uploads, uploaded);
    const files = { ...prepared.kept, ...added };
    const at = now();
    await env.DB.prepare(
      `UPDATE responses SET answers = ?, files = ?, dedupe_key = ?, form_version = ?, edited_at = ?, notified_at = NULL,
         consent_at = COALESCE(?, consent_at) WHERE id = ?`,
    )
      .bind(JSON.stringify(prepared.answers), JSON.stringify(files), prepared.dedupe, form.version, at, form.definition.settings.privacyNotice ? at : null, row.id)
      .run();
    uploaded.length = 0;

    // Files that were replaced, or belong to questions that are now hidden.
    const keep = new Set(Object.values(files).map((f) => f.key));
    const removed = Object.values(oldFiles).filter((f) => !keep.has(f.key));
    await deleteFiles(
      env.FILES,
      removed.map((f) => f.key),
    );
    await recordStorage(env.DB, -removed.reduce((sum, f) => sum + f.size, 0));

    return json({ ok: true, message: "Your changes are saved." });
  } catch (error) {
    await deleteFiles(env.FILES, uploaded);
    return errorResponse(error);
  }
};

export const onRequestDelete = async ({ env, params, request }: PublicContext) => {
  try {
    requireSameOrigin(request);
    const { form, row } = await load(env, String(params.slug), String(params.id), request);
    const files = parseJson<Record<string, StoredFile>>(row.files, {});
    await env.DB.batch([
      env.DB.prepare("DELETE FROM responses WHERE id = ?").bind(row.id),
      env.DB.prepare("INSERT INTO withdrawals (form_id, at) VALUES (?, ?)").bind(form.id, now()),
      audit(env.DB, "applicant", "response.withdraw", row.id, form.slug),
    ]);
    await deleteFiles(
      env.FILES,
      Object.values(files).map((f) => f.key),
    );
    await recordStorage(env.DB, -Object.values(files).reduce((sum, f) => sum + f.size, 0));
    return json({ ok: true, message: "Your application has been withdrawn and deleted." });
  } catch (error) {
    return errorResponse(error);
  }
};
