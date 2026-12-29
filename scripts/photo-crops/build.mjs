// Sizes every player photo the same way and writes src/photoCrops.js.
//
//   node scripts/photo-crops/build.mjs
//
// Read-only against the database. It downloads every photo in player_photos
// to a temp folder, finds the face in each with the Mac's Vision framework
// (faces.js, run by osascript, so this only runs on a Mac), and works out how
// far to zoom and shift each photo so that every face is the same size and
// sits in the same spot of the round avatar. The photos themselves are never
// changed. src/PlayerPhoto.jsx applies the numbers when it draws one.
//
// The target is the San Jose set, which was shot well: the face box is 41
// percent of the circle's height and its middle sits 44 percent of the way
// down, with shoulders showing underneath.
//
// Run it again after new photos go up. A photo with no entry is drawn the old
// way, filling the circle from the top.

import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

const FACE = 0.41;        // face box height, as a share of the circle
const FACE_Y = 0.44;      // where the middle of the face sits, from the top
const FACE_Y_MAX = 0.54;  // how low it may sit when the photo is cut close

const src = readFileSync(join(root, "src", "supabase.js"), "utf8");
const url = src.match(/SUPABASE_URL = "([^"]+)"/)[1];
const key = src.match(/SUPABASE_ANON_KEY = "([^"]+)"/)[1];

const res = await fetch(url + "/rest/v1/player_photos?select=id,image_url&limit=5000", {
  headers: { apikey: key, Authorization: "Bearer " + key },
});
if (!res.ok) { console.error("Could not read player_photos:", res.status); process.exit(1); }
const rows = await res.json();

const dir = mkdtempSync(join(tmpdir(), "pcal-photos-"));
const idByFile = {};
for (const r of rows) {
  if (!r.image_url || !r.image_url.startsWith(url + "/storage/")) continue;
  const file = r.image_url.split("/").pop().split("?")[0];
  if (!/^[A-Za-z0-9_.-]+$/.test(file)) continue;
  const img = await fetch(r.image_url);
  if (!img.ok) continue;
  writeFileSync(join(dir, file), Buffer.from(await img.arrayBuffer()));
  idByFile[file] = r.id;
}

const faces = JSON.parse(execFileSync("osascript", ["-l", "JavaScript", join(here, "faces.js"), dir],
  { encoding: "utf8", maxBuffer: 1 << 26 }));

const crops = {};
const noFace = [];
const tight = [];
const round = (n) => Math.round(n * 1000) / 10;
for (const f of faces) {
  if (!f.fw) { noFace.push(idByFile[f.file] || f.file); continue; }
  const cx = f.x + f.fw / 2, cy = f.y + f.fh / 2;
  // Height and width of the whole photo, in circle diameters.
  let H = FACE / f.fh;
  let top = FACE_Y - cy * H;
  // The photo has to reach the bottom of the circle, or the shoulders float.
  // Slide it down first; if that drops the face too low, zoom in instead.
  if (top + H < 1) {
    top = 1 - H;
    if (cy * H + top > FACE_Y_MAX) {
      H = (1 - FACE_Y_MAX) / (1 - cy);
      top = 1 - H;
      tight.push(idByFile[f.file] || f.file);
    }
  }
  const W = H * (f.w / f.h);
  const left = 0.5 - cx * W;
  crops[f.file] = [round(W), round(left), round(top)];
}

const files = Object.keys(crops).sort();
const body = files.map(k => `  ${JSON.stringify(k)}: [${crops[k].join(", ")}],`).join("\n");
writeFileSync(join(root, "src", "photoCrops.js"),
`// Written by scripts/photo-crops/build.mjs. Do not edit by hand; run it again.
//
// One entry per photo file: [width, left, top], each a percentage of the
// round avatar it is drawn in. See src/PlayerPhoto.jsx.
export const PHOTO_CROPS = {
${body}
};
`);

console.log(`${files.length} photos sized.`);
if (noFace.length) console.log("No face found, left as they were:", noFace.join(", "));
if (tight.length) console.log("Cut too close to reach the target size, face stays larger:", tight.join(", "));
