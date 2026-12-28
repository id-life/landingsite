// The phone's map card put back after a reload (src/hooks/engagement/useKeptMapCard.ts): opened once, and only when the
// strip can be panned to it. The section's entrance runs before the map has been measured on a reload: every point was
// still at 0, so the strip went to the Americas and the card opened off the screen (2026-12-25).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ refs: [], at: 0, effects: [], entered: false, measured: 0, onEntered: null, onMeasured: null }));
const click = vi.hoisted(() => ({ open: () => {} }));

vi.mock('react', async (original) => ({
  ...(await original()),
  useRef: (initial) => (h.refs[h.at] ??= { current: initial }) && h.refs[h.at++],
  useEffect: (effect) => h.effects.push(effect),
}));
vi.mock('@/hooks/engagement/useEngagementClickPoint', () => ({
  useEngagementClickPoint: () => ({ handleClickPoint: (...args) => click.open(...args) }),
}));
vi.mock('@/hooks/anim/useMobileEngagementAnim', () => ({
  phonePresenceEntered: () => h.entered,
  onPhonePresenceEntered: (listener) => {
    h.onEntered = listener;
    return () => {};
  },
}));
vi.mock('@/hooks/anim/cardFit', () => ({
  cardMeasuresVersion: () => h.measured,
  onMeasureRequest: (listener) => {
    h.onMeasured = listener;
    return () => {};
  },
}));

const CARD = { type: 'meeting', index: 5 };
let opened;
let panned;
let render;

beforeEach(async () => {
  vi.resetModules();
  Object.assign(h, { refs: [], at: 0, effects: [], entered: false, measured: 0, onEntered: null, onMeasured: null });
  opened = [];
  panned = [];
  click.open = (...args) => opened.push(args);
  const history = { state: { __idlInner: { engagement_page: { card: CARD } } }, replaceState: () => {} };
  vi.stubGlobal('window', {
    history,
    location: { hash: '', href: '/presence' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('document', { querySelector: () => ({}) });
  const inner = await import('@/motion/innerPages');
  const { eventBus } = await import('@/components/event-bus/eventBus');
  const { useKeptMapCard: keptMapCard } = await import('@/hooks/engagement/useKeptMapCard');
  eventBus.subscribe((event) => panned.push(event.payload));
  inner.setRestingSectionReader(() => 'engagement_page');
  inner.beginInnerRestore('engagement_page');
  // A render of the map: the first runs both effects, a later one the first alone (only `placed` has changed).
  let first = true;
  render = (phone, placed) => {
    h.at = 0;
    h.effects = [];
    keptMapCard(phone, placed);
    h.effects.slice(0, first ? 2 : 1).forEach((effect) => effect());
    first = false;
  };
});
afterEach(() => vi.unstubAllGlobals());

const enter = () => {
  h.entered = true;
  h.onEntered();
};
const place = () => render(true, true);
const measure = () => {
  h.measured += 1;
  h.onMeasured();
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the kept map card on the phone', () => {
  test.each([
    ['the entrance, the map, the cards', [enter, place, measure]],
    ['the map, the entrance, the cards', [place, enter, measure]],
    ['the entrance, the cards, the map', [enter, measure, place]],
  ])('waits for all three, whatever comes first: %s', async (_name, steps) => {
    render(true, false);
    for (const step of steps) {
      await settled();
      expect(opened).toEqual([]);
      step();
    }
    await settled();
    expect(opened).toEqual([['meeting', 5, true]]);
    expect(panned).toEqual([CARD]);
    measure();
    await settled();
    expect(opened).toHaveLength(1);
  });
});

test('the laptop opens its card at once: its map is not panned', async () => {
  render(false, false);
  await settled();
  expect(opened).toEqual([['meeting', 5, true]]);
  expect(panned).toEqual([]);
});
