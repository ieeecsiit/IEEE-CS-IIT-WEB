"use client";

import { useCallback, useEffect, useState } from "react";
import { FormRenderer, formTheme } from "@/app/_components/forms/form-renderer";
import { prepareImage } from "@/app/_components/forms/image-prep";
import { RichText } from "@/app/_components/forms/rich-text";
import {
  allFields,
  DEFAULT_HOME_CARD,
  DEFAULT_PRIVACY_NOTICE,
  DEFAULT_TITLE_BUTTON,
  FIELD_TYPE_LABELS,
  FIELD_TYPES,
  FILE_KIND_LABELS,
  FILE_KINDS,
  FONT_STYLE_LABELS,
  FONT_STYLE_STACKS,
  FONT_STYLES,
  HOME_CARD_LIMITS,
  isChoice,
  type HomeCard,
  type TitleButton,
  MAX_FILE_MB,
  newId,
  sanitizeDefinition,
  type Answers,
  type FieldType,
  type FontStyle,
  type FormDefinition,
  type FormField,
  type FormSection,
} from "@/shared/forms";
import { useMe, type Navigate } from "./admin-app";
import { FormStatusBadge, publicFormUrl } from "./forms-list";
import { api, ApiError, apiUpload, timeAgo, type AdminForm } from "./_lib/api";
import {
  adminInput,
  Button,
  Card,
  Label,
  Spinner,
  useUi,
} from "./_components/ui";
import { VersionHistory } from "./version-history";
import { RichTextInput } from "./rich-text-input";

type Draft = { slug: string; definition: FormDefinition };

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

