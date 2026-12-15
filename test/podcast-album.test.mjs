// PERF: an episode whose album is the show logo's 2144 px original (47 kB) is drawn from its 640 px copy (17 kB), the
// same picture at the sizes the site draws albums (96 px at most); every other album is drawn as the CMS names it.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { albumSrc } from '@/utils/podcast';

describe('episode album pictures', () => {
  test("the show logo's original is drawn from its copy, on either host", () => {
    expect(albumSrc('https://cdn.id.life/audio/idfm_logo.webp')).toBe('https://cdn.id.life/audio/idfm_logo@small.webp');
    expect(albumSrc('https://resources.id.life/audio/idfm_logo.webp')).toBe(
      'https://resources.id.life/audio/idfm_logo@small.webp',
    );
  });

  test('any other picture is left as named', () => {
    for (const url of [
      'https://cdn.id.life/audio/idfm_logo@small.webp',
      'https://cdn.id.life/audio/longtalk_logo@small.webp',
      'https://cdn.id.life/audio/episode-56.webp',
      'https://cdn.id.life/audio/idfm_logo.webp?v=2',
      '',
    ]) {
      expect(albumSrc(url)).toBe(url);
    }
    expect(albumSrc(undefined)).toBeUndefined();
  });

  test.each([
    'src/app/podcast/_components/PodcastListItem.tsx',
    'src/app/podcast/[id]/page.tsx',
    'src/components/audio/DesktopPodcastItem.tsx',
  ])('%s draws the album through albumSrc', (file) => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    expect(source).toContain('src={albumSrc(data.album)}');
    expect(source).not.toContain('src={data.album}');
  });
});
