// End-to-end tests for the forms API. Run against `npm run dev:api` (local D1/R2, DEV_ADMIN_EMAIL set):
//
//   node scripts/test-forms-api.mjs [base-url]
//
// Creates its own form, exercises submitting, retries, duplicates, file checks, applicant edits and
// withdrawals, the admin endpoints and backups, then deletes everything it made.

const BASE = (process.argv[2] ?? "http://127.0.0.1:8788").replace(/\/$/, "");
const ADMIN = { "x-admin-request": "1", "content-type": "application/json" };
let failures = 0;
let passes = 0;

function check(name, condition, detail = "") {
  if (condition) passes++;
  else failures++;
  console.log(`${condition ? "  ok  " : "  FAIL"} ${name}${!condition && detail ? `\n        ${detail}` : ""}`);
}

async function call(method, path, { body, headers = {}, form } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: form ? headers : { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");
const exe = Buffer.from("MZ this is not a photo");

function submission({ id, answers, consent = true, files = {} }) {
  const form = new FormData();
  form.append("id", id);
  form.append("version", "1");
  form.append("answers", JSON.stringify(answers));
  if (consent) form.append("consent", "yes");
  for (const [field, [bytes, name, type]] of Object.entries(files)) form.append(`file:${field}`, new Blob([bytes], { type }), name);
  return form;
}

const answers = {
  full_name: "Test Applicant",
  iit_email: `test.${Date.now()}@iit.ac.lk`,
  student_number: "2024999",
  whatsapp: "077 123 4567",
  level: "Level 05",
  degree: "BSc (Hons) Computer Science",
  dob: "2005-03-04",
  teams: ["Development Team"],
};
const goodFiles = { photo: [png, "me.png", "image/png"], proficiency: [pdf, "cv.pdf", "application/pdf"] };

console.log(`Testing ${BASE}`);
const slug = `test-${Date.now()}`;

// --- Setup -----------------------------------------------------------------------------------
const created = await call("POST", "/api/admin/forms", { headers: ADMIN, body: { slug, from: "volunteer" } });
check("admin can create a form from the template", created.status === 201, JSON.stringify(created.data));
const formId = created.data.id;
const loaded = await call("GET", `/api/admin/forms/${formId}`, { headers: ADMIN });
const settings = loaded.data.form?.definition.settings ?? {};
check("template has a privacy notice, edits on, listed", !!settings.privacyNotice && settings.allowEdits === true && settings.listed === true);

check("draft form is not public", (await call("GET", `/api/forms/${slug}`)).data.accepting === false);
await call("PATCH", `/api/admin/forms/${formId}`, { headers: ADMIN, body: { isOpen: true } });
const list = await call("GET", "/api/forms");
check("open form is listed", list.data.forms?.some((f) => f.slug === slug));

// --- Submitting ------------------------------------------------------------------------------
const id = crypto.randomUUID();
let r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id, answers, consent: false, files: goodFiles }) });
check("submitting without consent is refused", r.status === 422 && r.data.errors?._consent, JSON.stringify(r.data));

r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id, answers, files: goodFiles }), headers: { origin: "https://evil.example" } });
check("submission from another website is refused", r.status === 403, JSON.stringify(r.data));

r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id, answers, files: { ...goodFiles, photo: [exe, "me.jpg", "image/jpeg"] } }) });
check("a program renamed to .jpg is refused", r.status === 422 && r.data.errors?.photo, JSON.stringify(r.data));

r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id, answers: { ...answers, iit_email: "x@gmail.com" }, files: goodFiles }) });
check("non-IIT email is refused", r.status === 422 && r.data.errors?.iit_email);

const usageBefore = (await call("GET", "/api/admin/usage", { headers: ADMIN })).data;
r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id, answers, files: goodFiles }) });
const usageAfter = (await call("GET", "/api/admin/usage", { headers: ADMIN })).data;
check(
  "uploads are counted against the free-tier budget",
  usageAfter.storedBytes - usageBefore.storedBytes === png.length + pdf.length && usageAfter.uploadsThisMonth - usageBefore.uploadsThisMonth === 2,
  JSON.stringify({ usageBefore, usageAfter }),
);
check("valid submission is accepted with an edit token", r.status === 200 && r.data.ok && typeof r.data.editToken === "string", JSON.stringify(r.data));
let token = r.data.editToken;

r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id, answers, files: goodFiles }) });
check("a retry of the same submission is stored once and gets a fresh link", r.status === 200 && r.data.retried && r.data.editToken);
const oldToken = token;
token = r.data.editToken;

r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id: crypto.randomUUID(), answers, files: goodFiles }) });
check("a second application with the same email is refused", r.status === 409);

let responses = await call("GET", `/api/admin/forms/${formId}/responses`, { headers: ADMIN });
check("exactly one response stored", responses.data.responses?.length === 1);
const stored = responses.data.responses[0];
check("new response starts as not contacted, with consent recorded", stored.contactStatus === "not_contacted" && !!stored.consentAt);
const firstPhotoKey = stored.files.photo?.key;
check("uploaded photo is readable by admins", (await fetch(`${BASE}/api/admin/files/${firstPhotoKey}`)).status === 200);

