import type { AdminContext } from "../../_lib/env";
import { requireSuper } from "../../_lib/auth";
import { errorResponse } from "../../_lib/http";
import { audit } from "../../_lib/forms-db";
import { dumpDatabase } from "../../_lib/backup";

/** GET /api/admin/backup: download everything (forms, versions, responses, activity) as one JSON file. */
export const onRequestGet = async ({ env, data }: AdminContext) => {
  try {
    requireSuper(data.actor);
    const dump = await dumpDatabase(env.DB);
    await audit(env.DB, data.email, "backup.download").run();
    return new Response(JSON.stringify(dump, null, 1), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="ieee-cs-forms-backup-${dump.createdAt.slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
};
