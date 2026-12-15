// The desktop deck's own parts (src/app/(home)/_components/desktop-parts.tsx): the twin stage, the subscribe strip and
// the contact band are one chunk the phone deck does not wait for. The desktop deck's first commit must still hold them,
// as when they were imported statically (Twin's timeline and the twin's cover hold need a mounted stage), and a part
// asked for before the chunk is in (a window turned from the phone deck) waits in its own boundary, never the deck's.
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
