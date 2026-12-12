import type { PublicContext } from "../../_lib/env";
import { errorResponse, json } from "../../_lib/http";
import { formFromRow, type FormRow } from "../../_lib/forms-db";
import { formPath } from "../../../shared/forms";

/**
 * GET /api/site/home-cards: the cards shown on the home page. Each comes from a form whose
 * "Home page card" is turned on in the admin panel, while it takes responses or is scheduled to open.
 */
export const onRequestGet = async ({ env }: PublicContext) => {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM forms WHERE is_open = 1 ORDER BY updated_at DESC").all<FormRow>();
    const now = Date.now();
    const cards = results
      .map(formFromRow)
      .filter((form) => {
        const { settings } = form.definition;
        if (!settings.homeCard.enabled || form.slug === "contact") return false;
        const upcoming = settings.opensAt !== null && new Date(settings.opensAt).getTime() > now;
        return form.acceptingResponses || upcoming;
      })
      .map((form) => {
        const { settings } = form.definition;
        const card = settings.homeCard;
        return {
          slug: form.slug,
          href: formPath(form.slug),
          title: card.title || settings.title,
          text: card.text,
          buttonLabel: card.buttonLabel || "Register now",
          imageUrl: card.imageUrl || settings.bannerUrl,
          accentColor: settings.accentColor,
          opensAt: form.acceptingResponses ? null : settings.opensAt,
          closesAt: settings.closesAt,
        };
      });
    return json({ cards }, 200, { "cache-control": "public, max-age=60" });
  } catch (error) {
    return errorResponse(error);
  }
};
