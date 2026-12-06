import type { Env } from "./env";
import { HttpError } from "./http";

/**
 * Keeps file storage (R2) inside Cloudflare's free tier, so the site never costs money.
 *
 * R2 is the only part of the stack that bills past its free allowance (10 GB stored,
 * 1 million write operations and 10 million reads a month), and Cloudflare has no spending cap
 * for it. So the site caps itself, well below those numbers:
 *
 *   - uploads stop when stored files reach STORAGE_LIMIT_BYTES (leaving room for backups)
 *   - at most MONTHLY_UPLOAD_LIMIT uploads a month (a tenth of the free write operations)
 *
 * Everything else is on free plans with hard limits (Workers Free, D1 on the free plan, Zero Trust
 * Free, Email Routing, Turnstile): going over them makes requests fail, never adds charges.
 */
export const STORAGE_LIMIT_BYTES = 8 * 1024 ** 3; // 8 GB of the free 10 GB
export const MONTHLY_UPLOAD_LIMIT = 100_000; // of 1,000,000 free write operations

const month = () => new Date().toISOString().slice(0, 7);

export async function getUsage(db: D1Database) {
  const [totals, monthly] = await db.batch([
    db.prepare("SELECT stored_bytes FROM usage_totals WHERE id = 1"),
    db.prepare("SELECT uploads FROM usage_monthly WHERE month = ?").bind(month()),
  ]);
  return {
    storedBytes: (totals.results[0] as { stored_bytes: number } | undefined)?.stored_bytes ?? 0,
    uploadsThisMonth: (monthly.results[0] as { uploads: number } | undefined)?.uploads ?? 0,
    storageLimitBytes: STORAGE_LIMIT_BYTES,
    monthlyUploadLimit: MONTHLY_UPLOAD_LIMIT,
  };
}

/** Throws before anything is uploaded if these files would go over the free-tier budget. */
export async function checkUploadBudget(env: Env, files: { size: number }[]) {
  if (files.length === 0) return;
  const usage = await getUsage(env.DB);
  const bytes = files.reduce((sum, f) => sum + f.size, 0);
  if (usage.storedBytes + bytes > STORAGE_LIMIT_BYTES || usage.uploadsThisMonth + files.length > MONTHLY_UPLOAD_LIMIT) {
    console.error("upload budget reached", JSON.stringify({ ...usage, adding: bytes, count: files.length }));
    throw new HttpError(
      507,
      "We can't accept file uploads right now because our storage is full. Please contact the committee at ieeecs@iit.ac.lk.",
      { budget: true },
    );
  }
}

/** Records uploads (positive bytes) and deletions (negative bytes). Never throws: accounting must not break a submission. */
export async function recordStorage(db: D1Database, bytesDelta: number, uploads = 0) {
  if (bytesDelta === 0 && uploads === 0) return;
  try {
    const statements = [db.prepare("UPDATE usage_totals SET stored_bytes = MAX(0, stored_bytes + ?) WHERE id = 1").bind(bytesDelta)];
    if (uploads > 0) {
      statements.push(
        db.prepare("INSERT INTO usage_monthly (month, uploads) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET uploads = uploads + excluded.uploads").bind(month(), uploads),
      );
    }
    await db.batch(statements);
  } catch (error) {
    console.error("could not record storage usage", String(error));
  }
}

/** Recomputes stored_bytes from R2 itself, correcting any drift. Run nightly by workers/forms-cron. */
export async function reconcileStorage(env: { DB: D1Database; FILES: R2Bucket }) {
  let bytes = 0;
  // Form uploads and committee photos (backups are small and counted in the 2 GB margin).
  for (const prefix of ["forms/", "site/"]) {
    let cursor: string | undefined;
    do {
      const page = await env.FILES.list({ prefix, cursor, limit: 1000 });
      for (const object of page.objects) bytes += object.size;
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  await env.DB.prepare("UPDATE usage_totals SET stored_bytes = ? WHERE id = 1").bind(bytes).run();
  return bytes;
}
