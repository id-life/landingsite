// Hero-first loading on the phone deck (src/motion/deckSections.ts, src/app/(home)/_components/deck-sections.tsx): the
// deck's first commit holds the sections a step from where the visit lands, the others mount later, nearest first, and
// a move to one that has not mounted yet waits for its first commit before it is shown. The laptop deck holds every
// section in its first commit, as before.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const landing = (pathname, extra = {}) => ({ pathname, hash: '', returnPage: null, current: 'vision_page', ...extra });

describe('the sections in the phone deck’s first commit', () => {
  let deck;
  beforeEach(async () => {
    vi.resetModules();
    deck = await import('@/motion/deckSections');
  });

  test('a visit to / holds Portfolio, the section START and a swipe go to', () => {
    expect(deck.landingSections(landing('/'))).toEqual(['portfolio_page']);
  });

  test('a deep link holds its section and the ones a step from it', () => {
    expect(deck.landingSections(landing('/insights'))).toEqual(['portfolio_page', 'insights_page', 'spectrum_page']);
    expect(deck.landingSections(landing('/digitaltwin'))).toEqual(['engagement_page', 'twin_page', 'connect_page']);
    expect(deck.landingSections(landing('/connect'))).toEqual(['twin_page', 'connect_page']);
  });

  test('a return from a content page holds the section HashRouter restores', () => {
    expect(deck.landingSections(landing('/', { returnPage: 'insights_page' }))).toEqual([
      'portfolio_page',
      'insights_page',
      'spectrum_page',
    ]);
    // HashRouter restores only on '/': elsewhere the address wins.
    expect(deck.landingSections(landing('/connect', { returnPage: 'insights_page' }))).toEqual(['twin_page', 'connect_page']);
  });

  test('the section the deck shows now (kept across mounts of the experience) is held too', () => {
    expect(deck.landingSections(landing('/', { current: 'twin_page' }))).toEqual(['portfolio_page', 'twin_page']);
  });

  test('a share link holds Spectrum, which handles it, and the section it opens with its neighbours', () => {
    expect(deck.landingSections(landing('/presence', { hash: '#the-network-state' }))).toEqual([
      'spectrum_page',
      'engagement_page',
      'twin_page',
    ]);
    // An old share at another address: the router moves it to its own section.
    expect(deck.landingSections(landing('/', { hash: '#ardd-2025' }))).toEqual([
      'portfolio_page',
      'spectrum_page',
      'engagement_page',
      'twin_page',
    ]);
    expect(deck.landingSections(landing('/spectrum', { hash: '#digital-twin' }))).toEqual([
      'insights_page',
      'spectrum_page',
      'engagement_page',
      'twin_page',
      'connect_page',
    ]);
    // A hash no route knows changes nothing.
    expect(deck.landingSections(landing('/', { hash: '#nothing' }))).toEqual(['portfolio_page']);
  });

  test('a share link changed while the deck is shown asks for the same sections', () => {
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

describe('the order the other sections mount in', () => {
  test('nearest to the section on screen first, the one below before the one above', async () => {
    const { mountOrder } = await import('@/motion/deckSections');
    const all = ['portfolio_page', 'insights_page', 'spectrum_page', 'engagement_page', 'twin_page', 'connect_page'];
    expect(mountOrder(0, all)).toEqual(all);
    expect(mountOrder(3, all)).toEqual([
      'spectrum_page',
      'engagement_page',
      'insights_page',
      'twin_page',
      'portfolio_page',
      'connect_page',
    ]);
    expect(mountOrder(6, ['portfolio_page', 'twin_page', 'insights_page'])).toEqual([
      'twin_page',
      'insights_page',
      'portfolio_page',
    ]);
  });
});

describe('what is mounted', () => {
  let deck;
  beforeEach(async () => {
    vi.resetModules();
    deck = await import('@/motion/deckSections');
  });

  test('Mission is always mounted; Connect only with its contact panel', () => {
    expect(deck.isSectionMounted('vision_page')).toBe(true);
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
    loads = [];
  });
  const start = (current, fail = new Set()) =>
    deck.mountInIdleSlices({
      current: () => current,
      load: (section) => {
        loads.push(section);
        return fail.has(section) ? Promise.reject(new Error('offline')) : Promise.resolve();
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
    deck.notePartMounted('portfolio_page', true);
    start(0);
    await flush();
    expect(loads).toEqual(['insights_page']);
    expect(deck.isSectionMounted('insights_page')).toBe(true);
    // The next one waits for an idle period.
    expect(deck.isSectionMounted('spectrum_page')).toBe(false);
    await nextSlice();
    expect(deck.isSectionMounted('spectrum_page')).toBe(true);
    await nextSlice();
    await nextSlice();
    await nextSlice();
    expect(loads).toEqual(['insights_page', 'spectrum_page', 'engagement_page', 'twin_page', 'connect_page']);
    expect(deck.sectionsNotMounted()).toEqual([]);
    await nextSlice();
    expect(idle).toEqual([]);
  });

  test('the next section waits for the one before it to mount', async () => {
    deck.notePartMounted('connect_page', true);
    deck.notePartMounted('contact_panel', true);
    start(6);
    await flush();
    expect(loads).toEqual(['twin_page']);
    expect(deck.partWanted('twin_page')).toBe('idle');
    expect(idle).toEqual([]);
    deck.notePartMounted('twin_page', true);
    expect(idle).toHaveLength(1);
  });

  test('a section whose code does not arrive is skipped, not waited for', async () => {
    mountWhenWanted();
    start(0, new Set(['portfolio_page']));
    await flush();
    expect(deck.partWanted('portfolio_page')).toBe(null);
    await nextSlice();
    expect(deck.isSectionMounted('insights_page')).toBe(true);
  });

  test('cancelled, it mounts nothing more', async () => {
    mountWhenWanted();
    const stop = start(0);
    stop();
    await flush();
    expect(deck.partWanted('portfolio_page')).toBe(null);
  });
});

// The phone driver (useMobileNavigation.tsx) with the section controller: a move to a section that has not mounted yet
// asks for it at once and shows it only once it has mounted; a mounted one is shown at once, as before.
describe('a phone move to a section not mounted yet', () => {
  let ctl;
  let deck;
  let store;
  let atoms;
  beforeEach(async () => {
    vi.resetModules();
    vi.doMock('react', async () => ({ ...(await vi.importActual('react')), useEffect: (effect) => effect() }));
    vi.doMock('gsap', () => ({ default: { to: () => undefined } }));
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

  test('waits for its first commit, then shows it and lands', () => {
    deck.notePartMounted('portfolio_page', true);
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
    deck.notePartMounted('portfolio_page', true);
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
    '@/app/portfolio/_components/Portfolio': 'portfolio',
    '@/app/insights/Insights': 'insights',
    '@/components/spectrum/Spectrum': 'spectrum',
    '@/components/engagement/Engagement': 'presence',
    '@/app/twin/Twin': 'twin',
    '@/app/connect/Connect': 'connect',
    '@/components/layout/footer/ContactPanel': 'contact panel',
    '@/components/layout/footer/SubscribeSheet': 'sheet',
  };
  let parts;
  beforeEach(async () => {
    vi.resetModules();
    for (const [path, text] of Object.entries(sections)) vi.doMock(path, () => ({ default: () => text }));
    globalThis.window = {
      location: { pathname: '/', search: '', hash: '' },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    globalThis.sessionStorage = { getItem: () => null };
    parts = await import('@/app/(home)/_components/deck-sections');
  });
  const boundary = (deckName) =>
    createElement(Suspense, { fallback: 'loader' }, createElement(parts.DeckSectionsGate, { deck: deckName }), 'COMMITTED');
  const drawn = (deckName) =>
    renderToString(
      createElement(
        'div',
        null,
        [
          'portfolio_page',
          'insights_page',
          'spectrum_page',
          'engagement_page',
          'twin_page',
          'connect_page',
          'contact_panel',
        ].map((part) => createElement(parts.DeckSection, { key: part, part, deck: deckName })),
      ),
    );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  test('on the phone deck it waits for the sections a step from the landing and the sheet, and holds only them', async () => {
    const before = renderToString(boundary('phone'));
    expect(before).toContain('loader');
    expect(before).not.toContain('COMMITTED');
    await Promise.all(parts.firstCommitParts('phone').map(parts.loadPart));
    await settle();
    expect(renderToString(boundary('phone'))).toContain('COMMITTED');
    expect(drawn('phone')).toBe('<div>portfolio</div>');
  });

  test('on the laptop deck it waits for every section, and holds them all', async () => {
    parts.loadFirstCommitParts('phone');
    await settle();
    expect(renderToString(boundary('desktop'))).not.toContain('COMMITTED');
    parts.loadFirstCommitParts('desktop');
    await Promise.all(parts.firstCommitParts('desktop').map(parts.loadPart));
    await settle();
    expect(renderToString(boundary('desktop'))).toContain('COMMITTED');
    expect(drawn('desktop').replace(/<!-- -->/g, ' ')).toBe(
      '<div>portfolio insights spectrum presence twin connect contact panel</div>',
    );
  });

  test('the phone deck’s first commit holds the SUBSCRIBE sheet (5c opens it when the intro ends); the laptop’s never', () => {
    expect(parts.firstCommitParts('phone')).toEqual(['portfolio_page', 'subscribe_sheet']);
    expect(parts.firstCommitParts('desktop')).not.toContain('subscribe_sheet');
  });

  test('a phone deck mounted after the laptop deck (a turned window) asks for its SUBSCRIBE sheet at once', () => {
    const stop = parts.startDeferredSections();
    return import('@/motion/deckSections').then((deck) => {
      expect(deck.partWanted('subscribe_sheet')).toBe('now');
      stop();
    });
  });

  test('a window that crosses to the laptop deck keeps the phone deck until every section is in', async () => {
    expect(parts.keepsPhoneDeck('desktop')).toBe(false); // nothing mounted yet: the laptop deck's gate waits
    const stop = parts.startDeferredSections();
    expect(parts.keepsPhoneDeck('desktop')).toBe(true);
    expect(parts.keepsPhoneDeck('phone')).toBe(false);
    await Promise.all(parts.firstCommitParts('desktop').map(parts.loadPart));
    expect(parts.keepsPhoneDeck('desktop')).toBe(false);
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
  test('Home and HomeEntry reach them only through their own chunks', () => {
    const home = join(SRC, 'app/(home)/_components');
    const reached = staticallyReached([join(home, 'HomeEntry.tsx'), join(home, 'Home.tsx')]);
    // The walk itself works: it reaches the shell the first commit always holds.
    expect(reached).toContain('components/gl/ProgressLoader.tsx');
    expect(reached).toContain('app/(home)/_components/deck-sections.tsx');
    expect(reached).toContain('app/vision/Vision.tsx');
    expect(reached).toContain('components/common/FixedUI.tsx');
    for (const section of [
      'app/portfolio/_components/Portfolio.tsx',
      'app/insights/Insights.tsx',
      'components/spectrum/Spectrum.tsx',
      'components/engagement/Engagement.tsx',
      'app/twin/Twin.tsx',
      'app/connect/Connect.tsx',
      'components/layout/footer/ContactPanel.tsx',
      'components/layout/footer/SubscribeSheet.tsx',
    ])
      expect(reached, section).not.toContain(section);
  });
});
