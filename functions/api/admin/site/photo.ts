import type { AdminContext } from "../../../_lib/env";
import { errorResponse, HttpError, json } from "../../../_lib/http";
import { requireSiteEditor } from "../../../_lib/auth";
import { checkUploadBudget, recordStorage } from "../../../_lib/budget";
import { sniff } from "../../../_lib/files";
import { PHOTO_PREFIX } from "../../../_lib/site-team";

const MAX = 5 * 1024 * 1024;

/** POST /api/admin/site/photo (multipart, field "photo"): uploads a committee photo, returns its URL. */
export const onRequestPost = async ({ env, request, data }: AdminContext) => {
  try {
    requireSiteEditor(data.actor);
    const body = await request.formData().catch(() => null);
    const file = body?.get("photo");
    if (!file || typeof file === "string") throw new HttpError(400, "Choose a photo.");
    const photo = file as unknown as File;
    if (photo.size > MAX) throw new HttpError(400, "The photo is too large (5 MB at most).");
    const type = sniff(new Uint8Array(await photo.slice(0, 16).arrayBuffer()), photo.name);
    if (!type || type.kind !== "image" || type.ext === "heic") throw new HttpError(400, "Use a JPG, PNG or WebP photo.");

    await checkUploadBudget(env, [photo]);
    const name = `${crypto.randomUUID()}.${type.ext}`;
    await env.FILES.put(`site/team/${name}`, photo.stream(), { httpMetadata: { contentType: type.contentType } });
    await recordStorage(env.DB, photo.size, 1);
    return json({ url: PHOTO_PREFIX + name });
  } catch (error) {
    return errorResponse(error);
  }
};
