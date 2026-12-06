-- The About page's committee, editable in the admin panel (Website). Photos either stay in the
-- site's own /images/team folder or are uploaded to R2 and served from /api/site/photos/<key>.
CREATE TABLE team_groups (
  id     TEXT PRIMARY KEY,
  title  TEXT NOT NULL,
  sort   INTEGER NOT NULL DEFAULT 0
);
INSERT INTO team_groups (id, title, sort) VALUES
  ('executive', 'Executive Committee', 1),
  ('standing', 'Standing Committee Leads', 2);

CREATE TABLE team_members (
  id          TEXT PRIMARY KEY,
  group_id    TEXT NOT NULL REFERENCES team_groups(id),
  name        TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT '',
  photo       TEXT NOT NULL DEFAULT '',
  linkedin    TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  sort        INTEGER NOT NULL DEFAULT 0,
  visible     INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX team_members_by_group ON team_members (group_id, sort);

INSERT INTO team_members (id, group_id, name, role, photo, linkedin, email, sort, visible, updated_at) VALUES
  ('executive-kithsara-medawewa', 'executive', 'Kithsara Medawewa', 'Chairperson', '/images/team/kithsara.webp', 'https://www.linkedin.com/in/kithsara-medawewa-b1b7a932a/', 'kithsara.20240505@iit.ac.lk', 1, 1, datetime('now')),
  ('executive-vinuka-jayavihan', 'executive', 'Vinuka Jayavihan', 'Vice - Chairperson', '/images/team/vinuka-demo.webp', 'https://www.linkedin.com/in/vinuka-jayavihan/', 'vinuka.20240732@iit.ac.lk', 2, 1, datetime('now')),
  ('executive-saumya-liyanage', 'executive', 'Saumya Liyanage', 'Secretary', '/images/team/saumya1jpeg.webp', 'https://www.linkedin.com/in/saumya-liyanage/', 'saumya.20230094@iit.ac.lk', 3, 1, datetime('now')),
  ('executive-maleesha-bandaranayake', 'executive', 'Maleesha Bandaranayake', 'Treasurer', '/images/team/maleesha-demo.webp', 'https://www.linkedin.com/in/maleesha-bandaranayake/', 'maleesha.20241596@iit.ac.lk', 4, 1, datetime('now')),
  ('executive-adrian-vethanayagam', 'executive', 'Adrian Vethanayagam', 'Webmaster', '/images/team/adrian1.webp', 'https://www.linkedin.com/in/joshua-adrian-/', 'joshua.20240846@iit.ac.lk', 5, 1, datetime('now')),
  ('standing-dulina-samarathunga', 'standing', 'Dulina Samarathunga', 'Program & Logistics Coordinator', '/images/team/dulina1.webp', 'https://www.linkedin.com/in/dulina-samarathunga-006735358/', 'dulina.20231407@iit.ac.lk', 1, 1, datetime('now')),
  ('standing-dulansa-manamperi', 'standing', 'Dulansa Manamperi', 'Volunteer Management Coordinator', '/images/team/dulansa.webp', 'https://www.linkedin.com/in/dulansa-manamperi-425876371/', 'dulansa.20240564@iit.ac.lk', 2, 1, datetime('now')),
  ('standing-janindu-wijesooriya', 'standing', 'Janindu Wijesooriya', 'Public Visibility Coordinator', '/images/team/janindu.webp', 'https://www.linkedin.com/in/janindu-wijesooriya-bb459a1b0/', 'janidu.20233130@iit.ac.lk', 3, 1, datetime('now')),
  ('standing-nikini-madugoda', 'standing', 'Nikini Madugoda', 'Industry Outreach Coordinator', '/images/team/nikini.webp', 'https://www.linkedin.com/in/nikini-madugoda/', 'milsha.20232393@iit.ac.lk', 4, 1, datetime('now')),
  ('standing-umesha-liyanage', 'standing', 'Umesha Liyanage', 'Membership Development Coordinator', '/images/team/umesha.webp', 'https://www.linkedin.com/in/umesha-liyanage/', 'samindi.20240265@iit.ac.lk', 5, 1, datetime('now')),
  ('standing-teneesha-alwis', 'standing', 'Teneesha Alwis', 'Secretarial Coordinator', '/images/team/teneesha.webp', 'https://www.linkedin.com/in/teneesha-alwis/', 'teneesha.20231326@iit.ac.lk', 6, 1, datetime('now')),
  ('standing-yasindu-janapriya', 'standing', 'Yasindu Janapriya', 'Design Coordinator', '/images/team/yasindu.webp', 'https://www.linkedin.com/in/yasindujanapriya/', 'yasindu.20231866@iit.ac.lk', 7, 1, datetime('now'));

-- "Website editor": may edit the About page committee without being a super admin.
ALTER TABLE users ADD COLUMN can_edit_site INTEGER NOT NULL DEFAULT 0;
