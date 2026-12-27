// Hero-first loading on the phone deck (src/motion/deckSections.ts, src/app/(home)/_components/lower-sections.tsx and
// deck-sections.tsx): the lower sections (Insights to Connect) are one chunk; the phone deck's first commit on / holds
// Mission and Portfolio without it, and the lower sections mount later, nearest first; a move to one that has not
// mounted yet waits for its first commit before it is shown. A visit that lands near a lower section, and the laptop
// deck always, hold them in the first commit, as before.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const landing = (pathname, extra = {}) => ({ pathname, hash: '', returnPage: null, ...extra });
const LOWER = ['insights_page', 'spectrum_page', 'engagement_page', 'twin_page', 'connect_page'];

describe('whether a phone visit’s first screen needs the lower sections', () => {
  let lower;
  beforeEach(async () => {
    vi.resetModules();
    lower = await import('@/app/(home)/_components/lower-sections');
  });

  test('a visit to / does not: Mission and Portfolio, which START and a swipe go to, are in the shell', async () => {
    expect(lower.landingNeedsLower(landing('/'))).toBe(false);
    expect((await import('@/motion/deckSections')).DEFERRED_SECTIONS).toEqual(LOWER);
  });

  test('every section’s own address does: each has a lower section within a step (Portfolio has Insights)', () => {
    for (const href of ['/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect'])
      expect(lower.landingNeedsLower(landing(href)), href).toBe(true);
  });

  test('a return from a content page to a section below Mission does', () => {
    expect(lower.landingNeedsLower(landing('/', { returnPage: 'portfolio_page' }))).toBe(true);
    expect(lower.landingNeedsLower(landing('/', { returnPage: 'connect_page' }))).toBe(true);
    expect(lower.landingNeedsLower(landing('/', { returnPage: 'vision_page' }))).toBe(false);
  });

  test('a hash on / does: it may be an old share link (/#<key>), which Spectrum handles', () => {
    expect(lower.landingNeedsLower(landing('/', { hash: '#ardd-2025' }))).toBe(true);
    expect(lower.landingNeedsLower(landing('/', { hash: '#content-start' }))).toBe(true);
  });
});

describe('the sections a share link needs', () => {
  let deck;
  beforeEach(async () => {
    vi.resetModules();
    deck = await import('@/motion/deckSections');
  });

  test('a share link changed while the deck is shown asks for Spectrum and the section it opens with its neighbours', () => {
    expect(deck.sectionsForHash('#the-network-state')).toEqual(['spectrum_page', 'engagement_page', 'twin_page']);
    expect(deck.sectionsForHash('#digital-twin')).toEqual(['spectrum_page', 'engagement_page', 'twin_page', 'connect_page']);
    expect(deck.sectionsForHash('#content-start')).toEqual([]);
    expect(deck.sectionsForHash('')).toEqual([]);
  });

  test('Connect is its section and its contact panel', () => {
    expect(deck.partsOfSection('connect_page')).toEqual(['connect_page', 'contact_panel']);
    expect(deck.partsOfSection('twin_page')).toEqual(['twin_page']);
  });
});

describe('the order the lower sections mount in', () => {
  test('nearest to the section on screen first, the one below before the one above', async () => {
    const { mountOrder } = await import('@/motion/deckSections');
    expect(mountOrder(0, LOWER)).toEqual(LOWER);
    expect(mountOrder(1, LOWER)).toEqual(LOWER);
    expect(mountOrder(3, LOWER)).toEqual(['spectrum_page', 'engagement_page', 'insights_page', 'twin_page', 'connect_page']);
    expect(mountOrder(6, ['twin_page', 'insights_page', 'spectrum_page'])).toEqual([
      'twin_page',
      'spectrum_page',
      'insights_page',
    ]);
  });
});

describe('what is mounted', () => {
  let deck;
  beforeEach(async () => {
    vi.resetModules();
    deck = await import('@/motion/deckSections');
  });

  test('Mission and Portfolio are always mounted; Connect only with its contact panel', () => {
    expect(deck.isSectionMounted('vision_page')).toBe(true);
    expect(deck.isSectionMounted('portfolio_page')).toBe(true);
    expect(deck.isSectionMounted('connect_page')).toBe(false);
    deck.notePartMounted('connect_page', true);
    expect(deck.isSectionMounted('connect_page')).toBe(false);
    deck.notePartMounted('contact_panel', true);
    expect(deck.isSectionMounted('connect_page')).toBe(true);
    deck.notePartMounted('contact_panel', false);
    expect(deck.isSectionMounted('connect_page')).toBe(false);
  });

  test('whenSectionMounted runs once, when the section has mounted', () => {
    const calls = [];
    deck.whenSectionMounted('spectrum_page', () => calls.push('spectrum'));
    deck.notePartMounted('insights_page', true);
    expect(calls).toEqual([]);
    deck.notePartMounted('spectrum_page', true);
    deck.notePartMounted('spectrum_page', false);
    deck.notePartMounted('spectrum_page', true);
    expect(calls).toEqual(['spectrum']);
    deck.whenSectionMounted('spectrum_page', () => calls.push('again'));
    expect(calls).toEqual(['spectrum', 'again']);
  });

  test('a request made now outranks one in the background', () => {
    deck.wantSection('connect_page', 'idle');
    expect(deck.partWanted('contact_panel')).toBe('idle');
    deck.wantSection('connect_page', 'now');
    deck.wantSection('connect_page', 'idle');
    expect(deck.partWanted('connect_page')).toBe('now');
    expect(deck.partWanted('twin_page')).toBe(null);
  });
});

