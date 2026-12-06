import type { AdminContext } from "../../_lib/env";
import { requireSuper } from "../../_lib/auth";
import { errorResponse, json } from "../../_lib/http";
import { getUsage } from "../../_lib/budget";

/** GET /api/admin/usage: storage used against the free-tier caps. */
export const onRequestGet = async ({ env, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    return json(await getUsage(env.DB));
  } catch (error) {
    return errorResponse(error);
  }
};
