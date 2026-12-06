"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FormRenderer, formatBytes } from "./form-renderer";
import { prepareImage } from "./image-prep";
import { RichText } from "./rich-text";
import { trackForm } from "./track";
import { Turnstile, TURNSTILE_SITE_KEY } from "./turnstile";
import {
  allFields,
  FILE_KIND_ACCEPT,
  isVisible,
  validateAnswers,
  type AnswerValue,
  type Answers,
  type FieldErrors,
  type FileMeta,
  type FormDefinition,
} from "@/shared/forms";

export type LoadedForm = {
  slug: string;
  version: number;
  definition: FormDefinition;
};

/** An applicant changing their own response through their private link. */
export type EditSession = {
  id: string;
  token: string;
  answers: Answers;
  files: Record<string, { name: string; size: number; contentType: string }>;
  canEdit: boolean;
};

export type FillResult =
  | { kind: "submitted"; message: string; editLink?: string; emailed?: string }
  | { kind: "updated"; message: string }
  | { kind: "withdrawn"; message: string };

// ---------------------------------------------------------------------------------------------
// What this browser remembers: a draft while filling in, and the private edit link after.

type Draft = { id: string; answers: Answers; savedAt: number };
type Applied = { id: string; token: string; at: number };
const draftKey = (slug: string) => `ieeecs-form-draft:${slug}`;
const appliedKey = (slug: string) => `ieeecs-form-applied:${slug}`;

function readStored<T extends { savedAt?: number; at?: number }>(
  key: string,
  maxAgeDays: number,
): T | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    const time = value?.savedAt ?? value?.at ?? 0;
    if (value && Date.now() - time < maxAgeDays * 86_400_000) return value;
  } catch {}
  return null;
}
const store = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

export const readApplied = (slug: string) =>
  readStored<Applied>(appliedKey(slug), 400);
export const clearApplied = (slug: string) => store(appliedKey(slug), null);
export const editLinkFor = (slug: string, id: string, token: string) =>
  `${window.location.origin}/volunteer?f=${encodeURIComponent(slug)}#edit=${id}.${token}`;

// ---------------------------------------------------------------------------------------------

type SendResult = { status: number; data: Record<string, unknown> };

/** XHR rather than fetch so uploads can show progress. Status 0 means the request never got through. */
function send(
  method: string,
  url: string,
  body: FormData | null,
  headers: Record<string, string>,
  onProgress: (fraction: number) => void = () => {},
): Promise<SendResult> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers))
      xhr.setRequestHeader(name, value);
    xhr.timeout = 5 * 60_000;
    xhr.upload.onprogress = (event) =>
      event.lengthComputable && onProgress(event.loaded / event.total);
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, data });
    };
    xhr.onerror =
      xhr.ontimeout =
      xhr.onabort =
        () => resolve({ status: 0, data: {} });
    xhr.send(body);
  });
}

/** Retries dropped connections and server hiccups. Safe because every attempt carries the same id. */
async function sendWithRetry(...args: Parameters<typeof send>) {
  let result: SendResult = { status: 0, data: {} };
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt)
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    result = await send(...args);
    if (result.status !== 0 && result.status < 500 && result.status !== 429)
      break;
  }
  return result;
}

function omit<T extends Record<string, unknown>>(record: T, key: string): T {
  const copy = { ...record };
  delete copy[key];
  return copy;
}

export const primaryButton =
  "inline-flex cursor-pointer items-center justify-center rounded-full bg-ink px-7 py-4 text-lg leading-none font-medium text-white transition-colors duration-300 hover:bg-brand hover:text-ink disabled:cursor-not-allowed disabled:opacity-60";

type FormFillerProps = {
  form: LoadedForm;
  edit?: EditSession;
  onDone: (result: FillResult) => void;
  /** Load the form again (it changed while the person was filling it in). */
  onReload: () => void;
  submitLabel?: string;
};

