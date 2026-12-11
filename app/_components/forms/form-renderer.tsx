"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, type CSSProperties } from "react";
import {
  allFields,
  FILE_KIND_ACCEPT,
  FONT_STYLE_STACKS,
  isSectionVisible,
  isVisible,
  MAX_FILE_MB,
  OTHER_PREFIX,
  type AnswerValue,
  type Answers,
  type FieldErrors,
  type FormDefinition,
  type FormField,
  type FormSettings,
} from "@/shared/forms";
import { RichText } from "./rich-text";

export type FormRendererProps = {
  definition: Pick<FormDefinition, "sections">;
  answers: Answers;
  files: Record<string, File | null | undefined>;
  errors: FieldErrors;
  onAnswer: (fieldId: string, value: AnswerValue) => void;
  onFile: (fieldId: string, file: File | null) => void;
  disabled?: boolean;
  /** Files already stored (when an applicant edits their response). */
  existingFiles?: Record<string, { name: string; size: number }>;
  /** File questions whose file is still being prepared (photo shrinking). */
  pendingFiles?: Record<string, boolean>;
};

const FileExtras = createContext<{ existing: Record<string, { name: string; size: number }>; pending: Record<string, boolean> }>({
  existing: {},
  pending: {},
});

export const inputClass =
  "block w-full rounded-xl border border-line bg-white px-4 py-3.5 text-base leading-6 font-normal text-ink outline-none transition-colors placeholder:text-ink/35 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:bg-black/[0.03] aria-[invalid=true]:border-red-500";

const OTHER = OTHER_PREFIX.trim();

/**
 * Re-themes everything inside a form: its accent colour overrides the site's colour variables
 * (Tailwind's brand, ember and glow utilities read them), and its font replaces the site's.
 */
