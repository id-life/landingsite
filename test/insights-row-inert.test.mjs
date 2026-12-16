// The Insights rows make the cards of the pages out of view inert (rowKeyboard.ts). Which cards are in view is
// worked out from Swiper's own layout numbers, give or take a pixel: Swiper's swiper-slide-fully-visible class compares
// a rounded offsetLeft with widths that are not whole, so on a row of an odd width the second card of the page in
// view counted as outside and could not be clicked (PODCAST and 长生周报 at 1280x720, 1536x864, 1600x900).
import { describe, expect, test } from 'vitest';
import { slideInView } from '@/app/insights/_components/rowKeyboard';

/** A laptop row: two cards a page, 24 px apart, as Swiper lays them out (fractional widths, no rounding). */
function row(width, slides = 6, perView = 2, gap = 24) {
  const size = (width - gap * (perView - 1)) / perView;
  return {
    width,
    slidesSizesGrid: Array.from({ length: slides }, () => size),
    slidesGrid: Array.from({ length: slides }, (_, i) => i * (size + gap)),
    translate: 0,
  };
}

describe('Insights row: cards in view', () => {
  test.each([1001, 1025, 1167, 1263.5, 1440])('both cards of the first page are in view on a %s px row', (width) => {
    const swiper = row(width);
    expect([0, 1, 2, 3].map((i) => slideInView(swiper, i))).toEqual([true, true, false, false]);
  });

  test('after one step the page in view is the second and third card', () => {
    const swiper = row(1167);
    swiper.translate = -swiper.slidesGrid[1];
    expect([0, 1, 2, 3].map((i) => slideInView(swiper, i))).toEqual([false, true, true, false]);
  });

  test('a card cut by more than a pixel is not in view', () => {
    const swiper = row(1167);
    swiper.translate = -2;
    expect(slideInView(swiper, 0)).toBe(false);
    swiper.translate = -0.5;
    expect(slideInView(swiper, 0)).toBe(true);
  });
});
