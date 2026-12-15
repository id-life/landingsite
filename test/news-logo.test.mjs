// PERF: the /news logo (1340x400, 96 kB, decoration) is drawn 268 x 80 px on phones, which take a copy at that size by
// their screen's density; it loads at low priority, out of the featured cover's way (the page's LCP), which loads at
// high priority.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { COMPACT_HEIGHT_QUERY, phoneLayoutUnitPx, WIDTH_CLASS_QUERY } from '@/styles/device-classes';

const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const source = (path) => readFileSync(file(path), 'utf8');
const maxPx = (query) => Number(/max-(?:width|height): ([\d.]+)px/.exec(query)[1]);

describe('the /news logo', () => {
  const subtitle = source('src/app/news/_components/SubTitle.tsx');

  test('phones take a copy at twice and three times the size they draw (268 x 80 px), at the stored ratio', async () => {
    const stored = await sharp(file('public/imgs/news/news-logo.webp')).metadata();
    // Denser screens take the stored picture (five times), so no screen draws an enlarged copy.
    for (const [name, density] of [
      ['news-logo-536.webp', 2],
      ['news-logo-804.webp', 3],
      ['news-logo.webp', 5],
    ]) {
      const copy = await sharp(file(`public/imgs/news/${name}`)).metadata();
      expect([copy.width, copy.height], name).toEqual([268 * density, 80 * density]);
      // The same ratio exactly, so the picture's box (its height set, its width from the ratio) does not move.
      expect(copy.width * stored.height, name).toBe(copy.height * stored.width);
      expect(subtitle).toContain(`/imgs/news/${name} ${density}x`);
    }
  });

  test('only where the phone deck draws it at that size: where its unit is 16 px', () => {
    expect(subtitle).toMatch(/`\$\{WIDTH_CLASS_QUERY\.compact\}, \$\{COMPACT_HEIGHT_QUERY\}`/);
    expect(subtitle).toMatch(/mobile:h-\[5rem\]/);
    // Every window under 600 px wide, or under 480 px tall, has the 16 px unit.
    for (let width = 280; width <= maxPx(WIDTH_CLASS_QUERY.compact); width += 7)
      for (let height = 300; height <= 1400; height += 11) expect(phoneLayoutUnitPx(width, height)).toBe(16);
    for (let height = 300; height <= maxPx(COMPACT_HEIGHT_QUERY); height += 7)
      for (let width = 280; width <= 1400; width += 11) expect(phoneLayoutUnitPx(width, height)).toBe(16);
  });

  test('it loads with the page at low priority, and the featured cover at high priority', () => {
    expect(subtitle).toMatch(/<img[^>]*fetchPriority="low"/);
    expect(subtitle).not.toMatch(/loading="lazy"/);
    expect(source('src/app/news/_components/Topic.tsx')).toMatch(/<CoverImage[^>]*priority[^>]*fetchPriority="high"/);
  });
});
