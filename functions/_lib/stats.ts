/** Where a visit came from. Kept short: they're stored on every row. */
export const STAT_SOURCES = [
  "wa",
  "ig",
  "li",
  "fb",
  "qr",
  "email",
  "google",
  "web",
  "direct",
] as const;

/** The date in Sri Lanka (UTC+5:30), so "today" matches the committee's day. */
export const slDay = (date: Date) =>
  new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
