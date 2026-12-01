// Stage the web app in www/ for the Android build (Capacitor copies www/ into the APK).
// The app lives in app/ and loads ../data, ../audio and ../img, so www/ keeps that layout and adds a root
// index.html that opens app/index.html.
//
//   node scripts/build-www.mjs      (or: npm run www)

import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WWW = join(ROOT, "www");
const PARTS = ["app", "data", "audio", "img"];

const INDEX = `<!doctype html>
<meta charset="utf-8">
<title>Dramaatje</title>
<script>location.replace("app/index.html" + location.hash)</script>
`;

rmSync(WWW, { recursive: true, force: true });
mkdirSync(WWW);
for (const part of PARTS) {
  cpSync(join(ROOT, part), join(WWW, part), { recursive: true, filter: (src) => basename(src) !== ".DS_Store" });
}
writeFileSync(join(WWW, "index.html"), INDEX);

const size = (dir) => readdirSync(dir).reduce((sum, name) => {
  const p = join(dir, name);
  const s = statSync(p);
  return sum + (s.isDirectory() ? size(p) : s.size);
}, 0);
console.log(`www/ ready: ${Math.round(size(WWW) / 1e6)} MB`);
