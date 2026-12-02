#!/usr/bin/env node
// Make specs/browser/text-reference.json, the committed inventory of the original that the text guards
// (specs/browser/wave1-text.all.spec.mjs) check a build against: per page, every string the original SHOWS there on
// laptop, tablet or phone in any state the CON text inventory visits (40 s of samples a screen, hovers, clicks, the
// menu, the subscribe prompt), plus the experience's fixed frame, plus which CMS fields the original shows on each page.
//
//   node ../probes/CON/text-inventory.mjs collect http://127.0.0.1:4540 orig-6a90671 --cms ../probes/CON/out/cms-cache
//   node scripts/text-reference.mjs ../probes/CON/out/orig-6a90671 --commit 6a90671 --cms ../probes/CON/out/cms-cache \
//     --graphic ../probes/CON/original-graphic-text.json
//
// CMS fields: every string value of each cached CMS response (client-side JSON from id-platform), by its path with
// array positions dropped (data.list[].title). A field is recorded for a page when the original shows two or more of
// its values there; the guard then accepts any CURRENT value of that field on that page, which is what the original's code would
// show from today's response (a new podcast episode is not new copy).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loose, norm } from '../lib/text-match.mjs';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const dir = argv[0];
const DEVICES = ['laptop', 'tablet', 'phone'];
const EXP = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect'];
// Pages the guards visit. /about answered 404 on the original, so its reference is the 404 page's text. Not here:
// /content-review (not a site page: a route only in builds that are not for production) and the error pages.
const PAGES = [...EXP, '/about', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast?c=lt', '/podcast/56', '/spectrum/disease-management', '/spectrum/influence-network'];

const runs = DEVICES.filter((d) => existsSync(join(dir, `${d}.json`))).map((d) => JSON.parse(readFileSync(join(dir, `${d}.json`), 'utf8')));
if (runs.length !== 3) { console.error(`need laptop, tablet and phone in ${dir}`); process.exit(2); }
const pages = {}; const frame = new Set();
for (const r of runs) {
  for (const [page, p] of Object.entries(r.pages)) {
    if (!PAGES.includes(page)) continue;
    const set = (pages[page] ??= new Set());
    for (const blocks of Object.values(p.states)) for (const b of blocks) {
      const t = norm(b.text); if (!t) continue;
      set.add(t); for (const x of b.parts) if (norm(x)) set.add(norm(x));
      if (b.fixed && EXP.includes(page)) { frame.add(t); for (const x of b.parts) if (norm(x)) frame.add(norm(x)); }
    }
  }
}

// At rest, device by device (round i; the lead: Portfolio's one-line descriptions, which the original shows only while
// the pointer is on a company): what the original shows with nobody acting on it, so a line it shows only on hover does
// not count as shown when a build shows it at rest. Strict rest: no wheel step (the wheel leaves the pointer in the
// middle of the window, hovering whatever lies there), and nothing first seen in the subscribe prompt (the original's
// prompt stays open into the rest samples after it). The frame at rest: fixed blocks seen on three sections
// or more (header, slogan carousel, player), on any device.
const STRICT_REST = /^(rest\b|page \(whole document\)|menu open|form open \(opens by itself)/;
const rest = {}; const frameCount = new Map();
for (const r of runs) for (const [page, p] of Object.entries(r.pages)) {
  if (!PAGES.includes(page)) continue;
  // Carried over from the subscribe prompt: strings first seen, in recording order, in a prompt state.
  const prompt = new Set(); { const seen = new Set(); for (const [st, blocks] of Object.entries(p.states)) for (const b of blocks) { const t = norm(b.text); if (seen.has(t)) continue; seen.add(t); if (/^subscribe prompt/.test(st)) prompt.add(t); } }
  for (const [state, blocks] of Object.entries(p.states)) {
    if (!STRICT_REST.test(state)) continue;
    for (const b of blocks) {
      const t = norm(b.text); if (!t || prompt.has(t)) continue;
      const set = ((rest[r.device] ??= {})[page] ??= new Set());
      set.add(t); for (const x of b.parts) if (norm(x)) set.add(norm(x));
      if (b.fixed && EXP.includes(page)) { const e = frameCount.get(t) ?? { parts: b.parts.map(norm).filter(Boolean), pages: new Set() }; e.pages.add(page); frameCount.set(t, e); }
    }
  }
}
const restFrame = [...frameCount.entries()].filter(([, e]) => e.pages.size >= 3).flatMap(([t, e]) => [t, ...e.parts]);

// Text the original draws as SVG paths or canvas textures, or shows only on a timer (--graphic: probes/CON
// original-graphic-text.json, listed by hand from its source): the original presents it on those pages.
if (opt('graphic') && existsSync(opt('graphic'))) {
  for (const e of JSON.parse(readFileSync(opt('graphic'), 'utf8')).entries.filter((x) => !x.hiddenOnOriginal)) {
    const strings = e.kind === 'dom' || e.shownByOriginal ? e.text.split(' | ') : [e.text];
    for (const p of e.pages) if (PAGES.includes(p)) for (const t of strings) {
      (pages[p] ??= new Set()).add(norm(t));
      // At rest too, unless only a click shows it (the hero logo's Chinese texture).
      if (!e.shownAfter) for (const d of DEVICES) ((rest[d] ??= {})[p] ??= new Set()).add(norm(t));
    }
  }
}

// CMS fields shown per page. Two sources: the client-side responses of the inventory's cache (--cms), and the responses
// the original's server renders its content pages from (fetched now, GET only; endpoints from the original's
// src/apis/index.ts and the pages that call them).
const SSR = { '/podcast': ['/podcast/list?category=podcast_id'], '/podcast?c=lt': ['/podcast/list?category=podcast_lt'], '/podcast/56': ['/podcast/detail/56', '/podcast/comment/56'], '/news': ['/geo/list'] };
const API = 'https://id-platform.id.life';
const cms = {}; const cmsFrame = [];
if (opt('cms') && existsSync(opt('cms'))) {
  const fields = []; // { endpoint, field, values: Set(loose) }
  const bodies = [];
  for (const f of readdirSync(opt('cms'))) {
    let c; try { c = JSON.parse(readFileSync(join(opt('cms'), f), 'utf8')); } catch { continue; }
    if (!/id-platform\.id\.life/.test(c.url ?? '')) continue;
    let body; try { body = JSON.parse(Buffer.from(c.body, 'base64').toString('utf8')); } catch { continue; }
    const u = new URL(c.url); bodies.push({ endpoint: u.pathname + u.search, body });
  }
  for (const endpoint of [...new Set(Object.values(SSR).flat())]) {
    if (bodies.some((b) => b.endpoint === endpoint)) continue;
    try { const r = await fetch(`${API}${endpoint}`); if (r.ok) bodies.push({ endpoint, body: await r.json() }); } catch { /* left out: the guard then knows no CMS field there */ }
  }
  for (const { endpoint, body } of bodies) {
    const byField = new Map();
    const walk = (v, path) => {
      if (Array.isArray(v)) { for (const x of v) walk(x, `${path}[]`); return; }
      if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k); return; }
      if (typeof v === 'string' && loose(v).length >= 3) { if (!byField.has(path)) byField.set(path, new Set()); byField.get(path).add(loose(v)); }
    };
    walk(body, '');
    for (const [field, values] of byField) fields.push({ endpoint, field, values });
  }
  for (const [page, set] of Object.entries(pages)) {
    const shown = new Set([...set].map(loose));
    const long = [...shown].filter((v) => v.length >= 40);
    // A value shown whole, or a long string of the page (40 characters or more) inside a long value (200 or more: a
    // transcript or an article is shown in pieces). Shorter pieces match names and URLs by coincidence.
    const hitsOf = (x) => { let n = 0; for (const v of x.values) if (shown.has(v) || (v.length >= 200 && long.some((l) => v.includes(l)))) n += 1; return n; };
    // At least two of a field's values on the page: one shared value is a coincidence ("success", a publisher name).
    const hits = fields.filter((x) => hitsOf(x) >= 2 || (x.values.size === 1 && hitsOf(x) === 1 && [...x.values][0].length >= 200));
    if (hits.length) cms[page] = hits.map((x) => ({ endpoint: x.endpoint, field: x.field, shownValues: hitsOf(x) }));
  }
  // The player in the experience's frame shows one track as "<title> - <artist>": two fields of one response joined.
  // One track at a time, so one such label is the evidence; both halves must be values of the same endpoint.
  for (const t of frame) {
    const halves = t.split(' - '); if (halves.length !== 2) continue;
    const [a, b] = halves.map(loose);
    for (const x of fields) for (const y of fields) {
      if (x.endpoint !== y.endpoint || !x.values.has(a) || !y.values.has(b)) continue;
      if (!cmsFrame.some((c) => c.endpoint === x.endpoint && c.fields[0] === x.field && c.fields[1] === y.field)) cmsFrame.push({ endpoint: x.endpoint, fields: [x.field, y.field], joiner: ' - ', example: t });
    }
  }
}

