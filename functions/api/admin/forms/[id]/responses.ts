import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, json } from "../../../../_lib/http";
import { loadResponses, responseColumns } from "../../../../_lib/responses";
import { redactPersonal, requireFormPermission } from "../../../../_lib/auth";

/** GET /api/admin/forms/:id/responses: every response, with each form version they used. */
export const onRequestGet = async ({ env, params, data }: AdminContext) => {
  try {
    const permissions = await requireFormPermission(env.DB, data.actor, String(params.id), "responses.view");
    const result = await loadResponses(env.DB, String(params.id));
    const personal = permissions.has("responses.personal");
    return json({
      ...result,
      responses: personal ? result.responses : redactPersonal(result.responses, responseColumns(result.form.definition, result.versions)),
      permissions: [...permissions],
    });
  } catch (error) {
    return errorResponse(error);
  }
};