describe('mounting in idle slices', () => {
  let deck;
  let idle;
  let loads;
  /** The deck itself: a wanted part mounts at once (its code is in). */
  const mountWhenWanted = () =>
    deck.subscribeDeckSections(() => {
      for (const part of [...deck.DEFERRED_SECTIONS, 'contact_panel'])
        if (deck.partWanted(part) && !deck.isSectionMounted(part === 'contact_panel' ? 'connect_page' : part))
          deck.notePartMounted(part, true);
    });
  beforeEach(async () => {
    vi.resetModules();
    deck = await import('@/motion/deckSections');
    idle = [];
    loads = 0;
  });
  /** `arrives`: a promise the code waits for (a slow link), else it is in at once. */
  const start = (current, { fail = false, arrives = null } = {}) =>
    deck.mountInIdleSlices({
      current: () => current,
      load: () => {
        loads += 1;
        if (fail) return Promise.reject(new Error('offline'));
        return arrives ?? Promise.resolve();
      },
      idle: (callback) => {
        idle.push(callback);
        return () => idle.splice(idle.indexOf(callback), 1);
      },
    });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const nextSlice = async () => {
    idle.shift()();
    await flush();
  };

  test('one section per idle period, nearest first, skipping those already mounted', async () => {
    mountWhenWanted();
    deck.notePartMounted('insights_page', true);
    start(1);
    await flush();
    // Nothing mounts before an idle period, the first section included.
    expect(deck.isSectionMounted('spectrum_page')).toBe(false);
    expect(idle).toHaveLength(1);
    await nextSlice();
    expect(deck.isSectionMounted('spectrum_page')).toBe(true);
    // The next one waits for an idle period of its own.
    expect(deck.isSectionMounted('engagement_page')).toBe(false);
    await nextSlice();
    expect(deck.isSectionMounted('engagement_page')).toBe(true);
    await nextSlice();
    await nextSlice();
    expect(deck.sectionsNotMounted()).toEqual([]);
    expect(idle).toEqual([]);
  });

  test('code that arrives late mounts nothing by arriving: the idle period is asked for after it', async () => {
    mountWhenWanted();
    let arrive;
    start(0, { arrives: new Promise((resolve) => (arrive = resolve)) });
    await flush();
    // Still on its way: no idle period has been asked for, so none can come before the code and mount on arrival.
    expect(idle).toEqual([]);
    arrive();
    await flush();
    expect(deck.partWanted('insights_page')).toBe(null);
    expect(idle).toHaveLength(1);
    await nextSlice();
    expect(deck.isSectionMounted('insights_page')).toBe(true);
  });

  test('the section nearest the visitor when the idle period comes is the one that mounts', async () => {
    mountWhenWanted();
    let current = 1;
    deck.mountInIdleSlices({
      current: () => current,
      load: () => Promise.resolve(),
      idle: (callback) => (idle.push(callback), () => idle.splice(idle.indexOf(callback), 1)),
    });
    await flush();
    current = 5;
    await nextSlice();
    expect(deck.isSectionMounted('twin_page')).toBe(true);
    expect(deck.isSectionMounted('insights_page')).toBe(false);
  });

  test('the next section waits for the one before it to mount', async () => {
    deck.notePartMounted('connect_page', true);
    deck.notePartMounted('contact_panel', true);
    start(6);
    await flush();
    await nextSlice();
    expect(deck.partWanted('twin_page')).toBe('idle');
    expect(idle).toEqual([]);
    deck.notePartMounted('twin_page', true);
    await flush();
    expect(idle).toHaveLength(1);
  });

  test('if the code does not arrive, nothing more is mounted here (a move asks again)', async () => {
    mountWhenWanted();
    start(0, { fail: true });
    await flush();
    expect(loads).toBe(1);
    expect(deck.partWanted('insights_page')).toBe(null);
    expect(idle).toEqual([]);
  });

  test('cancelled, it mounts nothing more', async () => {
    mountWhenWanted();
    const stop = start(0);
    await flush();
    stop();
    expect(idle).toEqual([]);
    await flush();
    expect(deck.partWanted('insights_page')).toBe(null);
  });
});

