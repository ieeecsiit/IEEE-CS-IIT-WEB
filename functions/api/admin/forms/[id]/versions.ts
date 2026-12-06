import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, json, parseJson } from "../../../../_lib/http";
import { getFormRow } from "../../../../_lib/forms-db";
import { requireFormPermission } from "../../../../_lib/auth";
import { withDefaults, type FormDefinition } from "../../../../../shared/forms";

const MAX_VERSIONS = 100;

/**
 * GET /api/admin/forms/:id/versions: the form's saved versions, newest first (up to 100), with
 * each definition. Restoring happens in the editor: the old version is loaded as unsaved changes
 * and saved as a new version, so history is never rewritten.
 */
export const onRequestGet = async ({ env, params, data }: AdminContext) => {
  try {
    await requireFormPermission(
      env.DB,
      data.actor,
      String(params.id),
      "form.edit",
    );
    const row = await getFormRow(env.DB, String(params.id));
    const { results } = await env.DB.prepare(
      "SELECT version, definition, created_at, created_by FROM form_versions WHERE form_id = ? ORDER BY version DESC LIMIT ?",
    )
      .bind(row.id, MAX_VERSIONS)
      .all<{
        version: number;
        definition: string;
        created_at: string;
        created_by: string;
      }>();
    return json({
      current: row.version,
      versions: results.map((v) => {
        const parsed = parseJson<FormDefinition>(v.definition, {
          settings: {} as FormDefinition["settings"],
          sections: [],
        });
        return {
          version: v.version,
          createdAt: v.created_at,
          createdBy: v.created_by,
          definition: { ...parsed, settings: withDefaults(parsed.settings) },
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
};