const out = {
  about: 'The original\'s visible text per page (specs/browser/wave1-text.all.spec.mjs checks a build against it), made by scripts/text-reference.mjs from a CON text inventory of the original. pages: every string the original shows on that page on laptop, tablet or phone, in any state the inventory visits; frame: the experience\'s fixed UI (header, slogan carousel, player), which counts for every section; cms: the CMS fields whose values the original shows on that page (endpoint on id-platform, field path with array positions dropped); cmsFrame: CMS fields the frame shows joined (the player\'s "<title> - <artist>"); rest: per device and page, what the original shows at rest (no hover, click, key or prompt); restFrame: the frame at rest.',
  measured: { date: runs[0].startedAt.slice(0, 10), site: runs[0].site, label: runs[0].label, commit: opt('commit') ?? 'unknown', devices: DEVICES },
  frame: [...frame].sort(),
  pages: Object.fromEntries(PAGES.filter((p) => pages[p]).map((p) => [p, [...pages[p]].sort()])),
  cms,
  cmsFrame,
  rest: Object.fromEntries(DEVICES.map((d) => [d, Object.fromEntries(PAGES.filter((p) => rest[d]?.[p]).map((p) => [p, [...rest[d][p]].sort()]))])),
  // Pages whose rest runs on its own clock longer than the inventory's 40 s of samples: there, at rest, everything the
  // original shows on the page counts. The phone Presence map pans through its regions and event cards by itself (a
  // card the inventory did not catch at rest turns up a minute later).
  timedRest: { '/presence': { devices: ['phone'], reason: 'the phone map pans through its regions and event cards on its own; one pass is longer than 40 s' } },
  restFrame: [...new Set(restFrame)].sort(),
};
writeFileSync(new URL('../specs/browser/text-reference.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(`pages ${Object.keys(out.pages).length}, strings ${Object.values(out.pages).reduce((n, x) => n + x.length, 0)}, frame ${out.frame.length}, cms fields ${Object.entries(cms).map(([p, x]) => `${p}: ${x.map((y) => `${y.endpoint} ${y.field} (${y.shownValues})`).join('; ')}`).join(' | ')}`);
