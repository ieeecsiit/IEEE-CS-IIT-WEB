import "server-only";

import { executiveCommittee, standingCommittee } from "./team";
import type { TeamMember } from "./types";
import { SITE_URL } from "../_lib/seo";

export type TeamGroupData = { title: string; members: TeamMember[] };

/** The list bundled with the site, used if the live committee can't be fetched. */
export const fallbackTeam: TeamGroupData[] = [
  { title: "Executive Committee", members: executiveCommittee },
  { title: "Standing Committee Leads", members: standingCommittee },
];

type ApiGroup = { title: string; members: { name: string; role: string; photo: string; linkedin: string; email: string }[] };

let cached: Promise<TeamGroupData[]> | null = null;

/**
 * The committee as edited in the admin panel (Website), fetched once per build from the live site,
 * so the About page's HTML, structured data, sitemap and llms.txt stay current. The About page also
 * refreshes it in the browser, so edits show without waiting for a rebuild.
 */
export function getTeamGroups(): Promise<TeamGroupData[]> {
  cached ??= (async () => {
    try {
      const response = await fetch(`${SITE_URL}/api/site/team`, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) return fallbackTeam;
      const { groups } = (await response.json()) as { groups: ApiGroup[] };
      if (!Array.isArray(groups) || groups.length === 0) return fallbackTeam;
      return groups.map((g) => ({
        title: g.title,
        members: g.members.map((m) => ({ name: m.name, role: m.role, image: m.photo, linkedin: m.linkedin, email: m.email })),
      }));
    } catch {
      return fallbackTeam;
    }
  })();
  return cached;
}
