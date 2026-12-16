// The desktop deck's own parts (src/app/(home)/_components/desktop-parts.tsx): the twin stage, the subscribe strip and
// the contact band are one chunk the phone deck does not wait for. The desktop deck's first commit must still hold them,
// as when they were imported statically (Twin's timeline and the twin's cover hold need a mounted stage), and a part
// asked for before the chunk is in (a window turned from the phone deck) waits in its own boundary, never the deck's.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/app/(home)/_components/DesktopParts', () => ({
  TwinStage: () => 'twin stage',
  SubscribeStrip: () => 'strip',
  ContactBand: () => 'band',
}));

/** HomeEntry's boundary: the gate beside the deck. */
const deckBoundary = (parts, deck) =>
  createElement(Suspense, { fallback: 'loader' }, createElement(parts.DesktopPartsGate, { deck }), 'deck');

describe('desktop deck parts', () => {
  beforeEach(() => vi.resetModules());

  test("the desktop deck's first commit waits for its parts", async () => {
    const parts = await import('@/app/(home)/_components/desktop-parts');
    const before = renderToString(deckBoundary(parts, 'desktop'));
    expect(before).toContain('loader');
    expect(before).not.toContain('deck');
    await parts.loadDesktopParts();
    expect(renderToString(deckBoundary(parts, 'desktop'))).toContain('deck');
  });

  test('the phone deck never waits for them', async () => {
    const parts = await import('@/app/(home)/_components/desktop-parts');
    const html = renderToString(deckBoundary(parts, 'phone'));
    expect(html).toContain('deck');
    expect(html).not.toContain('loader');
  });

  test('once the chunk is in, each part draws itself at once', async () => {
    const parts = await import('@/app/(home)/_components/desktop-parts');
    await parts.loadDesktopParts();
    expect(renderToString(createElement(parts.TwinStagePart))).toContain('twin stage');
    expect(renderToString(createElement(parts.SubscribeStripPart))).toContain('strip');
    expect(renderToString(createElement(parts.ContactBandPart))).toContain('band');
  });

  test('a part asked for before the chunk is in waits in its own boundary, then draws itself', async () => {
    const parts = await import('@/app/(home)/_components/desktop-parts');
    const deck = (part) => createElement(Suspense, { fallback: 'loader' }, 'deck', createElement(part));
    const early = renderToString(deck(parts.TwinStagePart));
    expect(early).toContain('deck');
    expect(early).not.toContain('loader');
    expect(early).not.toContain('twin stage');
    await parts.loadDesktopParts();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(renderToString(deck(parts.TwinStagePart))).toContain('twin stage');
  });
});

// The saving itself: nothing the experience imports statically reaches the desktop parts, so the phone deck's first
// screen never carries them. A static import of the stage, the strip or the band anywhere on that path (Home, a section,
// a hook) would put their code back into the phone's first screen without changing anything a test above can see.
const SRC = join(import.meta.dirname, '..', 'src');
const resolveSource = (from, spec) => {
  if (spec.includes('?')) return null;
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  const file = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'].map((end) => base + end);
  return file.find((candidate) => existsSync(candidate) && /\.(ts|tsx|js|mjs)$/.test(candidate)) ?? null;
};
/** The source files a module reaches through static imports, re-exports and requires (dynamic import() excluded). */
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

describe("the desktop deck's parts stay out of the experience's static imports", () => {
  test('Home and HomeEntry reach the twin stage, the strip and the band only through the lazy chunk', () => {
    const home = join(SRC, 'app/(home)/_components');
    const reached = staticallyReached([join(home, 'HomeEntry.tsx'), join(home, 'Home.tsx')]);
    // The walk itself works: it reaches what Home does import statically.
    expect(reached).toContain('app/(home)/_components/desktop-parts.tsx');
    expect(reached).toContain('components/twin/TwinStageFrame.tsx');
    expect(reached).toContain('app/vision/Vision.tsx');
    for (const part of [
      'app/(home)/_components/DesktopParts.tsx',
      'components/twin/TwinThreeWrapper.tsx',
      'components/layout/footer/SubscribeStrip.tsx',
      'components/layout/footer/ContactBand.tsx',
    ])
      expect(reached, part).not.toContain(part);
  });
});
