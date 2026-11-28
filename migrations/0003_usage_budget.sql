-- Running totals that keep R2 inside Cloudflare's free tier (see functions/_lib/budget.ts).
-- stored_bytes: size of every uploaded file still in storage. Updated on upload and delete.
CREATE TABLE usage_totals (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  stored_bytes  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO usage_totals (id, stored_bytes) VALUES (1, 0);

-- R2 write operations (uploads) per calendar month (UTC), e.g. "2026-11".
CREATE TABLE usage_monthly (
  month    TEXT PRIMARY KEY,
  uploads  INTEGER NOT NULL DEFAULT 0
);
