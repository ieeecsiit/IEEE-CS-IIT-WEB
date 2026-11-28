// Next.js's static export writes route-segment data as nested folders
// (out/about/__next.about/__PAGE__.txt), but the browser asks for a flat file name
// (/about/__next.about.__PAGE__.txt) when it prefetches a link. Without the flat copy every
// prefetch 404s and links do a full page reload instead of an instant client-side switch.
// This runs after `next build` and writes the flat copies next to the folders.
import { copyFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const OUT = new URL("../out/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
let copied = 0;

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    if (name.startsWith("__next.")) {
      for (const file of filesUnder(path)) {
        const flat = `${name}.${relative(path, file).split(sep).join(".")}`;
        copyFileSync(file, join(dir, flat));
        copied++;
      }
    } else {
      walk(path);
    }
  }
}

walk(OUT);
console.log(`fix-export-prefetch: wrote ${copied} prefetch files`);
