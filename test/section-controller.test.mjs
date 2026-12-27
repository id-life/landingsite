// MOT-01: the one section controller. Every section change records exactly one section view (DATA-05) and leaves
// the URL naming the section reached; transitions reverse on an opposite step and retarget on anything else. Runs
// the controller against a fake tree driver and a fake window (node environment), so it judges the controller's
// rules, not one tree's animation.
import { beforeEach, describe, expect, test, vi } from 'vitest';

function fakeWindow(path = '/') {
  const history = [];
  const location = { pathname: path, search: '?utm_source=x', hash: '', href: '' };
  const sync = () => (location.href = `https://example.test${location.pathname}${location.search}${location.hash}`);
  sync();
  const apply = (url) => {
    const u = new URL(url, 'https://example.test');
    location.pathname = u.pathname;
    location.search = u.search;
    location.hash = u.hash;
    sync();
  };
  globalThis.window = {
    location,
    history: {
      state: null,
      pushState: (_s, _t, url) => (history.push(['push', url]), apply(url)),
      replaceState: (_s, _t, url) => (history.push(['replace', url]), apply(url)),
    },
  };
  globalThis.document = { title: '', documentElement: { dataset: {} } };
  return { history, location };
}

/** A transition that completes or reverses when the test says so (like a paused GSAP tween). */
function fakeTransition() {
  const callbacks = {};
  const t = {
    played: false,
    reversed: false,
    killed: false,
    play: () => (t.played = true),
    reverse: () => (t.reversed = true),
    kill: () => (t.killed = true),
    eventCallback: (type, cb) => (callbacks[type] = cb),
    complete: () => callbacks.onComplete?.(),
    reverseComplete: () => callbacks.onReverseComplete?.(),
  };
  return t;
}

let ctl;
let views;
let driver;
let transitions;
let hist;
/** The immediate moves the driver made: deep links and layout re-snaps, as [section, source]. */
let jumps;
/** Wheel steps are the laptop deck's drag: they report their own heading. */
let wheelFollows;

beforeEach(async () => {
  vi.resetModules();
  hist = fakeWindow('/').history;
  ctl = await import('@/motion/sectionController');
  const sv = await import('@/lib/analytics/section-view');
  views = [];
  sv.onSectionView((v) => views.push(v.title));
  transitions = [];
  jumps = [];
  wheelFollows = false;
  let at = 0;
  driver = {
    tree: 'desktop',
    current: () => at,
    stepTarget: (dir) => (at + dir >= 0 && at + dir < 7 ? at + dir : null),
    move: (to, { source }) => {
      if (source === 'deeplink' || source === 'layout') {
        at = to;
        jumps.push([to, source]);
        return null;
      }
      const transition = fakeTransition();
      transitions.push(transition);
      transition.to = to;
      transition.relayouts = 0;
      const move = { transition, reversible: true, relayout: () => transition.relayouts++ };
      // A wheel step that follows the fingers says itself where it is heading (`heads`: a section, or null in the fingers).
      if (wheelFollows && source === 'wheel') {
        transition.heads = null;
        move.heading = () => transition.heads;
      }
      return move;
    },
    settle: (index) => (at = index),
  };
  ctl.registerSectionDriver(driver);
});

describe('section controller', () => {
  test('a wheel step replaces the URL once it lands, with one section view', () => {
    expect(ctl.stepSection(1, 'wheel')).toBe(true);
    expect(ctl.isSectionMoving()).toBe(true);
    expect(window.location.pathname).toBe('/'); // not before the transition ends
    transitions[0].complete();
    expect(ctl.isSectionMoving()).toBe(false);
    expect(window.location.pathname).toBe('/portfolio');
    expect(window.location.search).toBe('?utm_source=x'); // campaign parameters survive
    expect(views).toEqual([document.title]);
    expect(hist.map(([kind]) => kind)).toEqual(['replace']);
    expect(document.title).toMatch(/portfolio/i);
  });

  test('a nav click pushes a history entry; Back records one view and changes no URL', () => {
    ctl.goToSection('insights_page', 'nav');
    transitions[0].complete();
    window.location.pathname = '/'; // the browser's Back
    ctl.goToSection('vision_page', 'history');
    transitions[1].complete();
    expect(views).toHaveLength(2);
    expect(hist.map(([kind]) => kind)).toEqual(['push']);
    expect(window.location.pathname).toBe('/');
  });

  test('an opposite step reverses the running transition and nothing is recorded', () => {
    ctl.stepSection(1, 'wheel');
    ctl.stepSection(-1, 'wheel');
    expect(transitions).toHaveLength(1);
    expect(transitions[0].reversed).toBe(true);
    transitions[0].reverseComplete();
    expect(ctl.getSectionState()).toMatchObject({ index: 0, phase: 'idle' });
    expect(window.location.pathname).toBe('/');
    expect(views).toHaveLength(0);
  });

  test('the same direction during a transition is absorbed (one gesture, one step)', () => {
    ctl.stepSection(1, 'wheel');
    ctl.stepSection(1, 'wheel');
    ctl.stepSection(1, 'key');
    expect(transitions).toHaveLength(1);
  });

  test('a nav click during a transition retargets it; the URL names the section reached', () => {
    ctl.stepSection(1, 'wheel');
    ctl.goToSection('connect_page', 'nav');
    expect(transitions[0].killed).toBe(true);
    transitions[0].complete(); // a late callback of the killed tween must not land anywhere
    expect(window.location.pathname).toBe('/');
    transitions[1].complete();
    expect(window.location.pathname).toBe('/connect');
    expect(views).toHaveLength(1);
  });

  test('a deep link moves without touching the URL or recording a view (the landing page_view is the stream’s)', () => {
    window.location.pathname = '/twin';
    ctl.goToSection('twin_page', 'deeplink');
    expect(ctl.getSectionState()).toMatchObject({ index: 5, phase: 'idle' });
    expect(views).toHaveLength(0);
  });

  test('nothing to step to leaves the input to the browser', () => {
    ctl.goToSection('connect_page', 'deeplink');
    expect(ctl.canStepSection(1)).toBe(false);
    expect(ctl.stepSection(1, 'wheel')).toBe(false);
  });

  test('the state is mirrored on <html> for tests and CSS', () => {
    ctl.stepSection(1, 'wheel');
    expect(document.documentElement.dataset).toMatchObject({ sectionPhase: 'moving', sectionTarget: 'portfolio_page' });
  });
});

