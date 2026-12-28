// DATA-01, DATA-15: the inline head script parses, and it marks the unmeasured draft review page (CON-10) so the
// load_abandon beacon stays off there; automated browsers send automation_visit instead of load_abandon.
import { describe, expect, test, vi } from 'vitest';
import { analyticsHeadScript } from '@/lib/analytics/head-script';
import { HERO_MODEL_URL } from '@/components/gl/heroAssetUrls';

function run(pathname, { visibility = 'visible', before, nav = {} } = {}) {
  const listeners = {};
  const docListeners = {};
  const w = {
    location: { pathname, origin: 'https://example.invalid', href: `https://example.invalid${pathname}` },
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
  const n = { userAgent: 'Mozilla/5.0', webdriver: false, sendBeacon: vi.fn(() => true), ...nav };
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
  before?.({ d, w, fire: (type, event) => docListeners[type]?.(event) });
  listeners.pagehide?.();
  const payloads = n.sendBeacon.mock.calls.map(([, blob]) => JSON.parse(blob.p[0]));
  return { idl: w.__idl, beacons: n.sendBeacon.mock.calls.length, payloads };
}

describe('analytics head script', () => {
  test.each([
    ['the enforced model block', {}, true],
    ['a report-only policy', { disposition: 'report' }, undefined],
    ['an unrelated resource', { blockedURI: 'https://example.invalid/img.png' }, undefined],
    ['a different origin', { blockedURI: 'https://another.invalid' + HERO_MODEL_URL }, undefined],
    ['a different directive', { effectiveDirective: 'img-src' }, undefined],
    ['a synthetic event', { isTrusted: false }, undefined],
  ])('only a real hero fetch restriction is remembered: %s', (_, override, expected) => {
    const { idl } = run('/', {
      before: ({ fire }) =>
        fire('securitypolicyviolation', {
          disposition: 'enforce',
          effectiveDirective: 'connect-src',
          isTrusted: true,
          blockedURI: 'https://example.invalid' + HERO_MODEL_URL,
          ...override,
        }),
    });
    expect(idl.heroCsp).toBe(expected);
    expect(JSON.stringify(idl)).not.toContain('.glb');
  });

  test('a page left before the experience is ready sends one load_abandon beacon (opt-out region)', () => {
    const r = run('/portfolio');
    expect(r.beacons).toBe(1);
    expect(r.payloads[0]).toMatchObject({ e: 'load_abandon', path: '/portfolio' });
  });
  test('the beacon names the page load with the anonymous id its tracked events carry', () => {
    const r = run('/');
    expect(r.idl.lid).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(r.payloads[0].lid).toBe(r.idl.lid);
    expect(run('/').idl.lid).not.toBe(r.idl.lid);
  });
  test('switching away and back, then leaving, sends one beacon, sent on the first hide', () => {
    const r = run('/', {
      before: ({ d, fire }) => {
        d.visibilityState = 'hidden';
        fire('visibilitychange');
        d.visibilityState = 'visible';
        fire('visibilitychange');
      },
    });
    expect(r.beacons).toBe(1);
  });
  test('leaving while the loader fills and fades (stage exit) still counts as leaving before the page showed', () => {
    const r = run('/', { before: ({ w }) => (w.__idl.stage = 'exit') });
    expect(r.payloads).toEqual([expect.objectContaining({ e: 'load_abandon', stage: 'exit' })]);
  });
  test('leaving once the loader has left the screen (stage ready) sends nothing', () => {
    expect(run('/', { before: ({ w }) => (w.__idl.stage = 'ready') }).beacons).toBe(0);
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
  test('a browser driven by a script sends one automation_visit beacon and no load_abandon', () => {
    const r = run('/portfolio', { nav: { webdriver: true } });
    expect(r.idl.bot).toBe(true);
    expect(r.payloads).toEqual([{ e: 'automation_visit', sig: 'webdriver', path: '/portfolio' }]);
  });
  test('a headless user agent is reported as headless, both signals as both', () => {
    const ua = 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0.0.0 Safari/537.36';
    expect(run('/', { nav: { userAgent: ua } }).payloads).toEqual([{ e: 'automation_visit', sig: 'headless', path: '/' }]);
    expect(run('/', { nav: { userAgent: ua, webdriver: true } }).payloads[0].sig).toBe('both');
  });
  test('/content-review sends nothing, even from a script', () => {
    expect(run('/content-review', { nav: { webdriver: true } }).beacons).toBe(0);
  });
  test('/content-review is marked off and sends nothing', () => {
    const r = run('/content-review');
    expect(r.idl.off).toBe(true);
    expect(r.beacons).toBe(0);
  });
});
