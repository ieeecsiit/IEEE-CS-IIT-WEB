/**
 * Shrinks photos before upload: phone photos are often 5-12 MB, which is slow on mobile data and
 * fills storage. Images are resized to at most 2400px on the long side and saved as JPEG.
 *
 * iPhone HEIC photos: iOS already converts them to JPEG when the file picker's accept list has no
 * HEIC in it (see FILE_KIND_ACCEPT). If one still arrives (e.g. picked from a computer), browsers
 * that can decode it (Safari) convert it here; others upload the original, which the server
 * accepts and the admin panel offers as a download.
 */

const MAX_SIDE = 2400;
const KEEP_IF_UNDER = 1.5 * 1024 * 1024;

const isHeic = (file: File) => /hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Some browsers decode more formats through <img> than through createImageBitmap.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

export async function prepareImage(file: File, options: { maxSide?: number; keepIfUnder?: number } = {}): Promise<File> {
  const maxSide = options.maxSide ?? MAX_SIDE;
  const keepIfUnder = options.keepIfUnder ?? KEEP_IF_UNDER;
  const heic = isHeic(file);
  if (!heic && !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;

  let image: ImageBitmap | HTMLImageElement;
  try {
    image = await decode(file);
  } catch {
    return file; // can't decode here (e.g. HEIC in Chrome): send as is
  }

  const width = "naturalWidth" in image ? image.naturalWidth : image.width;
  const height = "naturalHeight" in image ? image.naturalHeight : image.height;
  if (!width || !height) return file;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (!heic && scale === 1 && file.size <= keepIfUnder) return file;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  context.fillStyle = "#fff"; // transparent PNGs become white, not black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  if ("close" in image) image.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob || (!heic && blob.size >= file.size)) return file;
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
}
