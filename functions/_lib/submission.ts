import {
  allFields,
  dedupeKey,
  isVisible,
  MAX_FILE_MB,
  validateAnswers,
  type Answers,
  type FieldErrors,
  type FileMeta,
  type FormDefinition,
  type StoredFile,
} from "../../shared/forms";
import type { Env } from "./env";
import { checkUploadBudget, recordStorage } from "./budget";
import { sniff, type Sniffed } from "./files";
import { HttpError } from "./http";

export const MAX_BODY = 50 * 1024 * 1024;
export const RESPONSE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Blocks submissions posted from other websites. Browsers always send Origin on POST/PUT/DELETE;
 * scripts that leave it out still have to get past Turnstile and the rate limit.
 */
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let from: URL;
  try {
    from = new URL(origin);
  } catch {
    throw new HttpError(403, "Submissions must come from this website.");
  }
  const to = new URL(request.url);
  if (from.host === to.host) return;
  // Local development: the site (localhost:3000) proxies to the API (127.0.0.1:8788).
  if (LOCAL.has(from.hostname) && LOCAL.has(to.hostname)) return;
  throw new HttpError(403, "Submissions must come from this website.");
}

export async function readBody(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) throw new HttpError(413, "The upload is too large.");
  try {
    return await request.formData();
  } catch {
    throw new HttpError(400, "The form data could not be read. Please try again.");
  }
}

export async function verifyTurnstile(env: Env, body: FormData, request: Request) {
  if (!env.TURNSTILE_SECRET_KEY) return;
  const token = String(body.get("turnstile") ?? "");
  if (token) {
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET_KEY);
    form.append("response", token);
    const ip = request.headers.get("cf-connecting-ip");
    if (ip) form.append("remoteip", ip);
    try {
      const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
      if ((await response.json<{ success: boolean }>()).success) return;
    } catch {
      // Turnstile unreachable: fall through to the error below so the person can retry.
    }
  }
  throw new HttpError(400, "We couldn't confirm you're not a robot. Please try again.", { retryTurnstile: true });
}

export type PreparedFile = { fieldId: string; file: File; type: Sniffed };

export type Prepared = {
  answers: Answers;
  /** New files to upload. */
  uploads: PreparedFile[];
  /** Existing files to keep (edits only). */
  kept: Record<string, StoredFile>;
  dedupe: string | null;
};

/**
 * Validates a submission or an edit against the form. On an edit, `existingFiles` are kept for
 * any file question the person didn't re-upload (unless that question is now hidden).
 */
export async function prepare(
  definition: FormDefinition,
  body: FormData,
  formVersion: number,
  existingFiles: Record<string, StoredFile> = {},
): Promise<Prepared> {
  let rawAnswers: Answers;
  try {
    rawAnswers = JSON.parse(String(body.get("answers") ?? "{}"));
    if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) throw new Error();
  } catch {
    throw new HttpError(400, "Invalid answers.");
  }

  if (definition.settings.privacyNotice && body.get("consent") !== "yes") {
    throw new HttpError(422, "Please read and agree to the privacy notice.", { errors: { _consent: "Please tick this box to continue." } });
  }

  const fields = allFields(definition);
  const fileFields = fields.filter((f) => f.type === "file" && isVisible(f, fields, rawAnswers));
  const files = new Map<string, File>();
  const fileMeta: Record<string, FileMeta> = {};
  const kept: Record<string, StoredFile> = {};
  for (const field of fileFields) {
    const value = body.get(`file:${field.id}`);
    if (value && typeof value === "object" && "arrayBuffer" in value && (value as File).size > 0) {
      const file = value as unknown as File;
      files.set(field.id, file);
      fileMeta[field.id] = { name: file.name, size: file.size };
    } else if (existingFiles[field.id]) {
      kept[field.id] = existingFiles[field.id];
      fileMeta[field.id] = { name: existingFiles[field.id].name, size: existingFiles[field.id].size };
    }
  }

  const { answers, errors } = validateAnswers(definition, rawAnswers, fileMeta);

  const uploads: PreparedFile[] = [];
  for (const [fieldId, file] of files) {
    if (errors[fieldId]) continue;
    const field = fields.find((f) => f.id === fieldId)!;
    const type = sniff(new Uint8Array(await file.slice(0, 16).arrayBuffer()), file.name);
    if (!type || !(field.accept ?? []).includes(type.kind)) {
      errors[fieldId] = "This file type isn't accepted here.";
      continue;
    }
    if (file.size > (field.maxSizeMB || MAX_FILE_MB) * 1024 * 1024) {
      errors[fieldId] = `The file is too large. The limit is ${field.maxSizeMB || MAX_FILE_MB} MB.`;
      continue;
    }
    uploads.push({ fieldId, file, type });
  }

  if (Object.keys(errors).length) {
    throw new HttpError(422, "Some answers need fixing.", {
      errors: errors as FieldErrors,
      // The form was edited while this person was filling it in.
      formChanged: Number(body.get("version") ?? formVersion) !== formVersion,
    });
  }

  const { uniqueFieldId } = definition.settings;
  return { answers, uploads, kept, dedupe: uniqueFieldId ? dedupeKey(answers[uniqueFieldId]) : null };
}

/** Uploads files to R2. Keys include a random part, so an edit never overwrites a file it may still need. */
export async function uploadFiles(env: Env, formId: string, responseId: string, uploads: PreparedFile[], uploaded: string[]) {
  await checkUploadBudget(env, uploads.map((u) => u.file));
  const stored: Record<string, StoredFile> = {};
  for (const { fieldId, file, type } of uploads) {
    const suffix = crypto.randomUUID().slice(0, 8);
    const key = `forms/${formId}/${responseId}/${fieldId}-${suffix}.${type.ext}`;
    await env.FILES.put(key, file.stream(), {
      httpMetadata: { contentType: type.contentType },
      customMetadata: { originalName: file.name.slice(0, 200) },
    });
    uploaded.push(key);
    stored[fieldId] = { key, name: file.name.slice(0, 200), size: file.size, contentType: type.contentType };
  }
  await recordStorage(
    env.DB,
    uploads.reduce((sum, u) => sum + u.file.size, 0),
    uploads.length,
  );
  return stored;
}

export const DUPLICATE_MESSAGE = "We already have a response from you for this form. Use the link you got after submitting to change it, or contact us.";
