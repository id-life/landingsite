// When the map cards' opening pictures start on the phone deck (src/hooks/engagement/mapPrefetchStart.ts): never in the
// first second of a section's entrance, which begins when the section is shown: at once for a swipe, 0.6 s after a tap
// in the menu. At the map itself nothing is held.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

let ctl;
let hold;
let start;
let store;
let started;
let sectionState;

const set = (state) => store.set(sectionState, { index: 0, target: 0, phase: 'idle', direction: 0, source: null, ...state });

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  started = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal(
    'Image',
    class {
      set src(url) {
        started.push(url);
      }
      decode() {
        return new Promise(() => undefined);
      }
    },
  );
  performance.getEntriesByType = () => [];
  ctl = await import('@/motion/sectionController');
  hold = await import('@/motion/entranceHold');
  ({ startMapPrefetch: start } = await import('@/hooks/engagement/mapPrefetchStart'));
  ({ jotaiStore: store } = await import('@/atoms/store'));
  const { globalLoadedAtom } = await import('@/atoms/geo');
  store.set(globalLoadedAtom, true);
  sectionState = ctl.sectionStateAtom;
  // Past any entrance: the visitor has been on the hero for a while.
  vi.advanceTimersByTime(5000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the map’s opening pictures on the phone', () => {
  test('a swipe off the hero: after the first second of the entrance', () => {
    start('phone');
    hold.noteSectionShown();
    set({ index: 1, target: 1, source: 'swipe' });
    vi.advanceTimersByTime(900);
    expect(started).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(started.length).toBeGreaterThan(0);
  });

  test('from the menu: a second from when the section is shown, not from the tap', () => {
    start('phone');
    set({ target: 1, phase: 'moving', direction: 1, source: 'menu' });
    vi.advanceTimersByTime(600);
    hold.noteSectionShown();
    set({ index: 1, target: 1, source: 'menu' });
    vi.advanceTimersByTime(900);
    expect(started).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(started.length).toBeGreaterThan(0);
  });

  test('its code arriving in the middle of an entrance starts nothing before the entrance has played', () => {
    hold.noteSectionShown();
    set({ index: 1, target: 1, source: 'swipe' });
    vi.advanceTimersByTime(300);
    start('phone');
    expect(started).toEqual([]);
    vi.advanceTimersByTime(500);
    expect(started).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(started.length).toBeGreaterThan(0);
  });

  test('its code arriving at a fraction of a millisecond: they still start when the entrance has played', () => {
    hold.noteSectionShown();
    set({ index: 1, target: 1, source: 'swipe' });
    vi.advanceTimersByTime(300.4);
    start('phone');
    vi.advanceTimersByTime(500);
    expect(started).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(started.length).toBeGreaterThan(0);
  });

  test('to the map from the menu: at once', () => {
    start('phone');
    set({ target: 4, phase: 'moving', direction: 1, source: 'menu' });
    expect(started.length).toBeGreaterThan(0);
  });

  test('the laptop deck, whose entrance has played when the step lands, is not held again', () => {
    start('desktop');
    set({ target: 1, phase: 'moving', direction: 1, source: 'nav' });
    vi.advanceTimersByTime(1500);
    expect(started.length).toBeGreaterThan(0);
  });
});
