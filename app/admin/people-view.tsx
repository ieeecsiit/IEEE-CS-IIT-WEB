"use client";

import { useCallback, useEffect, useState } from "react";
import { PERMISSION_LABELS, PERMISSIONS, type Permission } from "@/shared/permissions";
import { Avatar, useMe, type Navigate, type View } from "./admin-app";
import { api, ApiError, timeAgo, type FormSummary, type Person, type Role, type Team } from "./_lib/api";
import { adminInput, Badge, Button, Card, Label, Modal, Spinner, useUi } from "./_components/ui";
import { refreshTeams, TeamChip, TeamPicker, useTeams } from "./_components/teams";

export function PeopleView({ tab, navigate }: { tab: View; navigate: Navigate }) {
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-2xl leading-tight font-semibold tracking-tight">People</h1>
          <p className="m-0 mt-1 text-sm text-ink/55">Who can use the admin panel, their committee teams, and what roles mean.</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-black/[0.05] p-1">
          {(["people", "roles", "teams"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => navigate({ view: t })}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize ${tab === t ? "bg-white shadow-sm" : "text-ink/55 hover:text-ink"}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {tab === "roles" ? <RolesTab /> : tab === "teams" ? <TeamsTab /> : <PeopleTab navigate={navigate} />}
    </>
  );
}

// =============================================================================================
// People

function PeopleTab({ navigate }: { navigate: Navigate }) {
  const me = useMe();
  const teams = useTeams();
  const { toast, confirm } = useUi();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "revoked" | "super">("active");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [inviting, setInviting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api<{ users: Person[] }>("/users").then(
        (r) => {
          setPeople(r.users);
          setError("");
        },
        (e: Error) => setError(e.message),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const shown = (people ?? []).filter((p) => {
    if (statusFilter === "super" && !p.isSuperAdmin) return false;
    if ((statusFilter === "active" || statusFilter === "revoked") && p.status !== statusFilter) return false;
    if (teamFilter && !p.teams.includes(teamFilter)) return false;
    const q = search.trim().toLowerCase();
    return !q || p.email.includes(q) || p.name.toLowerCase().includes(q);
  });
  const pickedShown = shown.filter((p) => picked.has(p.email));
  const allPicked = shown.length > 0 && pickedShown.length === shown.length;

  async function bulk(action: string, extra: Record<string, unknown> = {}, confirmText?: string) {
    const emails = pickedShown.map((p) => p.email);
    if (emails.length === 0) return;
    if (confirmText && !(await confirm({ title: confirmText, message: `${emails.length} ${emails.length === 1 ? "person" : "people"} selected.`, confirmLabel: "Yes", danger: action === "revoke" || action === "removeAccess" }))) return;
    setBusy(true);
    try {
      await api("/users/bulk", { method: "POST", body: { emails, action, ...extra } });
      toast("Done");
      setPicked(new Set());
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const count = (status: string) => (people ?? []).filter((p) => (status === "super" ? p.isSuperAdmin : p.status === status)).length;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" placeholder="Search name or email…" className={`${adminInput} max-w-xs`} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Team" className={`${adminInput} w-auto max-w-[220px]`} value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
          <option value="">All teams</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.id} · {t.name}
            </option>
          ))}
        </select>
        <div className="flex gap-1">
          {(
            [
              ["active", `Active ${count("active")}`],
              ["super", `Super admins ${count("super")}`],
              ["revoked", `Revoked ${count("revoked")}`],
              ["all", "All"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-[12px] font-medium ${statusFilter === value ? "bg-ink text-white" : "bg-white text-ink/60 ring-1 ring-black/10"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="primary" className="ml-auto" onClick={() => setInviting(true)}>
          + Invite people
        </Button>
      </div>

      {pickedShown.length > 0 && (
        <div className="sticky top-14 z-30 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-white shadow-lg">
          <span className="text-sm font-medium">{pickedShown.length} selected</span>
          <select
            aria-label="Add team"
            disabled={busy}
            value=""
            onChange={(e) => e.target.value && bulk("addTeams", { teams: [e.target.value] })}
            className="h-8 rounded-lg bg-white/10 px-2 text-[13px] text-white outline-none [&>option]:text-ink"
          >
            <option value="">Add team…</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Remove team"
            disabled={busy}
            value=""
            onChange={(e) => e.target.value && bulk("removeTeams", { teams: [e.target.value] })}
            className="h-8 rounded-lg bg-white/10 px-2 text-[13px] text-white outline-none [&>option]:text-ink"
          >
            <option value="">Remove team…</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.name}
              </option>
            ))}
          </select>
          <button type="button" disabled={busy} onClick={() => bulk("revoke", {}, "Revoke access?")} className="h-8 cursor-pointer rounded-lg bg-red-500/90 px-3 text-[13px] font-medium hover:bg-red-500">
            Revoke access
          </button>
          <button type="button" disabled={busy} onClick={() => bulk("restore")} className="h-8 cursor-pointer rounded-lg bg-white/10 px-3 text-[13px] font-medium hover:bg-white/20">
            Restore
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => bulk("removeAccess", {}, "Remove them from every form?")}
            className="h-8 cursor-pointer rounded-lg bg-white/10 px-3 text-[13px] font-medium hover:bg-white/20"
          >
            Remove from all forms
          </button>
          {busy && <Spinner />}
          <button type="button" onClick={() => setPicked(new Set())} className="ml-auto cursor-pointer text-[13px] text-white/70 hover:text-white">
            Clear
          </button>
        </div>
      )}

      {error && <Card className="p-4 text-sm text-red-700">{error}</Card>}
      {!people && !error && (
        <div className="flex items-center gap-3 py-10 text-ink/55">
          <Spinner /> Loading people…
        </div>
      )}
      {people && (
        <Card className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-black/[0.08] text-[12px] tracking-wide text-ink/50 uppercase">
                <th className="w-10 py-2.5 pl-4">
                  <input
                    type="checkbox"
                    aria-label="Select all shown"
                    checked={allPicked}
                    onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((p) => p.email)))}
                    className="size-4 cursor-pointer accent-[var(--color-ember)]"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">Person</th>
                <th className="px-3 py-2.5 font-medium">Teams</th>
                <th className="px-3 py-2.5 font-medium max-md:hidden">Access</th>
                <th className="px-3 py-2.5 font-medium max-sm:hidden">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.email} onClick={() => navigate({ view: "profile", email: p.email })} className="cursor-pointer border-b border-black/[0.05] last:border-0 hover:bg-glow/30">
                  <td className="py-3 pl-4" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.email}`}
                      checked={picked.has(p.email)}
                      onChange={() =>
                        setPicked((cur) => {
                          const next = new Set(cur);
                          if (next.has(p.email)) next.delete(p.email);
                          else next.add(p.email);
                          return next;
                        })
                      }
                      className="size-4 cursor-pointer accent-[var(--color-ember)]"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar email={p.email} name={p.name} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {p.name || p.email.split("@")[0]}
                          {p.email === me.email && <span className="font-normal text-ink/45"> (you)</span>}
                        </div>
                        <div className="truncate text-[12px] text-ink/50">{p.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {p.teams.map((t) => (
                        <TeamChip key={t} id={t} teams={teams} />
                      ))}
                      {p.teams.length === 0 && <span className="text-[12px] text-ink/35">—</span>}
                    </div>
                  </td>
                  <td className="px-3 py-3 max-md:hidden">
                    {p.status === "revoked" ? (
                      <Badge tone="red">Revoked</Badge>
                    ) : p.isSuperAdmin ? (
                      <Badge tone="amber">Super admin</Badge>
                    ) : (
                      <span className="text-[13px] text-ink/60">
                        {p.formCount ?? 0} {p.formCount === 1 ? "form" : "forms"}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[13px] whitespace-nowrap text-ink/55 max-sm:hidden">{p.lastSeenAt ? timeAgo(p.lastSeenAt) : "Never signed in"}</td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-sm text-ink/50">
                    Nobody matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        onDone={() => {
          setInviting(false);
          void load();
        }}
      />
    </>
  );
}

function InviteDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const teams = useTeams();
  const { toast } = useUi();
  const [emails, setEmails] = useState("");
  const [chosenTeams, setChosenTeams] = useState<string[]>([]);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [forms, setForms] = useState<FormSummary[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [grants, setGrants] = useState<Record<string, string>>({}); // formId -> roleId
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void api<{ forms: FormSummary[] }>("/forms").then((r) => setForms(r.forms), () => {});
    void api<{ roles: Role[] }>("/roles").then((r) => setRoles(r.roles), () => {});
  }, [open]);

  const parsed = emails
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const invalid = parsed.filter((e) => !/^[^\s@]+@iit\.ac\.lk$/.test(e));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api<{ invited: number }>("/users", {
        method: "POST",
        body: {
          emails: parsed,
          teams: chosenTeams,
          superAdmin,
          forms: superAdmin ? [] : Object.entries(grants).filter(([, r]) => r).map(([formId, roleId]) => ({ formId, roleId })),
          message,
          notify,
        },
      });
      toast(`Invited ${result.invited} ${result.invited === 1 ? "person" : "people"}${notify ? ". They'll get an email." : ""}`);
      setEmails("");
      setChosenTeams([]);
      setSuperAdmin(false);
      setGrants({});
      setMessage("");
      onDone();
    } catch (e) {
      toast((e as ApiError).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite people" wide>
      <form onSubmit={submit} className="grid gap-4">
        <div>
          <Label htmlFor="invite-emails" hint="@iit.ac.lk accounts, separated by commas or new lines. You can paste a whole list.">
            Emails
          </Label>
          <textarea id="invite-emails" rows={3} className={`${adminInput} resize-y font-mono text-[13px]`} value={emails} onChange={(e) => setEmails(e.target.value)} />
          {invalid.length > 0 && <p className="m-0 mt-1 text-[12px] text-red-600">Not IIT accounts: {invalid.slice(0, 3).join(", ")}</p>}
          {parsed.length > 0 && invalid.length === 0 && <p className="m-0 mt-1 text-[12px] text-ink/50">{parsed.length} {parsed.length === 1 ? "person" : "people"}</p>}
        </div>
        <div>
          <Label>Committee teams</Label>
          <TeamPicker value={chosenTeams} onChange={setChosenTeams} teams={teams} />
        </div>
        <label className="flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm ring-1 ring-amber-200">
          <input type="checkbox" checked={superAdmin} onChange={(e) => setSuperAdmin(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-ember)]" />
          <span>
            <span className="font-medium">Make super admin</span>
            <span className="block text-[13px] text-ink/60">Sees and manages every form, people, roles, backups and the activity log. Only for the core committee.</span>
          </span>
        </label>
        {!superAdmin && forms.length > 0 && (
          <div>
            <Label hint="Optional. You can also share forms later from the form itself.">Share forms now</Label>
            <div className="divide-y divide-black/[0.06] rounded-lg ring-1 ring-black/[0.08]">
              {forms.map((f) => (
                <div key={f.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{f.title}</span>
                  <select aria-label={`Role on ${f.title}`} className={`${adminInput} w-auto max-w-[160px] py-1.5`} value={grants[f.id] ?? ""} onChange={(e) => setGrants({ ...grants, [f.id]: e.target.value })}>
                    <option value="">No access</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
        <div>
          <Label htmlFor="invite-message">Message (optional)</Label>
          <textarea id="invite-message" rows={2} className={`${adminInput} resize-y`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-4 accent-[var(--color-ember)]" />
            Email them from ieeecsofiit.forms@gmail.com
          </label>
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy || parsed.length === 0 || invalid.length > 0}>
              {busy ? <Spinner /> : "Invite"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// =============================================================================================
// Roles

function RolesTab() {
  const { toast, confirm } = useUi();
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Role>>({});
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");

  const load = useCallback(
    () =>
      api<{ roles: Role[] }>("/roles").then((r) => {
        setRoles(r.roles);
        setDrafts(Object.fromEntries(r.roles.map((role) => [role.id, role])));
      }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (id: string, p: Permission) =>
    setDrafts((d) => {
      const role = d[id];
      const has = role.permissions.includes(p);
      return { ...d, [id]: { ...role, permissions: has ? role.permissions.filter((x) => x !== p) : [...role.permissions, p] } };
    });

  async function save(role: Role) {
    try {
      await api(`/roles/${role.id}`, { method: "PATCH", body: { name: role.name, description: role.description, permissions: role.permissions } });
      toast(`Saved ${role.name}. Everyone with this role gets the change straight away.`);
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function remove(role: Role) {
    let replaceWith: string | undefined;
    if (role.inUse) {
      const other = roles?.find((r) => r.id !== role.id && r.id === "viewer") ?? roles?.find((r) => r.id !== role.id);
      const ok = await confirm({
        title: `Delete "${role.name}"?`,
        message: `${role.inUse} ${role.inUse === 1 ? "person has" : "people have"} this role. They'll be moved to "${other?.name}".`,
        confirmLabel: "Delete and move them",
        danger: true,
      });
      if (!ok) return;
      replaceWith = other?.id;
    } else if (!(await confirm({ title: `Delete "${role.name}"?`, message: "Nobody has this role.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api(`/roles/${role.id}`, { method: "DELETE", body: { replaceWith } });
      toast("Role deleted");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    try {
      await api("/roles", { method: "POST", body: { name: newName, description: "", permissions: ["responses.view"] } });
      setNewName("");
      setAdding(false);
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  if (!roles)
    return (
      <div className="flex items-center gap-3 py-10 text-ink/55">
        <Spinner /> Loading roles…
      </div>
    );

  return (
    <>
      <p className="m-0 mb-4 max-w-3xl text-sm leading-relaxed text-ink/60">
        A role is what someone can do on a form that&apos;s shared with them. Super admins can always do everything. Seeing contact details is
        added automatically to roles that can export or share, so details can&apos;t leak through a side door.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {roles.map((role) => {
          const draft = drafts[role.id] ?? role;
          const dirty = JSON.stringify(draft) !== JSON.stringify(role);
          return (
            <Card key={role.id} className="p-5">
              <div className="mb-3 flex items-start gap-3">
                <div className="grid flex-1 gap-2">
                  <input aria-label="Role name" className={`${adminInput} text-base font-semibold`} value={draft.name} onChange={(e) => setDrafts({ ...drafts, [role.id]: { ...draft, name: e.target.value } })} />
                  <textarea
                    aria-label="Description"
                    rows={2}
                    placeholder="What this role is for (shown when sharing)"
                    className={`${adminInput} resize-y`}
                    value={draft.description}
                    onChange={(e) => setDrafts({ ...drafts, [role.id]: { ...draft, description: e.target.value } })}
                  />
                </div>
                <span className="pt-2 text-[12px] whitespace-nowrap text-ink/45">{role.inUse ?? 0} people</span>
              </div>
              <div className="grid gap-1.5">
                {PERMISSIONS.map((p) => (
                  <label key={p} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-black/[0.03]">
                    <input type="checkbox" checked={draft.permissions.includes(p)} onChange={() => toggle(role.id, p)} className="mt-0.5 size-4 accent-[var(--color-ember)]" />
                    <span className="text-sm">
                      {PERMISSION_LABELS[p].label}
                      {PERMISSION_LABELS[p].hint && <span className="ml-1.5 text-[12px] text-ink/45">{PERMISSION_LABELS[p].hint}</span>}
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-3 flex justify-between gap-2 border-t border-black/[0.06] pt-3">
                <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => remove(role)}>
                  Delete role
                </Button>
                <div className="flex gap-2">
                  {dirty && (
                    <Button size="sm" variant="ghost" onClick={() => setDrafts({ ...drafts, [role.id]: role })}>
                      Undo
                    </Button>
                  )}
                  <Button size="sm" variant="primary" disabled={!dirty} onClick={() => save(draft)}>
                    Save
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <div className="mt-4">
        {adding ? (
          <form onSubmit={create} className="flex max-w-md gap-2">
            <input autoFocus className={adminInput} placeholder="Role name, e.g. Photographer" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <Button type="submit" variant="primary" disabled={!newName.trim()}>
              Add
            </Button>
            <Button onClick={() => setAdding(false)}>Cancel</Button>
          </form>
        ) : (
          <Button onClick={() => setAdding(true)}>+ New role</Button>
        )}
      </div>
    </>
  );
}

// =============================================================================================
// Teams

function TeamsTab() {
  const { toast, confirm } = useUi();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const load = useCallback(
    () =>
      api<{ teams: Team[] }>("/teams").then((r) => {
        setTeams(r.teams);
        setNames(Object.fromEntries(r.teams.map((t) => [t.id, t.name])));
        refreshTeams();
      }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    try {
      await api("/teams", { method: "POST", body: { id: code, name } });
      setCode("");
      setName("");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function rename(team: Team) {
    try {
      await api(`/teams/${team.id}`, { method: "PATCH", body: { name: names[team.id] } });
      toast("Saved");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function remove(team: Team) {
    if (!(await confirm({ title: `Delete ${team.id}?`, message: `"${team.name}" will be removed from everyone's profile.`, confirmLabel: "Delete", danger: true }))) return;
    try {
      await api(`/teams/${team.id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  if (!teams)
    return (
      <div className="flex items-center gap-3 py-10 text-ink/55">
        <Spinner /> Loading teams…
      </div>
    );

  return (
    <Card className="max-w-2xl p-5">
      <p className="m-0 mb-4 text-sm text-ink/60">Committee teams appear on profiles and invitations, and you can filter People by them.</p>
      <div className="grid gap-2">
        {teams.map((team) => (
          <div key={team.id} className="flex items-center gap-2">
            <TeamChip id={team.id} teams={teams} />
            <input aria-label={`${team.id} name`} className={adminInput} value={names[team.id] ?? ""} onChange={(e) => setNames({ ...names, [team.id]: e.target.value })} />
            <Button size="sm" disabled={names[team.id] === team.name || !names[team.id]?.trim()} onClick={() => rename(team)}>
              Save
            </Button>
            <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(team)}>
              Delete
            </Button>
          </div>
        ))}
      </div>
      <form onSubmit={add} className="mt-4 flex gap-2 border-t border-black/[0.06] pt-4">
        <input aria-label="Team code" className={`${adminInput} w-24 font-semibold uppercase`} placeholder="Code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
        <input aria-label="Team name" className={adminInput} placeholder="Team name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="primary" disabled={!code.trim() || !name.trim()}>
          Add team
        </Button>
      </form>
    </Card>
  );
}
