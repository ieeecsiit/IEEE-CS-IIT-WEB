import { HttpError } from "./http";

/** The About page's committee, shared by the public and admin endpoints. */

export type TeamGroupRow = { id: string; title: string; sort: number };
export type TeamMemberRow = {
  id: string;
  group_id: string;
  name: string;
  role: string;
  photo: string;
  linkedin: string;
  email: string;
  sort: number;
  visible: number;
  updated_at: string;
  updated_by: string;
};

export const memberFromRow = (r: TeamMemberRow) => ({
  id: r.id,
  groupId: r.group_id,
  name: r.name,
  role: r.role,
  photo: r.photo,
  linkedin: r.linkedin,
  email: r.email,
  visible: r.visible === 1,
  updatedAt: r.updated_at,
  updatedBy: r.updated_by,
});

export async function loadTeam(db: D1Database, includeHidden: boolean) {
  const [groups, members] = await db.batch([
    db.prepare("SELECT * FROM team_groups ORDER BY sort, title"),
    db.prepare(`SELECT * FROM team_members ${includeHidden ? "" : "WHERE visible = 1"} ORDER BY sort, name`),
  ]);
  const all = (members.results as TeamMemberRow[]).map(memberFromRow);
  return (groups.results as TeamGroupRow[]).map((g) => ({ id: g.id, title: g.title, members: all.filter((m) => m.groupId === g.id) }));
}

export const PHOTO_PREFIX = "/api/site/photos/";
export const photoKey = (photo: string) => (photo.startsWith(PHOTO_PREFIX) ? `site/team/${photo.slice(PHOTO_PREFIX.length)}` : null);

/** Cleans member fields sent by the admin panel. */
export function cleanMember(body: Record<string, unknown>, partial = false) {
  const out: Partial<{ name: string; role: string; photo: string; linkedin: string; email: string; groupId: string; visible: boolean }> = {};
  const str = (k: string, max: number) => (typeof body[k] === "string" ? (body[k] as string).trim().slice(0, max) : undefined);

  const name = str("name", 80);
  if (name !== undefined) out.name = name;
  if (!partial && !out.name) throw new HttpError(400, "Add the person's name.");
  if (out.name === "") throw new HttpError(400, "The name can't be empty.");

  const role = str("role", 80);
  if (role !== undefined) out.role = role;

  const photo = str("photo", 300);
  if (photo !== undefined) {
    if (photo && !/^\/images\/team\/[\w.-]+$/.test(photo) && !new RegExp(`^${PHOTO_PREFIX.replace(/\//g, "\\/")}[\\w-]+\\.(jpg|png|webp)$`).test(photo)) {
      throw new HttpError(400, "Upload the photo with the photo button.");
    }
    out.photo = photo;
  }

  const linkedin = str("linkedin", 300);
  if (linkedin !== undefined) {
    if (linkedin && !/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/[^\s"'<>]+$/i.test(linkedin)) throw new HttpError(400, "LinkedIn must be a https://linkedin.com/… link.");
    out.linkedin = linkedin;
  }

  const email = str("email", 254);
  if (email !== undefined) {
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email doesn't look right.");
    out.email = email.toLowerCase();
  }

  const groupId = str("groupId", 40);
  if (groupId !== undefined) out.groupId = groupId;
  if (typeof body.visible === "boolean") out.visible = body.visible;
  return out;
}
