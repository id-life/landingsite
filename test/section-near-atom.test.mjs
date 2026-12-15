// sectionNearAtom (src/hooks/useDeferredAssets.ts): useSectionNear's rule as one value. The Insights news row reads it so
// that it re-renders when the value turns, not on every section change, so a subscriber must hear only the turns.
import { createStore } from 'jotai';
import { describe, expect, test } from 'vitest';
import { globalLoadedAtom } from '@/atoms/geo';
import { furthestSectionAtom } from '@/atoms/loading';
import { currentPageAtom, mobileCurrentPageAtom } from '@/atoms/nav';
import { NAV_LIST } from '@/components/nav/nav';
import { sectionNearAtom } from '@/hooks/useDeferredAssets';

const INSIGHTS = NAV_LIST.findIndex((item) => item.id === 'insights_page');

describe('sectionNearAtom', () => {
  test('before the reveal only a deep link to the section or beyond counts; after it, the section before it too', () => {
    const store = createStore();
    const near = sectionNearAtom(INSIGHTS);
    store.set(furthestSectionAtom, INSIGHTS - 1);
    expect(store.get(near)).toBe(false);
    store.set(furthestSectionAtom, INSIGHTS);
    expect(store.get(near)).toBe(true);

    const revealed = createStore();
    revealed.set(globalLoadedAtom, true);
    expect(revealed.get(near)).toBe(false);
    revealed.set(furthestSectionAtom, INSIGHTS - 1);
    expect(revealed.get(near)).toBe(true);
  });

  test('the current section counts on either deck, as the furthest one does', () => {
    const laptop = createStore();
    laptop.set(globalLoadedAtom, true);
    laptop.set(currentPageAtom, NAV_LIST[INSIGHTS - 1]);
    expect(laptop.get(sectionNearAtom(INSIGHTS))).toBe(true);

    const phone = createStore();
    phone.set(globalLoadedAtom, true);
    phone.set(mobileCurrentPageAtom, NAV_LIST[INSIGHTS - 1]);
    expect(phone.get(sectionNearAtom(INSIGHTS))).toBe(true);
  });

  test('a subscriber hears the turn only, not every section change', () => {
    const store = createStore();
    store.set(globalLoadedAtom, true);
    const near = sectionNearAtom(INSIGHTS);
    let heard = 0;
    store.sub(near, () => (heard += 1));
    for (const item of NAV_LIST) store.set(currentPageAtom, item);
    store.set(currentPageAtom, NAV_LIST[NAV_LIST.length - 1]);
    store.set(furthestSectionAtom, NAV_LIST.length - 1);
    expect(store.get(near)).toBe(true);
    // Hero to Portfolio turns it true; Insights to Connect leave it true. Back to the hero would turn it off again only
    // if nothing kept the furthest section, which the sections that load on approach do.
    expect(heard).toBe(1);
  });
});
