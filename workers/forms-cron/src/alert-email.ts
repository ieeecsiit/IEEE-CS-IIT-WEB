import { allFields, identityFields, type Answers, type FormDefinition, type FormField } from "../../../shared/forms";

/**
 * The "new responses" alert, as HTML with a plain-text twin. Email clients ignore <style> blocks
 * and modern CSS, so the layout is tables with inline styles, which Gmail, Outlook and Apple Mail
 * all render the same.
 */

export type AlertRow = { id: string; answers: string; created_at: string; edited_at: string | null };
export type AlertEmail = { subject: string; text: string; html: string };

const BRAND = "#ffa300";
const INK = "#1e1e1e";
const MUTED = "#6b6b6b";
const LINE = "#ececec";

const answerText = (value: Answers[string] | undefined) => (Array.isArray(value) ? value.join(", ") : (value ?? ""));
const answerList = (value: Answers[string] | undefined) => (Array.isArray(value) ? value : value ? [value] : []);

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** 077 123 4567 → 94771234567, for wa.me links. */
function whatsappNumber(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) return `94${digits.slice(1)}`;
  return digits;
}

function sriLankaTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function composeAlert(siteUrl: string, form: { id: string; slug: string }, definition: FormDefinition, rows: AlertRow[]): AlertEmail {
  const fields = allFields(definition);
  const { name, email, phone } = identityFields(fields);
  const highlight: FormField | undefined =
    fields.find((f) => f.type === "multi_choice") ?? fields.find((f) => f.type === "single_choice" || f.type === "dropdown");
  const title = definition.settings.title || form.slug;
  const added = rows.filter((r) => !r.edited_at).length;
  const changed = rows.length - added;
  const what = [added && `${added} new`, changed && `${changed} changed`].filter(Boolean).join(", ");
  const noun = rows.length === 1 ? "response" : "responses";
  const link = `${siteUrl}/admin?form=${form.id}&tab=responses`;
  const shown = rows.slice(0, 50);

  const people = shown.map((r) => {
    const answers = JSON.parse(r.answers) as Answers;
    return {
      name: answerText(name ? answers[name.id] : "") || "(no name)",
      email: email ? answerText(answers[email.id]) : "",
      phone: phone ? answerText(answers[phone.id]) : "",
      picks: highlight ? answerList(answers[highlight.id]) : [],
      when: sriLankaTime(r.edited_at ?? r.created_at),
      edited: !!r.edited_at,
    };
  });

  // ---- Plain text ----------------------------------------------------------------------------
  const text = [
    `${title} has ${what} ${noun}.`,
    "",
    ...people.map((p, i) =>
      [
        `${i + 1}. ${p.name}${p.edited ? " (changed their answers)" : ""}`,
        p.email && `   Email: ${p.email}`,
        p.phone && `   Phone: ${p.phone}`,
        highlight && p.picks.length ? `   ${highlight.label}: ${p.picks.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    ...(rows.length > shown.length ? [`…and ${rows.length - shown.length} more.`] : []),
    "",
    "Review them in the admin panel (sign in with your IIT Google account):",
    link,
    "",
    "--",
    "Sent by the IEEE CS SBC of IIT website. To stop these emails, remove your address under",
    "'Email new responses to' in the form's settings.",
  ].join("\n");

  // ---- HTML ----------------------------------------------------------------------------------
  const chip = (label: string) =>
    `<span style="display:inline-block;margin:0 6px 6px 0;padding:4px 10px;border-radius:999px;background:#fff4de;color:#8a5a00;font-size:12px;line-height:16px;">${escape(
      label.replace(/\s*\(.*\)\s*$/, ""),
    )}</span>`;

  const card = (p: (typeof people)[number]) => `
          <tr>
            <td style="padding:0 0 12px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:14px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:16px;line-height:22px;font-weight:600;color:${INK};">
                      ${escape(p.name)}${
                        p.edited
                          ? ` <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#fff1c2;color:#8a5a00;font-size:11px;font-weight:600;vertical-align:middle;">EDITED</span>`
                          : ""
                      }
                    </div>
                    <div style="padding-top:2px;font-size:12px;line-height:18px;color:${MUTED};">${escape(p.when)}</div>
                    ${
                      p.email
                        ? `<div style="padding-top:10px;font-size:14px;line-height:20px;"><a href="mailto:${escape(p.email)}" style="color:${INK};text-decoration:underline;">${escape(p.email)}</a></div>`
                        : ""
                    }
                    ${
                      p.phone
                        ? `<div style="padding-top:4px;font-size:14px;line-height:20px;color:${INK};">${escape(p.phone)}
                      &nbsp;<a href="https://wa.me/${whatsappNumber(p.phone)}" style="display:inline-block;padding:3px 10px;border-radius:999px;background:#e7f8ee;color:#137a3e;font-size:12px;font-weight:600;text-decoration:none;">WhatsApp</a></div>`
                        : ""
                    }
                    ${p.picks.length ? `<div style="padding-top:12px;">${p.picks.map(chip).join("")}</div>` : ""}
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f2ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escape(`${what} ${noun}: ${people.map((p) => p.name).join(", ")}`)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
          <tr>
            <td style="padding:0 4px 14px 4px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:10px;"><img src="${siteUrl}/logo.png" width="32" height="32" alt="IEEE CS" style="display:block;border:0;border-radius:8px;"></td>
                  <td style="vertical-align:middle;font-size:14px;line-height:18px;font-weight:600;color:${INK};">IEEE Computer Society<br><span style="font-weight:400;color:${MUTED};font-size:12px;">Student Branch Chapter of IIT</span></td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border-radius:20px;overflow:hidden;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr><td style="height:6px;background:${BRAND};font-size:0;line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:26px 24px 8px 24px;">
                    <div style="font-size:12px;line-height:16px;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED};">${escape(title)}</div>
                    <div style="padding-top:6px;font-size:26px;line-height:32px;font-weight:700;color:${INK};">${escape(what)} ${noun}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:16px 24px 4px 24px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${people.map(card).join("")}
                    </table>
                    ${
                      rows.length > shown.length
                        ? `<div style="padding:0 0 12px 0;font-size:13px;color:${MUTED};">…and ${rows.length - shown.length} more in the admin panel.</div>`
                        : ""
                    }
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:8px 24px 28px 24px;">
                    <a href="${link}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:${INK};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">Review in the admin panel</a>
                    <div style="padding-top:10px;font-size:12px;line-height:18px;color:${MUTED};">Sign in with your IIT Google account.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 8px 0 8px;font-size:11px;line-height:17px;color:${MUTED};text-align:center;">
              Sent by the IEEE CS SBC of IIT website (csieeeiit.cloud).<br>
              To stop these emails, remove your address under &ldquo;Email new responses to&rdquo; in the form&rsquo;s settings.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: `${title}: ${what} ${noun}`, text, html };
}

// ---- MIME ------------------------------------------------------------------------------------

function base64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

/** multipart/alternative: plain text first, HTML second (clients show the last one they support). */
export function mime(from: string, to: string, email: AlertEmail) {
  const domain = from.split("@")[1] ?? "localhost";
  const boundary = `alt-${crypto.randomUUID()}`;
  return [
    `From: IEEE CS Forms <${from}>`,
    `To: <${to}>`,
    `Subject: =?UTF-8?B?${base64(email.subject).replace(/\r\n/g, "")}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64(email.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64(email.html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}
