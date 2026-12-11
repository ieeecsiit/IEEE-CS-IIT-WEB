import type { PublicContext } from "../../../_lib/env";
import { errorResponse, HttpError } from "../../../_lib/http";

/** GET /api/site/banners/:key: form banner images uploaded in the admin panel. Public; keys never change, so cached for a year. */
export const onRequestGet = async ({ env, params }: PublicContext) => {
  try {
    const key = String(params.key);
    if (!/^[\w-]+\.(jpg|png|webp)$/.test(key)) throw new HttpError(404, "Not found.");
    const object = await env.FILES.get(`site/banners/${key}`);
    if (!object) throw new HttpError(404, "Not found.");
    return new Response(object.body, {
      headers: {
        "content-type": object.httpMetadata?.contentType ?? "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
};
