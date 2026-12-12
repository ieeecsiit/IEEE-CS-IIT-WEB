/**
 * "X shared a form with you" and "You've been added" emails. Same look as the response alerts:
 * tables and inline styles so every email app renders it. Sent from ieeecsofiit.forms@gmail.com by the
 * Apps Script outbox (docs/apps-script/outbox.gs).
 */

const BRAND = "#ffa300";
const INK = "#1e1e1e";
const MUTED = "#6b6b6b";

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Invite = {
  siteUrl: string;
  to: string;
  inviter: string; // name or email
  /** Forms shared in this invite, each with the role given. Empty for "added to the team" only. */
  forms: { id: string; title: string; role: string; roleDescription: string }[];
  teams: string[]; // team display names
  message?: string;
  superAdmin?: boolean;
};

export function composeInvite(invite: Invite) {
  const { siteUrl, inviter, forms, teams, message, superAdmin } = invite;
  const first = forms[0];
  const subject = superAdmin
    ? `${inviter} made you a super admin of the IEEE CS SBC of IIT website`
    : first
      ? forms.length === 1
        ? `${inviter} shared "${first.title}" with you`
        : `${inviter} shared ${forms.length} forms with you`
      : `${inviter} added you to the IEEE CS SBC of IIT admin panel`;
  const link = first && forms.length === 1 ? `${siteUrl}/admin?form=${first.id}&tab=responses` : `${siteUrl}/admin`;
  const heading = superAdmin ? "You're now a super admin" : first ? (forms.length === 1 ? first.title : `${forms.length} forms`) : "You've been added";

  const text = [
    subject + ".",
    "",
    ...forms.map((f) => `- ${f.title}: ${f.role} (${f.roleDescription})`),
    superAdmin ? "Super admins can see and manage every form, and add or remove people." : "",
    teams.length ? `Your team${teams.length > 1 ? "s" : ""}: ${teams.join(", ")}` : "",
    message ? `\nMessage from ${inviter}:\n${message}` : "",
    "",
    `Open it here, and sign in with your IIT Google account (${invite.to}):`,
    link,
    "",
    "--",
    "IEEE Computer Society Student Branch Chapter of IIT. If you didn't expect this, you can ignore it.",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");

  const formRows = forms
    .map(
      (f) => `
              <tr>
                <td style="padding:14px 16px;border:1px solid #ececec;border-radius:12px;">
                  <div style="font-size:15px;line-height:21px;font-weight:600;color:${INK};">${escape(f.title)}</div>
                  <div style="padding-top:6px;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#fff4de;color:#8a5a00;font-size:12px;font-weight:600;">${escape(f.role)}</span></div>
                  <div style="padding-top:6px;font-size:13px;line-height:19px;color:${MUTED};">${escape(f.roleDescription)}</div>
                </td>
              </tr>
              <tr><td style="height:8px;font-size:0;line-height:0;">&nbsp;</td></tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f2ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escape(subject)}</div>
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
          <tr><td style="padding:26px 24px 6px 24px;">
            <div style="font-size:14px;line-height:20px;color:${MUTED};"><strong style="color:${INK};">${escape(inviter)}</strong> ${
              superAdmin ? "gave you super admin access" : first ? "shared with you" : "added you to the admin panel"
            }</div>
            <div style="padding-top:6px;font-size:24px;line-height:30px;font-weight:700;color:${INK};">${escape(heading)}</div>
          </td></tr>
          ${forms.length ? `<tr><td style="padding:16px 24px 0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${formRows}</table></td></tr>` : ""}
          ${
            teams.length
              ? `<tr><td style="padding:12px 24px 0 24px;font-size:13px;color:${MUTED};">Your team${teams.length > 1 ? "s" : ""}: ${teams
                  .map((t) => `<span style="display:inline-block;margin:4px 4px 0 0;padding:3px 10px;border-radius:999px;background:#eef2ff;color:#3730a3;font-size:12px;">${escape(t)}</span>`)
                  .join("")}</td></tr>`
              : ""
          }
          ${
            message
              ? `<tr><td style="padding:16px 24px 0 24px;"><div style="padding:14px 16px;border-left:3px solid ${BRAND};background:#faf8f4;font-size:14px;line-height:21px;color:${INK};white-space:pre-wrap;">${escape(message)}</div></td></tr>`
              : ""
          }
          <tr><td align="center" style="padding:24px 24px 28px 24px;">
            <a href="${link}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:${INK};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">Open the admin panel</a>
            <div style="padding-top:10px;font-size:12px;line-height:18px;color:${MUTED};">Sign in with your IIT Google account, ${escape(invite.to)}.</div>
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:18px 8px 0 8px;font-size:11px;line-height:17px;color:${MUTED};text-align:center;">
        IEEE Computer Society Student Branch Chapter of IIT · csieeeiit.cloud<br>If you didn't expect this email, you can ignore it.
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, text, html };
}
