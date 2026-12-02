#!/usr/bin/env node
// Make specs/browser/subject-reference.json (the 3D-subject guard's reference) from runs of
// specs/browser/wave1-subject.lp.spec.mjs in reference mode on the original, and print the census of what the original
// paints in each section that DOM text and box checks cannot see.
//
//   IDLIFE_SUBJECT_REFERENCE=<dir> AUDIT_SITE=http://127.0.0.1:4540 SITE_REPO=<checkout at 6a90671> \
//     npx playwright test specs/browser/wave1-subject.lp.spec.mjs --project=laptop --project=phone --repeat-each 3
//   node scripts/subject-reference.mjs <dir> --commit 6a90671 [--write] [--census <census.md>]
//
// Each run is the best read taken at rest in the 30 s after arriving (lib/subject.mjs subjectAtRest, the read a build
// is judged by): for a subject that tours, the phone's Presence map, its fullest moment, never a moment of the strip
// moving. For each section and device: the region is the union, over every run and both ways of arriving, of the box
// the subject paints (lib/subject.mjs paintedBox: the largest group of cells painted well above noise), kept only when
// at least half the runs found one; the original's share of that region is read from each run's grid; noise is the
// largest share that changed during those reads with the subject hidden. A section whose subject paints less than five
// times the noise gets no region (nothing a guard could tell apart from noise). A run that never came to rest is
// named, and its quietest read stands in.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const dir = argv[0];
const runs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
if (!runs.length) { console.error(`no runs in ${dir}`); process.exit(2); }

const shareIn = (r, box) => {
  let sum = 0; let n = 0;
  r.grid.forEach((v, k) => { const cx = (k % r.cols + 0.5) / r.cols; const cy = (Math.floor(k / r.cols) + 0.5) / r.rows; if (cx >= box[0] && cx <= box[2] && cy >= box[1] && cy <= box[3]) { sum += v; n += 1; } });
  return n ? sum / n : 0;
};
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = { about: 'Reference of the 3D-subject guard (specs/browser/wave1-subject.lp.spec.mjs), made by scripts/subject-reference.mjs from runs on the original. region: fractions of the window [left, top, right, bottom]; hide: the elements that paint the subject on the original; original.runs: the share of the region that changes when they are hidden, one per run (deep link and deck), each the best read taken at rest in the 30 s after arriving; noise: the largest share two shots with them hidden differed by during those reads, over the whole window.', measured: { date: new Date().toISOString().slice(0, 10), site: runs[0].site, commit: opt('commit') ?? 'unknown', delta: runs[0].delta, runs: runs.length }, subjects: {} };
const census = [];
const groups = new Map();
for (const r of runs) { const k = `${r.key}|${r.device}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
for (const [k, rs] of [...groups.entries()].sort()) {
  const [key, device] = k.split('|');
  const boxes = rs.map((r) => r.painted).filter((p) => p.box && p.cells >= 2).map((p) => p.box);
  const noise = Math.max(...rs.map((r) => r.noise));
  const whole = rs.map((r) => r.share);
  let entry = null;
  if (boxes.length >= rs.length / 2) {
    const region = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))].map(r3);
    const shares = rs.map((r) => r3(shareIn(r, region)));
    if (Math.min(...shares) >= 5 * noise) entry = { hide: rs[0].hide, region, original: { min: Math.min(...shares), max: Math.max(...shares), runs: shares, arrivals: rs.map((r) => r.how) }, noise: r3(noise) };
  }
  if (entry) (out.subjects[key] ??= {})[device] = entry;
  const restless = rs.filter((r) => r.rest === false).length;
  console.log(`${device} ${key}: ${entry ? `region ${JSON.stringify(entry.region)} share ${entry.original.runs.join(', ')} (min ${entry.original.min}) noise ${entry.noise}` : `no region (whole-window shares ${whole.map(r3).join(', ')}, noise ${r3(noise)})`}${restless ? `; NOT AT REST in ${restless} of ${rs.length} runs (their quietest read stands in)` : ''}`);
  // Census: what paints the screen, from the first deep-link run (the same in every run up to animation).
  const c = (rs.find((r) => r.how === 'deep link') ?? rs[0]).census;
  census.push(`| ${key} | ${device} | ${c.filter((x) => x.kind === 'canvas').map((x) => `${x.box} (${x.pctOfWindow} %)`).join('; ') || '-'} | ${c.filter((x) => x.kind === 'video').map((x) => `${x.src || 'video'} ${x.pctOfWindow} %`).join('; ') || '-'} | ${c.filter((x) => x.kind === 'img' || x.kind === 'picture').filter((x) => x.pctOfWindow >= 0.5).map((x) => `${x.src} ${x.pctOfWindow} %`).join('; ') || '-'} | ${c.filter((x) => x.kind === 'background-image').map((x) => `${x.src} ${x.pctOfWindow} %`).join('; ') || '-'} | ${c.filter((x) => x.kind === 'svg').map((x) => `${x.cls.split(' ')[0] || 'svg'} ${x.pctOfWindow} %`).join('; ') || '-'} | ${entry ? `${(entry.original.min * 100).toFixed(0)}-${(entry.original.max * 100).toFixed(0)} % of ${JSON.stringify(entry.region)}` : `${(Math.max(...whole) * 100).toFixed(1)} % of the window`} |`);
}
if (argv.includes('--write')) writeFileSync(new URL('../specs/browser/subject-reference.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
if (opt('census')) writeFileSync(opt('census'), [`# What the original paints that DOM text and box checks cannot see (${out.measured.site}, ${out.measured.commit}, ${out.measured.date})`, '', 'From the 3D-subject reference runs (scripts/subject-reference.mjs): per section and device, the canvases, videos, large pictures (0.5 % of the window or more), CSS background images and SVG art in view at rest after a deep link, and the subject\'s paint: the share of its region whose pixels change when the elements that paint it are hidden (canvases; the Presence map\'s SVG; the phone Digital Twin\'s picture of the model). Small icons are left out. Presence has no canvas subject (its map is an SVG) and the phone Digital Twin\'s figure is a picture, so a canvas-only check cannot see either.', '', '| section | device | canvases (box, % of window) | videos | pictures | background images | SVG art | subject\'s paint |', '|---|---|---|---|---|---|---|---|', ...census, ''].join('\n'));