// The phone driver (useMobileNavigation.tsx) with the section controller: a move to a section that has not mounted yet
// asks for it at once and shows it only once it has mounted; a mounted one is shown at once, as before.
describe('a phone move to a section not mounted yet', () => {
  let ctl;
  let deck;
  let store;
  let atoms;
  // A section change leaves timers behind (the inner page's note to the history entry, 120 ms later:
  // src/motion/innerPages.ts). They run here, on this suite's window: left to real time, one fired during the next
  // suite, whose window has no history, and the run failed on the unhandled error although every test had passed
  // (CI, 2026-12-23; whether it happened depended on how fast the machine was).
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.doMock('react', async () => ({ ...(await vi.importActual('react')), useEffect: (effect) => effect() }));
    vi.doMock('gsap', () => ({ default: { to: () => undefined } }));
    // The driver also tells GSAP's ticker that a change begins (stall.ts, tested on its own): not part of this.
    vi.doMock('@/motion/stall', () => ({ startAfterStall: () => undefined }));
    globalThis.window = {
      location: { pathname: '/', search: '', hash: '', href: 'https://example.test/' },
      history: { state: null, pushState: () => undefined, replaceState: () => undefined },
    };
    globalThis.document = { title: '', documentElement: { dataset: {} } };
    ctl = await import('@/motion/sectionController');
    deck = await import('@/motion/deckSections');
    store = (await import('@/atoms/store')).jotaiStore;
    atoms = await import('@/atoms');
    const { usePhoneSectionDriver } = await import('@/hooks/useMobileNavigation');
    usePhoneSectionDriver(true);
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  test('waits for its first commit, then shows it and lands', () => {
    ctl.goToSection('portfolio_page', 'arrow');
    expect(store.get(atoms.mobileCurrentPageAtom).id).toBe('portfolio_page');
    expect(ctl.getSectionState().phase).toBe('idle');

    ctl.goToSection('twin_page', 'nav');
    expect(deck.partWanted('twin_page')).toBe('now');
    expect(store.get(atoms.mobileCurrentPageAtom).id).toBe('portfolio_page');
    expect(ctl.getSectionState()).toMatchObject({ phase: 'moving', target: 5 });
    deck.notePartMounted('twin_page', true);
    expect(store.get(atoms.mobileCurrentPageAtom).id).toBe('twin_page');
    expect(ctl.getSectionState()).toMatchObject({ phase: 'idle', index: 5 });
  });

  test('another move while it waits retargets it; the section it waited for is never shown', () => {
    ctl.goToSection('connect_page', 'nav');
    expect(deck.partWanted('contact_panel')).toBe('now');
    ctl.goToSection('portfolio_page', 'nav');
    expect(store.get(atoms.mobileCurrentPageAtom).id).toBe('portfolio_page');
    deck.notePartMounted('connect_page', true);
    deck.notePartMounted('contact_panel', true);
    expect(store.get(atoms.mobileCurrentPageAtom).id).toBe('portfolio_page');
    expect(ctl.getSectionState()).toMatchObject({ phase: 'idle', index: 1 });
  });
});

