# IEEE Computer Society SBC of IIT — Website

Built with Next.js (App Router), React, TypeScript and Tailwind CSS, exported as a static site
and hosted on Cloudflare Pages. The volunteer forms and their admin panel run on Pages Functions
with D1 and R2 (see [Volunteer forms and admin panel](#volunteer-forms-and-admin-panel)).

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static site in out/
```

## Structure

- `app/` — routes (`/`, `/about`, `/events`, `/events/[slug]`, `/blog`, `/blog/[slug]`, `/contact`, `/volunteer`, `/admin`)
- `functions/` — Cloudflare Pages Functions: the forms API under `/api`
- `shared/forms.ts` — form definitions and validation, used by both the pages and the API
- `migrations/` — D1 database schema
- `app/_components/` — shared UI
- `app/_data/` — team members (edit `team.ts` to update the committee), plus the CMS loaders
- Events and blog posts come from the IEEE Student Branch site's Payload CMS (see below)
- `public/images/` — WebP images (each under 1 MB)

## Motion and the intro

All animation is driven by [anime.js](https://animejs.com) (v4).

- `app/_components/intro.tsx` is the opening animation: the CS disc zooms in and out, then flies onto the
  hero's disc (`#hero-disc`). It plays on the home page once per browser session. Open `/?intro` to replay
  it. Timings are at the bottom of that file; the gate logic is `introGateScript` in `app/_lib/motion.ts`.
  It also plays when someone opens a form from its short link (`/f/<link-name>` adds `?intro`), then lands
  on the navbar's disc.
- `app/_components/hero.tsx` is the landing hero. `reveal.tsx` (scroll reveals), `counter.tsx` (stats) and
  `navbar.tsx` (sliding highlight, mobile menu) use the same library.
- Everything respects `prefers-reduced-motion`, and the page works with JavaScript off.
- `public/images/ieee-cs-mark.webp` is a high-resolution, smooth version of the disc, used as a CSS mask
  (`.logo-mark`) so it can be any colour. Swap in a vector logo here if you have one.

## Merch store

`/merch` is a "coming soon" page (`app/merch/`). Edit the `shelf` list in `merch-preview.tsx` for the
placeholder products. When the store is ready, replace the page and drop the "soon" flags in
`navbar.tsx` and `footer.tsx`.

## Adding images

Drop images anywhere under `public/images/` (any format), then run:

```bash
npm run images
```

This converts them to WebP (max 1920px, under 1 MB) and refreshes `app/_data/image-sizes.json`,
which `<SiteImage>` uses for image dimensions.

Each build also makes smaller copies of these images (`scripts/image-variants.mjs`, into
`public/_img/<width>/`, not committed), and `image-loader.ts` points `next/image` at the right one,
so a 70px icon doesn't download a 1920px file.

## Events

Events are managed in the IEEE Student Branch site's CMS (`/admin` on that site), not in this repo.
This site reads its public API (`CMS_URL`, default `https://ieee.iit.ac.lk`) and shows events where:

- **Society** is only `CS` (joint events with other societies are excluded)
- **Show on Projects & Events page** is ticked

Blog posts are managed in the same CMS, under **Blogs**; only published posts appear.

The site is static, so CMS content is fetched when it's built. To pick up changes automatically, the
CMS triggers a rebuild through a Cloudflare Pages deploy hook after each CS event or blog post is saved
or deleted; the change is live in a minute or two. If the CMS is unreachable during a build, the build
fails and Pages keeps serving the previous deployment.

## Deploying (Cloudflare Pages)

Pages project settings (**Settings > Builds**):

- **Framework preset:** Next.js (Static HTML Export)
- **Build command:** `npm run build`
- **Build output directory:** `out`
- **Node version:** from `.node-version` (22)
- **Environment variables:** `NEXT_PUBLIC_SITE_URL`, and optionally `CMS_URL`, `NEXT_PUBLIC_GA_ID`,
  `GOOGLE_SITE_VERIFICATION` (see `.env.example`)

Redirects for the old `.html` URLs are in `public/_redirects`, and cache and security headers in
`public/_headers`; Pages reads both from the build output.

To rebuild automatically on CMS changes, create a deploy hook (**Settings > Builds > Deploy hooks**,
branch `main`) and set its URL on the CMS server (`/root/srv/ieee-iit-site/.env`) as
`CS_SITE_REVALIDATE_URL`, leaving `CS_SITE_REVALIDATE_SECRET` blank. Each save starts one build, and
the free plan allows 500 builds a month.

## Environment

See `.env.example`. All values are read at build time, so set them as Pages environment variables.

## SEO

Everything crawlers, social cards and AI assistants read comes from `app/_lib/seo.ts`
(site name, description, URL, socials) and `app/_lib/jsonld.ts` (structured data).

- **Metadata:** every page has a title, description, canonical URL, Open Graph and Twitter card.
  Event and blog pages use their cover photo; the rest use `public/og-image.png`.
- **JSON-LD:** Organization and WebSite on every page, plus a breadcrumb and the page's own type:
  `Event` on event pages, `BlogPosting` on posts, `Blog`/`ItemList` on the lists, team members on About.
- **`/sitemap.xml`:** every page, event and post, with their photos as image entries.
- **`/robots.txt`:** everything allowed, AI crawlers allowed by name.
- **`/llms.txt`** and **`/llms-full.txt`:** a plain-text summary for AI assistants; the full
  version includes the text of every event and post.
- **`/manifest.webmanifest`**, favicons (`app/icon.png`, `app/apple-icon.png`) and `public/logo.png`.
- **Analytics:** Google Analytics 4 (`NEXT_PUBLIC_GA_ID`), production builds only.

After deploying, submit `https://<site>/sitemap.xml` in Google Search Console and check a few pages
with the [Rich Results Test](https://search.google.com/test/rich-results).

## Volunteer forms and admin panel

`/volunteer` is the volunteer application form, built into the site. Committee members build and
edit forms, open and close them, and review responses at `/admin`.

- **Forms:** create one from the 2026/27 volunteering template, a blank form, or a copy of an older
  one. Questions can be short/long text, email (optionally limited to `@iit.ac.lk`), phone, number,
  date, single/multiple choice, dropdown (with an "Other" box) and file upload (images, PDF, Word,
  up to 10 MB). A question can be shown only for certain answers to an earlier one (for example the
  proficiency document only for the design, writing, photo, dev and moderator teams). An optional
  deadline closes the form automatically, and "one response per" (e.g. IIT email) blocks duplicates.
- **Live editing is safe:** every save is a new version. Each response keeps the version it was
  answered against, so editing or deleting questions never loses earlier answers. Two people saving
  at once can't overwrite each other: the second gets a "reload" prompt.
- **Responses:** search, filter by status or by any answer, see a breakdown per choice (e.g. how many
  applied to each team), open a response to view photos/documents, mark it New / Shortlisted /
  Accepted / Rejected, add private notes, and export to CSV (opens in Excel and Google Sheets).
- **Activity:** every change in the admin panel is logged with who made it.
- **Reliability:** answers are checked by the same rules in the browser and on the server; uploaded
  files are checked by their contents, not their names. The browser keeps a draft of the answers, and
  a submission that fails on a bad connection is retried with the same id, so it is never saved twice.

When one form is open, `/volunteer` shows it directly; with several, it lists them. Each form also has
its own link, `/volunteer?f=<link-name>`.

More of what the forms do:

- **Privacy notice:** each form can show a notice with a required "I agree" box (the standard text is
  one click away in the editor). The time of consent is stored with the response.
- **Applicants can change or withdraw their response.** After submitting they get a private link
  (`/volunteer?f=…#edit=…`, also remembered on their device). While the form is open they can edit
  answers and replace files; they can always withdraw, which deletes the response and its files.
  Only a hash of the link's secret is stored.
- **Photos are shrunk in the browser** to at most 2400px before upload. iPhones send JPEG instead of
  HEIC because the file picker doesn't list HEIC; HEIC files that still arrive are accepted.
- **Outreach tracking:** besides the selection status, each response has an outreach stage
  (Not contacted / Contacted / Replied / Done). Tick rows to change many at once.
- **Google Contacts export:** exports the shown or ticked people as a CSV for contacts.google.com →
  Import, with the phone in international form, labels for the form and each team, and the other
  answers in Notes.
- **Email alerts:** every 5 minutes, new and changed responses are emailed to the form's "Email new
  responses to" addresses (see the cron worker below).
- **Contact page:** `/contact` uses a form with the link name `contact` (create it from the "Contact
  page form" template). Messages show up in the admin panel like any other responses.

### How it fits together

| Piece | What it is |
| --- | --- |
| `functions/api/forms/…` | Public API: list open forms, load one, submit a response |
| `functions/api/admin/…` | Admin API; every request goes through `_middleware.ts` (sign-in check) |
| D1 database `ieee-cs-forms` (binding `DB`) | Forms, form versions, responses, activity log |
| R2 bucket `ieee-cs-form-uploads` (binding `FILES`) | Uploaded files. Private; only served to admins |
| Cloudflare Access | Google sign-in in front of `/admin` and `/api/admin` |
| `workers/forms-cron` | Scheduled Worker: email alerts every 5 minutes, nightly backup to R2 at 02:00 |
| `scripts/test-forms-api.mjs` | End-to-end tests for the API (`npm run test:api` against `npm run dev:api`) |

### One-time setup (Cloudflare dashboard + terminal)

1. **Database and storage.** Log in with `npx wrangler login`, then:
   ```bash
   npx wrangler d1 create ieee-cs-forms          # copy the database_id into wrangler.toml
   npx wrangler r2 bucket create ieee-cs-form-uploads
   npm run db:migrate:remote                     # creates the tables
   ```
   Pages picks up the `DB` and `FILES` bindings from `wrangler.toml` on the next deploy (check
   **Settings > Bindings** on the Pages project).
2. **Admin sign-in (Cloudflare Access).** In **Zero Trust > Access > Applications**, add a
   *Self-hosted* application:
   - Domains: `csieeeiit.cloud` with paths `admin` and `api/admin`, **and** the same two paths on
     `<project>.pages.dev` (so the preview hostname is covered too).
   - Identity provider: Google (or one-time PIN by email).
   - Policy: *Allow*, include the committee's emails (or the `iit.ac.lk` domain plus a list).
   - Copy the application's **Audience (AUD) tag**, and your team domain
     (`<team>.cloudflareaccess.com`, under **Settings > Custom pages**).
3. **Pages environment variables** (**Settings > Variables and Secrets**, production):
   - `CF_ACCESS_TEAM_DOMAIN` = `<team>.cloudflareaccess.com`
   - `CF_ACCESS_AUD` = the AUD tag
   - Optional: `ADMIN_EMAILS` = comma-separated list, a second allow-list checked by the API
   - Optional: Turnstile bot check: create a widget under **Turnstile**, set
     `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (variable) and `TURNSTILE_SECRET_KEY` (secret)
4. Deploy, open `/admin`, sign in, create the form from the template, review it, and press **Open**.
5. **Email alerts and backups.** Turn on **Email Routing** for `csieeeiit.cloud` (Cloudflare dashboard →
   the domain → Email → Email Routing), then add each alert recipient under **Destination addresses**;
   each person gets a verification email and must click the link. Then deploy the scheduled worker:
   `npm run deploy:cron`. Alerts are sent from `forms@csieeeiit.cloud`.
6. **Spam protection.** The Turnstile site key is in `app/_components/forms/turnstile.tsx`. Add the
   widget's secret as a Pages **secret** named `TURNSTILE_SECRET_KEY` (Settings → Variables and
   Secrets → Add → Secret); until it's set, the API skips the check. A rate-limiting rule on
   `/api/forms/` (Security → WAF → Rate limiting rules) stops floods.

The admin API checks the Access token itself as well. If Access is not set up, or the variables are
missing, the admin API refuses every request instead of being open.

### Running it locally

```bash
cp .dev.vars.example .dev.vars    # signs you in to the admin as DEV_ADMIN_EMAIL on localhost
npm run db:migrate:local          # once, creates a local database in .wrangler/
npm run dev:api                   # Functions + local D1/R2 on http://localhost:8788
npm run dev                       # the site on http://localhost:3000 (proxies /api to 8788)
```

Then open http://localhost:3000/admin. Local data lives in `.wrangler/` and never touches production.
Run `npm run test:api` (with `dev:api` running) to check submitting, editing, withdrawing, file checks,
the admin endpoints and backups; it creates and deletes its own test form.

New database changes go in `migrations/` (numbered SQL files). Apply them to production with
`npm run db:migrate:remote` **before** pushing code that needs them.

### Backups

- **Nightly:** the scheduled worker saves every table as JSON to R2 (`backups/YYYY-MM-DD.json`, 90
  days kept). Download them from **Backups** in the admin panel, which also has **Download backup**
  for a copy right now.
- **Point in time:** D1 keeps 7 days of history on the free plan
  (`npx wrangler d1 time-travel restore ieee-cs-forms --timestamp=<time>`).
- **Per form:** **Export CSV** and **Google Contacts** in the responses view.

Backups hold personal data: keep downloaded copies somewhere private. Uploaded files (photos, CVs)
stay in R2 and aren't inside the JSON backups.

### People, roles and sharing

Deny by default: signing in with Google only gets someone past Cloudflare Access; the site then
checks every admin request against its own list of people (`functions/_lib/auth.ts`). Anyone not on
it, or revoked, sees "You're not allowed here", and the attempt is written to the activity log.

- **Super admins** (the core committee) see and manage everything: every form, People, roles, teams,
  activity and backups. The first 14 were seeded by `migrations/0004_people_roles_sharing.sql`.
- **Everyone else** only sees forms shared with them, with a **role** per form. The built-in roles:
  - *Viewer*: names and answers, without emails, phone numbers, birthdays, student numbers or files
  - *Reviewer*: everything, plus status, outreach, notes and exports
  - *Editor*: a reviewer who can also edit, open/close and share the form

  Super admins can change these or add roles under **People → Roles**. Roles that can export or
  share always include contact details, so they can't leak sideways. Nobody can hand out a role with
  more permissions than they have on that form.
- **Sharing:** the **Share** button on a form invites @iit.ac.lk emails with a role (like Google
  Forms). New people get an email from ieeecs@iit.ac.lk.
- **People:** invite people with committee teams (PV, DH, IO, LH, DEV, SEC; editable under
  **People → Teams**), make or remove super admins, and revoke or restore access, one at a time or
  in bulk. Revoking blocks sign-in immediately but keeps their shares, so restoring brings them back.
  There must always be at least one super admin, and nobody can revoke themself.
- **Profiles:** each person's teams, the forms they can access, what they did, and every change to
  their access. Anyone can open their own profile from the top bar.

Invitation emails and applicant copies are queued in the `outbox` table and sent by a Google Apps
Script running in the chapter's sending account, **ieeecsofiit.forms@gmail.com**
(`docs/apps-script/outbox.gs`; setup steps are at the top of that file). Replies go to
ieeecs@iit.ac.lk. Cloudflare's free plan can only email pre-verified addresses, so this keeps sending
free. A Gmail account can email 100 recipients a day: invitations go first, and anything over the
limit goes out the next day.

**Cloudflare Access policy:** the "Committee admins" policy on the "IEEE CS Forms Admin" Access
application must allow **Emails ending in `@iit.ac.lk`**, so invited people can sign in. Who gets in
is then decided by the site.

Tests: `node scripts/test-permissions.mjs` (with `dev:api` running) checks each role and the
outsider case. Locally you can act as someone else by setting `localStorage["dev-user"]` to their
email in the browser; the server only honours that on localhost.

### Short links for forms

Every form has a short link, `csieeeiit.cloud/f/<link-name>` (`functions/f/[slug].ts`). In the admin
panel, the **Link** button on a form copies it, makes a QR code for posters, and gives a ready-made
WhatsApp message. Link previews on WhatsApp, Instagram and LinkedIn show the form's title and the first
paragraph of its intro, and opening the link plays the site's opening animation before the form.

### Version history

Every save of a form is kept. **History** in the form editor lists the saves (who and when), says what
changed in each (questions added, removed or edited, settings changed), and previews any version.
**Restore** loads an old version into the editor as unsaved changes; saving it makes a new version,
so nothing is ever lost. Code changes can be rolled back from Cloudflare Pages → Deployments.

### Scheduled opening

**Opens at** in the form editor: open the form as usual and it starts taking responses at that time.
Until then the link shows a countdown and loads the form by itself when it opens, and link previews
say when it opens. The forms list shows the form as "Opens …".

### Confirmation email to applicants

Turn on **Email applicants a copy of their answers** to send each applicant their answers (and their
private edit link, if editing is on) at the form's first Email question. It goes through the same
Apps Script outbox as invites, from ieeecsofiit.forms@gmail.com. To stop the form being used to
flood someone's inbox, an address gets at most 3 copies a day, and at most 80 are queued a day in
total, which leaves room in Gmail's 100-a-day limit for invitations.

### Form stats

**📊 Stats** on a form's responses page: how many people opened it, started answering and submitted
(last 7, 30 or 90 days), responses per day, and where people came from. The QR code, the WhatsApp
message and the **Copy for** links in the Link dialog are tagged (`/f/<link-name>?s=qr`, `wa`, `ig`,
`li`, `fb`, `email`); other visits are sorted by the referring site. Counting is anonymous (no cookies
or identifiers) and done by the form page, so link-preview bots aren't counted.

### Committee on the About page

The executive and standing committee on `/about` come from the admin panel's **Website** page
(tables `team_groups` and `team_members`, `migrations/0005_site_team.sql`). Add, edit, hide, remove
and drag to reorder people; upload photos (stored in R2 under `site/team/`); add, rename and reorder
sections. The page grids itself for any number of people.

Only **website editors** see the Website page: super admins, plus anyone a super admin marks with
**Make website editor** on their profile. The About page is built with the list as it was at build
time (for search engines) and refreshes from `/api/site/team` in the browser, so edits show within
about 30 seconds without a redeploy. If the API can't be reached at build time, it falls back to
`app/_data/team.ts`.

## Running costs: $0

Everything runs on free plans (checked under **Manage account → Billing → Subscriptions**):

| Service | Plan | Why it can't charge |
| --- | --- | --- |
| Cloudflare Pages (site) | Free | Static files are free and unlimited |
| Pages Functions + `forms-cron` Worker | Workers Free | Past the free limits requests fail; they are never billed |
| D1 database | Workers Free | Same hard limits (500 MB per database) |
| R2 file storage | Pay-as-you-go, free up to 10 GB / 1M writes / 10M reads a month | Capped by the site itself (below) |
| Zero Trust (admin sign-in) | Free | Free for up to 50 users |
| Email Routing, Turnstile, redirect rule, DNS | Free | Free features |
| Google Cloud project (OAuth client) | No billing account linked | Can't be charged |

R2 is the only service with usage billing, and Cloudflare has no spending cap for it, so the site caps
itself in `functions/_lib/budget.ts`: uploads are refused once stored files reach **8 GB** or **100,000
uploads in a month**, well inside the free allowance. The nightly job recounts storage from R2. The
admin panel's **Backups** page shows usage, and the Forms page warns at 75%. If storage fills up, delete
old forms (export them first). Don't raise the limits above the free tier, and don't upgrade to Workers
Paid, unless the committee agrees to pay.

The domain `csieeeiit.cloud` is registered at Hostinger; its yearly renewal is the only cost, and it is
paid there, not through Cloudflare.
