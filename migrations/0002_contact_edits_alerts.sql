-- Contact stage for outreach (separate from the selection status).
ALTER TABLE responses ADD COLUMN contact_status TEXT NOT NULL DEFAULT 'not_contacted';
-- SHA-256 of the applicant's private edit token (the token itself is never stored).
ALTER TABLE responses ADD COLUMN edit_token_hash TEXT;
-- When the applicant last changed their own response.
ALTER TABLE responses ADD COLUMN edited_at TEXT;
-- When the applicant ticked the privacy notice.
ALTER TABLE responses ADD COLUMN consent_at TEXT;
-- Set once the committee has been emailed about this response (see workers/forms-cron).
ALTER TABLE responses ADD COLUMN notified_at TEXT;
CREATE INDEX responses_unnotified ON responses (notified_at) WHERE notified_at IS NULL;

-- Responses an applicant withdrew, kept as a count only (no personal data), so totals add up.
CREATE TABLE withdrawals (
  form_id  TEXT NOT NULL,
  at       TEXT NOT NULL
);
