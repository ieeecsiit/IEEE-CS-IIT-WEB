"use client";

import { useCallback, useEffect, useState } from "react";
import { prepareImage } from "@/app/_components/forms/image-prep";
import { api, apiUpload, ApiError, timeAgo, type SiteGroup, type SiteMember } from "./_lib/api";
import { adminInput, Badge, Button, Card, Label, Modal, Spinner, useUi } from "./_components/ui";

/** Website → About page committee: add, edit, hide, reorder and remove people, with photos. */
export function SiteTeamView() {
  const { toast, confirm } = useUi();
  const [groups, setGroups] = useState<SiteGroup[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ member: Partial<SiteMember>; isNew: boolean } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; groupId: string } | null>(null);
  const [newSection, setNewSection] = useState("");

  const load = useCallback(
    () =>
      api<{ groups: SiteGroup[] }>("/site/team").then(
        (r) => {
          setGroups(r.groups);
          setError("");
        },
        (e: Error) => setError(e.message),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function saveOrder(group: SiteGroup, members: SiteMember[]) {
    setGroups((gs) => gs?.map((g) => (g.id === group.id ? { ...g, members } : g)) ?? gs);
    try {
      await api("/site/order", { method: "POST", body: { groupId: group.id, ids: members.map((m) => m.id) } });
    } catch (e) {
      toast((e as Error).message, "error");
      await load();
    }
  }

  function move(group: SiteGroup, index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= group.members.length) return;
    const members = [...group.members];
    [members[index], members[target]] = [members[target], members[index]];
    void saveOrder(group, members);
  }

  function drop(group: SiteGroup, overId: string) {
    if (!dragging || dragging.groupId !== group.id || dragging.id === overId) return;
    const members = [...group.members];
    const from = members.findIndex((m) => m.id === dragging.id);
    const to = members.findIndex((m) => m.id === overId);
    const [moved] = members.splice(from, 1);
    members.splice(to, 0, moved);
    setDragging(null);
    void saveOrder(group, members);
  }

  async function toggleVisible(member: SiteMember) {
    try {
      await api(`/site/members/${member.id}`, { method: "PATCH", body: { visible: !member.visible } });
      toast(member.visible ? `${member.name} is hidden from the About page` : `${member.name} is shown again`);
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function remove(member: SiteMember) {
    const ok = await confirm({
      title: `Remove ${member.name}?`,
      message: "They'll disappear from the About page. To keep them for later, hide them instead.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/site/members/${member.id}`, { method: "DELETE" });
      toast("Removed");
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function groupAction(body: Record<string, unknown>, method: "PATCH" | "DELETE" | "POST", done?: string) {
    try {
      await api("/site/groups", { method, body });
      if (done) toast(done);
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-2xl leading-tight font-semibold tracking-tight">About page committee</h1>
          <p className="m-0 mt-1 max-w-2xl text-sm text-ink/55">
            Changes show on the website&apos;s About page straight away. Drag cards (or use the arrows) to change the order; the page lays them out
            in a grid automatically.
          </p>
        </div>
        <a href="/about#team" target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium ring-1 ring-black/12 hover:bg-black/[0.03]">
          View About page ↗
        </a>
      </div>

      {error && <Card className="p-4 text-sm text-red-700">{error}</Card>}
      {!groups && !error && (
        <div className="flex items-center gap-3 py-12 text-ink/55">
          <Spinner /> Loading the committee…
        </div>
      )}

      {groups?.map((group, groupIndex) => (
        <Card key={group.id} className="mb-5 p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              aria-label="Section title"
              defaultValue={group.title}
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== group.title && groupAction({ id: group.id, title: e.target.value }, "PATCH", "Section renamed")}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-lg font-semibold outline-none hover:border-black/10 focus:border-brand"
            />
            <span className="text-[12px] text-ink/45">{group.members.length} people</span>
            <Button size="sm" variant="ghost" aria-label="Move section up" disabled={groupIndex === 0} onClick={() => groupAction({ id: group.id, move: -1 }, "PATCH")}>
              ↑
            </Button>
            <Button size="sm" variant="ghost" aria-label="Move section down" disabled={groupIndex === groups.length - 1} onClick={() => groupAction({ id: group.id, move: 1 }, "PATCH")}>
              ↓
            </Button>
            {group.members.length === 0 && (
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => groupAction({ id: group.id }, "DELETE", "Section removed")}>
                Remove section
              </Button>
            )}
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
            {group.members.map((member, index) => (
              <div
                key={member.id}
                draggable
                onDragStart={() => setDragging({ id: member.id, groupId: group.id })}
                onDragEnd={() => setDragging(null)}
                onDragOver={(e) => dragging?.groupId === group.id && e.preventDefault()}
                onDrop={() => drop(group, member.id)}
                className={`group relative flex cursor-grab flex-col overflow-hidden rounded-xl bg-white ring-1 transition active:cursor-grabbing ${
                  dragging?.id === member.id ? "opacity-40 ring-brand" : "ring-black/[0.08] hover:ring-black/20"
                } ${member.visible ? "" : "opacity-60"}`}
              >
                <div className="relative aspect-square bg-black/[0.04]">
                  {member.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={member.photo} alt="" className="size-full object-cover object-[50%_12%]" draggable={false} />
                  ) : (
                    <span className="grid size-full place-items-center text-3xl text-ink/25">👤</span>
                  )}
                  {!member.visible && (
                    <span className="absolute top-2 left-2">
                      <Badge>Hidden</Badge>
                    </span>
                  )}
                  <span className="absolute top-2 right-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
                    <button type="button" aria-label="Move earlier" disabled={index === 0} onClick={() => move(group, index, -1)} className="grid size-7 cursor-pointer place-items-center rounded-full bg-white/90 text-sm shadow disabled:opacity-30">
                      ←
                    </button>
                    <button
                      type="button"
                      aria-label="Move later"
                      disabled={index === group.members.length - 1}
                      onClick={() => move(group, index, 1)}
                      className="grid size-7 cursor-pointer place-items-center rounded-full bg-white/90 text-sm shadow disabled:opacity-30"
                    >
                      →
                    </button>
                  </span>
                </div>
                <div className="flex flex-1 flex-col px-3 pt-2.5 pb-2">
                  <span className="truncate text-sm font-semibold">{member.name}</span>
                  <span className="truncate text-[12px] text-ink/55">{member.role || "No position"}</span>
                  <div className="mt-2 flex gap-1">
                    <Button size="sm" variant="ghost" className="px-2" onClick={() => setEditing({ member, isNew: false })}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="px-2" onClick={() => toggleVisible(member)}>
                      {member.visible ? "Hide" : "Show"}
                    </Button>
                    <Button size="sm" variant="ghost" className="ml-auto px-2 text-red-600" onClick={() => remove(member)}>
                      ✕
                    </Button>
                  </div>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setEditing({ member: { groupId: group.id, visible: true }, isNew: true })}
              className="grid min-h-[220px] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-black/12 text-sm font-medium text-ink/55 transition hover:border-brand hover:text-ink"
            >
              <span className="text-center">
                <span className="block text-2xl">+</span>
                Add person
              </span>
            </button>
          </div>
        </Card>
      ))}

      {groups && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newSection.trim()) return;
            void groupAction({ title: newSection }, "POST", "Section added");
            setNewSection("");
          }}
          className="flex max-w-md gap-2"
        >
          <input className={adminInput} placeholder="New section, e.g. Advisors" value={newSection} onChange={(e) => setNewSection(e.target.value)} />
          <Button type="submit" disabled={!newSection.trim()}>
            Add section
          </Button>
        </form>
      )}

      {editing && groups && (
        <MemberDialog
          initial={editing.member}
          isNew={editing.isNew}
          groups={groups}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </>
  );
}

function MemberDialog({
  initial,
  isNew,
  groups,
  onClose,
  onSaved,
}: {
  initial: Partial<SiteMember>;
  isNew: boolean;
  groups: SiteGroup[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useUi();
  const [member, setMember] = useState<Partial<SiteMember>>(initial);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<SiteMember>) => setMember((m) => ({ ...m, ...patch }));

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      // Committee photos show at most ~400px wide: 1200px on the long side keeps them sharp on
      // high-resolution screens at a fraction of the download.
      const prepared = await prepareImage(file, { maxSide: 1200, keepIfUnder: 300 * 1024 });
      const { url } = await apiUpload<{ url: string }>("/site/photo", "photo", prepared);
      set({ photo: url });
    } catch (e) {
      toast((e as ApiError).message, "error");
    } finally {
      setUploading(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const body = { name: member.name, role: member.role, photo: member.photo ?? "", linkedin: member.linkedin ?? "", email: member.email ?? "", groupId: member.groupId, visible: member.visible ?? true };
    try {
      if (isNew) await api("/site/team", { method: "POST", body });
      else await api(`/site/members/${member.id}`, { method: "PATCH", body });
      toast(isNew ? `${member.name} added` : "Saved");
      onSaved();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={isNew ? "Add person" : `Edit ${initial.name}`} wide>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <div>
          <div className="relative aspect-square overflow-hidden rounded-xl bg-black/[0.04] ring-1 ring-black/[0.08]">
            {member.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={member.photo} alt="" className="size-full object-cover object-[50%_12%]" />
            ) : (
              <span className="grid size-full place-items-center text-4xl text-ink/25">👤</span>
            )}
            {uploading && (
              <span className="absolute inset-0 grid place-items-center bg-white/70">
                <Spinner />
              </span>
            )}
          </div>
          <label className="mt-2 flex h-9 cursor-pointer items-center justify-center rounded-lg text-[13px] font-medium ring-1 ring-black/12 hover:bg-black/[0.03]">
            {member.photo ? "Change photo" : "Upload photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
          <p className="m-0 mt-1 text-[11px] leading-snug text-ink/45">A square photo looks best. It&apos;s shrunk automatically.</p>
        </div>
        <div className="grid content-start gap-3">
          <div>
            <Label htmlFor="m-name">Name</Label>
            <input id="m-name" required className={adminInput} value={member.name ?? ""} onChange={(e) => set({ name: e.target.value })} maxLength={80} />
          </div>
          <div>
            <Label htmlFor="m-role">Position</Label>
            <input id="m-role" className={adminInput} placeholder="e.g. Chairperson" value={member.role ?? ""} onChange={(e) => set({ role: e.target.value })} maxLength={80} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="m-linkedin">LinkedIn</Label>
              <input id="m-linkedin" type="url" className={adminInput} placeholder="https://linkedin.com/in/…" value={member.linkedin ?? ""} onChange={(e) => set({ linkedin: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="m-email">Email</Label>
              <input id="m-email" type="email" className={adminInput} value={member.email ?? ""} onChange={(e) => set({ email: e.target.value })} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="m-group">Section</Label>
              <select id="m-group" className={adminInput} value={member.groupId} onChange={(e) => set({ groupId: e.target.value })}>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={member.visible ?? true} onChange={(e) => set({ visible: e.target.checked })} className="size-4 accent-[var(--color-ember)]" />
              Show on the About page
            </label>
          </div>
          {!isNew && initial.updatedAt && (
            <p className="m-0 text-[12px] text-ink/45">
              Last changed {timeAgo(initial.updatedAt)}
              {initial.updatedBy ? ` by ${initial.updatedBy}` : ""}
            </p>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving || uploading || !member.name?.trim()}>
              {saving ? <Spinner /> : isNew ? "Add to the About page" : "Save"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
