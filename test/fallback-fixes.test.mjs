// The ways the 3D can fail, and what the page does then (ENG-02; found by review on 2026-12-29):
// - the hero's model fails: the loader leaves, and the wheel must work again;
// - a browser with WebGL 1 alone: three.js cannot draw there, so it gets the page made for no WebGL;
// - the experience's canvas cannot be created: the same page, not a hero poster over an empty Connect;
// - the Twin's avatar model fails: the avatar's picture, and nothing says the avatar was drawn.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { HERO_MODEL_URL } from '@/components/gl/heroAssetUrls';
import ART from '@/components/gl/static-art.json';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the WebGL probe in the head', () => {
  /** Runs the inline probe in a page that answers getContext as `has` says; returns what it left behind. */
  async function probe(has, pathname = '/') {
    const { default: HeroPreloads } = await import('@/components/gl/HeroPreloads');
    const script = renderToStaticMarkup(createElement(HeroPreloads)).match(
      /<script id="idl-webgl-probe">([\s\S]*?)<\/script>/,
    )[1];
    const lost = [];
    const context = (type) => ({
      RENDERER: 1,
      getParameter: () => 'Test GPU',
      getExtension: (name) =>
        name === 'WEBGL_lose_context' ? { loseContext: () => lost.push(type) } : name === 'EXT_color_buffer_float' ? {} : null,
    });
    const links = [];
    const attributes = {};
    const sandbox = {
      document: {
        createElement: (tag) =>
          tag === 'canvas'
            ? { getContext: (type) => (has.includes(type) ? context(type) : null) }
            : {
                setAttribute(key, value) {
                  this[key] = value;
                },
              },
        documentElement: { setAttribute: (key, value) => (attributes[key] = value) },
        head: { appendChild: (link) => links.push(link) },
      },
      location: { pathname },
    };
    sandbox.window = sandbox;
    vm.runInNewContext(script, sandbox);
    return { ok: sandbox.__idlWebGL, older: sandbox.__idlWebGL1, gpu: sandbox.__idlGpu, attributes, links, lost };
  }

  test('WebGL 2: the experience runs, and its model is preloaded', async () => {
    const page = await probe(['webgl2', 'webgl']);
    expect(page.ok).toBe(true);
    expect(page.attributes['data-webgl']).toBe('1');
    expect(page.gpu).toEqual({ gl2: true, renderer: 'Test GPU', float: true });
    expect(page.links.map((link) => [link.as, link.href])).toEqual([['fetch', HERO_MODEL_URL]]);
    // The probe's context is given back.
    expect(page.lost).toEqual(['webgl2']);
  });

  test('WebGL 1 alone is not enough: the page for no WebGL, noted as such', async () => {
    const page = await probe(['webgl']);
    expect(page.ok).toBe(false);
    expect(page.older).toBe(true);
    expect(page.attributes['data-webgl']).toBe('0');
    expect(page.lost).toEqual(['webgl']);
    // No model; on the home route the dragon's picture for the deck the window shows instead.
    expect(page.links.map((link) => [link.as, link.href])).toEqual([
      ['image', ART.heroDesktop.src],
      ['image', ART.heroPhone.src],
    ]);
    expect(page.links.every((link) => typeof link.media === 'string' && link.media.length > 0)).toBe(true);
    expect((await probe(['webgl'], '/connect')).links).toEqual([]);
  });

  test('no WebGL at all', async () => {
    const page = await probe([]);
    expect([page.ok, page.older, page.attributes['data-webgl']]).toEqual([false, false, '0']);
  });

  test('three.js here draws with WebGL 2 only', () => {
    // The reason for the rule above: WebGL 1 was removed from three.js in r163.
    const revision = Number(JSON.parse(read('node_modules/three/package.json')).version.split('.')[1]);
    expect(revision).toBeGreaterThanOrEqual(163);
  });
});