export function formTheme(settings: Partial<Pick<FormSettings, "accentColor" | "fontStyle">>): CSSProperties | undefined {
  const style: Record<string, string> = {};
  const accent = settings.accentColor;
  if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
    style["--color-ember"] = accent;
    // Light enough for dark text on hover states and progress bars.
    style["--color-brand"] = `color-mix(in srgb, ${accent} 62%, white)`;
    style["--color-glow"] = `color-mix(in srgb, ${accent} 22%, white)`;
  }
  const font = settings.fontStyle ? FONT_STYLE_STACKS[settings.fontStyle] : undefined;
  if (font) style.fontFamily = font;
  return Object.keys(style).length ? (style as CSSProperties) : undefined;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function FormRenderer({ definition, answers, files, errors, onAnswer, onFile, disabled, existingFiles, pendingFiles }: FormRendererProps) {
  const fields = allFields(definition);
  return (
    <FileExtras.Provider value={{ existing: existingFiles ?? {}, pending: pendingFiles ?? {} }}>
    <div className="flex flex-col gap-10">
      {(() => {
        // Work out which sections show, so "Section 2 of 4" counts only those.
        const shown = definition.sections
          .map((section) => ({ section, visible: section.fields.filter((field) => isVisible(field, fields, answers)) }))
          .filter(({ section, visible }) => {
            if (!isSectionVisible(section, fields, answers)) return false;
            if (section.fields.length > 0) return visible.length > 0;
            return !!(section.title || section.description);
          });
        const numbered = shown.length > 1;
        return shown.map(({ section, visible }, index) => (
          <div key={section.id} className="flex min-w-0 flex-col motion-safe:animate-[form-section-in_.35s_ease-out]">
            {numbered && (
              <span
                aria-hidden
                className="relative z-[1] self-start rounded-t-xl bg-ember px-4 pt-2 pb-2.5 text-[13px] leading-none font-medium tracking-wide text-white"
              >
                Section {index + 1} of {shown.length}
              </span>
            )}
            <fieldset
              className={`m-0 block min-w-0 overflow-hidden rounded-2xl border-0 border-t-[6px] border-solid border-ember bg-white p-0 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_28px_-12px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06] ${
                numbered ? "rounded-tl-none" : ""
              }`}
            >
              {(section.title || section.description) && (
                // Floated so the legend sits inside the card's padding instead of on its border.
                <legend className="float-left w-full px-[clamp(1.25rem,3.5vw,2.25rem)] pt-[clamp(1.5rem,3.5vw,2.25rem)]">
                  <span className="block border-b border-line pb-5">
                    {section.title && (
                      <span className="block text-[clamp(1.4rem,2.6vw,1.75rem)] leading-tight font-semibold tracking-tight text-ink">
                        {section.title}
                      </span>
                    )}
                    {numbered && <span className="sr-only">, section {index + 1} of {shown.length}</span>}
                  </span>
                </legend>
              )}
              <div className="clear-both flex flex-col gap-8 px-[clamp(1.25rem,3.5vw,2.25rem)] pt-6 pb-[clamp(1.5rem,3.5vw,2.25rem)]">
                {section.description && (
                  <RichText text={section.description} className="-mt-2 text-base leading-relaxed font-light text-ink/70" />
                )}
                {visible.map((field) => (
                  <Field
                    key={field.id}
                    field={field}
                    value={answers[field.id]}
                    file={files[field.id] ?? null}
                    error={errors[field.id]}
                    onAnswer={(value) => onAnswer(field.id, value)}
                    onFile={(file) => onFile(field.id, file)}
                    disabled={disabled}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        ));
      })()}
    </div>
    </FileExtras.Provider>
  );
}

type FieldProps = {
  field: FormField;
  value: AnswerValue | undefined;
  file: File | null;
  error?: string;
  onAnswer: (value: AnswerValue) => void;
  onFile: (file: File | null) => void;
  disabled?: boolean;
};

function Field({ field, value, file, error, onAnswer, onFile, disabled }: FieldProps) {
  const id = useId();
  const inputId = `${id}-input`;
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const described = [field.help ? helpId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined;
  const isGroup = field.type === "single_choice" || field.type === "multi_choice";
  const Label = isGroup ? "p" : "label";

  return (
    <div
      data-field={field.id}
      role={isGroup ? "group" : undefined}
      aria-labelledby={isGroup ? `${id}-label` : undefined}
      className="flex flex-col gap-2.5"
    >
      <Label id={`${id}-label`} {...(isGroup ? {} : { htmlFor: inputId })} className="m-0 text-lg leading-snug font-normal text-ink">
        {field.label}
        {field.required && (
          <span className="ml-1 text-ember" aria-hidden>
            *
          </span>
        )}
        {field.required && <span className="sr-only"> (required)</span>}
      </Label>
      {field.help && (
        <RichText id={helpId} text={field.help} className="-mt-1 gap-2 text-[15px] leading-snug font-light text-ink/70" />
      )}
      <FieldInput
        field={field}
        value={value}
        file={file}
        inputId={inputId}
        described={described}
        invalid={!!error}
        onAnswer={onAnswer}
        onFile={onFile}
        disabled={disabled}
      />
      {error && (
        <p id={errorId} role="alert" className="m-0 text-[15px] leading-snug font-normal text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

type InputProps = Omit<FieldProps, "error"> & { inputId: string; described?: string; invalid: boolean };

function FieldInput({ field, value, file, inputId, described, invalid, onAnswer, onFile, disabled }: InputProps) {
  const text = Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
  const common = {
    id: inputId,
    "aria-describedby": described,
    "aria-invalid": invalid,
    "aria-required": field.required,
    disabled,
  };

  switch (field.type) {
    case "short_text":
    case "email":
    case "phone":
    case "number":
    case "date": {
      const type = { short_text: "text", email: "email", phone: "tel", number: "text", date: "date" }[field.type];
      const autoComplete = { short_text: undefined, email: "email", phone: "tel", number: "off", date: "off" }[field.type];
      return (
        <input
          {...common}
          type={type}
          inputMode={field.type === "number" ? "decimal" : undefined}
          autoComplete={autoComplete}
          placeholder={field.placeholder}
          maxLength={field.maxLength ?? (field.type === "short_text" ? 300 : 254)}
          value={text}
          onChange={(event) => onAnswer(event.target.value)}
          className={`${inputClass} ${
            // iOS Safari collapses an empty date field and centres its text.
            field.type === "date" ? "min-h-[54px] max-w-[260px] appearance-none text-left [&::-webkit-date-and-time-value]:text-left" : ""
          }`}
        />
      );
    }
    case "long_text":
      return (
        <textarea
          {...common}
          rows={5}
          placeholder={field.placeholder}
          maxLength={field.maxLength ?? 5000}
          value={text}
          onChange={(event) => onAnswer(event.target.value)}
          className={`${inputClass} resize-y`}
        />
      );
    case "dropdown": {
      const isOther = field.allowOther && text.startsWith(OTHER);
      return (
        <div className="flex flex-col gap-2.5">
          <select
            {...common}
            value={isOther ? OTHER : text}
            onChange={(event) => onAnswer(event.target.value === OTHER ? OTHER_PREFIX : event.target.value)}
            className={`${inputClass} cursor-pointer appearance-none bg-[length:14px] bg-[right_1rem_center] bg-no-repeat pr-10`}
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%231e1e1e' stroke-width='1.6'/%3E%3C/svg%3E\")",
            }}
          >
            <option value="">Choose…</option>
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
            {field.allowOther && <option value={OTHER}>Other…</option>}
          </select>
          {isOther && (
            <input
              type="text"
              aria-label={`${field.label}: other`}
              placeholder="Please specify"
              maxLength={250}
              disabled={disabled}
              value={text.slice(OTHER_PREFIX.length)}
              onChange={(event) => onAnswer(OTHER_PREFIX + event.target.value)}
              className={inputClass}
              autoFocus
            />
          )}
        </div>
      );
    }
    case "single_choice":
    case "multi_choice": {
      const multi = field.type === "multi_choice";
      const picked = Array.isArray(value) ? value : value ? [value] : [];
      const otherValue = picked.find((v) => v.startsWith(OTHER));
      const toggle = (option: string, on: boolean) => {
        if (!multi) return onAnswer(option);
        const rest = picked.filter((v) => (option === OTHER_PREFIX ? !v.startsWith(OTHER) : v !== option));
        onAnswer(on ? [...rest, option] : rest);
      };
      const choices = [...(field.options ?? []).map((o) => ({ label: o, value: o })), ...(field.allowOther ? [{ label: "Other", value: OTHER_PREFIX }] : [])];
      return (
        <div className="flex flex-col gap-2" aria-describedby={described}>
          {choices.map(({ label, value: optionValue }) => {
            const checked = optionValue === OTHER_PREFIX ? otherValue !== undefined : picked.includes(optionValue);
            return (
              <label
                key={optionValue}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-base leading-snug font-normal transition-colors ${
                  checked ? "border-brand bg-glow/40 text-ink" : "border-line bg-white text-ink/85 hover:border-ink/25"
                } ${disabled ? "pointer-events-none opacity-60" : ""}`}
              >
                <input
                  type={multi ? "checkbox" : "radio"}
                  name={inputId}
                  checked={checked}
                  disabled={disabled}
                  onChange={(event) => toggle(optionValue, event.target.checked)}
                  className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-[var(--color-ember)]"
                />
                <span>{label}</span>
              </label>
            );
          })}
          {otherValue !== undefined && (
            <input
              type="text"
              aria-label={`${field.label}: other`}
              placeholder="Please specify"
              maxLength={250}
              disabled={disabled}
              value={otherValue.slice(OTHER_PREFIX.length)}
              onChange={(event) => {
                const next = OTHER_PREFIX + event.target.value;
                onAnswer(multi ? [...picked.filter((v) => !v.startsWith(OTHER)), next] : next);
              }}
              className={inputClass}
            />
          )}
        </div>
      );
    }
    case "file":
      return <FileInput field={field} file={file} inputId={inputId} described={described} invalid={invalid} onFile={onFile} disabled={disabled} />;
  }
}

function FileInput({
  field,
  file,
  inputId,
  described,
  invalid,
  onFile,
  disabled,
}: Pick<InputProps, "field" | "file" | "inputId" | "described" | "invalid" | "onFile" | "disabled">) {
  const input = useRef<HTMLInputElement>(null);
  const accept = (field.accept ?? []).map((kind) => FILE_KIND_ACCEPT[kind]).join(",");
  const kinds = (field.accept ?? []).map((k) => ({ image: "images", pdf: "PDF", document: "Word" })[k]).join(", ");
  const preview = useMemo(
    () => (file && file.type.startsWith("image/") && !/heic|heif/.test(file.type) ? URL.createObjectURL(file) : null),
    [file],
  );
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const extras = useContext(FileExtras);
  const existing = extras.existing[field.id];
  const pending = extras.pending[field.id];

  return (
    <div
      className={`flex items-center gap-4 rounded-xl border border-dashed p-3 ${invalid ? "border-red-500" : "border-ink/20"} ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={accept}
        aria-describedby={described}
        aria-invalid={invalid}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          onFile(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
      {pending ? (
        <span className="flex items-center gap-3 py-2 pl-1 text-[15px] font-light text-ink/70">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-ember border-r-transparent" />
          Preparing your file…
        </span>
      ) : file ? (
        <>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-glow/50 text-xs font-medium text-ember uppercase">
              {file.name.split(".").pop()?.slice(0, 4)}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base leading-snug font-normal text-ink">{file.name}</span>
            <span className="block text-sm leading-snug font-light text-ink/70">{formatBytes(file.size)}</span>
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => input.current?.click()}
            className="cursor-pointer rounded-full px-3 py-2 text-sm font-medium text-ink/70 hover:bg-black/5"
          >
            Change
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onFile(null)}
            className="cursor-pointer rounded-full px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            Remove
          </button>
        </>
      ) : existing ? (
        <>
          <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-emerald-50 text-lg text-emerald-700" aria-hidden>
            ✓
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base leading-snug font-normal text-ink">{existing.name}</span>
            <span className="block text-sm leading-snug font-light text-ink/70">Already uploaded · {formatBytes(existing.size)}</span>
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => input.current?.click()}
            className="cursor-pointer rounded-full px-3 py-2 text-sm font-medium text-ink/70 hover:bg-black/5"
          >
            Replace
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            disabled={disabled}
            onClick={() => input.current?.click()}
            className="cursor-pointer rounded-full bg-ink px-5 py-2.5 text-[15px] leading-none font-medium text-white transition-colors hover:bg-brand hover:text-ink"
          >
            Choose file
          </button>
          <span className="text-sm leading-snug font-light text-ink/70">
            {kinds}, up to {field.maxSizeMB || MAX_FILE_MB} MB
          </span>
        </>
      )}
    </div>
  );
}