describe('the deck’s first commit', () => {
  const sections = {
    '@/app/insights/Insights': 'insights',
    '@/components/spectrum/Spectrum': 'spectrum',
    '@/components/engagement/Engagement': 'presence',
    '@/app/twin/Twin': 'twin',
    '@/app/connect/Connect': 'connect',
    '@/components/layout/footer/ContactPanel': 'contact panel',
  };
  let lower;
  let parts;
  const at = (pathname) => {
    globalThis.window = {
      location: { pathname, search: '', hash: '' },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  };
  beforeEach(async () => {
    vi.resetModules();
    for (const [path, text] of Object.entries(sections)) vi.doMock(path, () => ({ default: () => text }));
    at('/');
    globalThis.sessionStorage = { getItem: () => null };
    lower = await import('@/app/(home)/_components/lower-sections');
    parts = await import('@/app/(home)/_components/deck-sections');
  });
  const boundary = (deckName) =>
    createElement(Suspense, { fallback: 'loader' }, createElement(lower.DeckSectionsGate, { deck: deckName }), 'COMMITTED');
  const drawn = (deckName) =>
    renderToString(
      createElement(
        'div',
        null,
        [...LOWER, 'contact_panel'].map((part) => createElement(parts.DeckSection, { key: part, part, deck: deckName })),
      ),
    );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  test('a phone visit to / neither asks for the lower sections nor waits for them', async () => {
    lower.loadFirstCommitCode('phone');
    expect(renderToString(boundary('phone'))).toContain('COMMITTED');
    expect(drawn('phone')).toBe('<div></div>');
    await settle();
    expect(lower.lowerSections()).toBe(null);
  });

  test('a phone deep link near a lower section waits for them, and holds them all', async () => {
    at('/insights');
    lower.loadFirstCommitCode('phone');
    const before = renderToString(boundary('phone'));
    expect(before).toContain('loader');
    expect(before).not.toContain('COMMITTED');
    await lower.loadLowerSections();
    await settle();
    expect(renderToString(boundary('phone'))).toContain('COMMITTED');
    expect(drawn('phone').replace(/<!-- -->/g, ' ')).toBe('<div>insights spectrum presence twin connect contact panel</div>');
  });

  test('the laptop deck waits for them on every route, and holds them all', async () => {
    expect(renderToString(boundary('desktop'))).not.toContain('COMMITTED');
    await lower.loadLowerSections();
    await settle();
    expect(renderToString(boundary('desktop'))).toContain('COMMITTED');
    expect(drawn('desktop').replace(/<!-- -->/g, ' ')).toBe('<div>insights spectrum presence twin connect contact panel</div>');
  });

  test('a window that crosses to the laptop deck keeps the phone deck until the lower sections are in', async () => {
    expect(lower.keepsPhoneDeck('desktop')).toBe(false); // nothing mounted yet: the laptop deck's gate waits
    const stop = parts.startDeferredSections();
    expect(lower.keepsPhoneDeck('desktop')).toBe(true);
    expect(lower.keepsPhoneDeck('phone')).toBe(false);
    await lower.loadLowerSections();
    expect(lower.keepsPhoneDeck('desktop')).toBe(false);
    stop();
  });
});

// The saving itself: nothing the experience imports statically reaches the lower sections, so the phone deck's first
// screen does not carry their code. A static import of one of them on that path (Home, HomeEntry, the fixed UI, a hook)
// would put it back without changing anything a test above can see.
const SRC = join(import.meta.dirname, '..', 'src');
const resolveSource = (from, spec) => {
  if (spec.includes('?')) return null;
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  const file = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'].map((end) => base + end);
  return file.find((candidate) => existsSync(candidate) && /\.(ts|tsx|js|mjs)$/.test(candidate)) ?? null;
};
const staticallyReached = (entries) => {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const specs = [];
    for (const [, clause, spec] of code.matchAll(/(?:^|[\n;])\s*(?:import|export)\s+([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g)) {
      const named = clause.match(/^\{([^}]*)\}$/);
      const typeOnly =
        /^type\s/.test(clause) || (named && named[1].split(',').every((part) => !part.trim() || /^type\s/.test(part.trim())));
      if (!typeOnly) specs.push(spec);
    }
    for (const [, spec] of code.matchAll(/(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g)) specs.push(spec);
    for (const [, spec] of code.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.push(spec);
    for (const spec of specs) {
      const next = resolveSource(file, spec);
      if (next) queue.push(next);
    }
  }
  return new Set([...seen].map((file) => relative(SRC, file)));
};

describe('the lower sections stay out of the experience’s static imports', () => {
  const home = join(SRC, 'app/(home)/_components');

  test('Home and HomeEntry reach them only through their chunk', () => {
    const reached = staticallyReached([join(home, 'HomeEntry.tsx'), join(home, 'Home.tsx')]);
    // The walk itself works: it reaches the shell the first commit always holds, Portfolio and the sheet included.
    expect(reached).toContain('components/gl/ProgressLoader.tsx');
    expect(reached).toContain('app/(home)/_components/deck-sections.tsx');
    expect(reached).toContain('app/vision/Vision.tsx');
    expect(reached).toContain('app/portfolio/_components/Portfolio.tsx');
    expect(reached).toContain('components/layout/footer/SubscribeSheet.tsx');
    expect(reached).toContain('components/common/FixedUI.tsx');
    for (const section of [
      'app/(home)/_components/LowerSections.tsx',
      'app/insights/Insights.tsx',
      'components/spectrum/Spectrum.tsx',
      'components/engagement/Engagement.tsx',
      'app/twin/Twin.tsx',
      'app/connect/Connect.tsx',
      'components/layout/footer/ContactPanel.tsx',
    ])
      expect(reached, section).not.toContain(section);
  });

  test('HomeEntry, in the route’s first scripts, does not pull the deck’s code in with the loader', () => {
    const reached = staticallyReached([join(home, 'HomeEntry.tsx')]);
    expect(reached).toContain('app/(home)/_components/lower-sections.tsx');
    for (const file of [
      'app/(home)/_components/deck-sections.tsx',
      'motion/deckSections.ts',
      'motion/sectionController.ts',
      'hooks/spectrum/spectrum-routes.ts',
      'atoms/index.ts',
    ])
      expect(reached, file).not.toContain(file);
  });
});
