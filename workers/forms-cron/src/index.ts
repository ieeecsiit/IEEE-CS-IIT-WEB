import { EmailMessage } from "cloudflare:email";
import { dumpDatabase } from "../../../functions/_lib/backup";
import { reconcileStorage } from "../../../functions/_lib/budget";
import { withDefaults, type FormDefinition } from "../../../shared/forms";
import { composeAlert, mime } from "./alert-email";

/**
 * Scheduled jobs for the forms (Pages Functions can't run on a schedule, so they live here).
 *
 *   every 5 minutes  email each form's committee list about new or changed responses
 *   02:00 Sri Lanka  save a full backup of the database to R2 (backups/YYYY-MM-DD.json, 90 days kept)
 *
 * Emails go through Cloudflare Email Routing: MAIL_FROM must be an address on a domain with Email
 * Routing turned on, and every recipient must be a verified destination address.
 */

type Env = {
  DB: D1Database;
  FILES: R2Bucket;
  MAIL: SendEmail;
  MAIL_FROM: string;
  SITE_URL: string;
};

const BACKUP_CRON = "30 20 * * *";
const KEEP_BACKUP_DAYS = 90;

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (controller.cron === BACKUP_CRON) ctx.waitUntil(backup(env));
    else ctx.waitUntil(sendAlerts(env));
  },

  // Lets you trigger a run by hand while testing: `wrangler dev --test-scheduled`, then /__scheduled.
  async fetch() {
    return new Response("IEEE CS forms scheduled jobs. Nothing to see here.", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

// ---------------------------------------------------------------------------------------------

async function backup(env: Env) {
  // Recount stored files from R2 itself, so the free-tier storage cap never drifts.
  const stored = await reconcileStorage(env);
  console.log(`stored files: ${stored} bytes`);
  const dump = await dumpDatabase(env.DB);
  const name = `backups/${dump.createdAt.slice(0, 10)}.json`;
  await env.FILES.put(name, JSON.stringify(dump), { httpMetadata: { contentType: "application/json" } });

  const cutoff = new Date(Date.now() - KEEP_BACKUP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const list = await env.FILES.list({ prefix: "backups/", limit: 1000 });
  const old = list.objects.map((o) => o.key).filter((key) => key.slice("backups/".length, "backups/".length + 10) < cutoff);
  if (old.length) await env.FILES.delete(old);
  console.log(`backup ${name}: ${JSON.stringify(Object.fromEntries(Object.entries(dump.tables).map(([t, rows]) => [t, rows.length])))}`);
}

// ---------------------------------------------------------------------------------------------

type PendingRow = { id: string; form_id: string; answers: string; created_at: string; edited_at: string | null };
type FormRow = { id: string; slug: string; definition: string };


async function sendAlerts(env: Env) {
  // Only recent ones: if alerts were broken for days, don't flood inboxes when they're fixed.
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT id, form_id, answers, created_at, edited_at FROM responses
     WHERE notified_at IS NULL AND COALESCE(edited_at, created_at) > ? ORDER BY created_at LIMIT 200`,
  )
    .bind(since)
    .all<PendingRow>();
  if (results.length === 0) return;

  const byForm = Map.groupBy(results, (r) => r.form_id);
  for (const [formId, rows] of byForm) {
    const form = await env.DB.prepare("SELECT id, slug, definition FROM forms WHERE id = ?").bind(formId).first<FormRow>();
    if (!form) continue;
    const definition = JSON.parse(form.definition) as FormDefinition;
    const settings = withDefaults(definition.settings);
    const ids = rows.map((r) => r.id);

    if (settings.notifyEmails.length === 0) {
      await markNotified(env, ids); // nobody to tell
      continue;
    }

    const message = composeAlert(env.SITE_URL, form, definition, rows);
    let delivered = 0;
    for (const to of settings.notifyEmails) {
      try {
        await env.MAIL.send(new EmailMessage(env.MAIL_FROM, to, mime(env.MAIL_FROM, to, message)));
        delivered++;
      } catch (error) {
        // Usually: the address isn't verified in Email Routing yet.
        console.error(`alert to ${to} failed`, String(error));
      }
    }
    // If nothing could be delivered, try again on the next run (up to 2 days).
    if (delivered > 0) await markNotified(env, ids);
  }
}

function markNotified(env: Env, ids: string[]) {
  const at = new Date().toISOString();
  return env.DB.batch(ids.map((id) => env.DB.prepare("UPDATE responses SET notified_at = ? WHERE id = ?").bind(at, id)));
}
