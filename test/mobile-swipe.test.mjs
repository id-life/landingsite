// The phone deck's vertical swipe (useMobileSwipe) changes section like the arrows, but not while a modal dialog is
// open: a swipe on the video popup's backdrop changed the section behind the popup, because only swipes that start
// inside a dialog were ignored. The SUBSCRIBE sheet that opened by itself is not modal (no aria-modal, the owner's
// answer 5c), and swipes beside it keep changing section. Runs the hook's effect against a fake window and document
// (node environment): it judges which swipes step, not how the step looks.
import { beforeEach, describe, expect, test, vi } from 'vitest';

const steps = [];
const jump = vi.hoisted(() => vi.fn());
vi.mock('@/motion/sectionController', () => ({ goToSection: jump }));
vi.mock('react', () => ({ useEffect: (effect) => effect(), useRef: (current) => ({ current }) }));
vi.mock('jotai', () => ({ useAtomValue: (atom) => atom.value }));
vi.mock('@/atoms', () => ({
  globalLoadedAtom: { value: true },
  jotaiStore: { get: (atom) => atom.value },
  mobileNavOpenAtom: { value: false },
  mobileCurrentPageAtom: { value: { id: 'insights_page' } },
}));
vi.mock('@/components/common/SectionPager', () => ({
  useSectionStep: () => (up, source) => steps.push([up ? 'up' : 'down', source]),
}));

/** An element that matches the selectors it is given (one per entry of a selector list), as Element.closest does. */
class FakeElement {
  constructor(matches = [], parent = null) {
    this.matches = matches;
    this.parentElement = parent;
    this.scrollHeight = 0;
    this.clientHeight = 0;
    this.scrollTop = 0;
  }
  closest(selectors) {
    const list = selectors.split(',').map((s) => s.trim());
    if (this.matches.some((m) => list.includes(m))) return this;
    return this.parentElement?.closest(selectors) ?? null;
  }
}

let handlers;
let modal;
const body = new FakeElement();

beforeEach(async () => {
  steps.length = 0;
  jump.mockClear();
  handlers = {};
  modal = null;
  globalThis.Element = FakeElement;
  globalThis.getComputedStyle = () => ({ overflowY: 'visible' });
  globalThis.window = {
    scrollY: 0,
    innerHeight: 0,
    addEventListener: (type, handler) => (handlers[type] = handler),
    removeEventListener: () => {},
  };
  globalThis.document = {
    body,
    documentElement: new FakeElement(),
    querySelector: (selector) => (selector === '[aria-modal="true"]' ? modal : null),
  };
  vi.resetModules();
  const { useMobileSwipe } = await import('@/hooks/anim/useMobileSwipe');
  useMobileSwipe(true);
});

describe('wheel and keys in a narrow desktop window', () => {
  const event = (options = {}) => ({
    target: new FakeElement([], body),
    deltaY: 120,
    deltaMode: 0,
    deltaX: 0,
    timeStamp: 0,
    preventDefault: vi.fn(),
    ...options,
  });

  test('one gesture includes momentum and a stray reverse tick, a deliberate turn steps back', () => {
    for (const [i, deltaY] of [3, 9, 48, 23, 13, -1, 12, 5, 2, 1].entries()) {
      handlers.wheel(event({ deltaY, timeStamp: i * 40 }));
    }
    expect(steps).toEqual([['down', 'wheel']]);
    handlers.wheel(event({ deltaY: -6, timeStamp: 380 }));
    handlers.wheel(event({ deltaY: -6, timeStamp: 400 }));
    handlers.wheel(event({ deltaY: 1, deltaMode: 1, timeStamp: 660 }));
    expect(steps).toEqual([
      ['down', 'wheel'],
      ['up', 'wheel'],
      ['down', 'wheel'],
    ]);
  });

  test('a column keeps the gesture that reaches its edge, including the tail', () => {
    const target = Object.assign(new FakeElement([], body), { scrollHeight: 300, clientHeight: 260 });
    globalThis.getComputedStyle = () => ({ overflowY: 'auto' });
    const first = event({ target });
    handlers.wheel(first);
    expect(first.preventDefault).not.toHaveBeenCalled();
    handlers.keydown(event({ target, key: 'PageDown' }));
    target.scrollTop = 40;
    handlers.wheel(event({ target, timeStamp: 80 }));
    expect(steps).toEqual([]);
    handlers.wheel(event({ target, timeStamp: 400 }));
    expect(steps).toEqual([['down', 'wheel']]);
  });

  test('no zoom, lateral scroll, typing, modal or menu event moves the page', () => {
    handlers.wheel(event({ ctrlKey: true }));
    handlers.wheel(event({ deltaX: 140, timeStamp: 300 }));
    handlers.wheel(event({ target: new FakeElement(['input']), timeStamp: 600 }));
    handlers.keydown(event({ key: 'ArrowUp', target: new FakeElement(['textarea']) }));
    handlers.keydown(event({ key: ' ', target: new FakeElement(['button']) }));
    handlers.keydown(event({ key: 'ArrowDown', repeat: true }));
    modal = new FakeElement();
    handlers.wheel(event({ timeStamp: 900 }));
    handlers.keydown(event({ key: 'PageDown' }));
    modal = null;
    document.documentElement.dataset = { menuOpen: 'true' };
    handlers.wheel(event({ timeStamp: 1200 }));
    handlers.keydown(event({ key: 'End' }));
    expect(steps).toEqual([]);
    expect(jump).not.toHaveBeenCalled();
  });

  test('vertical keys use the inner pager and Home/End use the section controller', () => {
    handlers.keydown(event({ key: 'ArrowDown' }));
    handlers.keydown(event({ key: 'PageUp' }));
    handlers.keydown(event({ key: ' ', shiftKey: true }));
    expect(steps).toEqual([
      ['down', 'key'],
      ['up', 'key'],
      ['up', 'key'],
    ]);
    handlers.keydown(event({ key: 'Home' }));
    handlers.keydown(event({ key: 'End' }));
    expect(jump.mock.calls).toEqual([
      [0, 'key'],
      [6, 'key'],
    ]);
  });
});

