// DATA-01, DATA-15: the inline head script parses, and it marks the unmeasured draft review page (CON-10) so the
// load_abandon beacon stays off there, like automated browsers and Global Privacy Control.
import { describe, expect, test, vi } from 'vitest';
import { analyticsHeadScript } from '@/lib/analytics/head-script';

function run(pathname, { visibility = 'visible', before } = {}) {
  const listeners = {};
  const docListeners = {};
  const w = {
    location: { pathname, href: `https://example.invalid${pathname}` },
    addEventListener: (type, fn) => (listeners[type] = fn),
    sessionStorage: { getItem: () => 'SG', setItem: () => {} },
  };
  const d = {
    referrer: '',
    title: 'T',
    cookie: '',
    visibilityState: visibility,
    addEventListener: (type, fn) => (docListeners[type] = fn),
  };
  const n = { userAgent: 'Mozilla/5.0', webdriver: false, sendBeacon: vi.fn(() => true) };
  const body = analyticsHeadScript().replace('var w=window,d=document,n=navigator;', '');

  new Function('w', 'd', 'n', 'location', 'performance', 'sessionStorage', 'Blob', body)(
    w,
    d,
    n,
    w.location,
    { now: () => 1 },
    w.sessionStorage,
    class {
      constructor(p) {
        this.p = p;
      }
    },
  );
  before?.({ d, fire: (type) => docListeners[type]?.() });
  listeners.pagehide?.();
  return { idl: w.__idl, beacons: n.sendBeacon.mock.calls.length };
}

describe('analytics head script', () => {
  test('a page left before the experience is ready sends one load_abandon beacon (opt-out region)', () => {
    expect(run('/').beacons).toBe(1);
  });
  test('a tab opened in the background and closed without being looked at sends nothing', () => {
    expect(run('/', { visibility: 'hidden' }).beacons).toBe(0);
  });
  test('a tab opened in the background, then looked at and left before the experience is ready, sends one beacon', () => {
    const r = run('/', {
      visibility: 'hidden',
      before: ({ d, fire }) => {
        d.visibilityState = 'visible';
        fire('visibilitychange');
      },
    });
    expect(r.beacons).toBe(1);
    expect(r.idl.hs).toBe(null);
    expect(r.idl.ht).toBe(1);
  });
  test('/content-review is marked off and sends nothing', () => {
    const r = run('/content-review');
    expect(r.idl.off).toBe(true);
    expect(r.beacons).toBe(0);
  });
});
