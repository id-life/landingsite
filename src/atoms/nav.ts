import { NAV_LIST, NavItem, type SectionId } from '@/components/nav/nav';
import { atom, type Atom } from 'jotai';
import { selectAtom } from 'jotai/utils';

export const currentPageAtom = atom<NavItem>(NAV_LIST[0]);

export const currentPageIndexAtom = selectAtom(currentPageAtom, (page) => NAV_LIST.findIndex((item) => item.id === page.id));

export const mobileNavOpenAtom = atom<boolean>(false);

export const navigateToAtom = atom<NavItem | null>(null);

/** True once HashRouter has applied the URL (deep link) to the currently mounted experience. */
export const initialRouteHandledAtom = atom<boolean>(false);

/** Incremented each time the experience (Home, on either deck) mounts; HashRouter maps the URL once per mount. */
export const experienceMountIdAtom = atom<number>(0);

/** True while the experience is mounted (false on /news, /podcast and the other content pages). */
export const experienceMountedAtom = atom<boolean>(false);

// 移动端 portfolio 轮播页面进度条
export const mobilePortfolioPageIndexAtom = atom<number>(0);
export const mobilePortfolioPageNavigateToAtom = atom<number | null>(null);

// inner 页面细长进度条
export const innerPageTotalAtom = atom<number>(0); // 小进度条数量
export const innerPageIndexAtom = atom<number>(0);
export const innerPageNavigateToAtom = atom<number | null>(null);

export const mobileIsScrollingAtom = atom<boolean>(false);

// 移动端的新逻辑
export const mobileCurrentPageAtom = atom<NavItem>(NAV_LIST[0]);
export const mobileCurrentPageIndexAtom = selectAtom(mobileCurrentPageAtom, (page) =>
  NAV_LIST.findIndex((item) => item.id === page.id),
);

const shownAtoms = new Map<SectionId, Atom<boolean>>();
/**
 * Whether the phone deck shows this section. A section reads this, not mobileCurrentPageAtom: it then renders again only
 * when it is entered or left, not on every page turn anywhere in the deck. (All seven rendered on each turn, the hidden
 * ones too, in the task between the finger lifting and the next frame.)
 */
export function phoneSectionShownAtom(id: SectionId): Atom<boolean> {
  let shown = shownAtoms.get(id);
  if (!shown) shownAtoms.set(id, (shown = atom((get) => get(mobileCurrentPageAtom).id === id)));
  return shown;
}
