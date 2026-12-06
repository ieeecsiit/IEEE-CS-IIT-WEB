import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, now, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSiteEditor } from "../../../_lib/auth";
import { cleanMember, loadTeam } from "../../../_lib/site-team";

/**
 * The About page's committee (website editors and super admins).
 *   GET   every group and member, hidden ones too
 *   POST  { name, role, photo?, linkedin?, email?, groupId, visible? }  add a member at the end of the group
 */
export const onRequestGet = async ({ env, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    return json({ groups: await loadTeam(env.DB, true) });
  } catch (error) {
    return errorResponse(error);
  }
};

export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const fields = cleanMember(await readJson(request));
    const group = await env.DB.prepare("SELECT id FROM team_groups WHERE id = ?").bind(fields.groupId ?? "").first();
    if (!group) throw new HttpError(400, "Choose which committee they're in.");
    const max = await env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS s FROM team_members WHERE group_id = ?").bind(fields.groupId).first<{ s: number }>();
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO team_members (id, group_id, name, role, photo, linkedin, email, sort, visible, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        id,
        fields.groupId,
        fields.name,
        fields.role ?? "",
        fields.photo ?? "",
        fields.linkedin ?? "",
        fields.email ?? "",
        (max?.s ?? 0) + 1,
        fields.visible === false ? 0 : 1,
        now(),
        data.actor.email,
      ),
      audit(env.DB, data.actor.email, "site.member.add", id, `${fields.name} (${fields.role ?? ""})`),
    ]);
    return json({ ok: true, id }, 201);
  } catch (error) {
    return errorResponse(error);
  }
};
