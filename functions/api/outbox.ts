import type { PublicContext } from "../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../_lib/http";
import { safeEqual, sha256 } from "../_lib/forms-db";

/**
 * Queued emails (invitations and applicant copies), collected by the Apps Script running in the
 * ieeecsofiit.forms@gmail.com Google account, which sends them with Gmail (docs/apps-script/outbox.gs). Cloudflare's free
 * plan can only email pre-verified addresses, so sending goes through the chapter's own account.
 *
 *   GET   up to 20 unsent emails
 *   POST  { sent: number[], failed: { id, error }[] }
 *
 * Both need the x-outbox-secret header to match the OUTBOX_SECRET Pages secret. Without that
 * secret set, the endpoint is closed.
 */
async function authorize(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 32)
    throw new HttpError(503, "The email outbox isn't set up.");
  const given = request.headers.get("x-outbox-secret") ?? "";
  // Compare hashes so the comparison takes the same time whatever was sent.
  if (!safeEqual(await sha256(given), await sha256(secret)))
    throw new HttpError(401, "Wrong secret.");
}

export const onRequestGet = async ({ env, request }: PublicContext) => {
  try {
    await authorize(request, env.OUTBOX_SECRET);
    const { results } = await env.DB.prepare(
      // Invitations first: when Gmail's daily limit is near, applicant copies can wait until tomorrow.
      `SELECT id, to_email, subject, html, text FROM outbox WHERE sent_at IS NULL AND attempts < 5
       ORDER BY (subject LIKE 'We received your response:%'), id LIMIT 20`,
    ).all<{
      id: number;
      to_email: string;
      subject: string;
      html: string;
      text: string;
    }>();
    return json({
      emails: results.map((r) => ({
        id: r.id,
        to: r.to_email,
        subject: r.subject,
        html: r.html,
        text: r.text,
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPost = async ({ env, request }: PublicContext) => {
  try {
    await authorize(request, env.OUTBOX_SECRET);
    const body = await readJson<{ sent?: unknown; failed?: unknown }>(request);
    const sent = (Array.isArray(body.sent) ? body.sent : [])
      .map(Number)
      .filter(Number.isInteger)
      .slice(0, 100);
    const failed = (Array.isArray(body.failed) ? body.failed : [])
      .map((f) => f as { id?: unknown; error?: unknown })
      .filter((f) => Number.isInteger(Number(f.id)))
      .slice(0, 100);
    const at = now();
    const statements = [
      ...sent.map((id) =>
        env.DB.prepare(
          "UPDATE outbox SET sent_at = ?, attempts = attempts + 1 WHERE id = ?",
        ).bind(at, id),
      ),
      ...failed.map((f) =>
        env.DB.prepare(
          "UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?",
        ).bind(String(f.error ?? "").slice(0, 500), Number(f.id)),
      ),
      // Keep the outbox small: sent emails older than 30 days are deleted.
      env.DB.prepare(
        "DELETE FROM outbox WHERE sent_at IS NOT NULL AND sent_at < ?",
      ).bind(new Date(Date.now() - 30 * 86_400_000).toISOString()),
    ];
    await env.DB.batch(statements);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
