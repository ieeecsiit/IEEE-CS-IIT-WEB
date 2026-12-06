import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../../_lib/http";
import { audit, deleteFiles } from "../../../../_lib/forms-db";
import { requireSiteEditor } from "../../../../_lib/auth";
import { recordStorage } from "../../../../_lib/budget";
import { cleanMember, photoKey, type TeamMemberRow } from "../../../../_lib/site-team";

async function getMember(db: D1Database, id: string) {
  const row = await db.prepare("SELECT * FROM team_members WHERE id = ?").bind(id).first<TeamMemberRow>();
  if (!row) throw new HttpError(404, "That person isn't on the committee list any more.");
  return row;
}

/** Deletes an uploaded photo from R2 (static /images/team photos are left alone). */
async function removePhoto(env: AdminContext["env"], photo: string) {
  const key = photoKey(photo);
  if (!key) return;
  const head = await env.FILES.head(key);
  await deleteFiles(env.FILES, [key]);
  if (head) await recordStorage(env.DB, -head.size);
}

/** PATCH: change any field, including moving to another group. */
export const onRequestPatch = async ({ env, params, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const row = await getMember(env.DB, String(params.id));
    const fields = cleanMember(await readJson(request), true);
    if (fields.groupId && fields.groupId !== row.group_id) {
      const group = await env.DB.prepare("SELECT id FROM team_groups WHERE id = ?").bind(fields.groupId).first();
      if (!group) throw new HttpError(400, "That committee doesn't exist.");
    }
    const next = {
      name: fields.name ?? row.name,
      role: fields.role ?? row.role,
      photo: fields.photo ?? row.photo,
      linkedin: fields.linkedin ?? row.linkedin,
      email: fields.email ?? row.email,
      groupId: fields.groupId ?? row.group_id,
      visible: fields.visible ?? row.visible === 1,
    };
    let sort = row.sort;
    if (next.groupId !== row.group_id) {
      const max = await env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS s FROM team_members WHERE group_id = ?").bind(next.groupId).first<{ s: number }>();
      sort = (max?.s ?? 0) + 1;
    }
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE team_members SET name = ?, role = ?, photo = ?, linkedin = ?, email = ?, group_id = ?, visible = ?, sort = ?, updated_at = ?, updated_by = ? WHERE id = ?",
      ).bind(next.name, next.role, next.photo, next.linkedin, next.email, next.groupId, next.visible ? 1 : 0, sort, now(), data.actor.email, row.id),
      audit(env.DB, data.actor.email, "site.member.update", row.id, next.name),
    ]);
    if (next.photo !== row.photo) await removePhoto(env, row.photo);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestDelete = async ({ env, params, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const row = await getMember(env.DB, String(params.id));
    await env.DB.batch([
      env.DB.prepare("DELETE FROM team_members WHERE id = ?").bind(row.id),
      audit(env.DB, data.actor.email, "site.member.remove", row.id, `${row.name} (${row.role})`),
    ]);
    await removePhoto(env, row.photo);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