export function FormFiller({
  form,
  edit,
  onDone,
  onReload,
  submitLabel = "Submit",
}: FormFillerProps) {
  const { definition } = form;
  const { settings } = definition;
  const fields = allFields(definition);
  const hasFiles = fields.some((f) => f.type === "file");
  const editing = !!edit;

  const [draft] = useState(() =>
    editing ? null : readStored<Draft>(draftKey(form.slug), 30),
  );
  const [responseId, setResponseId] = useState(
    () => edit?.id ?? draft?.id ?? crypto.randomUUID(),
  );
  const [answers, setAnswers] = useState<Answers>(
    () => edit?.answers ?? draft?.answers ?? {},
  );
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [consent, setConsent] = useState(editing);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<{
    tone: "error" | "info";
    text: string;
    retry?: boolean;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  // If the widget can't load (blocked, offline), don't trap people: the server makes the call.
  const [turnstileFailed, setTurnstileFailed] = useState(false);
  const [turnstileSince] = useState(() => Date.now());
  const honeypot = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const readOnly = editing && !edit.canEdit;

  // Keep a draft so a refresh or a dropped connection never loses someone's answers.
  useEffect(() => {
    if (!editing)
      store(draftKey(form.slug), {
        id: responseId,
        answers,
        savedAt: Date.now(),
      } satisfies Draft);
  }, [answers, form.slug, responseId, editing]);

  // Stats: a visit when the form shows, a start at the first answer. Not for edits of a response.
  useEffect(() => {
    if (!editing) trackForm(form.slug, "visit");
  }, [editing, form.slug]);

  const setAnswer = (fieldId: string, value: AnswerValue) => {
    if (!editing) trackForm(form.slug, "start");
    setAnswers((current) => ({ ...current, [fieldId]: value }));
    setErrors((current) => omit(current, fieldId));
  };

  const setFile = async (fieldId: string, chosen: File | null) => {
    setErrors((current) => omit(current, fieldId));
    if (!chosen)
      return setFiles((current) => ({ ...current, [fieldId]: null }));
    const field = fields.find((f) => f.id === fieldId)!;
    const extensions = (field.accept ?? [])
      .flatMap((kind) => FILE_KIND_ACCEPT[kind].split(","))
      .filter((a) => a.startsWith("."))
      .concat(
        (field.accept ?? []).includes("image")
          ? [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]
          : [],
      );
    const ext = "." + (chosen.name.split(".").pop() ?? "").toLowerCase();
    if (!extensions.includes(ext)) {
      setErrors((e) => ({
        ...e,
        [fieldId]: "This file type isn't accepted here.",
      }));
      return;
    }

    setPending((p) => ({ ...p, [fieldId]: true }));
    let file = chosen;
    try {
      if ((field.accept ?? []).includes("image"))
        file = await prepareImage(chosen);
    } catch {
      file = chosen;
    } finally {
      setPending((p) => omit(p, fieldId));
    }
    const max = (field.maxSizeMB ?? 10) * 1024 * 1024;
    if (file.size > max) {
      setErrors((e) => ({
        ...e,
        [fieldId]: `That file is ${formatBytes(file.size)}. The limit is ${field.maxSizeMB ?? 10} MB.`,
      }));
      return;
    }
    setFiles((current) => ({ ...current, [fieldId]: file }));
  };

  const scrollToFirstError = (errs: FieldErrors) => {
    const first = fields.find((f) => errs[f.id]);
    const element = first
      ? formRef.current?.querySelector<HTMLElement>(
          `[data-field="${first.id}"]`,
        )
      : errs._consent
        ? formRef.current?.querySelector<HTMLElement>("[data-consent]")
        : null;
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    element
      ?.querySelector<HTMLElement>("input, select, textarea, button")
      ?.focus({ preventScroll: true });
  };

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (sending || readOnly) return;
    setBanner(null);
    if (Object.keys(pending).length) {
      setBanner({
        tone: "info",
        text: "Your file is still being prepared. One moment, then press the button again.",
      });
      return;
    }

    const fileMeta: Record<string, FileMeta> = {};
    for (const [id, f] of Object.entries(edit?.files ?? {}))
      fileMeta[id] = { name: f.name, size: f.size };
    // A new file replaces the stored one; without one, the stored file is kept (as the server does).
    for (const [id, file] of Object.entries(files))
      if (file) fileMeta[id] = { name: file.name, size: file.size };
    const check = validateAnswers(definition, answers, fileMeta);
    if (settings.privacyNotice && !consent)
      check.errors._consent = "Please tick this box to continue.";
    if (Object.keys(check.errors).length) {
      setErrors(check.errors);
      setBanner({
        tone: "error",
        text: "Some answers need fixing. They're highlighted below.",
      });
      scrollToFirstError(check.errors);
      return;
    }
    // Wait for the bot check, but never forever: after 15 seconds, send and let the server decide.
    if (
      !editing &&
      TURNSTILE_SITE_KEY &&
      !turnstileToken &&
      !turnstileFailed &&
      Date.now() - turnstileSince < 15_000
    ) {
      setBanner({
        tone: "info",
        text: "Just a moment while we check you're not a robot, then press the button again.",
      });
      return;
    }

    const body = new FormData();
    body.append("id", responseId);
    body.append("version", String(form.version));
    body.append("answers", JSON.stringify(check.answers));
    if (settings.privacyNotice && consent) body.append("consent", "yes");
    body.append("website", honeypot.current?.value ?? "");
    body.append("turnstile", turnstileToken);
    for (const field of fields) {
      const file = files[field.id];
      if (field.type === "file" && file && isVisible(field, fields, answers))
        body.append(`file:${field.id}`, file, file.name);
    }

    setSending(true);
    setProgress(0);
    const slug = encodeURIComponent(form.slug);
    const result = editing
      ? await sendWithRetry(
          "PUT",
          `/api/forms/${slug}/responses/${edit.id}`,
          body,
          { "x-edit-token": edit.token },
          setProgress,
        )
      : await sendWithRetry(
          "POST",
          `/api/forms/${slug}/submit`,
          body,
          {},
          setProgress,
        );
    setSending(false);

    const { status, data } = result;
    if (status === 200 && data.ok) {
      if (editing)
        return onDone({
          kind: "updated",
          message: String(data.message ?? "Your changes are saved."),
        });
      store(draftKey(form.slug), null);
      trackForm(form.slug, "submit");
      const token = typeof data.editToken === "string" ? data.editToken : null;
      if (token)
        store(appliedKey(form.slug), {
          id: responseId,
          token,
          at: Date.now(),
        } satisfies Applied);
      onDone({
        kind: "submitted",
        message: String(data.message ?? settings.successMessage),
        editLink: token ? editLinkFor(form.slug, responseId, token) : undefined,
        emailed: typeof data.emailed === "string" ? data.emailed : undefined,
      });
      return;
    }

    if (TURNSTILE_SITE_KEY) setTurnstileReset((n) => n + 1); // tokens are single use
    if (status === 0) {
      setBanner({
        tone: "error",
        text: "We couldn't reach the server. Your answers are saved on this device. Check your connection and try again.",
        retry: true,
      });
      return;
    }
    const serverErrors = (data.errors as FieldErrors | undefined) ?? {};
    if (Object.keys(serverErrors).length) {
      setErrors(serverErrors);
      scrollToFirstError(serverErrors);
    }
    if (data.formChanged) {
      setBanner({
        tone: "info",
        text: "This form was updated while you were filling it in. We've loaded the new version and kept your answers.",
      });
      onReload();
      return;
    }
    if (status === 409 && !editing && !Object.keys(serverErrors).length)
      setResponseId(crypto.randomUUID());
    setBanner({
      tone: "error",
      text: String(
        data.error ??
          (status === 429
            ? "Too many attempts. Please wait a minute and try again."
            : "Something went wrong on our side. Your answers are saved on this device; please try again in a moment."),
      ),
      retry: status >= 500 || status === 429,
    });
  }

  async function withdraw() {
    if (!edit) return;
    if (
      !window.confirm(
        "Withdraw your application? Your answers and uploaded files will be deleted. This can't be undone.",
      )
    )
      return;
    setSending(true);
    const result = await sendWithRetry(
      "DELETE",
      `/api/forms/${encodeURIComponent(form.slug)}/responses/${edit.id}`,
      null,
      { "x-edit-token": edit.token },
    );
    setSending(false);
    if (result.status === 200 || result.status === 404) {
      clearApplied(form.slug);
      onDone({
        kind: "withdrawn",
        message: "Your application has been withdrawn and deleted.",
      });
    } else {
      setBanner({
        tone: "error",
        text: String(
          result.data.error ??
            "We couldn't withdraw your application. Please try again.",
        ),
        retry: true,
      });
    }
  }

  const buttonLabel = sending
    ? progress > 0 && progress < 1
      ? `Uploading… ${Math.round(progress * 100)}%`
      : editing
        ? "Saving…"
        : "Submitting…"
    : banner?.retry
      ? "Try again"
      : editing
        ? "Save changes"
        : submitLabel;

  return (
    <form
      ref={formRef}
      id="apply"
      onSubmit={submit}
      noValidate
      className="min-w-0 scroll-mt-28"
    >
      {editing && (
        <p className="mt-0 mb-8 rounded-xl bg-glow/50 px-4 py-3 text-[15px] leading-snug font-normal text-ink">
          {readOnly
            ? "This form is closed, so your application can't be changed anymore. You can still withdraw it below."
            : "You're changing the application you already sent. Files you don't replace are kept."}
        </p>
      )}
      {!editing && draft && Object.keys(answers).length > 0 && (
        <p className="mt-0 mb-8 rounded-xl bg-black/[0.04] px-4 py-3 text-[15px] leading-snug font-light text-ink/70">
          We restored the answers you started earlier on this device.
          {hasFiles && " Files need to be attached again."}
        </p>
      )}

      <FormRenderer
        definition={definition}
        answers={answers}
        files={files}
        errors={errors}
        onAnswer={setAnswer}
        onFile={(id, file) => void setFile(id, file)}
        disabled={sending || readOnly}
        existingFiles={edit?.files}
        pendingFiles={pending}
      />

      {/* Honeypot: hidden from people and screen readers, irresistible to bots. */}
      <div
        aria-hidden
        className="absolute -left-[9999px] h-px w-px overflow-hidden"
      >
        <label>
          Website
          <input
            ref={honeypot}
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
          />
        </label>
      </div>

      {settings.privacyNotice && !editing && (
        <div data-consent className="mt-12 rounded-2xl bg-black/[0.035] p-5">
          <p className="m-0 mb-1 text-base font-medium text-ink">
            How we use your information
          </p>
          <RichText
            text={settings.privacyNotice}
            className="text-[15px] leading-relaxed font-light text-ink/70"
          />
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-base leading-snug font-normal text-ink">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                setErrors((current) => omit(current, "_consent"));
              }}
              disabled={sending}
              aria-invalid={!!errors._consent}
              className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-[var(--color-ember)]"
            />
            I have read this and agree.
          </label>
          {errors._consent && (
            <p role="alert" className="m-0 mt-2 text-[15px] text-red-600">
              {errors._consent}
            </p>
          )}
        </div>
      )}

      {!editing && (
        <div className="mt-8">
          <Turnstile
            onToken={(token) => {
              setTurnstileToken(token);
              if (token) setTurnstileFailed(false);
            }}
            onError={() => setTurnstileFailed(true)}
            resetKey={turnstileReset}
          />
        </div>
      )}

      {banner && (
        <div
          role="alert"
          className={`mt-6 rounded-xl px-4 py-3.5 text-base leading-snug font-normal ${banner.tone === "error" ? "bg-red-50 text-red-700" : "bg-glow/60 text-ink"}`}
        >
          {banner.text}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-5">
        {!readOnly && (
          <button type="submit" disabled={sending} className={primaryButton}>
            {buttonLabel}
          </button>
        )}
        {editing ? (
          <button
            type="button"
            onClick={withdraw}
            disabled={sending}
            className="cursor-pointer rounded-full px-5 py-3 text-base font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
          >
            Withdraw my application
          </button>
        ) : (
          <p className="m-0 text-sm leading-snug font-light text-ink/70">
            Questions marked <span className="text-ember">*</span> are required.
          </p>
        )}
      </div>
      {sending && (
        <div
          className="mt-4 h-1.5 max-w-sm overflow-hidden rounded-full bg-black/5"
          aria-hidden
        >
          <div
            className="h-full bg-brand transition-[width] duration-200"
            style={{ width: `${Math.max(5, progress * 100)}%` }}
          />
        </div>
      )}
    </form>
  );
}
