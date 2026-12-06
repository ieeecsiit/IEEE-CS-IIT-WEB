"use client";

import { useCallback, useEffect, useState } from "react";
import { ACTIONS } from "./activity-log";
import { Avatar, useMe, type Navigate } from "./admin-app";
import { api, formatDate, timeAgo, type AuditEntry, type Person, type Role } from "./_lib/api";
import { adminInput, Badge, Button, Card, Spinner, useUi } from "./_components/ui";
import { TeamChip, TeamPicker, useTeams } from "./_components/teams";

type Profile = {
  user: Person;
  access: { formId: string; formTitle: string; roleId: string; roleName: string; grantedBy: string; grantedAt: string }[];
  activity: AuditEntry[];
  changes: AuditEntry[];
};

export function ProfileView({ email, navigate }: { email: string; navigate: Navigate }) {
  const me = useMe();
  const teams = useTeams();
  const { toast, confirm } = useUi();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [editingTeams, setEditingTeams] = useState<string[] | null>(null);
  const [historyTab, setHistoryTab] = useState<"activity" | "changes">("activity");
  const self = email === me.email;

  const load = useCallback(
    () =>
      api<Profile>(`/users/${encodeURIComponent(email)}`).then(
        (p) => {
          setProfile(p);
          setName(p.user.name);
          setError("");
        },
        (e: Error) => setError(e.message),
      ),
    [email],
  );
  useEffect(() => {
    void load();
    if (me.isSuper) void api<{ roles: Role[] }>("/roles").then((r) => setRoles(r.roles), () => {});
  }, [load, me.isSuper]);

  async function patch(body: Record<string, unknown>, done: string) {
    try {
      await api(`/users/${encodeURIComponent(email)}`, { method: "PATCH", body });
      toast(done);
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function setRole(formId: string, roleId: string) {
    try {
      await api(`/forms/${formId}/access`, { method: "PATCH", body: { email, roleId } });
      toast("Role changed");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function removeForm(formId: string, title: string) {
    if (!(await confirm({ title: "Remove access?", message: `They won't be able to see "${title}" any more.`, confirmLabel: "Remove", danger: true }))) return;
    try {
      await api(`/forms/${formId}/access`, { method: "DELETE", body: { emails: [email] } });
      toast("Access removed");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  if (error) return <Card className="p-4 text-sm text-red-700">{error}</Card>;
  if (!profile)
    return (
      <div className="flex items-center gap-3 py-12 text-ink/55">
        <Spinner /> Loading profile…
      </div>
    );

  const { user } = profile;
  const history = historyTab === "activity" ? profile.activity : profile.changes;

  return (
    <>
      {me.isSuper && (
        <button type="button" onClick={() => navigate({ view: "people" })} className="mb-4 cursor-pointer text-sm text-ink/55 hover:text-ink">
          ← People
        </button>
      )}

      <Card className="mb-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar email={user.email} name={user.name} size={56} />
          <div className="min-w-[220px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {me.isSuper || self ? (
                <input
                  aria-label="Name"
                  className="min-w-0 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-xl font-semibold outline-none hover:border-black/10 focus:border-brand"
                  placeholder="Add a name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => name.trim() !== user.name && patch({ name }, "Name saved")}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <h1 className="m-0 text-xl font-semibold">{user.name || user.email}</h1>
              )}
              {user.isSuperAdmin && <Badge tone="amber">Super admin</Badge>}
              {!user.isSuperAdmin && user.canEditSite && <Badge tone="blue">Website editor</Badge>}
              {user.status === "revoked" && <Badge tone="red">Access revoked</Badge>}
            </div>
            <div className="mt-1 px-1 text-sm text-ink/55">{user.email}</div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[12px] text-ink/50">
              <span>Invited {formatDate(user.invitedAt, false)}{user.invitedBy && user.invitedBy !== "setup" ? ` by ${user.invitedBy}` : ""}</span>
              <span>{user.firstSeenAt ? `First signed in ${formatDate(user.firstSeenAt, false)}` : "Hasn't signed in yet"}</span>
              {user.lastSeenAt && <span>Last seen {timeAgo(user.lastSeenAt)}</span>}
            </div>
          </div>
          {me.isSuper && !self && (
            <div className="flex flex-wrap gap-2">
              {user.status === "active" ? (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () =>
                    (await confirm({ title: "Revoke access?", message: `${user.email} won't be able to sign in. Their shared forms are kept, so restoring brings everything back.`, confirmLabel: "Revoke", danger: true })) &&
                    patch({ status: "revoked" }, "Access revoked")
                  }
                >
                  Revoke access
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => patch({ status: "active" }, "Access restored")}>
                  Restore access
                </Button>
              )}
              <Button
                size="sm"
                onClick={async () =>
                  (await confirm({
                    title: user.isSuperAdmin ? "Remove super admin?" : "Make super admin?",
                    message: user.isSuperAdmin ? "They'll only see forms shared with them." : "They'll see and manage every form, people, roles and backups.",
                    confirmLabel: "Yes",
                  })) && patch({ superAdmin: !user.isSuperAdmin }, user.isSuperAdmin ? "No longer a super admin" : "Now a super admin")
                }
              >
                {user.isSuperAdmin ? "Remove super admin" : "Make super admin"}
              </Button>
              {!user.isSuperAdmin && (
                <Button
                  size="sm"
                  onClick={() => patch({ canEditSite: !user.canEditSite }, user.canEditSite ? "No longer a website editor" : "Now a website editor")}
                >
                  {user.canEditSite ? "Remove website editor" : "Make website editor"}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 border-t border-black/[0.06] pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-semibold">Committee teams</span>
            {me.isSuper && editingTeams === null && (
              <Button size="sm" variant="ghost" onClick={() => setEditingTeams(user.teams)}>
                Change
              </Button>
            )}
          </div>
          {editingTeams !== null ? (
            <div className="grid gap-3">
              <TeamPicker value={editingTeams} onChange={setEditingTeams} teams={teams} />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    await patch({ teams: editingTeams }, "Teams saved");
                    setEditingTeams(null);
                  }}
                >
                  Save teams
                </Button>
                <Button size="sm" onClick={() => setEditingTeams(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {user.teams.map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5 text-[13px]">
                  <TeamChip id={t} teams={teams} />
                  <span className="text-ink/60">{teams.find((x) => x.id === t)?.name}</span>
                </span>
              ))}
              {user.teams.length === 0 && <span className="text-[13px] text-ink/45">No team yet.</span>}
            </div>
          )}
        </div>
      </Card>

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <h2 className="m-0 mb-3 text-base font-semibold">Forms</h2>
          {user.isSuperAdmin ? (
            <p className="m-0 text-sm text-ink/60">Super admins can see and manage every form.</p>
          ) : profile.access.length === 0 ? (
            <p className="m-0 text-sm text-ink/55">No forms shared yet.{me.isSuper && " Open a form and use Share, or invite them again from People."}</p>
          ) : (
            <div className="divide-y divide-black/[0.06]">
              {profile.access.map((a) => (
                <div key={a.formId} className="flex flex-wrap items-center gap-3 py-2.5">
                  <button type="button" onClick={() => navigate({ form: a.formId, tab: "responses" })} className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm font-medium hover:text-ember">
                    {a.formTitle}
                    <span className="block text-[12px] font-normal text-ink/45">
                      Shared {timeAgo(a.grantedAt)} by {a.grantedBy}
                    </span>
                  </button>
                  {me.isSuper ? (
                    <>
                      <select aria-label="Role" className={`${adminInput} w-auto max-w-[160px] py-1.5`} value={a.roleId} onChange={(e) => setRole(a.formId, e.target.value)}>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => removeForm(a.formId, a.formTitle)}>
                        Remove
                      </Button>
                    </>
                  ) : (
                    <Badge>{a.roleName}</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="m-0 text-base font-semibold">History</h2>
            <div className="flex gap-1 rounded-lg bg-black/[0.05] p-0.5">
              {(
                [
                  ["activity", self ? "What I did" : "What they did"],
                  ["changes", self ? "Changes to my access" : "Changes to their access"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setHistoryTab(value)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-medium ${historyTab === value ? "bg-white shadow-sm" : "text-ink/55"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {history.length === 0 ? (
            <p className="m-0 text-sm text-ink/50">Nothing yet.</p>
          ) : (
            <ol className="m-0 grid max-h-[480px] list-none gap-0 overflow-y-auto p-0">
              {history.map((entry, i) => (
                <li key={i} className="relative border-l-2 border-black/[0.08] py-2 pl-4">
                  <span aria-hidden className="absolute top-3.5 -left-[5px] size-2 rounded-full bg-brand" />
                  <div className="text-sm">
                    {historyTab === "changes" && <span className="font-medium">{entry.actor} </span>}
                    <span className="text-ink/75">{ACTIONS[entry.action] ?? entry.action}</span>
                    {historyTab === "activity" && entry.target && /^(access|user)\./.test(entry.action) && <span className="font-medium"> {entry.target}</span>}
                  </div>
                  {entry.detail && <div className="text-[12px] text-ink/50">{entry.detail}</div>}
                  <div className="text-[11px] text-ink/40">{formatDate(entry.at)}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
