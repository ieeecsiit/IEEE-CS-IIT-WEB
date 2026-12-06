import imageSizes from "./app/_data/image-sizes.json";

/**
 * next/image loader for the static export. Images in public/images get smaller copies at build
 * time (scripts/image-variants.mjs, written to /_img/<width>/…), so a 70px icon doesn't download
 * a 512px file. Anything else (CMS photos, admin uploads) is used as it is.
 */
export const VARIANT_WIDTHS = [
  32, 64, 128, 256, 384, 640, 828, 1080, 1440, 1920,
];

const sizes: Record<string, number[]> = imageSizes;

export default function loader({ src, width }: { src: string; width: number }) {
  const original = sizes[src]?.[0];
  if (!original || !src.startsWith("/images/")) return src;
  const fit = VARIANT_WIDTHS.find((w) => w >= width) ?? width;
  // At or above the original size, the original is the best there is.
  return fit >= original ? `${src}?w=${width}` : `/_img/${fit}${src}`;
}
