import type { AdminContext } from "../../../_lib/env";
import { requireSuper } from "../../../_lib/auth";
import { errorResponse, json } from "../../../_lib/http";

/** GET /api/admin/backups: the nightly backups kept in R2, newest first. */
export const onRequestGet = async ({ env, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const list = await env.FILES.list({ prefix: "backups/", limit: 500 });
    const backups = list.objects
      .map((o) => ({ name: o.key.slice("backups/".length), size: o.size, uploaded: o.uploaded.toISOString() }))
      .sort((a, b) => b.name.localeCompare(a.name));
    return json({ backups });
  } catch (error) {
    return errorResponse(error);
  }
};
