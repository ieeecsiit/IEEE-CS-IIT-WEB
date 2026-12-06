// Security tests for people, roles and sharing. Run against `npm run dev:api`:
//
//   node scripts/test-permissions.mjs [base-url]
//
// Acts as different people (via the local-only x-dev-user header) and checks that each one can
// do exactly what their role allows, and nothing else. Cleans up everything it creates.

const BASE = (process.argv[2] ?? "http://127.0.0.1:8788").replace(/\/$/, "");
const OUTBOX_SECRET = "local-dev-outbox-secret-only-for-tests-0123456789";
const stamp = Date.now();
const people = {
  outsider: `outsider.${stamp}@iit.ac.lk`,
  viewer: `viewer.${stamp}@iit.ac.lk`,
  reviewer: `reviewer.${stamp}@iit.ac.lk`,
  editor: `editor.${stamp}@iit.ac.lk`,
  invitee: `invitee.${stamp}@iit.ac.lk`,
};
let passes = 0;
let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail ? `\n        ${detail}` : ""}`);
};

async function as(who, method, path, body, extraHeaders = {}) {
  const headers = { "x-admin-request": "1", ...extraHeaders };
  if (who !== "super") headers["x-dev-user"] = people[who] ?? who;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

console.log(`Testing ${BASE}`);

// --- Setup: two forms, one response with files ---------------------------------------------------
const slugA = `perm-a-${stamp}`;
const slugB = `perm-b-${stamp}`;
const formA = (await as("super", "POST", "/api/admin/forms", { slug: slugA, from: "volunteer" })).data.id;
const formB = (await as("super", "POST", "/api/admin/forms", { slug: slugB, from: "blank" })).data.id;
await as("super", "PATCH", `/api/admin/forms/${formA}`, { isOpen: true });
const sub = new FormData();
const responseId = crypto.randomUUID();
sub.append("id", responseId);
sub.append("version", "1");
sub.append("consent", "yes");
sub.append(
  "answers",
  JSON.stringify({
    full_name: "Perm Test",
    iit_email: `applicant.${stamp}@iit.ac.lk`,
    student_number: "123",
    whatsapp: "0771234567",
    level: "Level 04",
    degree: "BSc (Hons) Computer Science",
    dob: "2005-01-01",
    teams: ["Development Team"],
  }),
);
sub.append("file:photo", new Blob([Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")], { type: "image/png" }), "p.png");
sub.append("file:proficiency", new Blob([Buffer.from("%PDF-1.4\n%%EOF")], { type: "application/pdf" }), "cv.pdf");
const submitted = await fetch(`${BASE}/api/forms/${slugA}/submit`, { method: "POST", body: sub }).then((r) => r.json());
check("setup: response submitted", submitted.ok === true, JSON.stringify(submitted));
const fileKey = (await as("super", "GET", `/api/admin/forms/${formA}/responses`)).data.responses?.[0]?.files?.photo?.key;

// --- Outsiders ---------------------------------------------------------------------------------
let r = await as("outsider", "GET", "/api/admin/me");
check("an IIT account nobody invited is refused, with a 'not allowed' flag", r.status === 403 && r.data.notAllowed === true, JSON.stringify(r.data));
check("...and can't list forms", (await as("outsider", "GET", "/api/admin/forms")).status === 403);
check("...or read responses", (await as("outsider", "GET", `/api/admin/forms/${formA}/responses`)).status === 403);
const audit = (await as("super", "GET", "/api/admin/audit")).data.entries ?? [];
check("the refused attempt is in the activity log", audit.some((e) => e.action === "access.denied" && e.actor === people.outsider));

r = await as("super", "POST", `/api/admin/forms/${formA}/access`, { emails: ["someone@gmail.com"], roleId: "viewer" });
check("non-IIT emails can't be invited", r.status === 400);

// --- Viewer ------------------------------------------------------------------------------------
r = await as("super", "POST", `/api/admin/forms/${formA}/access`, { emails: [people.viewer, people.reviewer, people.editor], roleId: "viewer", teams: ["PV"] });
check("super admin shares form A with three people", r.status === 200 && r.data.shared === 3, JSON.stringify(r.data));
await as("super", "PATCH", `/api/admin/forms/${formA}/access`, { email: people.reviewer, roleId: "reviewer" });
await as("super", "PATCH", `/api/admin/forms/${formA}/access`, { email: people.editor, roleId: "editor" });

r = await as("viewer", "GET", "/api/admin/me");
check("viewer can sign in and isn't a super admin", r.status === 200 && r.data.isSuper === false && r.data.teams.includes("PV"));
r = await as("viewer", "GET", "/api/admin/forms");
check("viewer sees only the form shared with them", r.data.forms?.length === 1 && r.data.forms[0].id === formA && r.data.forms[0].roleName === "Viewer");
check("viewer can't open a form not shared with them (looks like it doesn't exist)", (await as("viewer", "GET", `/api/admin/forms/${formB}`)).status === 404);
r = await as("viewer", "GET", `/api/admin/forms/${formA}/responses`);
const vr = r.data.responses?.[0];
check("viewer sees names and answers", r.status === 200 && vr?.answers.full_name === "Perm Test" && vr?.answers.degree);
check("viewer doesn't see email, phone, birthday or student number", vr?.answers.iit_email === "(hidden)" && vr?.answers.whatsapp === "(hidden)" && vr?.answers.dob === "(hidden)" && vr?.answers.student_number === "(hidden)");
check("viewer doesn't get uploaded files", Object.keys(vr?.files ?? {}).length === 0);
check("viewer can't download a file by its address", (await as("viewer", "GET", `/api/admin/files/${fileKey}`)).status === 403);
check("viewer can't export", (await as("viewer", "GET", `/api/admin/forms/${formA}/export`)).status === 403);
check("viewer can't change a response", (await as("viewer", "PATCH", `/api/admin/responses/${responseId}`, { status: "accepted" })).status === 403);
check("viewer can't bulk-change responses", (await as("viewer", "POST", `/api/admin/forms/${formA}/bulk`, { ids: [responseId], status: "accepted" })).status === 403);
check("viewer can't edit the form", (await as("viewer", "PUT", `/api/admin/forms/${formA}`, { definition: {}, baseVersion: 1 })).status === 403);
check("viewer can't close the form", (await as("viewer", "PATCH", `/api/admin/forms/${formA}`, { isOpen: false })).status === 403);
check("viewer can't see who it's shared with", (await as("viewer", "GET", `/api/admin/forms/${formA}/access`)).status === 403);
check("viewer can't share it", (await as("viewer", "POST", `/api/admin/forms/${formA}/access`, { emails: [people.invitee], roleId: "viewer" })).status === 403);
for (const [path, label] of [
  ["/api/admin/users", "people list"],
  ["/api/admin/audit", "activity log"],
  ["/api/admin/backup", "backups"],
  ["/api/admin/usage", "usage"],
]) {
  check(`viewer can't open the ${label}`, (await as("viewer", "GET", path)).status === 403);
}
check("viewer can't create forms", (await as("viewer", "POST", "/api/admin/forms", { slug: `x-${stamp}`, from: "blank" })).status === 403);
check("viewer can't create roles", (await as("viewer", "POST", "/api/admin/roles", { name: "Hacker", permissions: ["form.edit"] })).status === 403);
check("viewer can't make themself super admin", (await as("viewer", "PATCH", `/api/admin/users/${encodeURIComponent(people.viewer)}`, { superAdmin: true })).status === 403);
check("viewer can change their own name", (await as("viewer", "PATCH", `/api/admin/users/${encodeURIComponent(people.viewer)}`, { name: "Vee" })).data.user?.name === "Vee");
check("viewer can see their own profile", (await as("viewer", "GET", `/api/admin/users/${encodeURIComponent(people.viewer)}`)).status === 200);
check("viewer can't see someone else's profile", (await as("viewer", "GET", `/api/admin/users/${encodeURIComponent(people.reviewer)}`)).status === 403);

