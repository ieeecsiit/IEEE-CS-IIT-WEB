"use client";

import { useEffect, useState } from "react";
import { api, type Team } from "../_lib/api";

const TEAM_COLORS = ["bg-amber-100 text-amber-900", "bg-sky-100 text-sky-900", "bg-emerald-100 text-emerald-900", "bg-violet-100 text-violet-900", "bg-rose-100 text-rose-900", "bg-teal-100 text-teal-900", "bg-indigo-100 text-indigo-900", "bg-lime-100 text-lime-900"];

let cache: Promise<Team[]> | null = null;

/** Committee teams (PV, DH, IO, …), fetched once per page load. Call refreshTeams() after editing them. */
export function useTeams() {
  const [teams, setTeams] = useState<Team[]>([]);
  useEffect(() => {
    cache ??= api<{ teams: Team[] }>("/teams").then((r) => r.teams, () => []);
    let active = true;
    void cache.then((t) => active && setTeams(t));
    return () => {
      active = false;
    };
  }, []);
  return teams;
}

export function refreshTeams() {
  cache = null;
}

export function TeamChip({ id, teams, small }: { id: string; teams: Team[]; small?: boolean }) {
  const index = Math.max(0, teams.findIndex((t) => t.id === id));
  const team = teams.find((t) => t.id === id);
  return (
    <span
      title={team?.name ?? id}
      className={`inline-flex items-center rounded-full font-semibold ${small ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"} ${TEAM_COLORS[index % TEAM_COLORS.length]}`}
    >
      {id}
    </span>
  );
}

/** Tick boxes for choosing teams. */
export function TeamPicker({ value, onChange, teams }: { value: string[]; onChange: (teams: string[]) => void; teams: Team[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {teams.map((team) => {
        const on = value.includes(team.id);
        return (
          <button
            key={team.id}
            type="button"
            onClick={() => onChange(on ? value.filter((t) => t !== team.id) : [...value, team.id])}
            className={`cursor-pointer rounded-full px-3 py-1.5 text-[12px] font-medium ring-1 transition-colors ${
              on ? "bg-ink text-white ring-ink" : "bg-white text-ink/70 ring-black/12 hover:text-ink"
            }`}
          >
            <span className="font-semibold">{team.id}</span> <span className={on ? "text-white/70" : "text-ink/45"}>{team.name}</span>
          </button>
        );
      })}
      {teams.length === 0 && <span className="text-[13px] text-ink/45">No teams yet.</span>}
    </div>
  );
}
