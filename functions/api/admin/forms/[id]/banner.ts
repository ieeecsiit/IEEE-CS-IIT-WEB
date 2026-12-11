import type { AdminContext } from "../../../../_lib/env";
import { errorResponse, HttpError, json } from "../../../../_lib/http";
import { requireFormPermission } from "../../../../_lib/auth";
import { checkUploadBudget, recordStorage } from "../../../../_lib/budget";
import { sniff } from "../../../../_lib/files";
import { BANNER_PREFIX } from "../../../../../shared/forms";

const MAX = 5 * 1024 * 1024;

/**
 * POST /api/admin/forms/:id/banner (multipart, field "banner"): uploads a banner image for the
 * form's page and returns its URL. The form keeps the URL in its settings when it is saved.
 */
export const onRequestPost = async ({ env, params, request, data }: AdminContext) => {
  try {
    await requireFormPermission(env.DB, data.actor, String(params.id), "form.edit");
    const body = await request.formData().catch(() => null);
    const file = body?.get("banner");
    if (!file || typeof file === "string") throw new HttpError(400, "Choose an image.");
    const image = file as unknown as File;
    if (image.size > MAX) throw new HttpError(400, "The image is too large (5 MB at most).");
    const type = sniff(new Uint8Array(await image.slice(0, 16).arrayBuffer()), image.name);
    if (!type || type.kind !== "image" || type.ext === "heic") throw new HttpError(400, "Use a JPG, PNG or WebP image.");

    await checkUploadBudget(env, [image]);
    const name = `${crypto.randomUUID()}.${type.ext}`;
    await env.FILES.put(`site/banners/${name}`, image.stream(), { httpMetadata: { contentType: type.contentType } });
    await recordStorage(env.DB, image.size, 1);
    return json({ url: BANNER_PREFIX + name });
  } catch (error) {
    return errorResponse(error);
  }
};
