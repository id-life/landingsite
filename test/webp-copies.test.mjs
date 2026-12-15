// PERF: the podcast platform badges and the two disease-survey pictures are lossless WebP copies of their PNGs (the
// PNGs stay, for pages still open on an earlier deployment): the same pixels in fewer bytes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';

const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const source = (path) => readFileSync(file(path), 'utf8');

describe('lossless WebP copies', () => {
  const pairs = [
    [
      'public/imgs/podcast/fm_xyz',
      ['src/app/podcast/[id]/_components/PodcastLinks.tsx', 'src/app/podcast/_components/PodcastCover.tsx'],
    ],
    [
      'public/imgs/podcast/fm_spotify',
      ['src/app/podcast/[id]/_components/PodcastLinks.tsx', 'src/app/podcast/_components/PodcastCover.tsx'],
    ],
    [
      'public/imgs/podcast/fm_podcast',
      ['src/app/podcast/[id]/_components/PodcastLinks.tsx', 'src/app/podcast/_components/PodcastCover.tsx'],
    ],
    ['public/imgs/particle/spectrum/09', ['src/constants/disease-management.ts']],
    ['public/imgs/particle/spectrum/10', ['src/constants/disease-management.ts']],
  ];

  test.each(pairs)('%s.webp has the pixels of its PNG, and the site draws the WebP', async (stem, users) => {
    const [png, webp] = await Promise.all(
      ['png', 'webp'].map((ext) =>
        sharp(file(`${stem}.${ext}`))
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true }),
      ),
    );
    expect([webp.info.width, webp.info.height]).toEqual([png.info.width, png.info.height]);
    // Every pixel the same where it can be seen (a fully transparent pixel's colour is never drawn).
    let differing = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      const alpha = png.data[i + 3];
      if (alpha !== webp.data[i + 3]) differing++;
      else if (alpha > 0 && [0, 1, 2].some((c) => png.data[i + c] !== webp.data[i + c])) differing++;
    }
    expect(differing).toBe(0);
    const url = stem.replace(/^public/, '');
    for (const user of users) {
      expect(source(user)).toContain(`${url}.webp`);
      expect(source(user)).not.toContain(`${url}.png`);
    }
  });
});