export function FormEditor({
  formId,
  navigate,
}: {
  formId: string;
  navigate: Navigate;
}) {
  const { toast, confirm } = useUi();
  const [form, setForm] = useState<AdminForm | null>(null);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notifyText, setNotifyText] = useState("");
  const [showPreview, setShowPreview] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [history, setHistory] = useState(false);
  const me = useMe();

  const load = useCallback(
    () =>
      api<{ form: AdminForm; permissions: string[] }>(`/forms/${formId}`).then(
        ({ form, permissions }) => {
          setPermissions(permissions);
          const next = { slug: form.slug, definition: form.definition };
          setForm(form);
          setDraft(next);
          setNotifyText(form.definition.settings.notifyEmails.join("\n"));
          setSaved(JSON.stringify(next));
          setSaveError("");
          setLoadError("");
        },
        (e: Error) => setLoadError(e.message),
      ),
    [formId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = draft !== null && JSON.stringify(draft) !== saved;

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const problem = draft
    ? sanitizeDefinition(draft.definition).error
    : undefined;

  const update = (change: (definition: FormDefinition) => void) =>
    setDraft((current) => {
      if (!current) return current;
      const definition = structuredClone(current.definition);
      change(definition);
      return { ...current, definition };
    });

  async function save() {
    if (!draft || !form) return;
    setSaving(true);
    setSaveError("");
    try {
      const { form: updated } = await api<{ form: AdminForm }>(
        `/forms/${form.id}`,
        {
          method: "PUT",
          body: {
            definition: draft.definition,
            slug: draft.slug,
            baseVersion: form.version,
          },
        },
      );
      const next = { slug: updated.slug, definition: updated.definition };
      setForm(updated);
      setDraft(next);
      setNotifyText(updated.definition.settings.notifyEmails.join("\n"));
      setSaved(JSON.stringify(next));
      toast(updated.isOpen ? "Saved. The live form is updated." : "Saved.");
    } catch (e) {
      const error = e as ApiError;
      setSaveError(error.message);
      if (error.data.conflict) {
        const reload = await confirm({
          title: "Someone else changed this form",
          message: `${error.message} Reloading discards your unsaved changes here. Copy anything you need first.`,
          confirmLabel: "Reload their version",
          danger: true,
        });
        if (reload) await load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function leave(to: Parameters<Navigate>[0]) {
    if (
      dirty &&
      !(await confirm({
        title: "Discard unsaved changes?",
        message: "Your edits to this form haven't been saved.",
        confirmLabel: "Discard",
        danger: true,
      }))
    ) {
      return;
    }
    navigate(to);
  }

  async function toggleOpen() {
    if (!form) return;
    const opening = !form.isOpen;
    if (opening && dirty) {
      toast("Save your changes before opening the form.", "error");
      return;
    }
    const ok = await confirm({
      title: opening ? "Open this form?" : "Close this form?",
      message: opening
        ? form.definition.settings.opensAt &&
          new Date(form.definition.settings.opensAt) > new Date()
          ? `It will start taking responses on ${new Date(form.definition.settings.opensAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}, at ${publicFormUrl(form.slug)}. Until then the link shows when it opens.`
          : `It will start taking responses at ${publicFormUrl(form.slug)}.`
        : "It will stop taking responses.",
      confirmLabel: opening ? "Open form" : "Close form",
    });
    if (!ok) return;
    setToggling(true);
    try {
      const { form: updated } = await api<{ form: AdminForm }>(
        `/forms/${form.id}`,
        { method: "PATCH", body: { isOpen: opening } },
      );
      setForm((current) =>
        current
          ? {
              ...current,
              isOpen: updated.isOpen,
              acceptingResponses: updated.acceptingResponses,
            }
          : current,
      );
      toast(opening ? "Form is open" : "Form is closed");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setToggling(false);
    }
  }

  async function deleteForm() {
    if (!form) return;
    const ok = await confirm({
      title: "Delete this form?",
      message: (
        <>
          This permanently deletes{" "}
          <strong>{form.definition.settings.title}</strong>, every response to
          it and every uploaded file. Export the responses first if you need
          them. This can&apos;t be undone.
        </>
      ),
      confirmLabel: "Delete forever",
      danger: true,
      typeToConfirm: form.slug,
    });
    if (!ok) return;
    try {
      await api(`/forms/${form.id}`, {
        method: "DELETE",
        body: { confirmSlug: form.slug },
      });
      setSaved(JSON.stringify(draft)); // nothing left to lose
      toast("Form deleted");
      navigate({});
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  if (loadError) {
    return (
      <Card className="flex items-center justify-between gap-4 p-4 text-sm text-red-700">
        {loadError}
        <Button size="sm" onClick={load}>
          Retry
        </Button>
      </Card>
    );
  }
  if (!form || !draft) {
    return (
      <div className="flex items-center gap-3 py-12 text-ink/55">
        <Spinner /> Loading form…
      </div>
    );
  }

  if (!permissions.includes("form.edit")) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <p className="m-0 text-lg font-semibold">
          You can view this form&apos;s responses, but not edit it
        </p>
        <p className="m-0 mt-2 mb-5 text-sm text-ink/60">
          Ask someone who can share this form to give you the Editor role.
        </p>
        <Button
          variant="primary"
          onClick={() => navigate({ form: formId, tab: "responses" })}
        >
          Go to responses
        </Button>
      </Card>
    );
  }

  const { settings, sections } = draft.definition;
  const fields = allFields(draft.definition);
  // Forms saved (or imported) before home page cards existed have no homeCard yet.
  const homeCard: HomeCard = { ...DEFAULT_HOME_CARD, ...settings.homeCard };
  const titleButton: TitleButton = { ...DEFAULT_TITLE_BUTTON, ...settings.titleButton };
  const setTitleButton = (patch: Partial<TitleButton>) =>
    update((d) => void (d.settings.titleButton = { ...DEFAULT_TITLE_BUTTON, ...d.settings.titleButton, ...patch }));
  const setCard = (patch: Partial<HomeCard>) =>
    update((d) => void (d.settings.homeCard = { ...DEFAULT_HOME_CARD, ...d.settings.homeCard, ...patch }));

  return (
    <>
      {history && (
        <VersionHistory
          open
          onClose={() => setHistory(false)}
          formId={form.id}
          onRestore={(v) => {
            const next = {
              slug: draft.slug,
              definition: structuredClone(v.definition),
            };
            setDraft(next);
            setNotifyText(next.definition.settings.notifyEmails.join("\n"));
            setHistory(false);
            toast(
              `Loaded v${v.version}. Check it, then click Save to make it the live version.`,
            );
          }}
        />
      )}
      {/* Header */}
      <div className="sticky top-14 z-40 -mx-4 mb-6 border-b border-black/[0.06] bg-[#f6f5f3]/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => leave({})}
            className="cursor-pointer text-sm text-ink/55 hover:text-ink"
          >
            ← Forms
          </button>
          <h1 className="m-0 min-w-0 truncate text-lg leading-tight font-semibold">
            {settings.title || "Untitled form"}
          </h1>
          <FormStatusBadge
            isOpen={form.isOpen}
            acceptingResponses={form.acceptingResponses}
            opensAt={form.definition.settings.opensAt}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-ink/50 max-md:hidden">
              {dirty
                ? "Unsaved changes"
                : `v${form.version} saved ${timeAgo(form.updatedAt)}${form.updatedBy ? ` by ${form.updatedBy}` : ""}`}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => leave({ form: form.id, tab: "responses" })}
            >
              Responses
            </Button>
            {permissions.includes("form.edit") && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setHistory(true)}
              >
                History
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setShowPreview((v) => !v)}
              className="max-[1180px]:hidden"
            >
              {showPreview ? "Hide preview" : "Show preview"}
            </Button>
            <Button
              size="sm"
              onClick={toggleOpen}
              disabled={toggling || !permissions.includes("form.publish")}
            >
              {form.isOpen ? "Close form" : "Open form"}
            </Button>
            {dirty && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const restored = JSON.parse(saved) as Draft;
                  setDraft(restored);
                  setNotifyText(
                    restored.definition.settings.notifyEmails.join("\n"),
                  );
                }}
              >
                Discard
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              onClick={save}
              disabled={!dirty || saving || !!problem}
            >
              {saving ? <Spinner /> : "Save"}
            </Button>
          </div>
        </div>
        {(problem || saveError) && dirty && (
          <p className="m-0 mt-2 text-[13px] text-red-700">
            {saveError || problem}
          </p>
        )}
      </div>

      <div
        className={`grid items-start gap-6 ${showPreview ? "min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]" : ""}`}
      >
        <div className="grid gap-5">
          {/* Settings */}
          <Card className="grid gap-4 p-5">
            <h2 className="m-0 text-base font-semibold">Form details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="title">Title</Label>
                <input
                  id="title"
                  className={adminInput}
                  value={settings.title}
                  maxLength={200}
                  onChange={(e) =>
                    update((d) => void (d.settings.title = e.target.value))
                  }
                />
              </div>
              <div>
                <Label
                  htmlFor="slug"
                  hint={
                    form.isOpen
                      ? "Changing it breaks links you've already shared."
                      : undefined
                  }
                >
                  Link name
                </Label>
                <input
                  id="slug"
                  className={`${adminInput} font-mono`}
                  value={draft.slug}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      slug: e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, ""),
                    })
                  }
                />
              </div>
            </div>
            <div>
              <Label
                htmlFor="intro"
                hint='Shown beside the form. Select text to make it bold, italic, underlined, a link, a heading or a list. Leave a blank line between paragraphs.'
              >
                Introduction
              </Label>
              <RichTextInput id="intro" rows={8} value={settings.intro} onChange={(value) => update((d) => void (d.settings.intro = value))} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="success">Message after submitting</Label>
                <RichTextInput id="success" rows={3} value={settings.successMessage} onChange={(value) => update((d) => void (d.settings.successMessage = value))} />
              </div>
              <div>
                <Label htmlFor="closed">Message when closed</Label>
                <RichTextInput id="closed" rows={3} value={settings.closedMessage} onChange={(value) => update((d) => void (d.settings.closedMessage = value))} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label
                  htmlFor="opens"
                  hint="Optional. An open form starts taking responses at this time (your timezone). Before then the link shows when it opens."
                >
                  Opens at
                </Label>
                <input
                  id="opens"
                  type="datetime-local"
                  className={adminInput}
                  value={toLocalInput(settings.opensAt)}
                  onChange={(e) =>
                    update(
                      (d) =>
                        void (d.settings.opensAt = e.target.value
                          ? new Date(e.target.value).toISOString()
                          : null),
                    )
                  }
                />
                {settings.opensAt && !form.isOpen && (
                  <p className="m-0 mt-1.5 text-[12px] leading-snug text-amber-800">
                    Save, then click Open form. It stays closed until this time.
                  </p>
                )}
              </div>
              <div>
                <Label
                  htmlFor="closes"
                  hint="Optional. The form stops taking responses at this time (your timezone)."
                >
                  Deadline
                </Label>
                <input
                  id="closes"
                  type="datetime-local"
                  className={adminInput}
                  value={toLocalInput(settings.closesAt)}
                  onChange={(e) =>
                    update(
                      (d) =>
                        void (d.settings.closesAt = e.target.value
                          ? new Date(e.target.value).toISOString()
                          : null),
                    )
                  }
                />
              </div>
              <div>
                <Label
                  htmlFor="unique"
                  hint="Stops the same person applying twice."
                >
                  One response per
                </Label>
                <select
                  id="unique"
                  className={adminInput}
                  value={settings.uniqueFieldId ?? ""}
                  onChange={(e) =>
                    update(
                      (d) =>
                        void (d.settings.uniqueFieldId =
                          e.target.value || null),
                    )
                  }
                >
                  <option value="">Allow any number of responses</option>
                  {sections.flatMap((s) =>
                    s.fields
                      .filter((f) =>
                        ["short_text", "email", "phone"].includes(f.type),
                      )
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {s.title ? `${s.title}: ${f.label}` : f.label}
                        </option>
                      )),
                  )}
                </select>
              </div>
            </div>

            <div className="grid gap-3 rounded-lg bg-black/[0.025] p-4">
              <Toggle
                checked={settings.listed}
                onChange={(v) => update((d) => void (d.settings.listed = v))}
                label="List with the volunteer calls on the /volunteer page"
                hint="Turn off for anything that isn't a volunteer call, like event registrations and the Contact form. Every form has its own link either way."
              />
              <Toggle
                checked={settings.allowEdits}
                onChange={(v) =>
                  update((d) => void (d.settings.allowEdits = v))
                }
                label="Let people change or withdraw their response"
                hint="They get a private link after submitting. Changes are possible while the form is open; withdrawing always works."
              />
              <Toggle
                checked={settings.sendConfirmation}
                onChange={(v) =>
                  update((d) => void (d.settings.sendConfirmation = v))
                }
                label="Email applicants a copy of their answers"
                hint={
                  fields.some((f) => f.type === "email")
                    ? `Sent from ieeecsofiit.forms@gmail.com with their answers${settings.allowEdits ? " and their private link to change or withdraw the response" : ""}.`
                    : "Add an Email question first: the copy goes to the address given there."
                }
              />
              {settings.sendConfirmation && fields.some((f) => f.type === "email") && (
                <div className="ml-7 grid gap-1">
                  <Label htmlFor="confirm-to" hint="For a team form, pick the team leader's email.">
                    Send the copy to
                  </Label>
                  <select
                    id="confirm-to"
                    className={`${adminInput} max-w-md`}
                    value={settings.confirmationFieldId ?? ""}
                    onChange={(e) => update((d) => void (d.settings.confirmationFieldId = e.target.value || null))}
                  >
                    <option value="">The first email question</option>
                    {sections.flatMap((s) =>
                      s.fields
                        .filter((f) => f.type === "email")
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {s.title ? `${s.title}: ${f.label}` : f.label}
                          </option>
                        )),
                    )}
                  </select>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-end justify-between gap-3">
                <Label
                  htmlFor="privacy"
                  hint="Shown above the submit button with a required &ldquo;I agree&rdquo; box. Leave empty for none."
                >
                  Privacy notice
                </Label>
                {settings.privacyNotice !== DEFAULT_PRIVACY_NOTICE && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      update(
                        (d) =>
                          void (d.settings.privacyNotice =
                            DEFAULT_PRIVACY_NOTICE),
                      )
                    }
                  >
                    Use the standard notice
                  </Button>
                )}
              </div>
              <RichTextInput id="privacy" rows={4} value={settings.privacyNotice} onChange={(value) => update((d) => void (d.settings.privacyNotice = value))} />
            </div>

            <div>
              <Label
                htmlFor="notify"
                hint="One per line. Each address must be verified once in Cloudflare (Email Routing → Destination addresses), or it gets nothing."
              >
                Email new responses to
              </Label>
              <textarea
                id="notify"
                rows={3}
                className={`${adminInput} resize-y font-mono text-[13px]`}
                placeholder="ieeecs@iit.ac.lk"
                value={notifyText}
                onChange={(e) => {
                  setNotifyText(e.target.value);
                  update(
                    (d) =>
                      void (d.settings.notifyEmails = e.target.value
                        .split(/[\n,]/)
                        .map((x) => x.trim())
                        .filter(Boolean)),
                  );
                }}
              />
            </div>
          </Card>

          {/* Appearance */}
          <Card className="grid gap-4 p-5">
            <h2 className="m-0 text-base font-semibold">Appearance</h2>
            <BannerControl
              formId={form.id}
              url={settings.bannerUrl}
              onChange={(url) => update((d) => void (d.settings.bannerUrl = url))}
            />
            <div>
              <Label htmlFor="accent" hint="Colours the section tabs, buttons and highlights. Pick one that matches your banner.">
                Accent colour
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="accent"
                  type="color"
                  className="h-9 w-14 cursor-pointer rounded-lg border border-black/15 bg-white p-1"
                  value={settings.accentColor || "#e08a00"}
                  onChange={(e) => update((d) => void (d.settings.accentColor = e.target.value))}
                />
                <input
                  aria-label="Accent colour code"
                  className={`${adminInput} w-28 font-mono`}
                  placeholder="#e08a00"
                  maxLength={7}
                  value={settings.accentColor}
                  onChange={(e) => update((d) => void (d.settings.accentColor = e.target.value.trim()))}
                />
                {["#8d6522", "#1f6feb", "#7c3aed", "#0f766e", "#be123c"].map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Use ${color}`}
                    onClick={() => update((d) => void (d.settings.accentColor = color))}
                    className={`size-7 cursor-pointer rounded-full ring-offset-2 ${settings.accentColor === color ? "ring-2 ring-ink" : ""}`}
                    style={{ background: color }}
                  />
                ))}
                {settings.accentColor && (
                  <Button size="sm" variant="ghost" onClick={() => update((d) => void (d.settings.accentColor = ""))}>
                    Use site colours
                  </Button>
                )}
              </div>
              {settings.accentColor && !/^#[0-9a-f]{6}$/i.test(settings.accentColor) && (
                <p className="m-0 mt-1 text-[12px] text-amber-700">Use a 6-digit colour code like #8d6522, or it&apos;s ignored.</p>
              )}
            </div>
            <div>
              <Label htmlFor="title-button-label" hint="A black button under the form's title, e.g. to a guidelines booklet. Opens in a new tab. Leave empty for none.">
                Button under the title
              </Label>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                <input
                  id="title-button-label"
                  aria-label="Button label"
                  className={adminInput}
                  maxLength={60}
                  placeholder="Delegate Booklet"
                  value={titleButton.label}
                  onChange={(e) => setTitleButton({ label: e.target.value })}
                />
                <input
                  aria-label="Button link"
                  type="url"
                  className={adminInput}
                  placeholder="https://drive.google.com/…"
                  value={titleButton.url}
                  onChange={(e) => setTitleButton({ url: e.target.value })}
                />
              </div>
              {titleButton.label && !/^https?:\/\/\S+$/i.test(titleButton.url.trim()) && (
                <p className="m-0 mt-1 text-[12px] text-amber-700">Add a link starting with https://, or the button won&apos;t show.</p>
              )}
            </div>
            <div>
              <Label htmlFor="font" hint="The typeface for the whole form: titles, questions and answers.">
                Font
              </Label>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  id="font"
                  className={`${adminInput} max-w-xs`}
                  value={settings.fontStyle}
                  onChange={(e) => update((d) => void (d.settings.fontStyle = e.target.value as FontStyle))}
                >
                  {FONT_STYLES.map((font) => (
                    <option key={font} value={font}>
                      {FONT_STYLE_LABELS[font]}
                    </option>
                  ))}
                </select>
                <span className="text-[15px] text-ink/70" style={{ fontFamily: FONT_STYLE_STACKS[settings.fontStyle] }}>
                  The quick brown fox, 0123456789
                </span>
              </div>
            </div>
          </Card>

          {/* Home page card */}
          <Card className="grid gap-4 p-5">
            <div>
              <h2 className="m-0 text-base font-semibold">Home page card</h2>
              <p className="m-0 mt-1 text-[13px] text-ink/60">
                A card on the site&apos;s home page that links to this form. It shows while the form is open, or scheduled to open, and disappears when it closes. With an image, the card is the image with a white button on it; without one, it shows the title and text.
              </p>
            </div>
            <Toggle
              checked={homeCard.enabled}
              onChange={(v) => setCard({ enabled: v })}
              label="Show a card for this form on the home page"
            />
            {homeCard.enabled && (
              <>
                <div>
                  <Label htmlFor="card-title" hint="Leave empty to use the form's title.">
                    Card title
                  </Label>
                  <input
                    id="card-title"
                    className={adminInput}
                    maxLength={HOME_CARD_LIMITS.title}
                    placeholder={settings.title}
                    value={homeCard.title}
                    onChange={(e) => setCard({ title: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="card-text" hint="A line or two under the title. Optional.">
                    Card text
                  </Label>
                  <textarea
                    id="card-text"
                    rows={2}
                    className={`${adminInput} resize-y`}
                    maxLength={HOME_CARD_LIMITS.text}
                    placeholder="The ultimate CTF showdown is here. Register your team by 20 December."
                    value={homeCard.text}
                    onChange={(e) => setCard({ text: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="card-button" hint={'Leave empty for "Register now".'}>
                    Button label
                  </Label>
                  <input
                    id="card-button"
                    className={`${adminInput} max-w-xs`}
                    maxLength={HOME_CARD_LIMITS.buttonLabel}
                    placeholder="Register now"
                    value={homeCard.buttonLabel}
                    onChange={(e) => setCard({ buttonLabel: e.target.value })}
                  />
                </div>
                <BannerControl
                  formId={form.id}
                  id="card-image"
                  label="Card image"
                  hint={
                    settings.bannerUrl
                      ? "Leave empty to use the form's banner. A wide image works best (1600 × 400 px); JPG, PNG or WebP up to 5 MB."
                      : "A wide image works best (1600 × 400 px); JPG, PNG or WebP up to 5 MB. Optional."
                  }
                  url={homeCard.imageUrl}
                  onChange={(url) => setCard({ imageUrl: url })}
                />
                {!homeCard.imageUrl && settings.bannerUrl && (
                  <p className="m-0 -mt-2 text-[12px] text-ink/50">Using the form&apos;s banner.</p>
                )}
                {!form.isOpen && (
                  <p className="m-0 text-[12px] text-amber-700">The form is closed, so the card won&apos;t show until you open it.</p>
                )}
              </>
            )}
          </Card>

          {/* Sections and questions */}
          {sections.map((section, sectionIndex) => (
            <Card key={section.id} className="p-5">
              <div className="mb-4 flex items-start gap-3">
                <div className="grid flex-1 gap-2">
                  <input
                    aria-label="Section title"
                    placeholder={`Section ${sectionIndex + 1} title (optional)`}
                    className={`${adminInput} text-base font-semibold`}
                    value={section.title}
                    onChange={(e) =>
                      update(
                        (d) =>
                          void (d.sections[sectionIndex].title =
                            e.target.value),
                      )
                    }
                  />
                  <RichTextInput
                    ariaLabel="Section description"
                    placeholder="Description (optional)"
                    rows={2}
                    value={section.description ?? ""}
                    onChange={(value) => update((d) => void (d.sections[sectionIndex].description = value))}
                  />
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Duplicate section"
                    title="Duplicate section (handy for Member 2, Member 3…)"
                    onClick={() => {
                      update((d) => void d.sections.splice(sectionIndex + 1, 0, duplicateSection(section)));
                      toast("Section duplicated. Rename it, and set when it shows.");
                    }}
                  >
                    ⧉
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Move section up"
                    disabled={sectionIndex === 0}
                    onClick={() =>
                      update((d) => moveItem(d.sections, sectionIndex, -1))
                    }
                  >
                    ↑
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Move section down"
                    disabled={sectionIndex === sections.length - 1}
                    onClick={() =>
                      update((d) => moveItem(d.sections, sectionIndex, 1))
                    }
                  >
                    ↓
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Delete section"
                    disabled={sections.length === 1}
                    onClick={async () => {
                      const ok =
                        section.fields.length === 0 ||
                        (await confirm({
                          title: "Delete this section?",
                          message: `Its ${section.fields.length} question(s) will be removed. Answers already collected stay in Responses.`,
                          confirmLabel: "Delete section",
                          danger: true,
                        }));
                      if (ok)
                        update((d) => void d.sections.splice(sectionIndex, 1));
                    }}
                  >
                    ✕
                  </Button>
                </div>
              </div>

              <SectionCondition
                section={section}
                choiceFields={sections
                  .slice(0, sectionIndex)
                  .flatMap((s) => s.fields)
                  .filter((f) => isChoice(f.type))}
                onChange={(showIf) =>
                  update((d) => {
                    if (showIf) d.sections[sectionIndex].showIf = showIf;
                    else delete d.sections[sectionIndex].showIf;
                  })
                }
              />

              <div className="grid gap-2">
                {section.fields.map((field, fieldIndex) => (
                  <FieldEditor
                    key={field.id}
                    field={field}
                    expanded={expanded === field.id}
                    onToggle={() =>
                      setExpanded(expanded === field.id ? null : field.id)
                    }
                    earlierChoiceFields={fields
                      .slice(
                        0,
                        fields.findIndex((f) => f.id === field.id),
                      )
                      .filter((f) => isChoice(f.type))}
                    onChange={(next) =>
                      update(
                        (d) =>
                          void (d.sections[sectionIndex].fields[fieldIndex] =
                            next),
                      )
                    }
                    onMove={(delta) =>
                      update((d) =>
                        moveField(d, sectionIndex, fieldIndex, delta),
                      )
                    }
                    canMoveUp={sectionIndex > 0 || fieldIndex > 0}
                    canMoveDown={
                      sectionIndex < sections.length - 1 ||
                      fieldIndex < section.fields.length - 1
                    }
                    onDuplicate={() => {
                      const copy = {
                        ...structuredClone(field),
                        id: newId("f_"),
                        label: `${field.label} (copy)`,
                      };
                      update(
                        (d) =>
                          void d.sections[sectionIndex].fields.splice(
                            fieldIndex + 1,
                            0,
                            copy,
                          ),
                      );
                      setExpanded(copy.id);
                    }}
                    onDelete={async () => {
                      const dependants = [
                        ...fields.filter((f) => f.showIf?.fieldId === field.id),
                        ...sections.filter((s) => s.showIf?.fieldId === field.id),
                      ];
                      const ok = await confirm({
                        title: "Delete this question?",
                        message: (
                          <>
                            &ldquo;{field.label}&rdquo; will be removed from the
                            form. Answers already collected stay in Responses,
                            marked as removed.
                            {dependants.length > 0 && (
                              <>
                                {" "}
                                {dependants.length} question(s) or section(s)
                                that depend on it will always be shown instead.
                              </>
                            )}
                          </>
                        ),
                        confirmLabel: "Delete question",
                        danger: true,
                      });
                      if (!ok) return;
                      update((d) => {
                        d.sections[sectionIndex].fields.splice(fieldIndex, 1);
                        for (const s of d.sections) {
                          if (s.showIf?.fieldId === field.id) delete s.showIf;
                          for (const f of s.fields)
                            if (f.showIf?.fieldId === field.id) delete f.showIf;
                        }
                        if (d.settings.uniqueFieldId === field.id)
                          d.settings.uniqueFieldId = null;
                        if (d.settings.confirmationFieldId === field.id)
                          d.settings.confirmationFieldId = null;
                      });
                    }}
                  />
                ))}
              </div>
              <Button
                size="sm"
                className="mt-3"
                onClick={() => {
                  const field: FormField = {
                    id: newId("f_"),
                    type: "short_text",
                    label: "",
                    required: false,
                  };
                  update(
                    (d) => void d.sections[sectionIndex].fields.push(field),
                  );
                  setExpanded(field.id);
                }}
              >
                + Add question
              </Button>
            </Card>
          ))}

          <Button
            onClick={() =>
              update(
                (d) =>
                  void d.sections.push({
                    id: newId("s_"),
                    title: "",
                    fields: [],
                  }),
              )
            }
            className="justify-self-start"
          >
            + Add section
          </Button>

          <JsonTools
            definition={draft.definition}
            onImport={async (definition) => {
              const ok = await confirm({
                title: "Replace this form's questions and settings?",
                message: "Everything in the editor is replaced by the imported form. Nothing is published until you click Save, and answers already collected stay in Responses.",
                confirmLabel: "Replace",
                danger: true,
              });
              if (!ok) return false;
              setDraft({ ...draft, definition });
              setNotifyText(definition.settings.notifyEmails.join("\n"));
              toast("Imported. Check the preview, then click Save.");
              return true;
            }}
          />

          {me.isSuper && (
            <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 p-5 ring-red-200">
              <div>
                <h2 className="m-0 text-sm font-semibold text-red-700">
                  Delete form
                </h2>
                <p className="m-0 mt-1 text-[13px] text-ink/55">
                  Removes the form, all of its responses and uploaded files for
                  good.
                </p>
              </div>
              <Button size="sm" variant="danger" onClick={deleteForm}>
                Delete form…
              </Button>
            </Card>
          )}
        </div>

        {showPreview && (
          <div className="sticky top-32 max-[1180px]:hidden">
            <Preview definition={draft.definition} />
          </div>
        )}
      </div>
    </>
  );
}

function Preview({ definition }: { definition: FormDefinition }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  return (
    <Card className="max-h-[calc(100vh-10rem)] overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-black/[0.06] bg-white/95 px-5 py-2.5 backdrop-blur">
        <span className="text-[13px] font-medium text-ink/55">
          Live preview (answers here aren&apos;t saved)
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setAnswers({});
            setFiles({});
          }}
        >
          Reset
        </Button>
      </div>
      <div className="bg-[#faf9f7] p-6" style={formTheme(definition.settings)}>
        {definition.settings.bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={definition.settings.bannerUrl} alt="" className="mb-6 block aspect-[4/1] w-full rounded-xl object-cover" />
        )}
        <h2 className="m-0 text-2xl leading-tight font-medium tracking-tight">
          {definition.settings.title}
        </h2>
        {definition.settings.intro && (
          <RichText
            text={definition.settings.intro}
            className="mt-4 mb-8 text-sm leading-relaxed text-ink/70"
          />
        )}
        <FormRenderer
          definition={definition}
          answers={answers}
          files={files}
          errors={{}}
          onAnswer={(id, value) => setAnswers((a) => ({ ...a, [id]: value }))}
          onFile={(id, file) => setFiles((f) => ({ ...f, [id]: file }))}
        />
      </div>
    </Card>
  );
}

/**
 * Copy the whole form as JSON (to reuse it for another event or keep a copy) or paste one in.
 * Imports go through the same checks as saving.
 */
function JsonTools({ definition, onImport }: { definition: FormDefinition; onImport: (definition: FormDefinition) => Promise<boolean> }) {
  const { toast } = useUi();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  return (
    <Card className="p-5">
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Form JSON: copy or import</summary>
        <p className="m-0 mt-2 text-[13px] text-ink/55">
          Copy this form to start another one from it, or paste a form&apos;s JSON to replace everything here.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => {
              void navigator.clipboard?.writeText(JSON.stringify(definition, null, 2)).then(
                () => toast("Form JSON copied."),
                () => setText(JSON.stringify(definition, null, 2)),
              );
            }}
          >
            Copy this form&apos;s JSON
          </Button>
        </div>
        <textarea
          aria-label="Form JSON to import"
          rows={8}
          spellCheck={false}
          placeholder='{"settings": {...}, "sections": [...]}'
          className={`${adminInput} mt-3 resize-y font-mono text-[12px]`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
        />
        {error && <p className="m-0 mt-1 text-[13px] text-red-600">{error}</p>}
        <Button
          size="sm"
          className="mt-2"
          disabled={!text.trim()}
          onClick={async () => {
            let parsed: unknown;
            try {
              parsed = JSON.parse(text);
            } catch {
              return setError("That isn't valid JSON.");
            }
            const result = sanitizeDefinition(parsed);
            if (!result.form) return setError(result.error ?? "That form can't be used.");
            if (await onImport(result.form)) setText("");
          }}
        >
          Import and replace
        </Button>
      </details>
    </Card>
  );
}

/** A copy of a section with fresh ids, so its answers are stored separately. */
function duplicateSection(section: FormSection): FormSection {
  const ids = new Map(section.fields.map((f) => [f.id, newId("f_")]));
  return {
    ...structuredClone(section),
    id: newId("s_"),
    title: section.title ? `${section.title} (copy)` : "",
    fields: section.fields.map((f) => {
      const copy = { ...structuredClone(f), id: ids.get(f.id)! };
      // Conditions inside the section follow the copied questions.
      if (copy.showIf && ids.has(copy.showIf.fieldId)) copy.showIf = { ...copy.showIf, fieldId: ids.get(copy.showIf.fieldId)! };
      return copy;
    }),
  };
}

/** "Show this section: Always / Only if <earlier choice question> is …" */
function SectionCondition({
  section,
  choiceFields,
  onChange,
}: {
  section: FormSection;
  choiceFields: FormField[];
  onChange: (showIf: FormSection["showIf"]) => void;
}) {
  const condition = section.showIf ? choiceFields.find((f) => f.id === section.showIf!.fieldId) : undefined;
  if (choiceFields.length === 0 && !section.showIf) return null;
  return (
    <div className={`mb-4 rounded-lg p-3 ${section.showIf ? "bg-brand/10 ring-1 ring-brand/30" : "bg-black/[0.025]"}`}>
      <Label
        htmlFor={`${section.id}-cond`}
        hint='Show this whole section only for certain answers to an earlier choice question. Example: ask "Team size" (2, 3, 4), then show "Member 3" only for 3 or 4.'
      >
        Show this section
      </Label>
      <select
        id={`${section.id}-cond`}
        className={adminInput}
        value={section.showIf?.fieldId ?? ""}
        onChange={(e) => onChange(e.target.value ? { fieldId: e.target.value, anyOf: [] } : null)}
      >
        <option value="">Always</option>
        {choiceFields.map((f) => (
          <option key={f.id} value={f.id}>
            Only if &ldquo;{f.label || "Untitled question"}&rdquo; is…
          </option>
        ))}
      </select>
      {condition && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
          {(condition.options ?? []).map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-ember)]"
                checked={section.showIf!.anyOf.includes(option)}
                onChange={(e) =>
                  onChange({
                    fieldId: condition.id,
                    anyOf: e.target.checked ? [...section.showIf!.anyOf, option] : section.showIf!.anyOf.filter((o) => o !== option),
                  })
                }
              />
              {option}
            </label>
          ))}
          {section.showIf!.anyOf.length === 0 && (
            <p className="m-0 w-full text-[12px] text-amber-700">Tick at least one answer, or the condition is ignored.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Upload, preview and remove the wide image shown at the top of the form. */
function BannerControl({
  formId,
  url,
  onChange,
  id = "banner",
  label = "Banner image",
  hint = "A wide image across the top of the form, like a Google Forms header. 1600 × 400 px (4:1) works best; JPG, PNG or WebP up to 5 MB.",
}: {
  formId: string;
  url: string;
  onChange: (url: string) => void;
  id?: string;
  label?: string;
  hint?: string;
}) {
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <Label htmlFor={id} hint={hint}>
        {label}
      </Label>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`${label} preview`} className="mb-2 block aspect-[4/1] w-full rounded-lg object-cover ring-1 ring-black/10" />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-ink px-3 py-2 text-sm font-medium text-white hover:bg-ink/85 ${busy ? "pointer-events-none opacity-60" : ""}`}
        >
          {busy && <Spinner />}
          {busy ? "Uploading…" : url ? "Replace image" : "Upload image"}
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={async (e) => {
              const chosen = e.target.files?.[0];
              e.target.value = "";
              if (!chosen) return;
              setBusy(true);
              try {
                const prepared = await prepareImage(chosen).catch(() => chosen);
                const { url: uploaded } = await apiUpload<{ url: string }>(`/forms/${formId}/banner`, "banner", prepared);
                onChange(uploaded);
                toast("Image uploaded. Click Save to publish it.");
              } catch (error) {
                toast(error instanceof Error ? error.message : "Upload failed.", "error");
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        {url && (
          <Button size="sm" variant="ghost" className="text-red-600" onClick={() => onChange("")}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}

function moveItem<T>(list: T[], index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
}

/** Moves a question up or down, across into the neighbouring section at the edges. */
function moveField(
  definition: FormDefinition,
  sectionIndex: number,
  fieldIndex: number,
  delta: number,
) {
  const section = definition.sections[sectionIndex];
  const target = fieldIndex + delta;
  if (target >= 0 && target < section.fields.length)
    return moveItem(section.fields, fieldIndex, delta);
  const neighbour = definition.sections[sectionIndex + delta];
  if (!neighbour) return;
  const [field] = section.fields.splice(fieldIndex, 1);
  if (delta < 0) neighbour.fields.push(field);
  else neighbour.fields.unshift(field);
}

type FieldEditorProps = {
  field: FormField;
  expanded: boolean;
  onToggle: () => void;
  earlierChoiceFields: FormField[];
  onChange: (field: FormField) => void;
  onMove: (delta: number) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
};

function FieldEditor({
  field,
  expanded,
  onToggle,
  earlierChoiceFields,
  onChange,
  onMove,
  canMoveUp,
  canMoveDown,
  onDuplicate,
  onDelete,
}: FieldEditorProps) {
  const set = (patch: Partial<FormField>) => onChange({ ...field, ...patch });
  const condition = field.showIf
    ? earlierChoiceFields.find((f) => f.id === field.showIf!.fieldId)
    : undefined;

  const changeType = (type: FieldType) => {
    const next: FormField = {
      id: field.id,
      type,
      label: field.label,
      required: field.required,
      help: field.help,
      showIf: field.showIf,
    };
    if (isChoice(type)) {
      next.options = field.options?.length
        ? field.options
        : ["Option 1", "Option 2"];
      next.allowOther = field.allowOther;
    }
    if (type === "file") {
      next.accept = ["image", "pdf", "document"];
      next.maxSizeMB = MAX_FILE_MB;
    }
    if (["short_text", "long_text", "email", "phone", "number"].includes(type))
      next.placeholder = field.placeholder;
    onChange(next);
  };

  return (
    <div
      className={`rounded-lg ring-1 transition-colors ${expanded ? "bg-white ring-brand/60" : "bg-black/[0.015] ring-black/[0.08] hover:ring-black/20"}`}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1 text-left"
        >
          <span className="w-4 shrink-0 text-ink/35">
            {expanded ? "▾" : "▸"}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate text-sm font-medium ${field.label ? "" : "text-ink/40 italic"}`}
            >
              {field.label || "Untitled question"}
              {field.required && <span className="text-ember"> *</span>}
            </span>
            <span className="block truncate text-[12px] text-ink/45">
              {FIELD_TYPE_LABELS[field.type]}
              {condition &&
                ` · only if "${condition.label}" is ${field.showIf!.anyOf.length === 1 ? `"${field.showIf!.anyOf[0]}"` : `one of ${field.showIf!.anyOf.length}`}`}
            </span>
          </span>
        </button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Move up"
          disabled={!canMoveUp}
          onClick={() => onMove(-1)}
        >
          ↑
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Move down"
          disabled={!canMoveDown}
          onClick={() => onMove(1)}
        >
          ↓
        </Button>
      </div>

      {expanded && (
        <div className="grid gap-4 border-t border-black/[0.06] px-4 pt-4 pb-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
            <div>
              <Label htmlFor={`${field.id}-label`}>Question</Label>
              <input
                id={`${field.id}-label`}
                autoFocus={!field.label}
                className={adminInput}
                value={field.label}
                onChange={(e) => set({ label: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor={`${field.id}-type`}>Type</Label>
              <select
                id={`${field.id}-type`}
                className={adminInput}
                value={field.type}
                onChange={(e) => changeType(e.target.value as FieldType)}
              >
                {FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {FIELD_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor={`${field.id}-help`}>Help text (optional)</Label>
            <RichTextInput
              id={`${field.id}-help`}
              rows={2}
              headings={false}
              value={field.help ?? ""}
              onChange={(help) => set({ help })}
            />
          </div>

          {isChoice(field.type) && (
            <div>
              <Label
                htmlFor={`${field.id}-options`}
                hint="One option per line."
              >
                Options
              </Label>
              <textarea
                id={`${field.id}-options`}
                rows={Math.min(
                  10,
                  Math.max(3, (field.options?.length ?? 0) + 1),
                )}
                className={`${adminInput} resize-y`}
                value={(field.options ?? []).join("\n")}
                onChange={(e) => set({ options: e.target.value.split("\n") })}
              />
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!!field.allowOther}
                  onChange={(e) => set({ allowOther: e.target.checked })}
                  className="size-4 accent-[var(--color-ember)]"
                />
                Add an &ldquo;Other&rdquo; option with a text box
              </label>
            </div>
          )}

          {["short_text", "long_text", "email", "phone", "number"].includes(
            field.type,
          ) && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${field.id}-placeholder`}>
                  Placeholder (optional)
                </Label>
                <input
                  id={`${field.id}-placeholder`}
                  className={adminInput}
                  value={field.placeholder ?? ""}
                  onChange={(e) => set({ placeholder: e.target.value })}
                />
              </div>
              {field.type === "email" && (
                <div>
                  <Label
                    htmlFor={`${field.id}-domain`}
                    hint="Optional. For example iit.ac.lk"
                  >
                    Only accept emails at
                  </Label>
                  <input
                    id={`${field.id}-domain`}
                    className={adminInput}
                    value={field.emailDomain ?? ""}
                    placeholder="iit.ac.lk"
                    onChange={(e) =>
                      set({ emailDomain: e.target.value.trim() || undefined })
                    }
                  />
                </div>
              )}
              {(field.type === "short_text" || field.type === "long_text") && (
                <div>
                  <Label htmlFor={`${field.id}-max`}>
                    Max length (characters, optional)
                  </Label>
                  <input
                    id={`${field.id}-max`}
                    type="number"
                    min={1}
                    className={adminInput}
                    value={field.maxLength ?? ""}
                    onChange={(e) =>
                      set({
                        maxLength: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </div>
              )}
            </div>
          )}

          {field.type === "file" && (
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-1.5 text-[13px] font-medium text-ink/80">
                  Accepted files
                </legend>
                <div className="grid gap-1.5">
                  {FILE_KINDS.map((kind) => (
                    <label
                      key={kind}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--color-ember)]"
                        checked={field.accept?.includes(kind) ?? false}
                        onChange={(e) => {
                          const accept = new Set(field.accept ?? []);
                          if (e.target.checked) accept.add(kind);
                          else accept.delete(kind);
                          set({
                            accept: FILE_KINDS.filter((k) => accept.has(k)),
                          });
                        }}
                      />
                      {FILE_KIND_LABELS[kind]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <Label htmlFor={`${field.id}-size`}>Max size (MB)</Label>
                <input
                  id={`${field.id}-size`}
                  type="number"
                  min={1}
                  max={MAX_FILE_MB}
                  className={adminInput}
                  value={field.maxSizeMB ?? MAX_FILE_MB}
                  onChange={(e) =>
                    set({
                      maxSizeMB: Math.min(
                        MAX_FILE_MB,
                        Math.max(1, Number(e.target.value) || 1),
                      ),
                    })
                  }
                />
              </div>
            </div>
          )}

          {/* Condition */}
          <div className="rounded-lg bg-black/[0.025] p-3">
            <Label
              htmlFor={`${field.id}-cond`}
              hint="Show this question only for certain answers to an earlier choice question."
            >
              Show this question
            </Label>
            <select
              id={`${field.id}-cond`}
              className={adminInput}
              value={field.showIf?.fieldId ?? ""}
              onChange={(e) =>
                set({
                  showIf: e.target.value
                    ? { fieldId: e.target.value, anyOf: [] }
                    : null,
                })
              }
            >
              <option value="">Always</option>
              {earlierChoiceFields.map((f) => (
                <option key={f.id} value={f.id}>
                  Only if &ldquo;{f.label}&rdquo; is…
                </option>
              ))}
            </select>
            {condition && (
              <div className="mt-2 grid gap-1.5">
                {(condition.options ?? []).map((option) => (
                  <label
                    key={option}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-ember)]"
                      checked={field.showIf!.anyOf.includes(option)}
                      onChange={(e) =>
                        set({
                          showIf: {
                            fieldId: condition.id,
                            anyOf: e.target.checked
                              ? [...field.showIf!.anyOf, option]
                              : field.showIf!.anyOf.filter((o) => o !== option),
                          },
                        })
                      }
                    />
                    {option}
                  </label>
                ))}
                {field.showIf!.anyOf.length === 0 && (
                  <p className="m-0 text-[12px] text-amber-700">
                    Tick at least one answer, or the condition is ignored.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => set({ required: e.target.checked })}
                className="size-4 accent-[var(--color-ember)]"
              />
              Required
            </label>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={onDuplicate}>
                Duplicate
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-red-600 hover:text-red-700"
                onClick={onDelete}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-ember)]"
      />
      <span>
        <span className="font-medium text-ink">{label}</span>
        {hint && (
          <span className="mt-0.5 block text-[13px] text-ink/55">{hint}</span>
        )}
      </span>
    </label>
  );
}
