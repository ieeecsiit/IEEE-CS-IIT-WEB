import {
  allFields,
  confirmationField,
  isVisible,
  stripFormatting,
  type Answers,
  type FormDefinition,
} from "../../shared/forms";
import { now } from "./http";

/**
 * "We got your application" email to the applicant: a copy of their answers and, if editing is
 * on, their private edit link. Same look as the invite and alert emails. Queued in the outbox and
 * sent from ieeecsofiit.forms@gmail.com by the Apps Script (docs/apps-script/outbox.gs).
 */

const BRAND = "#ffa300";
const INK = "#1e1e1e";
const MUTED = "#6b6b6b";

/** Per address per day, so the form can't be used to flood someone's inbox. */
const PER_ADDRESS_PER_DAY = 3;
/** All confirmations per day. The sender is a free Gmail account (100 recipients a day), so this leaves room for invites. */
const PER_DAY = 80;

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export function applicantEmail(
  definition: FormDefinition,
  answers: Answers,
): string | null {
  const field = confirmationField(definition);
  const value = field ? answers[field.id] : undefined;
  return typeof value === "string" && value.includes("@")
    ? value.trim().toLowerCase()
    : null;
}

export function composeConfirmation(
  siteUrl: string,
  definition: FormDefinition,
  answers: Answers,
  fileNames: Record<string, string>,
  editLink: string | null,
) {
  const { settings } = definition;
  const fields = allFields(definition);
  const subject = `We received your response: ${settings.title}`;
  const rows = fields
    .filter((f) => isVisible(f, fields, answers))
    .map((f) => {
      const raw = f.type === "file" ? (fileNames[f.id] ?? "") : answers[f.id];
      const value = Array.isArray(raw) ? raw.join(", ") : (raw ?? "");
      return { label: f.label, value: value || "—" };
    });

  const text = [
    `Thanks! We received your response to "${settings.title}".`,
    settings.successMessage ? `\n${stripFormatting(settings.successMessage)}` : "",
    editLink
      ? `\nTo change or withdraw it while the form is open, use your private link (keep it to yourself):\n${editLink}`
      : "",
    "\nYour answers:",
    ...rows.map((r) => `- ${r.label}: ${r.value}`),
    "",
    "--",
    "IEEE Computer Society Student Branch Chapter of IIT · csieeeiit.cloud",
    "You got this because this email address was entered in the form. If that wasn't you, reply and tell us.",
  ]
    .filter(Boolean)
    .join("\n");

  const answerRows = rows
    .map(
      (r) => `
              <tr><td style="padding:10px 0;border-bottom:1px solid #f0eee9;">
                <div style="font-size:12px;line-height:17px;color:${MUTED};">${escape(r.label)}</div>
                <div style="padding-top:2px;font-size:14px;line-height:20px;color:${INK};white-space:pre-wrap;">${escape(r.value)}</div>
              </td></tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f2ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Thanks! Here's a copy of what you sent.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee;"><tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
      <tr><td style="padding:0 4px 14px 4px;">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="vertical-align:middle;padding-right:10px;"><img src="${siteUrl}/logo.png" width="32" height="32" alt="IEEE CS" style="display:block;border:0;border-radius:8px;"></td>
          <td style="vertical-align:middle;font-size:14px;line-height:18px;font-weight:600;color:${INK};">IEEE Computer Society<br><span style="font-weight:400;color:${MUTED};font-size:12px;">Student Branch Chapter of IIT</span></td>
        </tr></table>
      </td></tr>
      <tr><td style="background:#ffffff;border-radius:20px;overflow:hidden;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td style="height:6px;background:${BRAND};font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr><td style="padding:26px 24px 4px 24px;">
            <div style="font-size:14px;line-height:20px;color:${MUTED};">Response received ✓</div>
            <div style="padding-top:6px;font-size:24px;line-height:30px;font-weight:700;color:${INK};">${escape(settings.title)}</div>
            ${settings.successMessage ? `<div style="padding-top:10px;font-size:15px;line-height:22px;color:${INK};white-space:pre-wrap;">${escape(stripFormatting(settings.successMessage))}</div>` : ""}
          </td></tr>
          ${
            editLink
              ? `<tr><td align="center" style="padding:20px 24px 4px 24px;">
            <a href="${escape(editLink)}" style="display:inline-block;padding:13px 26px;border-radius:999px;background:${INK};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">View or change my response</a>
            <div style="padding-top:10px;font-size:12px;line-height:18px;color:${MUTED};">This link is private: anyone with it can change your response. It works while the form is open.</div>
          </td></tr>`
              : ""
          }
          <tr><td style="padding:18px 24px 24px 24px;">
            <div style="font-size:13px;font-weight:600;color:${INK};padding-bottom:4px;">Your answers</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${answerRows}</table>
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:18px 8px 0 8px;font-size:11px;line-height:17px;color:${MUTED};text-align:center;">
        IEEE Computer Society Student Branch Chapter of IIT · csieeeiit.cloud<br>You got this because this address was entered in the form. If that wasn't you, reply and tell us.
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, text, html };
}

/** Queues the confirmation unless this address (or the day's total) is over its limit. Never throws. */
export async function queueConfirmation(
  db: D1Database,
  to: string,
  email: { subject: string; html: string; text: string },
) {
  try {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const counts = await db
      .prepare(
        "SELECT SUM(CASE WHEN to_email = ? THEN 1 ELSE 0 END) AS mine, COUNT(*) AS total FROM outbox WHERE created_at > ? AND subject LIKE 'We received your response:%'",
      )
      .bind(to, since)
      .first<{ mine: number | null; total: number }>();
    if (
      (counts?.mine ?? 0) >= PER_ADDRESS_PER_DAY ||
      (counts?.total ?? 0) >= PER_DAY
    )
      return false;
    await db
      .prepare(
        "INSERT INTO outbox (to_email, subject, html, text, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(to, email.subject, email.html, email.text, now())
      .run();
    return true;
  } catch {
    return false;
  }
}