// The laptop deck's wheel step follows the fingers and settles by itself: on the section it set out for, or, when it
// fell short, back on the one it left. The controller's state names the section it set out for all the while. A request
// for that section while the step was going back was taken for "already going there" and dropped: a nav link clicked
// 0.2 s after a light touch of the wheel did nothing, and Back after one left the deck on the page it was leaving.
describe('a wheel step that steers itself', () => {
  beforeEach(() => {
    wheelFollows = true;
  });

  test('going back by itself: a nav click on the section it set out for takes over and lands there', () => {
    ctl.stepSection(1, 'wheel');
    transitions[0].heads = 0;
    expect(ctl.goToSection('portfolio_page', 'nav')).toBe(true);
    expect(transitions[0].killed).toBe(true);
    expect(transitions).toHaveLength(2);
    transitions[1].complete();
    expect(ctl.getSectionState()).toMatchObject({ index: 1, phase: 'idle' });
    expect(window.location.pathname).toBe('/portfolio');
    expect(hist.map(([kind]) => kind)).toEqual(['push']);
    expect(views).toHaveLength(1);
  });

  test('going back by itself: Back to the section it set out for is followed', () => {
    ctl.goToSection('portfolio_page', 'nav');
    transitions[0].complete();
    ctl.stepSection(-1, 'wheel');
    transitions[1].heads = 1;
    window.location.pathname = '/'; // the browser's Back
    ctl.goToSection('vision_page', 'history');
    expect(transitions[1].killed).toBe(true);
    transitions[2].complete();
    expect(ctl.getSectionState()).toMatchObject({ index: 0, phase: 'idle' });
    expect(window.location.pathname).toBe('/');
    expect(hist.map(([kind]) => kind)).toEqual(['push']);
  });

  test('going back by itself: a request for the section it goes back to changes nothing', () => {
    ctl.stepSection(1, 'wheel');
    transitions[0].heads = 0;
    ctl.goToSection('vision_page', 'nav');
    expect(transitions).toHaveLength(1);
    expect(transitions[0].killed).toBe(false);
    expect(transitions[0].reversed).toBe(false);
    transitions[0].reverseComplete();
    expect(ctl.getSectionState()).toMatchObject({ index: 0, phase: 'idle' });
    expect(window.location.pathname).toBe('/');
  });

  test('going back by itself: a key the way it set out takes over, a key the way it is going is absorbed', () => {
    ctl.stepSection(1, 'wheel');
    transitions[0].heads = 0;
    ctl.stepSection(-1, 'key');
    expect(transitions).toHaveLength(1);
    expect(transitions[0].reversed).toBe(false);
    ctl.stepSection(1, 'key');
    expect(transitions[0].killed).toBe(true);
    expect(transitions[1].to).toBe(1);
  });

  test('still in the fingers: a nav click or a key for the section it set out for takes over', () => {
    ctl.stepSection(1, 'wheel');
    ctl.goToSection('portfolio_page', 'nav');
    expect(transitions[0].killed).toBe(true);
    expect(transitions[1].to).toBe(1);
    transitions[1].complete();
    ctl.stepSection(1, 'wheel');
    ctl.stepSection(1, 'key');
    expect(transitions[2].killed).toBe(true);
    expect(transitions[3].to).toBe(2);
  });

  test('still in the fingers: a key against it sends it back', () => {
    ctl.stepSection(1, 'wheel');
    ctl.stepSection(-1, 'key');
    expect(transitions).toHaveLength(1);
    expect(transitions[0].reversed).toBe(true);
  });

  test('let go and arriving: as any transition (absorbed, reversed, retargeted)', () => {
    ctl.stepSection(1, 'wheel');
    transitions[0].heads = 1;
    ctl.goToSection('portfolio_page', 'nav');
    ctl.stepSection(1, 'key');
    expect(transitions).toHaveLength(1);
    expect(transitions[0].killed).toBe(false);
    ctl.stepSection(-1, 'key');
    expect(transitions[0].reversed).toBe(true);
  });
});

