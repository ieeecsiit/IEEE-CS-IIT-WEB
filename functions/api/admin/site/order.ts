import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json, readJson } from "../../../_lib/http";
import { audit } from "../../../_lib/forms-db";
import { requireSiteEditor } from "../../../_lib/auth";

/** POST /api/admin/site/order { groupId, ids }: the order members appear in on the About page. */
export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const body = await readJson<{ groupId?: string; ids?: unknown }>(request);
    const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 200) : [];
    if (!body.groupId || ids.length === 0) throw new HttpError(400, "Nothing to reorder.");
    await env.DB.batch([
      ...ids.map((id, index) => env.DB.prepare("UPDATE team_members SET sort = ? WHERE id = ? AND group_id = ?").bind(index + 1, id, body.groupId)),
      audit(env.DB, data.actor.email, "site.member.reorder", String(body.groupId)),
    ]);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
};
