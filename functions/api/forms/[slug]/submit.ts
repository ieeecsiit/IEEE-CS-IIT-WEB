import type { PublicContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now } from "../../../_lib/http";
import {
  deleteFiles,
  formFromRow,
  newEditToken,
  type FormRow,
} from "../../../_lib/forms-db";
import {
  applicantEmail,
  composeConfirmation,
  queueConfirmation,
} from "../../../_lib/confirmation-email";
import {
  DUPLICATE_MESSAGE,
  prepare,
  readBody,
  requireSameOrigin,
  RESPONSE_ID,
  uploadFiles,
  verifyTurnstile,
} from "../../../_lib/submission";

/**
 * POST /api/forms/:slug/submit (multipart/form-data)
 *   id         UUID made by the browser; resending the same id never creates a second response
 *   version    form version the person filled in
 *   answers    JSON object of answers by question id
 *   consent    "yes" when the form has a privacy notice
 *   file:<id>  uploaded file for a file question
 *   turnstile  Turnstile token (when TURNSTILE_SECRET_KEY is set)
 *   website    honeypot, must be empty
 *
 * Returns { ok, id, message, editToken? }. The edit token is shown to the applicant once and only
 * its hash is stored.
 */
export const onRequestPost = async ({
  request,
  env,
  params,
}: PublicContext) => {
  const uploaded: string[] = [];
  try {
    requireSameOrigin(request);
    const body = await readBody(request);

    const id = String(body.get("id") ?? "");
    if (!RESPONSE_ID.test(id))
      throw new HttpError(
        400,
        "Invalid submission. Please reload the page and try again.",
      );

    // Bots fill every field; people never see this one.
    if (String(body.get("website") ?? "") !== "") return json({ ok: true, id });

    const row = await env.DB.prepare("SELECT * FROM forms WHERE slug = ?")
      .bind(String(params.slug))
      .first<FormRow>();
    if (!row) throw new HttpError(404, "This form doesn't exist anymore.");
    const form = formFromRow(row);
    const { settings } = form.definition;

    // A retry of a submission that already went through (the first reply was lost): report success
    // again. The edit link is re-issued, but only shortly after submitting, so an old response id
    // can't be used to take over someone's edit link later.
    const existing = await env.DB.prepare(
      "SELECT id, created_at FROM responses WHERE id = ?",
    )
      .bind(id)
      .first<{ id: string; created_at: string }>();
    if (existing) {
      let editToken: string | undefined;
      if (
        settings.allowEdits &&
        Date.now() - new Date(existing.created_at).getTime() < 30 * 60_000
      ) {
        const edit = await newEditToken();
        await env.DB.prepare(
          "UPDATE responses SET edit_token_hash = ? WHERE id = ?",
        )
          .bind(edit.hash, id)
          .run();
        editToken = edit.token;
      }
      return json({
        ok: true,
        id,
        message: settings.successMessage,
        editToken,
        retried: true,
      });
    }

    if (!form.acceptingResponses)
      throw new HttpError(
        403,
        settings.closedMessage || "This form is closed.",
      );
    await verifyTurnstile(env, body, request);

    const prepared = await prepare(form.definition, body, form.version);
    if (prepared.dedupe) {
      const duplicate = await env.DB.prepare(
        "SELECT id FROM responses WHERE form_id = ? AND dedupe_key = ?",
      )
        .bind(form.id, prepared.dedupe)
        .first();
      if (duplicate) {
        throw new HttpError(409, DUPLICATE_MESSAGE, {
          errors: {
            [settings.uniqueFieldId!]:
              "A response with this answer was already submitted.",
          },
        });
      }
    }

    // Files first, then the row: if the row fails, the files are removed again.
    const files = await uploadFiles(
      env,
      form.id,
      id,
      prepared.uploads,
      uploaded,
    );
    const edit = settings.allowEdits ? await newEditToken() : null;
    const at = now();

    try {
      await env.DB.prepare(
        `INSERT INTO responses (id, form_id, form_version, answers, files, dedupe_key, status, contact_status, created_at, edit_token_hash, consent_at)
         VALUES (?, ?, ?, ?, ?, ?, 'new', 'not_contacted', ?, ?, ?)`,
      )
        .bind(
          id,
          form.id,
          form.version,
          JSON.stringify(prepared.answers),
          JSON.stringify(files),
          prepared.dedupe,
          at,
          edit?.hash ?? null,
          settings.privacyNotice ? at : null,
        )
        .run();
    } catch (error) {
      const message = String(error);
      if (message.includes("UNIQUE") && message.includes("responses.id")) {
        // Two copies of the same submission raced and the other one was stored.
        await deleteFiles(env.FILES, uploaded.splice(0));
        return json({
          ok: true,
          id,
          message: settings.successMessage,
          retried: true,
        });
      }
      if (message.includes("UNIQUE") && message.includes("dedupe_key"))
        throw new HttpError(409, DUPLICATE_MESSAGE);
      throw error;
    }

    uploaded.length = 0;

    // A copy for the applicant, with their edit link. Failure here never fails the submission.
    let emailed = false;
    const to = settings.sendConfirmation
      ? applicantEmail(form.definition, prepared.answers)
      : null;
    if (to) {
      const origin = new URL(request.url).origin;
      const editLink = edit
        ? `${origin}/volunteer?f=${encodeURIComponent(form.slug)}#edit=${id}.${edit.token}`
        : null;
      const names = Object.fromEntries(
        Object.entries(files).map(([fieldId, f]) => [fieldId, f.name]),
      );
      emailed = await queueConfirmation(
        env.DB,
        to,
        composeConfirmation(
          origin,
          form.definition,
          prepared.answers,
          names,
          editLink,
        ),
      );
    }
    return json({
      ok: true,
      id,
      message: settings.successMessage,
      editToken: edit?.token,
      emailed: emailed ? to : undefined,
    });
  } catch (error) {
    await deleteFiles(env.FILES, uploaded);
    return errorResponse(error);
  }
};
