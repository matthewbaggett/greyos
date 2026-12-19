#!/usr/bin/env node
// Sync the cloud shaders and presets of the Win-TC live wallpaper into src/live/vendor/.
//
//   node scripts/sync-win-tc.mjs <path to a win-tc checkout> <ref>
//   node scripts/sync-win-tc.mjs ~/win-tc d5df6fa
//
// The site does not keep its own copy of the scene code. This script reads the files with
// "git show <ref>:path", so only committed code is used, and it writes the commit into the
// header of each file. The changes it makes are listed in PATCHES below, and nothing else.
// Files:
//   shaders/clouds.frag   the scene shader (shared by clouds.html, the Go demo and the wallpaper)
//   shaders/quad.vert     the full-screen quad
//   shaders/rain.frag     rain, drops, fog and falling snow (second pass)
//   layers/32-birds.frag  the birds layer of the wallpaper (GLSL ES 1.00)
//   noise.js              the cloud noise tile
//   go/clouds/params.go   the default value of each parameter
//   go/clouds/schedule.go the flag palettes
//   go/cmd/clouds-gl/main.go + tour.go   the defaults() of the app, and the weather keys (tourKeys)
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const [repo, ref] = process.argv.slice(2);
if (!repo || !ref) { console.error("usage: sync-win-tc.mjs <win-tc checkout> <ref>"); process.exit(2); }
const R = "wallpaper/clouds/";
const commit = execFileSync("git", ["-C", repo, "rev-parse", "--short=10", ref], { encoding: "utf8" }).trim();
const show = p => execFileSync("git", ["-C", repo, "show", `${commit}:${R}${p}`], { encoding: "utf8", maxBuffer: 1 << 26 });
const out = resolve(import.meta.dirname, "../src/live/vendor");
mkdirSync(out, { recursive: true });
const hdr = (cm, from) => `${cm} Generated from win-tc ${commit} (${R}${from}) by scripts/sync-win-tc.mjs. Do not edit by hand.\n`;
const write = (name, text) => writeFileSync(resolve(out, name), text);

// ---- the patches. Each one is a plain text replacement. This list is the whole difference. ----
// 1. The ground picture of the desktop is a photo. The site draws its own hill, so the sampler
//    is called uGround here (the picture of the ground), and the comments do not name the photo.
// 2. The site has a plain blue sky as an option. The shader gets the uniform uBlue (0 = the
//    flag, 1 = a blue sky gradient). It is the only new code in the scene shader.
const SCENE_PATCHES = [
  [/uBliss/g, "uGround"],
  [/over the Bliss hill and the greyOS flag/, "over a hill and the greyOS flag"],
  [/flag \(or the Bliss sky\)/, "flag (or the picture sky)"],
  [/uniform vec3 uGroundTint, uSkyTint;/, "uniform vec3 uGroundTint, uSkyTint;\nuniform float uBlue; // site: 0 = the flag sky, 1 = a plain blue sky"],
  [/(  vec3 sky = mix\(fl, pic, uSkyMode\) \* uSkyTint;)/,
    "  // site: a plain blue sky, pale at the horizon and deeper overhead\n" +
    "  fl = mix(fl, mix(vec3(0.72, 0.86, 0.97), vec3(0.10, 0.38, 0.84), pow(clamp(d.z * 1.7, 0.0, 1.0), 0.55)), uBlue);\n$1"],
];
function patch(src, list, label) {
  for (const [re, to] of list) {
    if (!re.test(src)) throw new Error(`${label}: patch did not match: ${re}`);
    src = src.replace(re, to);
  }
  if (/bliss/i.test(src)) throw new Error(`${label}: the word "bliss" is still in the file`);
  return src;
}

