// Episode times keep their hours: the experience's player list showed dayjs's minutes past the hour, so an 89-minute
// episode (E16, 5346 s) read "29min" and "29:06".
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { formatDuration, formatPlaybackTime } from '@/utils/podcast';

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

  test("the player list formats no time with dayjs's duration plugin", () => {
    const item = readFileSync(new URL('../src/components/audio/DesktopPodcastItem.tsx', import.meta.url), 'utf8');
    expect(item).not.toMatch(/dayjs\.duration|plugin\/duration/);
  });
});
