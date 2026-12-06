import type { Answers, ContactStage, FormDefinition, StoredFile } from "@/shared/forms";
import type { Permission } from "@/shared/permissions";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/**
 * Local development only: act as another person by setting localStorage "dev-user" to their email.
 * The server ignores this header outside localhost.
 */
function devUserHeader(): Record<string, string> {
  if (typeof window === "undefined" || !["localhost", "127.0.0.1"].includes(window.location.hostname)) return {};
  const user = window.localStorage.getItem("dev-user");
  return user ? { "x-dev-user": user } : {};
}

/** Calls the admin API. Throws ApiError; status 401 means the Access session has ended. */
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method: options.method ?? "GET",
      headers: {
        "x-admin-request": "1",
        ...devUserHeader(),
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "manual",
    });
  } catch {
    throw new ApiError(0, "Couldn't reach the server. Check your connection and try again.");
  }
  // Cloudflare Access redirects to its login page once the session has expired.
  if (response.type === "opaqueredirect") throw new ApiError(401, "Your sign-in has expired.");
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(response.status, String(data.error ?? `Request failed (${response.status}).`), data);
  return data as T;
}

export const STATUSES = ["new", "shortlisted", "accepted", "rejected"] as const;
export type ResponseStatus = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<ResponseStatus, string> = {
  new: "New",
  shortlisted: "Shortlisted",
  accepted: "Accepted",
  rejected: "Rejected",
};

export type FormSummary = {
  id: string;
  slug: string;
  title: string;
  isOpen: boolean;
  acceptingResponses: boolean;
  opensAt: string | null;
  closesAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  responses: { total: number; byStatus: Record<string, number>; latest: string | null };
  /** What the signed-in person can do on this form. */
  permissions: Permission[];
  roleName: string;
};

export type AdminForm = {
  id: string;
  slug: string;
  version: number;
  isOpen: boolean;
  acceptingResponses: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  definition: FormDefinition;
};

export type AdminResponse = {
  id: string;
  formId: string;
  formVersion: number;
  answers: Answers;
  files: Record<string, StoredFile>;
  status: ResponseStatus;
  contactStatus: ContactStage;
  notes: string;
  /** Set when the applicant changed their own response. */
  editedAt: string | null;
  consentAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  updatedBy: string | null;
};

export const fileUrl = (key: string, download = false) => `/api/admin/files/${key}${download ? "?download" : ""}`;

export function formatDate(iso: string | null | undefined, withTime = true) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "";
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 86400 * 7) return `${Math.floor(seconds / 86400)} d ago`;
  return formatDate(iso, false);
}

// --- People, roles, teams -----------------------------------------------------------------------

export type Person = {
  email: string;
  name: string;
  isSuperAdmin: boolean;
  canEditSite?: boolean;
  status: "active" | "revoked";
  teams: string[];
  invitedBy: string;
  invitedAt: string;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  formCount?: number;
};

export type Role = { id: string; name: string; description: string; permissions: Permission[]; inUse?: number; grantable?: boolean };
export type Team = { id: string; name: string };

export type AccessPerson = {
  email: string;
  name: string;
  roleId: string;
  grantedBy: string;
  grantedAt: string;
  status: "active" | "revoked";
  teams: string[];
  lastSeenAt: string | null;
};

export type AuditEntry = { at: string; actor: string; action: string; target: string; detail: string };

export const can = (permissions: readonly Permission[] | undefined, permission: Permission) => !!permissions?.includes(permission);

/** Uploads a file to an admin endpoint (multipart). */
export async function apiUpload<T>(path: string, field: string, file: File): Promise<T> {
  const body = new FormData();
  body.append(field, file, file.name);
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method: "POST",
      headers: { "x-admin-request": "1", ...devUserHeader() },
      body,
      credentials: "same-origin",
      redirect: "manual",
    });
  } catch {
    throw new ApiError(0, "Couldn't reach the server. Check your connection and try again.");
  }
  if (response.type === "opaqueredirect") throw new ApiError(401, "Your sign-in has expired.");
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(response.status, String(data.error ?? `Upload failed (${response.status}).`), data);
  return data as T;
}

export type SiteMember = {
  id: string;
  groupId: string;
  name: string;
  role: string;
  photo: string;
  linkedin: string;
  email: string;
  visible: boolean;
  updatedAt: string;
  updatedBy: string;
};
export type SiteGroup = { id: string; title: string; members: SiteMember[] };
