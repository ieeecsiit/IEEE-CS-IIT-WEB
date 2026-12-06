// Writes smaller WebP copies of every image in app/_data/image-sizes.json to public/_img/<width>/…
// for the next/image loader (image-loader.ts). Runs before each build; unchanged images are skipped.

import { mkdir, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const sizes = JSON.parse(
  readFileSync(path.join(ROOT, "app", "_data", "image-sizes.json"), "utf8"),
);
// Keep in step with VARIANT_WIDTHS in image-loader.ts.
const WIDTHS = [32, 64, 128, 256, 384, 640, 828, 1080, 1440, 1920];

const mtime = (file) =>
  stat(file).then(
    (s) => s.mtimeMs,
    () => 0,
  );

let written = 0;
for (const [src, [width]] of Object.entries(sizes)) {
  if (!src.startsWith("/images/")) continue;
  const input = path.join(ROOT, "public", src);
  const sourceTime = await mtime(input);
  if (!sourceTime) continue;
  for (const w of WIDTHS.filter((w) => w < width)) {
    const output = path.join(ROOT, "public", "_img", String(w), src);
    if ((await mtime(output)) >= sourceTime) continue;
    await mkdir(path.dirname(output), { recursive: true });
    await sharp(input)
      .resize({ width: w })
      .webp({ quality: 78, effort: 5 })
      .toFile(output);
    written++;
  }
}
console.log(`image-variants: ${written} written`);
