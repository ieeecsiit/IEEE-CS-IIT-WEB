"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "./_lib/api";
import { Modal, Spinner } from "./_components/ui";

type Row = {
  day: string;
  source: string;
  visits: number;
  starts: number;
  submits: number;
};
type Data = {
  since: string;
  rows: Row[];
  responsesByDay: { day: string; count: number }[];
};

const SOURCE_LABELS: Record<string, string> = {
  wa: "WhatsApp",
  ig: "Instagram",
  li: "LinkedIn",
  fb: "Facebook",
  qr: "QR code",
  email: "Email",
  google: "Google",
  web: "Other websites",
  direct: "Direct / unknown",
};

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

const slDay = (date: Date) =>
  new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";

export function StatsDialog({
  open,
  onClose,
  formId,
  title,
}: {
  open: boolean;
  onClose: () => void;
  formId: string;
  title: string;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [range, setRange] = useState(30);
  const [hover, setHover] = useState<number | null>(null);
  // Mounted fresh each time it opens, so "today" is fixed for its lifetime.
  const [today] = useState(() => Date.now());

  useEffect(() => {
    api<Data>(`/forms/${formId}/stats`).then(setData, (e: Error) =>
      setError(e.message),
    );
  }, [formId]);

  const view = useMemo(() => {
    if (!data) return null;
    const days: string[] = [];
    for (let i = range - 1; i >= 0; i--)
      days.push(slDay(new Date(today - i * 86_400_000)));
    const first = days[0];
    const rows = data.rows.filter((r) => r.day >= first);
    const sum = (key: "visits" | "starts" | "submits") =>
      rows.reduce((n, r) => n + r[key], 0);
    const responses = new Map(data.responsesByDay.map((r) => [r.day, r.count]));
    const perDay = days.map((day) => ({ day, count: responses.get(day) ?? 0 }));
    const bySource = new Map<
      string,
      { visits: number; starts: number; submits: number }
    >();
    for (const r of rows) {
      const s = bySource.get(r.source) ?? { visits: 0, starts: 0, submits: 0 };
      s.visits += r.visits;
      s.starts += r.starts;
      s.submits += r.submits;
      bySource.set(r.source, s);
    }
    const sources = [...bySource.entries()].sort(
      (a, b) => b[1].visits - a[1].visits,
    );
    return {
      visits: sum("visits"),
      starts: sum("starts"),
      submitted: perDay.reduce((n, d) => n + d.count, 0),
      perDay,
      sources,
      max: Math.max(1, ...perDay.map((d) => d.count)),
    };
  }, [data, range, today]);

  const fmtDay = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
    });

  return (
    <Modal open={open} onClose={onClose} title={`Stats: ${title}`} wide>
      {error && <p className="m-0 text-[14px] text-red-700">{error}</p>}
      {!view && !error && (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}
      {view && (
        <div className="grid gap-5">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Time range"
          >
            {RANGES.map((r) => (
              <button
                key={r.days}
                type="button"
                aria-pressed={range === r.days}
                onClick={() => setRange(r.days)}
                className={`h-8 cursor-pointer rounded-full px-3 text-[13px] font-medium ring-1 transition-colors ${
                  range === r.days
                    ? "bg-ink text-white ring-ink"
                    : "ring-black/12 hover:bg-black/[0.04]"
                }`}
              >
                Last {r.label}
              </button>
            ))}
          </div>

          {/* Funnel as stat tiles: each step with its share of the step before. */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label="Opened the form" value={view.visits} />
            <Tile
              label="Started answering"
              value={view.starts}
              note={`${pct(view.starts, view.visits)} of visits`}
            />
            <Tile
              label="Submitted"
              value={view.submitted}
              note={`${pct(view.submitted, view.starts)} of starters`}
            />
            <Tile
              label="Visit → response"
              value={pct(view.submitted, view.visits)}
            />
          </div>

          <div>
            <p className="m-0 mb-2 text-[13px] font-semibold">
              Responses per day
            </p>
            <div className="relative">
              <div
                className="flex h-40 items-end gap-[2px] border-b border-black/15"
                onMouseLeave={() => setHover(null)}
              >
                {view.perDay.map((d, i) => (
                  <div
                    key={d.day}
                    className="flex h-full min-w-0 flex-1 items-end"
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    tabIndex={-1}
                  >
                    <div
                      className={`w-full rounded-t-[4px] transition-opacity ${hover !== null && hover !== i ? "opacity-50" : ""}`}
                      style={{
                        height: `${(d.count / view.max) * 100}%`,
                        minHeight: d.count ? 3 : 0,
                        background: "var(--color-ember)",
                      }}
                    />
                  </div>
                ))}
              </div>
              {hover !== null && (
                <div
                  className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-white shadow-lg"
                  style={{
                    left: `${((hover + 0.5) / view.perDay.length) * 100}%`,
                  }}
                >
                  {fmtDay(view.perDay[hover].day)}:{" "}
                  <strong>{view.perDay[hover].count}</strong>{" "}
                  {view.perDay[hover].count === 1 ? "response" : "responses"}
                </div>
              )}
              <div className="mt-1 flex justify-between text-[11px] text-ink/50">
                <span>{fmtDay(view.perDay[0].day)}</span>
                <span>
                  peak {view.max === 1 && view.submitted === 0 ? 0 : view.max} /
                  day
                </span>
                <span>Today</span>
              </div>
            </div>
            <table className="sr-only">
              <caption>Responses per day</caption>
              <tbody>
                {view.perDay.map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{d.day}</th>
                    <td>{d.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <p className="m-0 mb-2 text-[13px] font-semibold">
              Where people came from
            </p>
            {view.sources.length === 0 ? (
              <p className="m-0 text-[13px] text-ink/55">
                No visits counted in this range yet. Visits are counted from the
                day this feature went live.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-ink/55">
                      <th className="py-1.5 pr-3 font-medium">Source</th>
                      <th className="w-[40%] py-1.5 pr-3 font-medium">
                        Visits
                      </th>
                      <th className="py-1.5 pr-3 text-right font-medium">
                        Started
                      </th>
                      <th className="py-1.5 text-right font-medium">
                        Submitted
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.sources.map(([source, s]) => (
                      <tr key={source} className="border-t border-black/[0.06]">
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {SOURCE_LABELS[source] ?? source}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2">
                            <div
                              className="h-2 rounded-r-[4px]"
                              style={{
                                width: `${(s.visits / Math.max(1, view.sources[0][1].visits)) * 100}%`,
                                background: "var(--color-ember)",
                              }}
                            />
                            <span className="tabular-nums">{s.visits}</span>
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {s.starts}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {s.submits}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="m-0 text-[12px] leading-snug text-ink/45">
            Anonymous counts: no cookies and nothing about who visited. A person
            is counted once per browser tab. &ldquo;Submitted&rdquo; above is
            the real number of responses; per source it&apos;s counted by the
            browser, so it can be a little lower.
          </p>
        </div>
      )}
    </Modal>
  );
}

function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: number | string;
  note?: string;
}) {
  return (
    <div className="rounded-xl bg-black/[0.03] px-4 py-3">
      <p className="m-0 text-[12px] text-ink/55">{label}</p>
      <p className="m-0 mt-1 text-[26px] leading-none font-semibold tabular-nums">
        {value}
      </p>
      {note && <p className="m-0 mt-1 text-[11px] text-ink/50">{note}</p>}
    </div>
  );
}
