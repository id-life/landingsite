#!/usr/bin/env node
// Put the 3D worker's measure of the original into specs/browser/subject-reference.json (round i; the lead,
// 2026-11-16: "data and method from the 3D worker", a build at least 75 % of the original per named region).
//
//   node scripts/subject-reference-canvas.mjs <the 3D worker's guards folder of 2026-11-15> [--runs <dir>]
//
// --runs <dir>: the subject guard's own reads of canvas subjects on the original (reference mode with
// IDLIFE_SUBJECT_REFERENCE_CANVAS=1, files canvas__*.json). A subject and device found there takes those runs instead
// of the 3D worker's two, its region unchanged: the hero shows one of six glass looks at random on each load, and two
// runs cannot cover six looks (2026-11-17). Each run's value is its best read, the read a build is judged by.
//
//   IDLIFE_SUBJECT_REFERENCE=<dir> IDLIFE_SUBJECT_REFERENCE_CANVAS=1 AUDIT_SITE=http://127.0.0.1:4540 SITE_REPO=<checkout> \
//     npx playwright test specs/browser/wave1-subject.lp.spec.mjs --project=laptop --project=phone -g '\] / by' \
//     --repeat-each 12 --workers 1
//
// That folder holds two runs of the 3D worker's canvas-subject.mjs on the original (original-a.json,
// original-b.json): per section and viewport, a named region and the share of it the canvases paint (everything else
// made transparent). A section whose canvases paint at least 1 % of its region on the original gets method "canvas"
// with that region and the two runs. Where they paint less (the Presence map is an SVG, the phone Digital Twin's
// figure a picture, the phone Spectrum particles a few dozen dots), canvases cannot tell the subject from nothing, so
// the entry made by scripts/subject-reference.mjs stays: method "elements", the share that changes when the elements
// that draw the subject are hidden.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const runsAt = process.argv.indexOf('--runs');
const ownDir = runsAt > 0 ? process.argv[runsAt + 1] : null;
const file = new URL('../specs/browser/subject-reference.json', import.meta.url);
const ref = JSON.parse(readFileSync(file, 'utf8'));
const KEY = { '/': 'hero', '/portfolio': 'portfolio', '/spectrum': 'spectrum', '/presence': 'presence', '/digitaltwin': 'twin', '/connect': 'connect' };
const DEVICE = (vp) => (vp.startsWith('390x') ? 'phone' : 'laptop');
const runs = readdirSync(dir).filter((f) => /^original-.*\.json$/.test(f)).map((f) => ({ f, rows: JSON.parse(readFileSync(join(dir, f), 'utf8')) }));
const by = new Map();
for (const { f, rows } of runs) for (const r of rows) {
  const k = `${KEY[r.path]}|${DEVICE(r.viewport)}`;
  const e = by.get(k) ?? { region: r.region, values: [], files: [] }; e.values.push(r.subjectPct / 100); e.files.push(f); by.set(k, e);
}
for (const [k, e] of by) {
  const [key, device] = k.split('|');
  const min = Math.min(...e.values);
  const before = ref.subjects[key]?.[device];
  if (min >= 0.01) {
    (ref.subjects[key] ??= {})[device] = { method: 'canvas', region: e.region, original: { min: +min.toFixed(4), max: +Math.max(...e.values).toFixed(4), runs: e.values.map((v) => +v.toFixed(4)), source: `the 3D worker's runs on the original of 2026-11-15, ${e.files.join(', ')} (canvas-subject.mjs)` } };
  } else if (before) {
    before.method = 'elements';
    before.canvasOnOriginal = `${(min * 100).toFixed(2)} % of the 3D worker's region: too little for a canvas measure`;
  }
  console.log(`${device} ${key}: ${min >= 0.01 ? `canvas, original ${e.values.map((v) => (v * 100).toFixed(2)).join(' / ')} % of ${JSON.stringify(e.region)}` : `elements (canvas ${(min * 100).toFixed(2)} %), original ${before ? `${(before.original.min * 100).toFixed(1)} % of ${JSON.stringify(before.region)}` : 'no entry'}`}`);
}
if (ownDir) {
  const own = new Map();
  for (const f of readdirSync(ownDir).filter((x) => /^canvas__.*\.json$/.test(x))) {
    const r = JSON.parse(readFileSync(join(ownDir, f), 'utf8'));
    const k = `${r.key}|${r.device}`;
    const e = own.get(k) ?? { region: r.region, values: [], site: r.site, hows: new Set(), at: new Date(Number(f.match(/__(\d+)\.json$/)?.[1] ?? 0)) };
    e.values.push(r.best); e.hows.add(r.how); own.set(k, e);
  }
  for (const [k, e] of own) {
    const [key, device] = k.split('|');
    const before = ref.subjects[key]?.[device];
    if (before?.method !== 'canvas' || JSON.stringify(before.region) !== JSON.stringify(e.region)) { console.error(`${device} ${key}: the runs in ${ownDir} are not of its canvas region; left as it was`); continue; }
    const min = Math.min(...e.values);
    ref.subjects[key][device] = { method: 'canvas', region: e.region, original: { min: +min.toFixed(4), max: +Math.max(...e.values).toFixed(4), runs: e.values.map((v) => +v.toFixed(4)), source: `${e.values.length} runs of the subject guard's own read on the original (${[...e.hows].join(' and ')}, ${e.at.toISOString().slice(0, 10)}): the best read of each run, as a build is judged` } };
    console.log(`${device} ${key}: canvas, the guard's own read, ${e.values.length} runs on the original: lowest ${(min * 100).toFixed(2)} % (was ${(before.original.min * 100).toFixed(2)} % from ${before.original.runs.length} runs), so the bar is ${(min * 75).toFixed(1)} % (was ${(before.original.min * 75).toFixed(1)} %)`);
  }
}
ref.about = `Reference of the subject guard (specs/browser/wave1-subject.lp.spec.mjs). method "canvas": the 3D worker's measure (every element but the canvases transparent; the share of the region that differs from its most common colour by more than 24), with the 3D worker's regions and two runs on the original${ownDir ? ' (where an entry\'s source says so, the runs are the guard\'s own read instead: the hero shows one of six glass looks at random, which two runs cannot cover)' : ''}. method "elements": the share of the region whose pixels change when the elements that draw the subject (hide) are hidden, from scripts/subject-reference.mjs (runs: one per run, deep link and deck; noise: two shots with them hidden). A build passes at 75 % of the original's lowest run.`;
writeFileSync(file, `${JSON.stringify(ref, null, 1)}\n`);
