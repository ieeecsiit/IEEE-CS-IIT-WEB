/**
 * IEEE CS SBC of IIT website: email sender.
 *
 * Runs in a Google account at IIT, ideally ieeecs@iit.ac.lk (any committee member's IIT account
 * works too; emails then come from that address, with replies going to ieeecs@iit.ac.lk). Every minute it collects the
 * emails the website has queued (invitations like "X shared a form with you") and sends them with
 * Gmail, from ieeecs@iit.ac.lk. Free: Google Workspace allows about 1,500 recipients a day.
 *
 * Setup (once):
 *   1. script.google.com, signed in as ieeecs@iit.ac.lk → New project → paste this file.
 *   2. Choose `setup` in the function menu → Run → allow the permissions it asks for.
 *   3. Open "Execution log": copy the secret it printed.
 *   4. Cloudflare → Workers & Pages → ieee-cs-iit-web → Settings → Variables and Secrets → Add →
 *      type Secret, name OUTBOX_SECRET, paste the secret → Save → redeploy.
 * Emails then go out within a minute. Run `sendQueued` by hand to test.
 */

const SITE = "https://csieeeiit.cloud";
const SENDER_NAME = "IEEE CS SBC of IIT";
// Replies go here, whichever Google account runs this script.
const REPLY_TO = "ieeecs@iit.ac.lk";

/** Creates the shared secret (once) and the every-minute trigger. Safe to run again. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty("OUTBOX_SECRET");
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    props.setProperty("OUTBOX_SECRET", secret);
  }
  for (const trigger of ScriptApp.getProjectTriggers()) ScriptApp.deleteTrigger(trigger);
  ScriptApp.newTrigger("sendQueued").timeBased().everyMinutes(1).create();
  Logger.log("Setup done. Copy this secret into Cloudflare as the OUTBOX_SECRET secret:\n\n" + secret + "\n");
}

/** Collects queued emails from the website, sends them, and reports back which went out. */
function sendQueued() {
  const secret = PropertiesService.getScriptProperties().getProperty("OUTBOX_SECRET");
  if (!secret) throw new Error("Run setup() first.");
  const headers = { "x-outbox-secret": secret };

  const response = UrlFetchApp.fetch(SITE + "/api/outbox", { headers: headers, muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) {
    // 503 until OUTBOX_SECRET is set in Cloudflare; 401 if the two secrets differ.
    console.warn("Outbox returned " + response.getResponseCode() + ": " + response.getContentText().slice(0, 200));
    return;
  }
  const emails = JSON.parse(response.getContentText()).emails || [];
  if (emails.length === 0) return;

  const sent = [];
  const failed = [];
  for (const email of emails) {
    if (MailApp.getRemainingDailyQuota() < 1) break; // try the rest tomorrow
    try {
      MailApp.sendEmail({ to: email.to, subject: email.subject, htmlBody: email.html, body: email.text, name: SENDER_NAME, replyTo: REPLY_TO });
      sent.push(email.id);
    } catch (error) {
      failed.push({ id: email.id, error: String(error) });
    }
  }

  UrlFetchApp.fetch(SITE + "/api/outbox", {
    method: "post",
    contentType: "application/json",
    headers: headers,
    payload: JSON.stringify({ sent: sent, failed: failed }),
    muteHttpExceptions: true,
  });
  console.log("Sent " + sent.length + ", failed " + failed.length);
}
