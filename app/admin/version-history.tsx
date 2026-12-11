"use client";

import { useEffect, useState } from "react";
import { FormRenderer } from "@/app/_components/forms/form-renderer";
import {
  FIELD_TYPE_LABELS,
  type FormDefinition,
  type FormField,
  type FormSettings,
} from "@/shared/forms";
import { api } from "./_lib/api";
import { Button, Modal, Spinner } from "./_components/ui";

type Version = {
  version: number;
  createdAt: string;
  createdBy: string;
  definition: FormDefinition;
};

const SETTING_LABELS: Partial<Record<keyof FormSettings, string>> = {
  title: "Title",
  intro: "Description",
  successMessage: "Message after submitting",
  closedMessage: "Message when closed",
  opensAt: "Opening time",
  closesAt: "Deadline",
  uniqueFieldId: "One response per",
  privacyNotice: "Privacy notice",
  listed: "Listed on the volunteer page",
  allowEdits: "Applicants can edit",
  sendConfirmation: "Confirmation email",
  confirmationFieldId: "Confirmation email recipient",
  notifyEmails: "Alert emails",
  bannerUrl: "Banner image",
  accentColor: "Accent colour",
  fontStyle: "Font",
};

const short = (text: string) =>
  (text.length > 60 ? `${text.slice(0, 57)}…` : text) || "(untitled)";

/** A plain-English list of what changed between two versions of a form. */
export function describeChanges(
  before: FormDefinition | undefined,
  after: FormDefinition,
): string[] {
  if (!before) return ["Form created"];
  const changes: string[] = [];
  for (const [key, label] of Object.entries(SETTING_LABELS) as [
    keyof FormSettings,
    string,
  ][]) {
    if (
      JSON.stringify(before.settings[key]) !==
      JSON.stringify(after.settings[key])
    )
      changes.push(`${label} changed`);
  }
  const oldSections = new Map(before.sections.map((s) => [s.id, s]));
  const newSections = new Map(after.sections.map((s) => [s.id, s]));
  for (const s of after.sections) {
    const old = oldSections.get(s.id);
    if (!old) changes.push(`Section added: ${short(s.title)}`);
    else if (
      old.title !== s.title ||
      (old.description ?? "") !== (s.description ?? "") ||
      JSON.stringify(old.showIf ?? null) !== JSON.stringify(s.showIf ?? null)
    )
      changes.push(`Section edited: ${short(s.title)}`);
  }
  for (const s of before.sections)
    if (!newSections.has(s.id))
      changes.push(`Section removed: ${short(s.title)}`);

  const oldFields = new Map(storedFields(before).map((f) => [f.id, f]));
  const newFields = storedFields(after);
  const newIds = new Set(newFields.map((f) => f.id));
  for (const f of newFields) {
    const old = oldFields.get(f.id);
    if (!old) changes.push(`Question added: ${short(f.label)}`);
    else if (JSON.stringify(old) !== JSON.stringify(f))
      changes.push(`Question edited: ${short(f.label)}${fieldDetail(old, f)}`);
  }
  for (const f of oldFields.values())
    if (!newIds.has(f.id)) changes.push(`Question removed: ${short(f.label)}`);

  const order = (d: FormDefinition) =>
    storedFields(d)
      .map((f) => f.id)
      .filter((id) => oldFields.has(id) && newIds.has(id))
      .join();
  if (order(before) !== order(after)) changes.push("Questions reordered");
  return changes.length ? changes : ["No visible changes"];
}

/** The questions as saved (without the section conditions allFields() adds). */
const storedFields = (d: FormDefinition) => d.sections.flatMap((s) => s.fields);

function fieldDetail(a: FormField, b: FormField) {
  const parts: string[] = [];
  if (a.label !== b.label) parts.push("wording");
  if (a.type !== b.type)
    parts.push(`now ${FIELD_TYPE_LABELS[b.type].toLowerCase()}`);
  if (a.required !== b.required)
    parts.push(b.required ? "now required" : "now optional");
  if (JSON.stringify(a.options ?? []) !== JSON.stringify(b.options ?? []))
    parts.push("options");
  if (JSON.stringify(a.showIf ?? null) !== JSON.stringify(b.showIf ?? null))
    parts.push("when it shows");
  return parts.length ? ` (${parts.join(", ")})` : "";
}

