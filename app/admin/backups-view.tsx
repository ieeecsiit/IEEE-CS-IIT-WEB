"use client";

import { useEffect, useState } from "react";
import { api, formatDate } from "./_lib/api";
import { Card, Spinner } from "./_components/ui";
import { UsageCard } from "./_components/usage-meter";
import { formatBytes } from "@/app/_components/forms/form-renderer";

type Backup = { name: string; size: number; uploaded: string };

export function BackupsView() {
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ backups: Backup[] }>("/backups").then(
      ({ backups }) => setBackups(backups),
      (e: Error) => setError(e.message),
    );
  }, []);

  return (
    <>
      <h1 className="m-0 mb-1 text-2xl leading-tight font-semibold tracking-tight">Backups</h1>
      <p className="m-0 mb-6 max-w-2xl text-sm leading-relaxed text-ink/60">
        Every night at 2:00 AM (Sri Lanka time) a full copy of all forms, responses and the activity log is saved to storage. The last 90 days are
        kept. Uploaded files (photos, CVs) are stored separately and aren&apos;t in these files; they stay in storage until a response or form is
        deleted.
      </p>

      <UsageCard />

      <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="m-0 text-sm font-semibold">Download a backup now</p>
          <p className="m-0 mt-1 text-[13px] text-ink/55">Everything as of this moment, as one JSON file. Keep it somewhere safe; it contains personal data.</p>
        </div>
        <a href="/api/admin/backup" className="inline-flex h-10 items-center rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-black">
          Download backup
        </a>
      </Card>

      <h2 className="m-0 mb-3 text-base font-semibold">Nightly backups</h2>
      {error && <Card className="p-4 text-sm text-red-700">{error}</Card>}
      {!backups && !error && (
        <div className="flex items-center gap-3 py-8 text-ink/55">
          <Spinner /> Loading…
        </div>
      )}
      {backups && (
        <Card className="divide-y divide-black/[0.06]">
          {backups.length === 0 && <p className="m-0 p-6 text-sm text-ink/55">No nightly backups yet. The first one runs tonight.</p>}
          {backups.map((b) => (
            <div key={b.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
              <span className="font-mono text-[13px]">{b.name}</span>
              <span className="text-[13px] text-ink/50">{formatBytes(b.size)}</span>
              <span className="text-[13px] text-ink/50">{formatDate(b.uploaded)}</span>
              <a href={`/api/admin/backups/${encodeURIComponent(b.name)}`} className="ml-auto text-[13px] font-medium text-ember underline">
                Download
              </a>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}
