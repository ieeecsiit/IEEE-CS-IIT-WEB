"use client";

import { useEffect, useState } from "react";
import { api } from "../_lib/api";
import { formatBytes } from "@/app/_components/forms/form-renderer";
import { Card } from "./ui";

export type Usage = { storedBytes: number; uploadsThisMonth: number; storageLimitBytes: number; monthlyUploadLimit: number };

export function useUsage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => {
    api<Usage>("/usage").then(setUsage, () => setUsage(null));
  }, []);
  return usage;
}

const share = (u: Usage) => Math.max(u.storedBytes / u.storageLimitBytes, u.uploadsThisMonth / u.monthlyUploadLimit);

/** Warning on the Forms page once storage is three-quarters full. Shows nothing until then. */
export function UsageWarning() {
  const usage = useUsage();
  if (!usage || share(usage) < 0.75) return null;
  const full = share(usage) >= 1;
  return (
    <Card className={`mb-4 p-4 text-sm ${full ? "bg-red-50 text-red-800 ring-red-200" : "bg-amber-50 text-amber-900 ring-amber-200"}`}>
      <strong>{full ? "File storage is full." : "File storage is almost full."}</strong>{" "}
      {full ? "New file uploads are being refused" : "Uploads will stop at the limit"} so the site stays free. Free up space by deleting old forms
      (export their responses first) or responses you no longer need. Details are on the Backups page.
    </Card>
  );
}

function Bar({ label, used, limit, detail }: { label: string; used: number; limit: number; detail: string }) {
  const fraction = Math.min(1, used / limit);
  const tone = fraction >= 1 ? "bg-red-500" : fraction >= 0.75 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-3 text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="text-ink/60 tabular-nums">{detail}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/[0.06]">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(fraction * 100, 1)}%` }} />
      </div>
    </div>
  );
}

/** Usage card on the Backups page. */
export function UsageCard() {
  const usage = useUsage();
  return (
    <Card className="mb-6 p-5">
      <p className="m-0 text-sm font-semibold">Free-tier usage</p>
      <p className="m-0 mt-1 mb-4 text-[13px] leading-relaxed text-ink/55">
        Everything runs on Cloudflare&apos;s free plans. File storage is the only part that could ever cost money, so the site stops accepting
        uploads before it reaches the free allowance. Nothing is charged.
      </p>
      {!usage ? (
        <p className="m-0 text-[13px] text-ink/50">Loading…</p>
      ) : (
        <div className="grid gap-4">
          <Bar
            label="Uploaded files"
            used={usage.storedBytes}
            limit={usage.storageLimitBytes}
            detail={`${formatBytes(usage.storedBytes)} of ${formatBytes(usage.storageLimitBytes)}`}
          />
          <Bar
            label="Uploads this month"
            used={usage.uploadsThisMonth}
            limit={usage.monthlyUploadLimit}
            detail={`${usage.uploadsThisMonth.toLocaleString()} of ${usage.monthlyUploadLimit.toLocaleString()}`}
          />
        </div>
      )}
    </Card>
  );
}
