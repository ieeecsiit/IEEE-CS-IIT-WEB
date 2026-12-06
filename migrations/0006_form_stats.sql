-- Daily counts per form and where people came from (wa, ig, li, fb, qr, email, google, web, direct).
-- Counted by the form page itself, so link-preview bots that only read the short link don't count.
CREATE TABLE form_stats (
  form_id  TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  day      TEXT NOT NULL,             -- YYYY-MM-DD, Sri Lanka time
  source   TEXT NOT NULL,
  visits   INTEGER NOT NULL DEFAULT 0, -- opened the form
  starts   INTEGER NOT NULL DEFAULT 0, -- answered the first question
  submits  INTEGER NOT NULL DEFAULT 0, -- sent it
  PRIMARY KEY (form_id, day, source)
);