write("clouds.frag", patch(show("shaders/clouds.frag"), SCENE_PATCHES, "clouds.frag").replace(/^/, hdr("//", "shaders/clouds.frag")).replace(/^(\/\/.*\n)(#version[^\n]*\n)/, "$2$1"));
write("quad.vert", show("shaders/quad.vert").replace(/^(#version[^\n]*\n)/, `$1${hdr("//", "shaders/quad.vert")}`));
write("rain.frag", patch(show("shaders/rain.frag"), [], "rain.frag").replace(/^(#version[^\n]*\n)/, `$1${hdr("//", "shaders/rain.frag")}`));
write("birds.layer.frag", patch(show("layers/32-birds.frag"), [], "32-birds.frag").replace(/^/, hdr("//", "layers/32-birds.frag")));
write("noise.js", hdr("//", "noise.js") + show("noise.js").replace(/^"use strict";\n/m, "") + "\nexport { TEX_N, bakeNoiseRGBA };\n");

// ---- numbers from the Go source ----
const num = s => {
  s = s.trim().replace(/0x([0-9a-f]{2})\s*\/\s*255\.0/gi, (_, h) => String(parseInt(h, 16) / 255));
  if (!/^[-+0-9.e*\/ ()]+$/i.test(s)) throw new Error(`not a number: ${s}`);
  return Function(`"use strict";return (${s})`)();
};
const params = {}; // Go field name -> default value
const flags = {};  // Go field name -> flag name
const goParams = show("go/clouds/params.go");
for (const m of goParams.matchAll(/f\(&p\.(\w+), "([\w-]+)", ([^,]+),/g)) { params[m[1]] = num(m[3]); flags[m[1]] = m[2]; }
for (const m of goParams.matchAll(/p\.(CloudCol|ShadeCol|SunCol) = \[3\]float64\{([^}]*)\}/g)) params[m[1]] = m[2].split(",").map(num);

const main = show("go/cmd/clouds-gl/main.go");
// Statements: "a.x, a.y = 1, 2", "p.X = 1" and "rgb(&p.SunCol, r, g, b)". Names lose their a. / p. / a.p. prefix.
const key = s => s.trim().replace(/^&?(a\.p\.|a\.|p\.)/, "");
function applyStatements(body, into) {
  for (let line of body.split("\n")) {
    line = line.replace(/\/\/.*$/, "").trim().replace(/;$/, "");
    let m;
    if ((m = line.match(/^rgb\(([^,]+),\s*([^,]+),\s*([^,]+),\s*([^)]+)\)$/))) into[key(m[1])] = [num(m[2]), num(m[3]), num(m[4])];
    else if ((m = line.match(/^([\w.]+(?:\s*,\s*[\w.]+)*)\s*=\s*(.+)$/)) && !/[{}(]/.test(m[2].replace(/\[3\]float64\{[^}]*\}/, "V"))) {
      const l = m[1].split(","), r = m[2].split(",");
      if (m[2].includes("[3]float64")) { const v = m[2].match(/\{([^}]*)\}/)[1].split(",").map(num); into[key(l[0])] = v; continue; }
      if (l.length !== r.length) throw new Error(`cannot read: ${line}`);
      l.forEach((n, i) => { into[key(n)] = num(r[i]); });
    }
  }
}
const defBody = main.match(/func \(a \*app\) defaults\(\) \{([\s\S]*?)\n\}/)[1].replace(/\ba\.scale, a\.targetFPS[^\n]*\n/, "").replace(/fs := [^\n]*\n|a\.p\.Register\(fs\)\n/g, "");
const app = {}; // the app values (not the cloud params) with their defaults
applyStatements(defBody, app);

const tourSrc = show("go/cmd/clouds-gl/tour.go");
const tour = [];
for (const m of tourSrc.matchAll(/\{("[^"]+"|flybyKey), (\d+), (\d+), func\(a \*app\) \{\n([\s\S]*?)\n\t\}\},/g)) {
  const name = m[1] === "flybyKey" ? tourSrc.match(/const flybyKey = "([^"]+)"/)[1] : m[1].slice(1, -1);
  const set = {};
  applyStatements(m[4], set);
  tour.push({ name, pal: +m[2], look: +m[3], set });
}
if (tour.length < 12) throw new Error(`expected 12 tour keys, found ${tour.length}`);

const sched = show("go/clouds/schedule.go");
const pals = [...sched.matchAll(/\{"(\w+)", (?:rb|resample\(([^)]*)\))\}/g)].map(m => ({ name: m[1], hex: m[2] ? [...m[2].matchAll(/#[0-9A-Fa-f]{6}/g)].map(x => x[0]) : null }));
const tourHold = +tourSrc.match(/tourHold, tourFade = ([\d.]+), ([\d.]+)/)[1];

write("params.json", JSON.stringify({
  source: `win-tc ${commit}`, note: "generated by scripts/sync-win-tc.mjs",
  flags, params, app, palettes: pals, tour, tourHold,
  rainbow: { step: 27, s: 0.8, l: 0.55 },
}, null, 1) + "\n");
console.log(`synced win-tc ${commit}: ${Object.keys(params).length} params, ${Object.keys(app).length} app values, ${tour.length} weather keys, ${pals.length} palettes`);
