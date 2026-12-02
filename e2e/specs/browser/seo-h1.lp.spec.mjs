// SEO-06 A3, which stands after the rulings (the lead, 2026-11-20: it gets a row): in the hydrated DOM on the laptop
// and the phone every route has exactly one h1, and the Spectrum section's headings are h2 (Spectrum.tsx; the phone
// engagement component the sentence also names, MobileEngagement.tsx, no longer exists since the two versions were
// merged into one tree per version, RWD-02). Counted after the page has hydrated and settled, every h1 in the document
// whatever its visibility (a second h1 hidden by CSS is still a second h1 to a crawler that renders).
import { readFileSync, existsSync } from 'node:fs';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience } from '../../lib/experience.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';
import { repoPath } from '../../lib/source.mjs';

const CONTENT = ['/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/56', '/spectrum/disease-management', '/spectrum/influence-network'];

test('[SEO] the hydrated DOM of every route has exactly one h1, and the Spectrum section\'s headings are h2', { tag: '@target', annotation: [...finding('SEO-06 A3: several routes rendered two h1 (the hero\'s and a section\'s) once hydrated'), ...plan('SEO-06')] }, async ({ page }, info) => {
  test.skip(!['laptop', 'phone'].includes(info.project.name), 'laptop and phone');
  test.setTimeout(240_000);
  const rows = []; const seen = [];
  for (const { href } of SECTIONS) {
    await openExperience(page, href);
    await page.waitForTimeout(1500);
    const h = await page.evaluate(() => [...document.querySelectorAll('h1')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)));
    seen.push(`${href} ${h.length}`);
    if (h.length !== 1) rows.push(`${href}: ${h.length} h1 (${h.join(' | ')})`);
  }
  for (const path of CONTENT) {
    await page.goto(`${SITE}${path}`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForTimeout(2000);
    const h = await page.evaluate(() => [...document.querySelectorAll('h1')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)));
    seen.push(`${path} ${h.length}`);
    if (h.length !== 1) rows.push(`${path}: ${h.length} h1 (${h.join(' | ')})`);
  }
  const src = (p) => (existsSync(repoPath(p)) ? readFileSync(repoPath(p), 'utf8') : null);
  const spectrum = src('src/components/spectrum/Spectrum.tsx');
  if (spectrum === null) rows.push('src/components/spectrum/Spectrum.tsx not found');
  else if (/<h1\b/.test(spectrum) || !/<h2\b/.test(spectrum)) rows.push(`Spectrum.tsx: ${(spectrum.match(/<h1\b/g) ?? []).length} h1, ${(spectrum.match(/<h2\b/g) ?? []).length} h2`);
  const engagement = src('src/components/engagement/MobileEngagement.tsx');
  if (engagement !== null && /<h1\b/.test(engagement)) rows.push('MobileEngagement.tsx emits an h1');
  expect(rows, measured(rows.join('; ') || `${seen.join(', ')}; Spectrum.tsx h2 only; MobileEngagement.tsx ${engagement === null ? 'gone' : 'without h1'}`, 'exactly one h1 per route in the hydrated DOM; the Spectrum section in h2')).toEqual([]);
});
