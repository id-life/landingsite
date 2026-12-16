import type { Swiper as SwiperType } from 'swiper';

/**
 * Whether slide `index` lies wholly inside the row, give or take a pixel. Not Swiper's swiper-slide-fully-visible: it
 * compares the slide's offsetLeft, which the browser rounds to a whole pixel, with widths that are not whole, so on a
 * row of an odd width the second card of a page fell half a pixel "outside", was made inert and could not even be
 * clicked (PODCAST and 长生周报 at 1280x720, 1536x864, 1600x900 and other common laptop sizes).
 */
const EDGE_TOLERANCE_PX = 1;
export function slideInView(swiper: Pick<SwiperType, 'slidesGrid' | 'slidesSizesGrid' | 'translate' | 'width'>, index: number) {
  const start = swiper.slidesGrid[index] + swiper.translate;
  const end = start + swiper.slidesSizesGrid[index];
  return start >= -EDGE_TOLERANCE_PX && end <= swiper.width + EDGE_TOLERANCE_PX;
}

/**
 * Keyboard rule for the Insights rows (NEWS & TALKS, PODCAST, 长生周报), on both decks: only the cards of the page in
 * view are keyboard stops; the cards of the other pages are inert, and the arrows (which are stops) change the page.
 *
 * The cards are real links, so without this a Tab or Shift+Tab could focus a card on another page and the browser
 * scrolled the row's clipped box sideways to show it, behind the carousel's back: cards cut in half, an empty half, a
 * page count that no longer matched, arrows that could not repair it. Letting the carousel follow the focus instead
 * would walk a keyboard user through every card of every page (167 stops on the laptop) and still race the browser's
 * own scroll; the original's cards were no stops at all, so its arrows were the way through the pages.
 *
 * Spread onto each row's <Swiper>. The inert marks are set on the slides' own elements (React does not render them),
 * after every settle, resize and change of slides.
 */
function syncInert(swiper: SwiperType) {
  const focused = document.activeElement;
  let focusLeaves = false;
  for (const [index, slide] of swiper.slides.entries()) {
    const inView = slideInView(swiper, index);
    if (!inView && focused && slide.contains(focused)) focusLeaves = true;
    slide.inert = !inView;
  }
  // A drag or a swipe carried the focused card's page out of view: the card became inert and the focus would fall to
  // the page body. Keep it in the row, on the first card of the page now in view (without scrolling anything).
  if (focusLeaves) {
    const first = swiper.slides
      .find((slide) => !slide.inert)
      ?.querySelector<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]');
    first?.focus({ preventScroll: true });
  }
}

/** The row's clipped box never scrolls itself: Swiper moves its pages by transform, so any scroll is a stray one. */
function pinScroll(swiper: SwiperType) {
  const el = swiper.el;
  if (!el || el.dataset.scrollPinned) return;
  el.dataset.scrollPinned = '';
  el.addEventListener('scroll', () => {
    if (el.scrollLeft !== 0) el.scrollLeft = 0;
    if (el.scrollTop !== 0) el.scrollTop = 0;
  });
}

export const rowKeyboardProps = {
  watchSlidesProgress: true,
  onAfterInit: (swiper: SwiperType) => {
    pinScroll(swiper);
    syncInert(swiper);
  },
  onSlideChangeTransitionEnd: syncInert,
  onTransitionEnd: syncInert,
  onResize: syncInert,
  onSlidesUpdated: syncInert,
};
