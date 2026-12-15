// MOT-01: the desktop deck has one refresh on resize, useResizeRefresh's, which re-snaps to the section the visitor
// was on in the same task. ScrollTrigger's own refresh on resize (200 ms after it, without a re-snap) is turned off
// while the deck is mounted by leaving 'resize' out of autoRefreshEvents, and GSAP's default list is put back when the
// deck unmounts. Both lists are checked against the ScrollTrigger the site bundles, so a GSAP upgrade that changes its
// default events, or how it matches them, fails here rather than as a flash of the wrong section after a zoom.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SCROLL_TRIGGER_AUTO_REFRESH, SCROLL_TRIGGER_AUTO_REFRESH_NO_RESIZE } from '@/hooks/useResizeRefresh';

// The ES module webpack bundles ('gsap/ScrollTrigger' resolves to it for import).
const gsapDir = dirname(createRequire(import.meta.url).resolve('gsap/package.json'));
const source = readFileSync(join(gsapDir, 'ScrollTrigger.js'), 'utf8');

/** The events ScrollTrigger listens to by default: the names in its _autoRefresh list. */
function gsapDefaultEvents() {
  const list = source.match(/_autoRefresh = \[([\s\S]*?)\];/);
  expect(list, "ScrollTrigger's _autoRefresh list").not.toBeNull();
  return [...list[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
}

describe("ScrollTrigger's own refresh on resize (desktop deck)", () => {
  test("the list put back on unmount is GSAP's default, every event of it", () => {
    expect(SCROLL_TRIGGER_AUTO_REFRESH.split(',').sort()).toEqual(gsapDefaultEvents().sort());
  });

  test('the list used while the deck is mounted is the default without resize, and nothing else', () => {
    const expected = gsapDefaultEvents()
      .filter((name) => name !== 'resize')
      .sort();
    expect(SCROLL_TRIGGER_AUTO_REFRESH_NO_RESIZE.split(',').sort()).toEqual(expected);
  });

  test("GSAP turns its resize refresh off only when 'resize' appears nowhere in the list", () => {
    // ScrollTrigger.config: _ignoreResize = (vars.autoRefreshEvents + "").indexOf("resize") === -1
    expect(source).toContain('_ignoreResize = (vars.autoRefreshEvents + "").indexOf("resize") === -1');
    expect(SCROLL_TRIGGER_AUTO_REFRESH_NO_RESIZE).not.toContain('resize');
    expect(SCROLL_TRIGGER_AUTO_REFRESH).toContain('resize');
  });
});
