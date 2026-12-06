import type { PublicContext } from "../../_lib/env";
import { errorResponse, json } from "../../_lib/http";
import { loadTeam } from "../../_lib/site-team";

/** GET /api/site/team: the committee shown on the About page (visible members only). */
export const onRequestGet = async ({ env }: PublicContext) => {
  try {
    const groups = (await loadTeam(env.DB, false))
      .filter((g) => g.members.length > 0)
      .map((g) => ({
        id: g.id,
        title: g.title,
        // Only what the page shows: no edit history.
        members: g.members.map(({ id, name, role, photo, linkedin, email }) => ({ id, name, role, photo, linkedin, email })),
      }));
    return json({ groups }, 200, { "cache-control": "public, max-age=30, stale-while-revalidate=300" });
  } catch (error) {
    return errorResponse(error);
  }
};
