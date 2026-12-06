/**
 * What a role can do on a form it's shared on. Shared by the API (which enforces it on every
 * request) and the admin panel (which only uses it to hide buttons people can't use).
 *
 * Super admins can do everything on every form, plus manage people, roles, teams, backups and
 * the activity log, and create or delete forms.
 */

export const PERMISSIONS = [
  "responses.view",
  "responses.personal",
  "responses.update",
  "responses.export",
  "responses.delete",
  "form.edit",
  "form.publish",
  "form.share",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, { label: string; hint: string }> = {
  "responses.view": { label: "See responses", hint: "Names and answers" },
  "responses.personal": { label: "See contact details & files", hint: "Emails, phone numbers, birthdays and uploads" },
  "responses.update": { label: "Update responses", hint: "Status, outreach stage and notes" },
  "responses.export": { label: "Export", hint: "CSV and Google Contacts" },
  "responses.delete": { label: "Delete responses", hint: "Permanently, with their files" },
  "form.edit": { label: "Edit the form", hint: "Questions, text and settings" },
  "form.publish": { label: "Open and close the form", hint: "" },
  "form.share": { label: "Share the form", hint: "Invite people and change their roles" },
};

export const ALL_PERMISSIONS: Permission[] = [...PERMISSIONS];

export function cleanPermissions(input: unknown): Permission[] {
  if (!Array.isArray(input)) return [];
  const set = new Set(input.filter((p): p is Permission => PERMISSIONS.includes(p as Permission)));
  // Every other permission depends on seeing the responses.
  if (set.size) set.add("responses.view");
  // Exporting or sharing without seeing contact details would leak them sideways.
  if (set.has("responses.export") || set.has("form.share")) set.add("responses.personal");
  return PERMISSIONS.filter((p) => set.has(p));
}

/** Only @iit.ac.lk accounts can be invited. */
export const ALLOWED_DOMAIN = "iit.ac.lk";
export const isAllowedEmail = (email: string) => /^[^\s@]+@iit\.ac\.lk$/i.test(email.trim());

/** Questions whose answers count as personal details (hidden without responses.personal). */
export function isPersonalField(field: { type: string; label: string }) {
  if (["email", "phone", "date", "file"].includes(field.type)) return true;
  return /student\s*(no|number|id)|nic|passport|address|birth/i.test(field.label);
}