export function VersionHistory({
  open,
  onClose,
  formId,
  onRestore,
}: {
  open: boolean;
  onClose: () => void;
  formId: string;
  onRestore: (version: Version) => void;
}) {
  const [data, setData] = useState<{
    current: number;
    versions: Version[];
  } | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);

  // Mounted only while open, so each opening loads fresh.
  useEffect(() => {
    api<{ current: number; versions: Version[] }>(
      `/forms/${formId}/versions`,
    ).then(
      (d) => {
        setData(d);
        setSelected(d.versions[1]?.version ?? d.versions[0]?.version ?? null);
      },
      (e: Error) => setError(e.message),
    );
  }, [formId]);

  const versions = data?.versions ?? [];
  const index = versions.findIndex((v) => v.version === selected);
  const chosen = versions[index];
  // The list is newest first, so the version before this one is the next item.
  const previous = versions[index + 1];

  return (
    <Modal open={open} onClose={onClose} title="Version history" wide>
      {error && <p className="m-0 text-[14px] text-red-700">{error}</p>}
      {!data && !error && (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}
      {data && (
        <div className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
          <ol className="m-0 grid max-h-[60vh] list-none content-start gap-1 overflow-y-auto p-0 max-md:max-h-48">
            {versions.map((v) => (
              <li key={v.version}>
                <button
                  type="button"
                  onClick={() => setSelected(v.version)}
                  aria-current={v.version === selected}
                  className={`w-full cursor-pointer rounded-lg px-3 py-2 text-left text-[13px] leading-snug transition-colors ${
                    v.version === selected
                      ? "bg-ink text-white"
                      : "hover:bg-black/[0.04]"
                  }`}
                >
                  <span className="font-semibold">v{v.version}</span>
                  {v.version === data.current && (
                    <span
                      className={`ml-1.5 text-[11px] ${v.version === selected ? "text-white/70" : "text-green-700"}`}
                    >
                      current
                    </span>
                  )}
                  <span
                    className={`block ${v.version === selected ? "text-white/70" : "text-ink/50"}`}
                  >
                    {new Date(v.createdAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                  <span
                    className={`block truncate ${v.version === selected ? "text-white/70" : "text-ink/50"}`}
                  >
                    {v.createdBy || "unknown"}
                  </span>
                </button>
              </li>
            ))}
            {versions.length >= 100 && (
              <li className="px-3 py-2 text-[12px] text-ink/45">
                Showing the latest 100 versions.
              </li>
            )}
          </ol>

          {chosen && (
            <div className="grid min-w-0 content-start gap-4">
              <div className="rounded-xl bg-black/[0.03] p-4">
                <p className="m-0 mb-2 text-[13px] font-semibold">
                  What changed in v{chosen.version}
                  {previous ? ` (compared with v${previous.version})` : ""}
                </p>
                <ul className="m-0 grid gap-1 pl-5 text-[13px] leading-snug text-ink/75">
                  {describeChanges(previous?.definition, chosen.definition).map(
                    (c, i) => (
                      <li key={i}>{c}</li>
                    ),
                  )}
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {chosen.version === data.current ? (
                  <p className="m-0 text-[13px] text-ink/55">
                    This is the version that&apos;s live now.
                  </p>
                ) : (
                  <>
                    <Button variant="primary" onClick={() => onRestore(chosen)}>
                      Restore v{chosen.version}
                    </Button>
                    <p className="m-0 text-[12px] leading-snug text-ink/50">
                      Loads it into the editor. Nothing changes until you click
                      Save, which keeps every version.
                    </p>
                  </>
                )}
              </div>
              <div className="max-h-[46vh] overflow-y-auto rounded-xl p-4 ring-1 ring-black/[0.08]">
                <p className="m-0 mb-3 text-[12px] font-medium tracking-wide text-ink/45 uppercase">
                  Preview of v{chosen.version}
                </p>
                <h3 className="m-0 mb-4 text-xl font-semibold">
                  {chosen.definition.settings.title}
                </h3>
                <div
                  className="pointer-events-none select-none"
                  aria-hidden
                  inert
                >
                  <FormRenderer
                    definition={chosen.definition}
                    answers={{}}
                    files={{}}
                    errors={{}}
                    onAnswer={() => {}}
                    onFile={() => {}}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
