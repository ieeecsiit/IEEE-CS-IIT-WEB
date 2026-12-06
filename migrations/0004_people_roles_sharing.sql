-- People who can use the admin panel. Nobody gets in without a row here (deny by default).
CREATE TABLE users (
  email           TEXT PRIMARY KEY,            -- lowercase, @iit.ac.lk
  name            TEXT NOT NULL DEFAULT '',
  is_super_admin  INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'active', -- active | revoked
  teams           TEXT NOT NULL DEFAULT '[]',  -- JSON array of team ids
  invited_by      TEXT NOT NULL DEFAULT '',
  invited_at      TEXT NOT NULL,
  first_seen_at   TEXT,
  last_seen_at    TEXT,
  updated_at      TEXT
);

-- Committee teams shown on profiles. Editable by super admins.
CREATE TABLE teams (
  id    TEXT PRIMARY KEY,   -- short code, e.g. PV
  name  TEXT NOT NULL,
  sort  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO teams (id, name, sort) VALUES
  ('PV',  'Public Visibility', 1),
  ('DH',  'Delegate Handling', 2),
  ('IO',  'Industry Outreach', 3),
  ('LH',  'Logistics Handling', 4),
  ('DEV', 'Development', 5),
  ('SEC', 'Secretarial', 6);

-- Roles for sharing a form. Permissions are a JSON array (see shared/permissions.ts). Editable.
CREATE TABLE roles (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  permissions  TEXT NOT NULL DEFAULT '[]',
  sort         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT
);
INSERT INTO roles (id, name, description, permissions, sort, created_at) VALUES
  ('viewer',   'Viewer',   'Sees who applied and their answers, without phone numbers, emails, birthdays or uploaded files.',
   '["responses.view"]', 1, datetime('now')),
  ('reviewer', 'Reviewer', 'Sees everything, including contact details and files, sets status, outreach and notes, and exports.',
   '["responses.view","responses.personal","responses.update","responses.export"]', 2, datetime('now')),
  ('editor',   'Editor',   'Everything a reviewer can do, plus editing the form, opening and closing it, and sharing it.',
   '["responses.view","responses.personal","responses.update","responses.export","form.edit","form.publish","form.share"]', 3, datetime('now'));

-- Who a form is shared with, and as what.
CREATE TABLE form_access (
  form_id     TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  role_id     TEXT NOT NULL REFERENCES roles(id),
  granted_by  TEXT NOT NULL,
  granted_at  TEXT NOT NULL,
  PRIMARY KEY (form_id, email)
);
CREATE INDEX form_access_by_email ON form_access (email);

-- Emails waiting to be sent by the ieeecs@iit.ac.lk Apps Script (see docs/apps-script/outbox.gs).
CREATE TABLE outbox (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email    TEXT NOT NULL,
  subject     TEXT NOT NULL,
  html        TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  sent_at     TEXT,
  attempts    INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT
);
CREATE INDEX outbox_pending ON outbox (sent_at, id) WHERE sent_at IS NULL;

-- The committee members who set the site up are the first super admins.
INSERT INTO users (email, is_super_admin, invited_by, invited_at) VALUES
  ('ieeecs@iit.ac.lk', 1, 'setup', datetime('now')),
  ('harishan.20260804@iit.ac.lk', 1, 'setup', datetime('now')),
  ('dhatshikha.20250211@iit.ac.lk', 1, 'setup', datetime('now')),
  ('sammani.20260773@iit.ac.lk', 1, 'setup', datetime('now')),
  ('akindu.20240528@iit.ac.lk', 1, 'setup', datetime('now')),
  ('kulith.20240160@iit.ac.lk', 1, 'setup', datetime('now')),
  ('sanith.20240521@iit.ac.lk', 1, 'setup', datetime('now')),
  ('rashmi.20240822@iit.ac.lk', 1, 'setup', datetime('now')),
  ('thehasa.20251367@iit.ac.lk', 1, 'setup', datetime('now')),
  ('adeepa.20240520@iit.ac.lk', 1, 'setup', datetime('now')),
  ('nethnu.20240553@iit.ac.lk', 1, 'setup', datetime('now')),
  ('manisha.20240567@iit.ac.lk', 1, 'setup', datetime('now')),
  ('dulansa.20240564@iit.ac.lk', 1, 'setup', datetime('now')),
  ('gayathmi.20240559@iit.ac.lk', 1, 'setup', datetime('now'));
