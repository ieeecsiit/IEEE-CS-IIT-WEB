"use client";

import { useEffect, useState } from "react";
import { TeamGroup } from "@/app/_components/team-grid";
import type { TeamMember } from "@/app/_data/types";

type Group = { title: string; members: TeamMember[] };
type ApiGroup = { title: string; members: { name: string; role: string; photo: string; linkedin: string; email: string }[] };

/**
 * The committee. The page is built with the list as it was at build time (so it's in the HTML for
 * search engines), then refreshed from the admin panel's live list, so edits show immediately.
 */
export function TeamSection({ initial }: { initial: Group[] }) {
  const [groups, setGroups] = useState(initial);

  useEffect(() => {
    let active = true;
    fetch("/api/site/team")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { groups: ApiGroup[] } | null) => {
        if (!active || !data?.groups?.length) return;
        setGroups(
          data.groups.map((g) => ({
            title: g.title,
            members: g.members.map((m) => ({ name: m.name, role: m.role, image: m.photo, linkedin: m.linkedin, email: m.email })),
          })),
        );
      })
      .catch(() => {
        // Keep the built-in list.
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {groups.map((group) => (
        <TeamGroup key={group.title} title={group.title} members={group.members} />
      ))}
    </>
  );
}
