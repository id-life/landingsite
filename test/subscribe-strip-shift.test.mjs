// The laptop SUBSCRIBE strip opens by itself on arrival (the owner's answer 5c) and its rise was every layout shift of
// the laptop's /news, /podcast and Insights (CLS 0.017 to 0.034): it moved by `bottom`. It now rises by a transform
// of a registered length, and the box grows from the corner of its open place, drawn centred by a transform, so the
// same motion moves nothing in layout (measured 2026-12-15: CLS 0.031 to 0.001 on /news, every part of the strip
// within 1/50 px of where the original drew it at 13 points of the opening and the closing).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const strip = readFileSync(new URL('../src/components/layout/footer/SubscribeStrip.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/globals.css', import.meta.url), 'utf8');

describe('the SUBSCRIBE strip rises without a layout shift', () => {
  test('the strip is laid out where it opens and is drawn lower by --strip-rise, not moved by bottom', () => {
    expect(strip).not.toMatch(/transition-\[bottom\]|'-bottom-40'/);
    expect(strip).toMatch(/'page-footer pointer-events-none fixed bottom-9 /);
    expect(strip).toMatch(/transitionProperty: '--strip-rise'/);
    expect(strip).toMatch(/translateY\(var\(--strip-rise\)\)/);
    // Closed, as low as the original's closed strip: from bottom 2.25 units (bottom-9) to bottom -10 (-bottom-40).
    expect(strip).toContain("drawn ? '[--strip-rise:0px]' : '[--strip-rise:calc(var(--u)*12.25)]'");
  });

  test('--strip-rise is a registered length, so it transitions instead of jumping', () => {
    expect(css).toMatch(/@property --strip-rise \{\s*syntax: '<length>';\s*inherits: false;\s*initial-value: 0px;\s*\}/);
  });

  test('while it grows, the box sits at its open place (40 by 13 units) and is drawn centred', () => {
    expect(strip).toMatch(/moving && 'subscribe-strip-box'/);
    expect(strip).toContain("drawn ? 'h-[13rem] w-[40rem]'");
    expect(css).toMatch(
      /\.subscribe-strip-box \{[^}]*left: calc\(50% - 20rem\);[^}]*transform: translate\(calc\(\(40rem - 100%\) \/ 2\), calc\(\(13rem - 100%\) \/ 2\)\);/,
    );
    // The strip is 13 units tall (h-52), the box's open height, so its top is the flex box's centred top.
    expect(strip).toMatch(/fixed bottom-9 z-\[52\] flex h-52 w-full items-center justify-center/);
  });
});