// --- Reviewer ----------------------------------------------------------------------------------
r = await as("reviewer", "GET", `/api/admin/forms/${formA}/responses`);
check("reviewer sees contact details", r.data.responses?.[0]?.answers.iit_email?.includes("@iit.ac.lk"));
check("reviewer can open uploaded files", (await as("reviewer", "GET", `/api/admin/files/${fileKey}`)).status === 200);
check("reviewer can set status and outreach", (await as("reviewer", "PATCH", `/api/admin/responses/${responseId}`, { status: "shortlisted", contactStatus: "contacted" })).status === 200);
check("reviewer can export", (await as("reviewer", "GET", `/api/admin/forms/${formA}/export`)).status === 200);
check("reviewer can't delete responses", (await as("reviewer", "DELETE", `/api/admin/responses/${responseId}`)).status === 403);
check("reviewer can't edit the form", (await as("reviewer", "PUT", `/api/admin/forms/${formA}`, { definition: {}, baseVersion: 1 })).status === 403);
check("reviewer can't share", (await as("reviewer", "POST", `/api/admin/forms/${formA}/access`, { emails: [people.invitee], roleId: "viewer" })).status === 403);

// --- Editor ------------------------------------------------------------------------------------
const def = (await as("editor", "GET", `/api/admin/forms/${formA}`)).data.form;
r = await as("editor", "PUT", `/api/admin/forms/${formA}`, { definition: def.definition, slug: def.slug, baseVersion: def.version });
check("editor can save the form", r.status === 200, JSON.stringify(r.data).slice(0, 200));
check("editor can close and reopen the form", (await as("editor", "PATCH", `/api/admin/forms/${formA}`, { isOpen: false })).status === 200 && (await as("editor", "PATCH", `/api/admin/forms/${formA}`, { isOpen: true })).status === 200);
r = await as("editor", "POST", `/api/admin/forms/${formA}/access`, { emails: [people.invitee], roleId: "reviewer", message: "Welcome!" });
check("editor can share with a role they hold", r.status === 200 && r.data.shared === 1);
await as("super", "POST", "/api/admin/roles", { name: `Deleter ${stamp}`, permissions: ["responses.view", "responses.delete"] });
const deleterId = `deleter-${stamp}`;
r = await as("editor", "PATCH", `/api/admin/forms/${formA}/access`, { email: people.invitee, roleId: deleterId });
check("editor can't hand out permissions they don't have (deleting)", r.status === 403);
check("editor can't change their own role", (await as("editor", "PATCH", `/api/admin/forms/${formA}/access`, { email: people.editor, roleId: "viewer" })).status === 400);
check("editor can't delete the form", (await as("editor", "DELETE", `/api/admin/forms/${formA}`, { confirmSlug: slugA })).status === 403);
check("editor can't see form B", (await as("editor", "GET", `/api/admin/forms/${formB}/responses`)).status === 404);

