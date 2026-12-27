// The jobs done ahead in idle moments (src/components/gl/model/connect/warmJellyfish.ts): one a moment, in order, none
// while a section's entrance plays, also when the visitor moved after the moment was asked for.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

let idle;
let hold;
let inIdleMoments;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  idle = [];
  vi.stubGlobal('requestIdleCallback', (callback) => idle.push(callback));
  vi.stubGlobal('cancelIdleCallback', (handle) => (idle[handle - 1] = () => undefined));
  hold = await import('@/motion/entranceHold');
  ({ inIdleMoments } = await import('@/components/gl/model/connect/warmJellyfish'));
  vi.advanceTimersByTime(5000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const moment = () => idle.at(-1)();

describe('jobs in idle moments', () => {
  test('one a moment, in order', () => {
    const done = [];
    inIdleMoments([() => done.push('a'), () => done.push('b')]);
    expect(done).toEqual([]);
    moment();
    expect(done).toEqual(['a']);
    moment();
    expect(done).toEqual(['a', 'b']);
    expect(idle).toHaveLength(2);
  });

  test('none while an entrance plays, whether it began before or after the moment was asked for', () => {
    const done = [];
    hold.noteSectionShown();
    inIdleMoments([() => done.push('a')]);
    expect(idle).toHaveLength(0);
    vi.advanceTimersByTime(950);
    expect(idle).toHaveLength(1);
    hold.noteSectionShown();
    moment();
    expect(done).toEqual([]);
    vi.advanceTimersByTime(950);
    moment();
    expect(done).toEqual(['a']);
  });

  test('cancelled, it does no more', () => {
    const done = [];
    const cancel = inIdleMoments([() => done.push('a'), () => done.push('b')]);
    moment();
    cancel();
    moment();
    expect(done).toEqual(['a']);
  });

  test('a browser without idle callbacks waits a tenth of a second between them', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    const done = [];
    inIdleMoments([() => done.push('a'), () => done.push('b')]);
    vi.advanceTimersByTime(100);
    expect(done).toEqual(['a']);
    vi.advanceTimersByTime(100);
    expect(done).toEqual(['a', 'b']);
  });
});
