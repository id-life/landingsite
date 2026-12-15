// Later sections' images and data, the music list and the first track's metadata read wait for their moment
// (PERF): the landing section and its neighbours load with the deck; a section further on once the visitor comes
// within one section of it, or once the intro has revealed the UI and the page is idle.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';

describe('which sections load with the deck (sectionAssetsWanted)', async () => {
  const { sectionAssetsWanted } = await import('@/hooks/useDeferredAssets');
  test("from '/' only Portfolio loads with the hero; Insights once Portfolio is reached", () => {
    expect(sectionAssetsWanted(1, 0, false)).toBe(true);
    expect(sectionAssetsWanted(2, 0, false)).toBe(false);
    expect(sectionAssetsWanted(2, 1, false)).toBe(true);
    expect(sectionAssetsWanted(5, 0, false)).toBe(false);
  });
  test('a deep link loads its own section, the next one and every section before it at once', () => {
    for (const section of [0, 1, 2, 3]) expect(sectionAssetsWanted(section, 2, false)).toBe(true);
    expect(sectionAssetsWanted(4, 2, false)).toBe(false);
  });
  test('once the UI has been revealed and the page has been idle, every section loads', () => {
    for (const section of [0, 1, 2, 3, 4, 5, 6]) expect(sectionAssetsWanted(section, 0, true)).toBe(true);
  });
});

describe('the moment after the reveal (revealIdle)', () => {
  test("waits for the reveal, the bar's fade and idle; later callers run at once", async () => {
    const idle = [];
    vi.stubGlobal('window', {
      requestIdleCallback: (fn) => idle.push(fn),
      setTimeout: (fn) => idle.push(fn),
    });
    const { jotaiStore } = await import('@/atoms/store');
    const { fadeInAnimCompletedAtom } = await import('@/atoms/geo');
    const { isRevealedAndIdle, whenRevealedAndIdle } = await import('@/hooks/revealIdle');
    const first = vi.fn();
    const cancelled = vi.fn();
    whenRevealedAndIdle(first);
    whenRevealedAndIdle(cancelled)();
    expect(idle).toHaveLength(0);
    jotaiStore.set(fadeInAnimCompletedAtom, true);
    expect(first).not.toHaveBeenCalled();
    expect(idle).toHaveLength(1);
    idle[0]();
    expect(first).not.toHaveBeenCalled();
    expect(idle).toHaveLength(2);
    idle[1]();
    expect(first).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
    expect(isRevealedAndIdle()).toBe(true);
    const later = vi.fn();
    whenRevealedAndIdle(later);
    expect(later).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe("Insights' rows still query the lists whose start is scheduled (hooks/insights/fetch.ts)", () => {
  // The podcast and longevity weekly rows query their own lists; Insights holds them back through query defaults
  // keyed by these names, so a renamed key would let a row fetch with the deck again.
  const source = (file) => readFileSync(new URL(`../src/app/insights/_components/${file}`, import.meta.url), 'utf8');
  test('podcast_list and longevity_weekly_list', async () => {
    const fetchSource = readFileSync(new URL('../src/hooks/insights/fetch.ts', import.meta.url), 'utf8');
    expect(fetchSource).toContain("[['podcast_list'], ['longevity_weekly_list']]");
    expect(source('PodcastSection.tsx')).toMatch(/queryKey: \['podcast_list'/);
    expect(source('LongevitySection.tsx')).toMatch(/queryKey: \['longevity_weekly_list'/);
  });
});
