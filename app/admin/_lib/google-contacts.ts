import { CONTACT_STAGE_LABELS, identityFields, type FormField } from "@/shared/forms";
import { STATUS_LABELS, type AdminResponse } from "./api";

/**
 * Builds a CSV that Google Contacts imports directly (contacts.google.com → Import). Each person
 * gets the form's title as a label, plus one label per team they picked, so the committee can
 * message a whole team from their phone.
 */

const HEADERS = [
  "First Name",
  "Last Name",
  "Labels",
  "E-mail 1 - Label",
  "E-mail 1 - Value",
  "Phone 1 - Label",
  "Phone 1 - Value",
  "Notes",
];

function cell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^[+-]?[\d\s().-]+$/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Sri Lankan numbers in international form, so they work in WhatsApp: 077 123 4567 → +94 77 123 4567. */
export function internationalPhone(raw: string) {
  const digits = raw.replace(/[^\d+]/g, "");
  if (/^0\d{9}$/.test(digits)) return `+94${digits.slice(1)}`;
  if (/^94\d{9}$/.test(digits)) return `+${digits}`;
  return digits || raw;
}

const answerText = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(", ") : (value ?? ""));
const label = (text: string) => text.replace(/:::/g, ":").replace(/[,"]/g, " ").trim();

export function googleContactsCsv(formTitle: string, columns: FormField[], responses: AdminResponse[], groupBy?: FormField) {
  const { name, email, phone } = identityFields(columns);
  const shown = new Set([name?.id, email?.id, phone?.id]);
  const extra = columns.filter((c) => !shown.has(c.id) && c.type !== "file" && c.type !== "long_text");

  const rows = responses.map((r) => {
    const fullName = answerText(name ? r.answers[name.id] : "").trim() || answerText(email ? r.answers[email.id] : "");
    const [first, ...rest] = fullName.split(/\s+/);
    const groups = groupBy ? [r.answers[groupBy.id]].flat().filter((v): v is string => typeof v === "string" && v !== "") : [];
    const labels = [label(formTitle), ...groups.map((g) => label(`${formTitle} - ${g.replace(/\s*\(.*\)\s*/, "")}`)), "* myContacts"];
    const notes = [
      ...extra.map((c) => [c.label.replace(/\s*\(removed\)$/, ""), answerText(r.answers[c.id])] as const).filter(([, v]) => v),
      ["Status", STATUS_LABELS[r.status]],
      ["Contact", CONTACT_STAGE_LABELS[r.contactStatus]],
      ["Applied", new Date(r.createdAt).toLocaleDateString()],
      ...(r.notes ? ([["Committee notes", r.notes]] as const) : []),
    ]
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");
    return [
      first ?? "",
      rest.join(" "),
      labels.join(" ::: "),
      email ? "Work" : "",
      email ? answerText(r.answers[email.id]) : "",
      phone ? "Mobile" : "",
      phone ? internationalPhone(answerText(r.answers[phone.id])) : "",
      notes,
    ];
  });

  return "﻿" + [HEADERS, ...rows].map((row) => row.map((v) => cell(String(v))).join(",")).join("\r\n");
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
