// The phone deck shown again on the section it is on (after a resize: a tablet turned to landscape and back) keeps
// that section's inner pages; only a change of section starts the next one at its first page. And the laptop deck's
// arrows, which have no inner pages, never touch the phone deck's inner-page state.
// (The browser check is e2e/specs/browser/spectrum-turned-pages.tablet.spec.mjs.)
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

test('showing the current section again does not reset its inner pages', () => {
  const driver = read('hooks/useMobileNavigation.tsx');
  expect(driver).toContain('const again = jotaiStore.get(mobileCurrentPageAtom).id === item.id;');
  expect(driver).toContain('if (!again) jotaiStore.set(innerPageIndexAtom, 0);');
  expect(driver).toContain('if (!again) jotaiStore.set(innerPageTotalAtom, 0);');
  // No unguarded reset is left.
  expect(driver.match(/jotaiStore\.set\(innerPage(Index|Total)Atom, 0\)/g)).toHaveLength(2);
});

test("the laptop deck's arrows leave the inner-page state alone", () => {
  expect(read('components/common/PageArrows.tsx')).not.toMatch(/innerPage(Index|Total|NavigateTo)Atom/);
});
