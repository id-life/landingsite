// Font sizes a visitor actually reads: every visible text run on the first screen of each page, per window size,
// weighted by characters. Written to answer the owner's question of 2026-11-16, "is it that small?", with numbers
// from his own site, and to compare a build with it.
//
//   cd <the suite> && node scripts/font-sizes.mjs <site> <tag> <WxH,WxH,...> [out.json]
//   e.g. node scripts/font-sizes.mjs http://127.0.0.1:4540 original 1920x1080,1440x900,820x1180,390x844
//
// Prints one line per window size (smallest, 10th percentile, median, 90th percentile, share under 9 / 10 / 12 px)
// and the four smallest runs. With out.json it also writes every run ({route, size, chars, text}).
// Read-only: audio, the newsletter host and analytics are not requested.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { requireSite } from '../lib/production.mjs';

const [base, tag, sizesArg, outFile] = process.argv.slice(2);
// Never the live site without the owner's yes (lib/production.mjs).
requireSite('font-sizes.mjs', { ...process.env, AUDIT_SITE: base });
if (!base || !tag || !sizesArg) { console.error('usage: font-sizes.mjs <site> <tag> <WxH,...> [out.json]'); process.exit(2); }
const sizes = sizesArg.split(',').map((s) => s.split('x').map(Number));
const routes = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/56', '/spectrum/influence-network', '/spectrum/disease-management'];
const browser = await chromium.launch();
const all = {};
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 600, hasTouch: w < 1100 });
  const page = await ctx.newPage();
  await page.route(/list-manage|\.mp3|\.m4a|googletagmanager|google-analytics/, (r) => r.abort());
  await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch { /* storage blocked */ } });
  const rows = [];
  for (const r of routes) {
    await page.goto(base + r, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(/^\/(news|podcast)/.test(r) ? 1500 : 6000);
    const runs = await page.evaluate(() => {
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.nodeValue.replace(/\s+/g, ' ').trim();
        if (text.length < 2) continue;
        const el = n.parentElement;
        if (!el) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const rect = range.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        if (rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) continue; // first screen
        let visible = true;
        let opacity = 1;
        for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (cs.visibility === 'hidden' || cs.display === 'none') { visible = false; break; }
          opacity *= parseFloat(cs.opacity);
          if (cs.clip === 'rect(0px, 0px, 0px, 0px)' || (cs.position === 'absolute' && parseFloat(cs.width) <= 1 && parseFloat(cs.height) <= 1)) { visible = false; break; }
        }
        if (!visible || opacity < 0.05) continue;
        out.push({ size: parseFloat(getComputedStyle(el).fontSize), chars: text.length, text: text.slice(0, 40) });
      }
      return out;
    });
    for (const x of runs) rows.push({ route: r, ...x });
  }
  all[`${w}x${h}`] = rows;
  const chars = rows.reduce((a, x) => a + x.chars, 0);
  const sorted = [...rows].sort((a, b) => a.size - b.size);
  const pct = (p) => { let acc = 0; for (const x of sorted) { acc += x.chars; if (acc >= chars * p) return x.size; } return sorted.at(-1)?.size ?? 0; };
  const below = (t) => Math.round((100 * rows.filter((x) => x.size < t).reduce((a, x) => a + x.chars, 0)) / Math.max(chars, 1));
  console.log(`${tag} ${w}x${h}: ${rows.length} text runs | smallest ${sorted[0]?.size.toFixed(1)} px | 10% of text at or below ${pct(0.1).toFixed(1)} | median ${pct(0.5).toFixed(1)} | 90% at or below ${pct(0.9).toFixed(1)} | largest ${sorted.at(-1)?.size.toFixed(0)} | under 9 px: ${below(9)}% | under 10 px: ${below(10)}% | under 12 px: ${below(12)}%`);
  console.log(`   smallest: ${sorted.slice(0, 4).map((x) => `${x.size.toFixed(1)}px "${x.text}" (${x.route})`).join(' ; ')}`);
  await ctx.close();
}
if (outFile) writeFileSync(outFile, JSON.stringify(all));
await browser.close();
