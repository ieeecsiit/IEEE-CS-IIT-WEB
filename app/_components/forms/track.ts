/**
 * Anonymous form stats: one count per visit, first answer and submission, with where the person
 * came from. No cookies or identifiers; sessionStorage only stops one tab counting twice.
 */

type Source =
  "wa" | "ig" | "li" | "fb" | "qr" | "email" | "google" | "web" | "direct";
const SOURCES: Source[] = [
  "wa",
  "ig",
  "li",
  "fb",
  "qr",
  "email",
  "google",
  "web",
  "direct",
];

function fromReferrer(): Source {
  let host = "";
  try {
    host = document.referrer ? new URL(document.referrer).hostname : "";
  } catch {}
  if (!host || host === location.hostname) return "direct";
  if (/whatsapp|wa\.me/.test(host)) return "wa";
  if (/instagram/.test(host)) return "ig";
  if (/linkedin|lnkd\.in/.test(host)) return "li";
  if (/facebook|fb\.com|messenger/.test(host)) return "fb";
  if (/google\./.test(host)) return "google";
  if (/mail\./.test(host)) return "email";
  return "web";
}

/** The source for this form in this tab: the short link's ?s=, else the referrer. Remembered for the session. */
export function formSource(slug: string): Source {
  const key = `ieeecs-src:${slug}`;
  try {
    const saved = sessionStorage.getItem(key) as Source | null;
    if (saved && SOURCES.includes(saved)) return saved;
    const param = new URLSearchParams(location.search).get(
      "s",
    ) as Source | null;
    const source = param && SOURCES.includes(param) ? param : fromReferrer();
    sessionStorage.setItem(key, source);
    return source;
  } catch {
    return "direct";
  }
}

export function trackForm(slug: string, type: "visit" | "start" | "submit") {
  try {
    const once = `ieeecs-ev:${slug}:${type}`;
    if (sessionStorage.getItem(once)) return;
    sessionStorage.setItem(once, "1");
    const body = JSON.stringify({ type, source: formSource(slug) });
    const url = `/api/forms/${encodeURIComponent(slug)}/event`;
    if (
      !navigator.sendBeacon?.(
        url,
        new Blob([body], { type: "application/json" }),
      )
    ) {
      void fetch(url, {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
        keepalive: true,
      }).catch(() => {});
    }
  } catch {}
}