// --- Emails ------------------------------------------------------------------------------------
check("outbox refuses requests without the secret", (await fetch(`${BASE}/api/outbox`)).status === 401);
const outbox = await fetch(`${BASE}/api/outbox`, { headers: { "x-outbox-secret": OUTBOX_SECRET } }).then((res) => res.json());
const invite = outbox.emails?.find((e) => e.to === people.invitee);
check("an invitation email is queued for the new person", !!invite && invite.subject.includes("shared") && invite.html.includes("Reviewer") && invite.html.includes("Welcome!"), JSON.stringify(outbox).slice(0, 200));
const ids = outbox.emails.filter((e) => Object.values(people).includes(e.to)).map((e) => e.id);
await fetch(`${BASE}/api/outbox`, { method: "POST", headers: { "x-outbox-secret": OUTBOX_SECRET, "content-type": "application/json" }, body: JSON.stringify({ sent: ids }) });
const after = await fetch(`${BASE}/api/outbox`, { headers: { "x-outbox-secret": OUTBOX_SECRET } }).then((res) => res.json());
check("sent emails aren't handed out again", !after.emails.some((e) => ids.includes(e.id)));

// --- Teams, revoking, safety rails ----------------------------------------------------------------
r = await as("super", "POST", "/api/admin/teams", { id: `T${String(stamp).slice(-5)}`, name: "Test team" });
const teamId = r.data.id;
await as("super", "POST", "/api/admin/users/bulk", { emails: [people.viewer, people.reviewer], action: "addTeams", teams: [teamId] });
let list = (await as("super", "GET", "/api/admin/users")).data.users ?? [];
check("bulk-add a team to two people", list.filter((u) => u.teams.includes(teamId)).length === 2);
await as("super", "DELETE", `/api/admin/teams/${teamId}`);
list = (await as("super", "GET", "/api/admin/users")).data.users ?? [];
check("deleting a team removes it from profiles", !list.some((u) => u.teams.includes(teamId)) && list.find((u) => u.email === people.viewer)?.teams.includes("PV"));

r = await as("super", "POST", "/api/admin/users/bulk", { emails: [people.viewer, people.reviewer], action: "revoke" });
check("bulk revoke", r.status === 200);
check("revoked people are refused immediately", (await as("viewer", "GET", "/api/admin/forms")).status === 403 && (await as("reviewer", "GET", `/api/admin/forms/${formA}/responses`)).status === 403);
r = await as("editor", "POST", `/api/admin/forms/${formA}/access`, { emails: [people.viewer], roleId: "viewer" });
check("a revoked person can't be re-shared by an editor", r.status === 400);
await as("super", "POST", "/api/admin/users/bulk", { emails: [people.viewer], action: "restore" });
check("restored people get their access back", (await as("viewer", "GET", "/api/admin/forms")).data.forms?.length === 1);
const profile = (await as("super", "GET", `/api/admin/users/${encodeURIComponent(people.viewer)}`)).data;
check("profile shows forms, and the history of changes to their access", profile.access?.length === 1 && profile.changes?.some((c) => c.action === "user.revoke") && profile.changes?.some((c) => c.action === "user.restore"));

check("a super admin can't revoke themself", (await as("nethnu.20240553@iit.ac.lk", "POST", "/api/admin/users/bulk", { emails: ["nethnu.20240553@iit.ac.lk"], action: "revoke" })).status === 400);
r = await as("super", "DELETE", `/api/admin/roles/${deleterId}`, {});
check("custom role deleted", r.status === 200);
check("a role in use can't be deleted without moving people", (await as("super", "DELETE", "/api/admin/roles/viewer", {})).status === 400);

// --- Cleanup -----------------------------------------------------------------------------------
await as("super", "POST", "/api/admin/users/bulk", { emails: Object.values(people), action: "removeAccess" });
await as("super", "DELETE", `/api/admin/forms/${formA}`, { confirmSlug: slugA });
await as("super", "DELETE", `/api/admin/forms/${formB}`, { confirmSlug: slugB });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
