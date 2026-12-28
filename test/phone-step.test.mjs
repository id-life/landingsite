// Which steps of the phone deck asked for within a second of the last one wait for it to play out, and which are
// ignored (src/motion/phoneStep.ts); and that a waiting step is dropped when anything else is asked for after it.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { askAgainIn, dropWaitingStep, keepStep, waitingStep, waitsItsTurn } from '@/motion/phoneStep';

const up = (source) => ({ up: true, source });
const down = (source) => ({ up: false, source });

describe('a phone step asked for before the last one has played out', () => {
  test.each(['wheel', 'key'])('a new %s gesture waits for a page turn, even when it reverses', (source) => {
    expect(waitsItsTurn(up(source), down(source), false)).toBe(true);
  });
  test('a swipe waits whichever way it goes: the same way, or straight back', () => {
    expect(waitsItsTurn(down('swipe'), down('swipe'), false)).toBe(true);
    expect(waitsItsTurn(up('swipe'), down('swipe'), false)).toBe(true);
    expect(waitsItsTurn(up('swipe'), down('arrow'), false)).toBe(true);
  });

  test('the same arrow again waits; the arrow that came under the finger is ignored', () => {
    expect(waitsItsTurn(down('arrow'), down('arrow'), false)).toBe(true);
    expect(waitsItsTurn(up('arrow'), down('arrow'), false)).toBe(false);
  });

  test('an arrow tapped just after a swipe is ignored, as before', () => {
    expect(waitsItsTurn(down('arrow'), down('swipe'), false)).toBe(false);
    expect(waitsItsTurn(up('arrow'), null, false)).toBe(false);
  });

  test('while a section change is still on its way everything waits', () => {
    expect(waitsItsTurn(up('arrow'), down('arrow'), true)).toBe(true);
    expect(waitsItsTurn(up('swipe'), null, true)).toBe(true);
  });
});

describe('the step that waits', () => {
  let ctl;
  let at;
  const driver = {
    tree: 'phone',
    current: () => at,
    stepTarget: (dir) => at + dir,
    move: (to) => ((at = to), null),
  };
  class Node {
    constructor(link) {
      this.link = link;
    }
    closest() {
      return this.link;
    }
  }
  const click = (link) => {
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: new Node(link) });
    document.dispatchEvent(event);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    const location = { pathname: '/presence', search: '', hash: '' };
    const history = { state: null, pushState: () => {}, replaceState: () => {} };
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location, history }));
    vi.stubGlobal('document', Object.assign(new EventTarget(), { title: '', documentElement: { dataset: {} } }));
    vi.stubGlobal('Element', Node);
    ctl = await import('@/motion/sectionController');
    at = 5;
    ctl.registerSectionDriver(driver);
  });
  afterEach(() => {
    dropWaitingStep();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('is taken when nothing else is asked for; the latest one wins', () => {
    const take = vi.fn();
    keepStep(down('swipe'));
    keepStep(up('swipe'));
    askAgainIn(700, take);
    vi.advanceTimersByTime(700);
    expect(take).toHaveBeenCalledTimes(1);
    expect(waitingStep()).toEqual(up('swipe'));
  });

  test.each(['menu', 'history', 'link', 'nav', 'deeplink', 'restore'])('is dropped by a later request (%s)', (source) => {
    const take = vi.fn();
    keepStep(up('swipe'));
    askAgainIn(700, take);
    ctl.goToSection(1, source);
    expect(waitingStep()).toBe(null);
    vi.advanceTimersByTime(2000);
    expect(take).not.toHaveBeenCalled();
    expect(at).toBe(1);
  });

  test('is kept while the layout is only measured again', () => {
    keepStep(up('swipe'));
    ctl.goToSection(5, 'layout');
    expect(waitingStep()).toEqual(up('swipe'));
  });

  test('a swipe made after such a request waits as usual', () => {
    ctl.goToSection(1, 'history');
    keepStep(up('swipe'));
    expect(waitingStep()).toEqual(up('swipe'));
  });

  test('is dropped by a link that leaves the deck and by Back, not by a tap on anything else', () => {
    keepStep(up('swipe'));
    click(null);
    expect(waitingStep()).toEqual(up('swipe'));
    click({});
    expect(waitingStep()).toBe(null);
    keepStep(up('swipe'));
    window.dispatchEvent(new Event('popstate'));
    expect(waitingStep()).toBe(null);
  });

  test('does not outlive its deck', () => {
    const unregister = ctl.registerSectionDriver(driver);
    keepStep(up('swipe'));
    unregister();
    expect(waitingStep()).toBe(null);
    keepStep(up('swipe'));
    ctl.registerSectionDriver(driver);
    expect(waitingStep()).toBe(null);
  });
});