describe('what the experience turns into', () => {
  test('a canvas that cannot be created turns it static, as without WebGL', async () => {
    const attributes = {};
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      documentElement: { setAttribute: (key, value) => (attributes[key] = value) },
    });
    vi.stubGlobal('window', { __idlWebGL: true });
    const { experienceModeAtom, markCanvasFailed, markHeroSceneFailed } = await import('@/hooks/useExperienceMode');
    const { jotaiStore } = await import('@/atoms/store');
    expect(jotaiStore.get(experienceModeAtom)).toBe('full');
    // The hero alone failing leaves the canvas, and the other sections' 3D with it.
    markHeroSceneFailed();
    expect(jotaiStore.get(experienceModeAtom)).toBe('poster');
    markCanvasFailed();
    expect(jotaiStore.get(experienceModeAtom)).toBe('static');
    expect(attributes['data-webgl']).toBe('0');
    // The canvas's boundary is where that is decided.
    expect(read('src/components/gl/GLBoundary.tsx')).toContain("if (canvas === 'vision') markCanvasFailed();");
  });

  test('the report names a browser that has WebGL 1 alone', async () => {
    const track = vi.fn();
    vi.doMock('@/lib/analytics/track', () => ({ track }));
    vi.doMock('@/lib/report', () => ({ reportError: vi.fn() }));
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
    vi.stubGlobal('window', { __idlWebGL: false, __idlWebGL1: true });
    const { probeWebGL } = await import('@/lib/analytics/experience');
    expect(probeWebGL()).toBe(false);
    expect(track.mock.calls[0].slice(0, 2)).toEqual(['experience_error', { kind: 'webgl_unavailable', detail: 'webgl1_only' }]);
    vi.doUnmock('@/lib/analytics/track');
    vi.doUnmock('@/lib/report');
  });

  test('a page whose canvas failed reports no GPU tier, though the probe had passed', async () => {
    const track = vi.fn();
    vi.doMock('@/lib/analytics/track', () => ({ track }));
    vi.doMock('@/motion/gpuTier', () => ({ detectGpuTier: () => 'high', gpuReportTags: () => ({}) }));
    const marked = { value: '1' };
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      documentElement: { getAttribute: () => marked.value },
      querySelectorAll: () => [],
    });
    vi.stubGlobal('window', {
      __idlWebGL: true,
      __idl: { stage: 'assets', experience: true },
      matchMedia: () => ({ matches: false }),
      dispatchEvent: () => {},
    });
    const tier = async () => {
      vi.resetModules();
      track.mockClear();
      const { reportExperienceReady } = await import('@/lib/analytics/experience');
      reportExperienceReady({ failOpen: true, mountedAt: 0 });
      return track.mock.calls.find((call) => call[0] === 'experience_ready')[1].gpu_tier;
    };
    expect(await tier()).toBe('high');
    marked.value = '0';
    expect(await tier()).toBe('none');
    vi.doUnmock('@/lib/analytics/track');
    vi.doUnmock('@/motion/gpuTier');
  });

  test("the poster follows Portfolio's timeline only while that timeline holds it", () => {
    // An experience that turned static after its deck was built has a timeline around the dead canvas: the poster must
    // then fade by itself.
    expect(read('src/components/gl/HeroPoster.tsx')).toContain(
      "const scrubbed = useAtomValue(heroPosterScrubbedAtom) && mounted && !phone && mode === 'static';",
    );
    const portfolio = read('src/app/portfolio/_components/Portfolio.tsx');
    expect(portfolio).toContain('if (poster) jotaiStore.set(heroPosterScrubbedAtom, true);');
    expect(portfolio).toContain('if (poster) jotaiStore.set(heroPosterScrubbedAtom, false);');
  });
});

