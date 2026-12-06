/** Every table as JSON. Used by the nightly backup (workers/forms-cron) and the admin download. */
export const BACKUP_TABLES = [
  "forms",
  "form_versions",
  "responses",
  "withdrawals",
  "audit_log",
  "users",
  "roles",
  "teams",
  "form_access",
  "team_groups",
  "team_members",
  "form_stats",
] as const;

export async function dumpDatabase(db: D1Database) {
  const results = await db.batch(BACKUP_TABLES.map((table) => db.prepare(`SELECT * FROM ${table}`)));
  const tables: Record<string, unknown[]> = {};
  BACKUP_TABLES.forEach((table, i) => {
    // Edit-token hashes are left out: a backup should never let someone change an application.
    tables[table] = (results[i].results as Record<string, unknown>[]).map((row) => {
      const copy = { ...row };
      delete copy.edit_token_hash;
      return copy;
    });
  });
  return { createdAt: new Date().toISOString(), format: "ieee-cs-forms-backup/1", tables };
}