// --- Applicant edits -------------------------------------------------------------------------
check("wrong edit token is refused", (await call("GET", `/api/forms/${slug}/responses/${id}`, { headers: { "x-edit-token": "x".repeat(32) } })).status === 404);
check("old edit token stops working after a new one is issued", (await call("GET", `/api/forms/${slug}/responses/${id}`, { headers: { "x-edit-token": oldToken } })).status === 404);
r = await call("GET", `/api/forms/${slug}/responses/${id}`, { headers: { "x-edit-token": token } });
check("applicant can read their own answers", r.status === 200 && r.data.answers?.full_name === "Test Applicant" && r.data.canEdit === true);
check("applicant view never exposes storage keys", !JSON.stringify(r.data).includes("forms/"));

const edit = submission({ id, answers: { ...answers, full_name: "Edited Name" }, files: { photo: [png, "new.png", "image/png"] } });
r = await call("PUT", `/api/forms/${slug}/responses/${id}`, { form: edit, headers: { "x-edit-token": token } });
check("applicant can change answers and replace the photo", r.status === 200 && r.data.ok, JSON.stringify(r.data));
responses = await call("GET", `/api/admin/forms/${formId}/responses`, { headers: ADMIN });
const afterEdit = responses.data.responses[0];
check("edit is saved and marked", afterEdit.answers.full_name === "Edited Name" && !!afterEdit.editedAt);
check("the CV they didn't re-upload is kept", afterEdit.files.proficiency?.key === stored.files.proficiency.key);
check("the replaced photo is deleted", (await fetch(`${BASE}/api/admin/files/${firstPhotoKey}`)).status === 404);

const hide = submission({ id, answers: { ...answers, teams: ["Industry Outreach Team"] } });
r = await call("PUT", `/api/forms/${slug}/responses/${id}`, { form: hide, headers: { "x-edit-token": token } });
responses = await call("GET", `/api/admin/forms/${formId}/responses`, { headers: ADMIN });
check("a file for a question that's now hidden is removed", r.status === 200 && !responses.data.responses[0].files.proficiency);

// --- Admin -----------------------------------------------------------------------------------
r = await call("PATCH", `/api/admin/responses/${id}`, { headers: ADMIN, body: { contactStatus: "contacted" } });
check("admin can set the outreach stage", r.data.response?.contactStatus === "contacted");
r = await call("PATCH", `/api/admin/responses/${id}`, { headers: ADMIN, body: { contactStatus: "bogus" } });
check("unknown outreach stage is refused", r.status === 400);
r = await call("POST", `/api/admin/forms/${formId}/bulk`, { headers: ADMIN, body: { ids: [id], status: "shortlisted", contactStatus: "done" } });
check("bulk update works", r.data.changed === 1);
r = await call("POST", "/api/admin/forms", { headers: { "content-type": "application/json" }, body: { slug: "x", from: "blank" } });
check("admin writes without the panel's header are refused", r.status === 403);

const csv = await fetch(`${BASE}/api/admin/forms/${formId}/export`).then((res) => res.text());
check("CSV export includes the outreach column", csv.includes("Contact") && csv.includes("done"));
const backup = await call("GET", "/api/admin/backup", { headers: ADMIN });
check("backup has every table", ["forms", "form_versions", "responses", "withdrawals", "audit_log"].every((t) => Array.isArray(backup.data.tables?.[t])));
check("backup never contains edit-token hashes", !JSON.stringify(backup.data).includes("edit_token_hash"));

// --- Closed form, withdrawal -----------------------------------------------------------------
await call("PATCH", `/api/admin/forms/${formId}`, { headers: ADMIN, body: { isOpen: false } });
r = await call("PUT", `/api/forms/${slug}/responses/${id}`, { form: submission({ id, answers }), headers: { "x-edit-token": token } });
check("changes are refused once the form is closed", r.status === 403);
r = await call("POST", `/api/forms/${slug}/submit`, { form: submission({ id: crypto.randomUUID(), answers: { ...answers, iit_email: "late@iit.ac.lk" }, files: goodFiles }) });
check("new submissions are refused once the form is closed", r.status === 403);
const keyBeforeWithdraw = (await call("GET", `/api/admin/forms/${formId}/responses`, { headers: ADMIN })).data.responses[0].files.photo.key;
r = await call("DELETE", `/api/forms/${slug}/responses/${id}`, { headers: { "x-edit-token": token } });
check("applicant can still withdraw after closing", r.status === 200);
responses = await call("GET", `/api/admin/forms/${formId}/responses`, { headers: ADMIN });
check("withdrawn response is gone and counted", responses.data.responses.length === 0 && responses.data.withdrawn === 1);
check("withdrawing frees the storage again", (await call("GET", "/api/admin/usage", { headers: ADMIN })).data.storedBytes === usageBefore.storedBytes);
check("withdrawn response's files are deleted", (await fetch(`${BASE}/api/admin/files/${keyBeforeWithdraw}`)).status === 404);

// --- Cleanup ---------------------------------------------------------------------------------
r = await call("DELETE", `/api/admin/forms/${formId}`, { headers: ADMIN, body: { confirmSlug: slug } });
check("test form deleted", r.status === 200);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
