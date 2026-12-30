import { innerPageIndexAtom, innerPageTotalAtom, mobileCurrentPageAtom } from '@/atoms';
import { jotaiStore } from '@/atoms/store';
import { mobileThemeTransitioningAtom } from '@/atoms/theme';
import { NAV, NAV_LIST, NavItem } from '@/components/nav/nav';
import {
  goToSection,
  registerSectionDriver,
  sectionIndex,
  type SectionDriver,
  type SectionSource,
  type SectionTransition,
} from '@/motion/sectionController';
import { PHONE } from '@/motion/original';
import { MENU_SECTION_DELAY_MS } from '@/motion/menu';
import gsap from 'gsap';
import { useCallback, useEffect } from 'react';
import { noteLeftInnerPage } from '@/motion/phoneHandover';
import { noteSectionShown } from '@/motion/entranceHold';
import { startAfterStall } from '@/motion/stall';
import { isSectionMounted, wantSection, whenSectionMounted, type DeferredSection } from '@/motion/deckSections';

/** Show a section on the phone tree (the visible change; the URL is the controller's). */
function show(item: NavItem) {
  // What this change animates starts with the first frame drawn after it, however long the change takes (stall.ts).
  startAfterStall();
  noteSectionShown();
  // The section being left keeps showing its own inner page during its exit (MOT-05, src/motion/phoneHandover.ts).
  noteLeftInnerPage(jotaiStore.get(innerPageIndexAtom));
  // Shown again while it is the current section (the deck put back on its section after a resize: a tablet turned to
  // landscape and back): its inner pages are as its own component set them when it mounted. Resetting them here left
  // the arrows believing the section had no pages, and the first tap left the section from its fifth page.
  const again = jotaiStore.get(mobileCurrentPageAtom).id === item.id;
  jotaiStore.set(mobileCurrentPageAtom, item);
  if (!again) jotaiStore.set(innerPageIndexAtom, 0); // 切换页面时重置内页索引
  if (item.id !== NAV.connect_page.id) {
    // Connect is the one section that scrolls: leaving it returns the page to the top. Only when the page is not
    // there already: the tween read the page's scroll position on every frame of its 0.5 s, on every section change,
    // and each reading laid the page out in the middle of the entrance being played.
    if (window.scrollY !== 0) gsap.to(window, { scrollTo: 0, ...PHONE.connectLeave });
    if (!again) jotaiStore.set(innerPageTotalAtom, 0);
  }
}

/**
 * A section change that cannot be shown at once waits: for the menu's delay, for the section's first commit (a section
 * the deck mounts after its first screen, src/motion/deckSections.ts: asked for at once, it then enters exactly as a
 * mounted one does), and for the background theme's transition (the latest request wins). To the controller it is a
 * transition that ends when the section is shown, so a step or a nav tap in the meantime retargets it instead of being
 * dropped.
 */
function afterThemeTransition(item: NavItem, delayMs: number): SectionTransition {
  let onComplete: (() => void) | null = null;
  let unsubscribe: (() => void) | null = null;
  let cancelMount: (() => void) | null = null;
  const done = () => {
    unsubscribe?.();
    unsubscribe = null;
    show(item);
    onComplete?.();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const whenThemeReady = () => {
    if (!jotaiStore.get(mobileThemeTransitioningAtom)) return done();
    unsubscribe = jotaiStore.sub(mobileThemeTransitioningAtom, () => {
      if (!jotaiStore.get(mobileThemeTransitioningAtom)) done();
    });
  };
  const whenMounted = () => {
    cancelMount = whenSectionMounted(item.id, () => {
      cancelMount = null;
      whenThemeReady();
    });
  };
  return {
    play: () => {
      if (!isSectionMounted(item.id)) wantSection(item.id as DeferredSection, 'now');
      if (delayMs) timer = setTimeout(whenMounted, delayMs);
      else whenMounted();
    },
    reverse: () => undefined,
    kill: () => {
      clearTimeout(timer);
      cancelMount?.();
      cancelMount = null;
      unsubscribe?.();
      unsubscribe = null;
    },
    eventCallback: (type, callback) => {
      if (type === 'onComplete') onComplete = callback;
    },
  };
}

const phoneDriver: SectionDriver = {
  tree: 'phone',
  current: () => Math.max(0, sectionIndex(jotaiStore.get(mobileCurrentPageAtom).id)),
  stepTarget(dir) {
    const next = phoneDriver.current() + dir;
    return next >= 0 && next < NAV_LIST.length ? next : null;
  },
  move(to, { source }) {
    const delayMs = source === 'menu' ? MENU_SECTION_DELAY_MS : 0;
    const item = NAV_LIST[to];
    if (!delayMs && isSectionMounted(item.id) && !jotaiStore.get(mobileThemeTransitioningAtom)) {
      show(item);
      return null;
    }
    return { transition: afterThemeTransition(item, delayMs), reversible: false };
  },
};

/** The phone tree's driver for the section controller (MOT-01). Mounted once, in Home. `enabled` is false on the other deck's mount of Home (one Home for both decks): the hook then does nothing. */
export function usePhoneSectionDriver(enabled = true) {
  useEffect(() => (enabled ? registerSectionDriver(phoneDriver) : undefined), [enabled]);
}

/**
 * Phone section changes go through the section controller, like the desktop deck's. Kept as a hook so the
 * menu, arrows, START, swipes and Spectrum links keep one call; new code can call goToSection() directly.
 */
export function useMobileNavigation() {
  const mobileNavChange = useCallback((item: NavItem, source: SectionSource = 'link') => {
    goToSection(item.id, source);
  }, []);
  return { mobileNavChange };
}
