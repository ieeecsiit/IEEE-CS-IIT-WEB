import type { AdminContext } from "../../../_lib/env";
import { requireSuper } from "../../../_lib/auth";
import { errorResponse, HttpError } from "../../../_lib/http";

/** GET /api/admin/backups/:name: download one nightly backup. */
export const onRequestGet = async ({ env, params, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const name = String(params.name);
    if (!/^[\w.-]+\.json$/.test(name)) throw new HttpError(404, "Backup not found.");
    const object = await env.FILES.get(`backups/${name}`);
    if (!object) throw new HttpError(404, "Backup not found.");
    return new Response(object.body, {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"` },
    });
  } catch (error) {
    return errorResponse(error);
  }
};
