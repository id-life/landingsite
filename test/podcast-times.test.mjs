// Episode times keep their hours: the experience's player list showed dayjs's minutes past the hour, so an 89-minute
// episode (E16, 5346 s) read "29min" and "29:06".
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { formatDuration, formatPlaybackTime, playbackDuration } from '@/utils/podcast';

describe('podcast times', () => {
  test('playback times show hours from one hour up', () => {
    expect(formatPlaybackTime(5346)).toBe('1:29:06');
    expect(formatPlaybackTime(4164)).toBe('1:09:24');
    expect(formatPlaybackTime(3599)).toBe('59:59');
    expect(formatPlaybackTime(65.7)).toBe('01:05');
  });

  test('durations show hours', () => {
    expect(formatDuration(5346)).toBe('1Hr29Min');
  });

  test("the progress bar's length is the file's once it is known, the episode data's before", () => {
    // What a media element's duration reads: the file's length once its header is read, NaN before, Infinity for a
    // stream, 0 for an empty file.
    const media = (length) => ({ duration: length });
    expect(playbackDuration(media(5346.2), 5346)).toBe(5346.2);
    expect(playbackDuration(media(NaN), 5346)).toBe(5346);
    expect(playbackDuration(media(Infinity), 5346)).toBe(5346);
    expect(playbackDuration(media(0), 5346)).toBe(5346);
  });

  test("the episode page's player reads nothing of the file until the visitor reaches for it", () => {
    const player = readFileSync(new URL('../src/app/podcast/[id]/_components/PodcastPlayer.tsx', import.meta.url), 'utf8');
    expect(player).toMatch(/<audio[^>]*preload="none"/);
    expect(player).not.toMatch(/\/ audio\.duration/);
  });

  test("the player list formats no time with dayjs's duration plugin", () => {
    const item = readFileSync(new URL('../src/components/audio/DesktopPodcastItem.tsx', import.meta.url), 'utf8');
    expect(item).not.toMatch(/dayjs\.duration|plugin\/duration/);
  });
});
