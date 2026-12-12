"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar, useMe } from "./admin-app";
import { api, ApiError, timeAgo, type AccessPerson, type Role } from "./_lib/api";
import { adminInput, Button, Label, Modal, Spinner, useUi } from "./_components/ui";
import { TeamChip, TeamPicker, useTeams } from "./_components/teams";

type Data = { people: AccessPerson[]; superAdmins: { email: string; name: string }[]; roles: Role[] };

/** Google Forms-style sharing: invite IIT emails with a role, change roles, remove people. */
export function ShareDialog({ open, onClose, formId, formTitle }: { open: boolean; onClose: () => void; formId: string; formTitle: string }) {
  const me = useMe();
  const teams = useTeams();
  const { toast, confirm } = useUi();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [emails, setEmails] = useState("");
  const [roleId, setRoleId] = useState("reviewer");
  const [newTeams, setNewTeams] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api<Data>(`/forms/${formId}/access`).then(
        (d) => {
          setData(d);
          setError("");
          if (!d.roles.some((r) => r.id === roleId && r.grantable)) setRoleId(d.roles.find((r) => r.grantable)?.id ?? "");
        },
        (e: Error) => setError(e.message),
      ),
    [formId, roleId],
  );

  useEffect(() => {
    if (open) void load();
    // Load once per opening; `load` changes with roleId on purpose only for the fallback above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, formId]);

  const parsed = emails
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const invalid = parsed.filter((e) => !/^[^\s@]+@iit\.ac\.lk$/.test(e));

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    if (parsed.length === 0 || invalid.length) return;
    setBusy(true);
    try {
      const result = await api<{ shared: number; skippedSuperAdmins: string[] }>(`/forms/${formId}/access`, {
        method: "POST",
        body: { emails: parsed, roleId, teams: newTeams, message, notify },
      });
      toast(
        `Shared with ${result.shared} ${result.shared === 1 ? "person" : "people"}${notify && result.shared ? ". They'll get an email." : ""}` +
          (result.skippedSuperAdmins.length ? ` (${result.skippedSuperAdmins.length} already super admin)` : ""),
      );
      setEmails("");
      setMessage("");
      await load();
    } catch (e) {
      toast((e as ApiError).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(person: AccessPerson, newRole: string) {
    try {
      await api(`/forms/${formId}/access`, { method: "PATCH", body: { email: person.email, roleId: newRole } });
      toast(`${person.name || person.email} is now ${data?.roles.find((r) => r.id === newRole)?.name}`);
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function remove(person: AccessPerson) {
    const ok = await confirm({
      title: "Remove access?",
      message: `${person.name || person.email} won't be able to see "${formTitle}" any more.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/forms/${formId}/access`, { method: "DELETE", body: { emails: [person.email] } });
      toast("Access removed");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const grantable = data?.roles.filter((r) => r.grantable) ?? [];
  const selectedRole = data?.roles.find((r) => r.id === roleId);

  return (
    <Modal open={open} onClose={onClose} title={`Share "${formTitle}"`} wide>
      {error && <p className="m-0 mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!data && !error && (
        <div className="flex items-center gap-2 py-6 text-sm text-ink/55">
          <Spinner /> Loading…
        </div>
      )}
      {data && (
        <>
          <form onSubmit={invite} className="grid gap-3 rounded-xl bg-black/[0.025] p-4">
            <div>
              <Label htmlFor="share-emails" hint="IIT emails, separated by commas or new lines.">
                Add people
              </Label>
              <textarea
                id="share-emails"
                rows={2}
                className={`${adminInput} resize-y font-mono text-[13px]`}
                placeholder="name.2024xxxx@iit.ac.lk"
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
              />
              {invalid.length > 0 && <p className="m-0 mt-1 text-[12px] text-red-600">Only @iit.ac.lk accounts can be invited: {invalid.slice(0, 3).join(", ")}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
              <div>
                <Label htmlFor="share-role">Role</Label>
                <select id="share-role" className={adminInput} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                  {grantable.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <p className="m-0 self-end pb-2 text-[12px] leading-snug text-ink/55">{selectedRole?.description}</p>
            </div>
            {me.isSuper && (
              <div>
                <Label hint="Added to new people's profiles. Existing people keep theirs.">Committee teams</Label>
                <TeamPicker value={newTeams} onChange={setNewTeams} teams={teams} />
              </div>
            )}
            <div>
              <Label htmlFor="share-message">Message (optional)</Label>
              <textarea id="share-message" rows={2} className={`${adminInput} resize-y`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-4 accent-[var(--color-ember)]" />
                Email them from ieeecsofiit.forms@gmail.com
              </label>
              <Button type="submit" variant="primary" disabled={busy || parsed.length === 0 || invalid.length > 0 || !roleId}>
                {busy ? <Spinner /> : `Share${parsed.length > 1 ? ` with ${parsed.length}` : ""}`}
              </Button>
            </div>
          </form>

          <h3 className="m-0 mt-5 mb-2 text-sm font-semibold">People with access</h3>
          <div className="max-h-[40vh] divide-y divide-black/[0.06] overflow-y-auto rounded-xl ring-1 ring-black/[0.08]">
            {data.people.map((person) => {
              const canTouch = me.isSuper || data.roles.find((r) => r.id === person.roleId)?.grantable;
              return (
                <div key={person.email} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <Avatar email={person.email} name={person.name} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {person.name || person.email}
                      {person.email === me.email && <span className="font-normal text-ink/45"> (you)</span>}
                      {person.status === "revoked" && <span className="ml-1.5 text-[11px] font-semibold text-red-600">REVOKED</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[12px] text-ink/50">
                      {person.name && <span className="truncate">{person.email}</span>}
                      {person.teams.map((t) => (
                        <TeamChip key={t} id={t} teams={teams} small />
                      ))}
                      <span>{person.lastSeenAt ? `· seen ${timeAgo(person.lastSeenAt)}` : "· hasn't signed in yet"}</span>
                    </div>
                  </div>
                  <select
                    aria-label="Role"
                    disabled={!canTouch || person.email === me.email}
                    className={`${adminInput} w-auto max-w-[160px] py-1.5`}
                    value={person.roleId}
                    onChange={(e) => changeRole(person, e.target.value)}
                  >
                    {data.roles.map((r) => (
                      <option key={r.id} value={r.id} disabled={!r.grantable}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  {canTouch && person.email !== me.email && (
                    <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => remove(person)}>
                      Remove
                    </Button>
                  )}
                </div>
              );
            })}
            {data.superAdmins.map((s) => (
              <div key={s.email} className="flex items-center gap-3 bg-black/[0.015] px-3 py-2">
                <Avatar email={s.email} name={s.name} size={24} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink/60">{s.name || s.email}</span>
                <span className="text-[12px] font-medium text-ink/45">Super admin</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        </>
      )}
    </Modal>
  );
}