describe('the loader and the scroll', () => {
  test('the loader gives the scroll back whichever way it leaves', () => {
    const loader = read('src/components/gl/ProgressLoader.tsx').replace(/\s+/g, ' ');
    // Paused only while it is on screen and the hero is not ready, and remembered.
    expect(loader).toContain(
      'if (show && !heroReady) { smoother.paused(true); pausedScroll.current = true; setIsLoadingUI(true); return; }',
    );
    // Given back when the hero is ready, and when the loader goes without it (a fail-open): the wheel was dead there.
    expect(loader).toContain(
      'if (show) smoother.paused(false); else if (pausedScroll.current) smoother.paused(false); pausedScroll.current = false;',
    );
    // And when the loader is unmounted with its deck.
    expect(loader).toContain('if (pausedScroll.current) ScrollSmoother.get()?.paused(false);');
  });
});

describe('the Twin when its avatar cannot be loaded', () => {
  test('nothing waits for it, and nothing says it was drawn', async () => {
    const ready = await import('@/components/twin/twinReady');
    const waiting = ready.whenTwinAvatarDrawn(Infinity);
    ready.setTwinAvatarFailed();
    // The far jump's cover and the loader on a direct landing are let go at once.
    expect(await waiting).toBe('timeout');
    expect(await ready.whenTwinAvatarDrawn(Infinity)).toBe('timeout');
    expect(ready.isTwinAvatarDrawn()).toBe(false);
    const stage = read('src/components/twin/TwinThreeWrapper.tsx');
    expect(stage).toContain('if (frames.current !== 2 || isTwinAvatarFailed()) return;');
    expect(stage).toContain('<ModelBoundary suspense={false} canvas="twin" model="Model0Out" onError={markTwinAvatarFailed}>');
  });

  test("the stage shows the avatar's picture, as without WebGL", () => {
    const parts = read('src/app/(home)/_components/DesktopParts.tsx');
    expect(parts).toContain("if (mode !== 'static' && !avatarFailed) return <TwinThreeWrapper />;");
    expect(parts).toMatch(/<YTBDemo deck="desktop" \/>\s*<TwinAvatarStill \/>/);
  });
});

describe('the stylesheets in the report', () => {
  async function report(links) {
    const track = vi.fn();
    vi.doMock('@/lib/analytics/track', () => ({ track }));
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      documentElement: {},
      querySelectorAll: () => links,
    });
    vi.stubGlobal('location', { href: 'https://www.id.life/', origin: 'https://www.id.life' });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    vi.stubGlobal('performance', { getEntriesByType: () => [], now: () => 0 });
    const { reportAssetFailed } = await import('@/lib/analytics/experience');
    reportAssetFailed(HERO_MODEL_URL, { stage: 'fetch', name: 'TypeError' });
    vi.doUnmock('@/lib/analytics/track');
    return track.mock.calls[0][1];
  }
  const refused = {
    get cssRules() {
      throw new Error('SecurityError');
    },
  };

  test('a stylesheet that refuses its rules has not loaded', async () => {
    // What Chrome answers for a stylesheet whose request was blocked: every one of them used to count as loaded.
    const result = await report([
      { href: 'https://www.id.life/_next/static/css/a.css', sheet: refused },
      { href: 'https://www.id.life/_next/static/css/b.css', sheet: refused },
      { href: 'https://www.id.life/_next/static/css/c.css', sheet: { cssRules: { length: 12 } } },
      { href: 'https://www.id.life/_next/static/css/d.css', sheet: { cssRules: { length: 0 } } },
      { href: 'https://www.id.life/_next/static/css/e.css', sheet: null },
    ]);
    expect([result.css_applied, result.css_sheets, result.css_loaded]).toEqual([0, 4, 1]);
  });

  test("another origin's stylesheet is left out: its rules cannot be read either way", async () => {
    const result = await report([
      { href: 'https://fonts.example/x.css', sheet: refused },
      { href: 'https://www.id.life/_next/static/css/a.css', sheet: { cssRules: { length: 3 } } },
    ]);
    expect([result.css_sheets, result.css_loaded]).toEqual([1, 1]);
  });
});
