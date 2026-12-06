import type { PublicContext } from "../_lib/env";
import { formFromRow, type FormRow } from "../_lib/forms-db";
import { STAT_SOURCES } from "../_lib/stats";

/**
 * GET /f/:slug: the short link to share a form (posters, WhatsApp, Instagram).
 *
 * Link previews read the Open Graph tags here (the form's own title and description), and people
 * are sent straight on to the form with the opening animation. The page is the animation's orange,
 * so there's no white flash between the two.
 */
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function summary(intro: string) {
  const first = intro
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/^\s*[-*•]\s+/gm, "").replace(/\s+/g, " ").trim())
    .find(Boolean);
  if (!first) return "Apply online with the IEEE Computer Society Student Branch Chapter of IIT.";
  return first.length > 180 ? `${first.slice(0, 177).replace(/\s+\S*$/, "")}…` : first;
}

export const onRequestGet = async ({ env, params, request }: PublicContext) => {
  const origin = new URL(request.url).origin;
  const slug = String(params.slug).toLowerCase().slice(0, 60);
  // ?s=qr / wa / ig …: where the link was shared, for the form's stats.
  const s = new URL(request.url).searchParams.get("s") ?? "";
  const source = (STAT_SOURCES as readonly string[]).includes(s) ? s : "";
  let title = "Volunteer with IEEE CS SBC of IIT";
  let description = "Apply online with the IEEE Computer Society Student Branch Chapter of IIT.";
  let target = "/volunteer?intro";

  try {
    const row = await env.DB.prepare("SELECT * FROM forms WHERE slug = ?").bind(slug).first<FormRow>();
    if (row) {
      const form = formFromRow(row);
      const settings = form.definition.settings;
      title = settings.title;
      const upcoming = form.isOpen && settings.opensAt && new Date(settings.opensAt) > new Date();
      description = form.acceptingResponses
        ? summary(settings.intro)
        : upcoming
          ? `Opens ${new Date(settings.opensAt!).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Colombo" })} (Sri Lanka time). ${summary(settings.intro)}`.slice(0, 200)
          : settings.closedMessage || "This form is closed.";
      // Contact form: send people to the Contact page instead.
      target = slug === "contact" ? "/contact" : `/volunteer?f=${encodeURIComponent(form.slug)}&intro${source ? `&s=${source}` : ""}`;
    }
  } catch {
    // Database hiccup: still send people to the volunteer page.
  }

  const url = `${origin}/f/${encodeURIComponent(slug)}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | IEEE CS IIT</title>
<meta name="description" content="${escape(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="IEEE Computer Society SBC of IIT">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${escape(url)}">
<meta property="og:image" content="${origin}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(title)}">
<meta name="twitter:description" content="${escape(description)}">
<meta name="twitter:image" content="${origin}/og-image.png">
<meta name="theme-color" content="#ffa300">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${escape(target)}">
<style>html,body{margin:0;height:100%;background:#ffa300}</style>
<script>location.replace(${JSON.stringify(target)})</script>
</head>
<body><noscript><a href="${escape(target)}">Open the form</a></noscript></body>
</html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" },
  });
};
