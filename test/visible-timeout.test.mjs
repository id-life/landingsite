// The loader's fail-open deadline counts visible time only: a tab opened in the background draws no frame, so the
// hero cannot report itself ready there, and a wall-clock deadline revealed the page without its loader and intro.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setVisibleTimeout } from '../src/utils/visible-timeout';

function fakeDocument(state) {
  const listeners = new Set();
  return {
    visibilityState: state,
    addEventListener: (type, fn) => type === 'visibilitychange' && listeners.add(fn),
    removeEventListener: (type, fn) => type === 'visibilitychange' && listeners.delete(fn),
    set(next) {
      this.visibilityState = next;
      for (const fn of [...listeners]) fn();
    },
    listenerCount: () => listeners.size,
  };
}

describe('setVisibleTimeout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const now = () => Date.now();

  it('fires after the delay on a page that stays visible', () => {
    const doc = fakeDocument('visible');
    const fired = vi.fn();
    setVisibleTimeout(fired, 15000, doc, now);
    vi.advanceTimersByTime(14999);
    expect(fired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fired).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount()).toBe(0);
  });

  it('never fires while a page opened in the background stays hidden, and counts from when it is shown', () => {
    const doc = fakeDocument('hidden');
    const fired = vi.fn();
    setVisibleTimeout(fired, 15000, doc, now);
    vi.advanceTimersByTime(120000);
    expect(fired).not.toHaveBeenCalled();
    doc.set('visible');
    vi.advanceTimersByTime(14999);
    expect(fired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it('pauses while hidden and resumes with the time left', () => {
    const doc = fakeDocument('visible');
    const fired = vi.fn();
    setVisibleTimeout(fired, 15000, doc, now);
    vi.advanceTimersByTime(10000);
    doc.set('hidden');
    vi.advanceTimersByTime(60000);
    expect(fired).not.toHaveBeenCalled();
    doc.set('visible');
    vi.advanceTimersByTime(4999);
    expect(fired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it('does nothing once cancelled, and stops listening', () => {
    const doc = fakeDocument('visible');
    const fired = vi.fn();
    const cancel = setVisibleTimeout(fired, 15000, doc, now);
    vi.advanceTimersByTime(5000);
    cancel();
    doc.set('hidden');
    doc.set('visible');
    vi.advanceTimersByTime(60000);
    expect(fired).not.toHaveBeenCalled();
    expect(doc.listenerCount()).toBe(0);
  });
});

describe('hiddenMsSinceNavigation (experience_ready hidden_ms)', () => {
  afterEach(() => vi.restoreAllMocks());
  const entries = (list) =>
    vi.spyOn(performance, 'getEntriesByType').mockImplementation((type) => (type === 'visibility-state' ? list : []));

  it('counts a tab opened in the background as hidden from the start until it is shown', async () => {
    const { hiddenMsSinceNavigation } = await import('../src/lib/analytics/experience');
    entries([
      { name: 'hidden', startTime: 0 },
      { name: 'visible', startTime: 20000 },
    ]);
    expect(hiddenMsSinceNavigation(20900)).toBe(20000);
  });

  it('adds up every hidden stretch, including one still running', async () => {
    const { hiddenMsSinceNavigation } = await import('../src/lib/analytics/experience');
    entries([
      { name: 'visible', startTime: 0 },
      { name: 'hidden', startTime: 1000 },
      { name: 'visible', startTime: 3000 },
      { name: 'hidden', startTime: 4000 },
    ]);
    expect(hiddenMsSinceNavigation(4500)).toBe(2500);
  });

  it('is 0 for a page that stayed visible', async () => {
    const { hiddenMsSinceNavigation } = await import('../src/lib/analytics/experience');
    entries([{ name: 'visible', startTime: 0 }]);
    expect(hiddenMsSinceNavigation(8000)).toBe(0);
  });
});

describe('hiddenAtStart (opened in the background, not switched away part way)', () => {
  afterEach(() => vi.restoreAllMocks());
  const entries = (list) =>
    vi.spyOn(performance, 'getEntriesByType').mockImplementation((type) => (type === 'visibility-state' ? list : []));

  it('is true for a tab whose first state, at time 0, is hidden', async () => {
    const { hiddenAtStart } = await import('../src/lib/analytics/experience');
    entries([
      { name: 'hidden', startTime: 0 },
      { name: 'visible', startTime: 20000 },
    ]);
    expect(hiddenAtStart()).toBe(true);
  });

  it('is false for a visitor who switched away part way through the load', async () => {
    const { hiddenAtStart } = await import('../src/lib/analytics/experience');
    entries([
      { name: 'visible', startTime: 0 },
      { name: 'hidden', startTime: 1500 },
      { name: 'visible', startTime: 9000 },
    ]);
    expect(hiddenAtStart()).toBe(false);
  });

  it("falls back to the head script's note where the browser keeps no visibility entries", async () => {
    const { hiddenAtStart } = await import('../src/lib/analytics/experience');
    entries([]);
    vi.stubGlobal('window', { __idl: { stage: 'html', h0: true } });
    try {
      expect(hiddenAtStart()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