describe('the section the visitor is known to be going to', () => {
  test('a wheel step counts once it has landed; any other change from its start', () => {
    ctl.stepSection(1, 'wheel');
    expect(ctl.knownTarget(ctl.getSectionState())).toBe(0);
    transitions[0].complete();
    expect(ctl.knownTarget(ctl.getSectionState())).toBe(1);
    ctl.goToSection('engagement_page', 'nav');
    expect(ctl.knownTarget(ctl.getSectionState())).toBe(4);
    transitions[1].complete();
    ctl.stepSection(1, 'key');
    expect(ctl.knownTarget(ctl.getSectionState())).toBe(5);
  });
});

// A resize (or a browser zoom) re-measures every pin of the desktop deck. useResizeRefresh marks the section at the
// first resize event of a burst (markSection) and re-snaps in the same task as the refresh (resnapSection).
describe('re-snap after a resize', () => {
  /** A deep link to /spectrum, as the address bar has it. */
  const landOnSpectrum = () => {
    window.location.pathname = '/spectrum';
    ctl.goToSection('spectrum_page', 'deeplink');
  };

  test('at rest: back on the rest of the section in view, with no URL change and no section view', () => {
    landOnSpectrum();
    const mark = ctl.markSection();
    expect(mark.index).toBe(3);
    ctl.resnapSection(mark);
    expect(jumps.at(-1)).toEqual([3, 'layout']);
    expect(ctl.getSectionState()).toMatchObject({ index: 3, phase: 'idle' });
    expect(hist).toHaveLength(0);
    expect(views).toHaveLength(0);
  });

  test('during a step: the mark names the section it is going to, not the one nearer the view', () => {
    landOnSpectrum();
    ctl.stepSection(1, 'wheel');
    expect(driver.current()).toBe(3); // 300 ms into the step the view is still nearest Spectrum
    expect(ctl.markSection().index).toBe(4);
  });

  test('during a step: the step is re-measured, not stopped or restarted, and lands as usual (one step, one view)', () => {
    landOnSpectrum();
    ctl.stepSection(1, 'wheel');
    const mark = ctl.markSection();
    ctl.resnapSection(mark);
    expect(transitions).toHaveLength(1);
    expect(transitions[0].relayouts).toBe(1);
    expect(transitions[0].killed).toBe(false);
    expect(jumps.at(-1)).toEqual([3, 'deeplink']); // no layout jump of its own
    expect(ctl.getSectionState()).toMatchObject({ index: 3, target: 4, phase: 'moving' });
    transitions[0].complete();
    expect(window.location.pathname).toBe('/presence');
    expect(hist.map(([kind]) => kind)).toEqual(['replace']);
    expect(views).toHaveLength(1);
  });

  test('a step that ended between the first resize event and the refresh: the re-snap keeps the section it reached', () => {
    landOnSpectrum();
    const mark = ctl.markSection(); // at rest on Spectrum
    ctl.stepSection(1, 'wheel');
    transitions[0].complete(); // on Presence, at the old layout's rest
    ctl.resnapSection(mark);
    expect(jumps.at(-1)).toEqual([4, 'layout']);
    expect(ctl.getSectionState()).toMatchObject({ index: 4, phase: 'idle' });
    expect(window.location.pathname).toBe('/presence');
    expect(views).toHaveLength(1);
  });

  test('a step turned round between the mark and the refresh: the re-snap keeps the section it went back to', () => {
    landOnSpectrum();
    ctl.stepSection(1, 'wheel');
    const mark = ctl.markSection(); // going to Presence
    ctl.stepSection(-1, 'wheel');
    transitions[0].reverseComplete();
    ctl.resnapSection(mark);
    expect(jumps.at(-1)).toEqual([3, 'layout']);
    expect(ctl.getSectionState()).toMatchObject({ index: 3, phase: 'idle' });
    expect(views).toHaveLength(0);
  });

  test('a transition without a relayout (the phone driver has none) is left to land as it was', () => {
    driver.move = (to) => {
      const transition = fakeTransition();
      transitions.push(transition);
      return { transition, reversible: true };
    };
    ctl.stepSection(1, 'wheel');
    expect(() => ctl.resnapSection(ctl.markSection())).not.toThrow();
    expect(ctl.getSectionState()).toMatchObject({ target: 1, phase: 'moving' });
  });
});