/** A one-finger swipe from y0 to y1 at x = 195 that starts on `target`. */
function swipe(target, y0 = 790, y1 = 600) {
  handlers.touchstart({ touches: [{ clientX: 195, clientY: y0 }], target });
  handlers.touchend({ changedTouches: [{ clientX: 195, clientY: y1 }] });
}

describe('phone swipe', () => {
  test('with nothing open, an upward swipe steps down one section', () => {
    swipe(new FakeElement([], body));
    expect(steps).toEqual([['down', 'swipe']]);
  });

  test('a swipe on the video popup’s backdrop (outside the dialog, aria-modal open) changes nothing', () => {
    modal = new FakeElement(['[role="dialog"]', '[aria-modal="true"]'], body);
    const backdrop = new FakeElement([], body);
    swipe(backdrop);
    expect(steps).toEqual([]);
  });

  test('a swipe inside a dialog changes nothing, as before', () => {
    const sheet = new FakeElement(['[role="dialog"]'], body);
    swipe(new FakeElement([], sheet));
    expect(steps).toEqual([]);
  });

  test('beside the SUBSCRIBE sheet that opened by itself (a dialog, not modal) a swipe still changes section', () => {
    // The sheet carries role="dialog" but no aria-modal: the document has no '[aria-modal="true"]'.
    modal = null;
    swipe(new FakeElement([], body), 150, 450);
    expect(steps).toEqual([['up', 'swipe']]);
  });

  // A column that scrolls on its own (Insights on a short phone): 600 px of content in a 400 px box.
  const scrollerWith = (scrollTop) => {
    const column = new FakeElement([], body);
    Object.assign(column, { scrollHeight: 600, clientHeight: 400, scrollTop });
    globalThis.getComputedStyle = (el) => ({ overflowY: el === column ? 'auto' : 'visible' });
    return column;
  };
  /** A swipe on `column` during which its position goes from where it is to `during` (read at the finger's lift). */
  function swipeScrolling(column, during, y0 = 790, y1 = 600) {
    handlers.touchstart({ touches: [{ clientX: 195, clientY: y0 }], target: new FakeElement([], column) });
    column.scrollTop = during;
    handlers.touchend({ changedTouches: [{ clientX: 195, clientY: y1 }] });
  }

  test('a swipe that scrolls a column is a scroll, not a section change', () => {
    swipeScrolling(scrollerWith(0), 150);
    expect(steps).toEqual([]);
  });

  test('at the column’s end a swipe on changes section, also while iOS bounces the content past the end', () => {
    // No bounce (Android): the position stays at the end.
    swipeScrolling(scrollerWith(200), 200);
    // iOS: while the finger is down the position reads past the end (246 of 200).
    swipeScrolling(scrollerWith(200), 246);
    expect(steps).toEqual([
      ['down', 'swipe'],
      ['down', 'swipe'],
    ]);
  });

  test('at the column’s top a swipe back changes section, also while iOS bounces (a negative position)', () => {
    swipeScrolling(scrollerWith(0), -46, 400, 590);
    expect(steps).toEqual([['up', 'swipe']]);
  });

  test('a few pixels from the end count as the end; further away the swipe scrolls first', () => {
    swipeScrolling(scrollerWith(195), 200);
    expect(steps).toEqual([['down', 'swipe']]);
    swipeScrolling(scrollerWith(150), 200);
    expect(steps).toEqual([['down', 'swipe']]);
  });

  test('a modal that opens while the finger is down keeps the swipe from changing section', () => {
    handlers.touchstart({ touches: [{ clientX: 195, clientY: 790 }], target: new FakeElement([], body) });
    modal = new FakeElement(['[role="dialog"]', '[aria-modal="true"]'], body);
    handlers.touchend({ changedTouches: [{ clientX: 195, clientY: 600 }] });
    expect(steps).toEqual([]);
  });
});
