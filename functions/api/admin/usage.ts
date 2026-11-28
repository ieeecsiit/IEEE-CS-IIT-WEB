import type { AdminContext } from "../../_lib/env";
import { errorResponse, json } from "../../_lib/http";
import { getUsage } from "../../_lib/budget";

/** GET /api/admin/usage: storage used against the free-tier caps. */
export const onRequestGet = async ({ env }: AdminContext) => {
  try {
    return json(await getUsage(env.DB));
  } catch (error) {
    return errorResponse(error);
  }
};
