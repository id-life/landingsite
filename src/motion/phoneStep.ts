import type { SectionSource } from './sectionController';

/** One step of the phone deck as it was asked for: which way, and by what. */
export type PhoneStep = { up: boolean; source: SectionSource };

/**
 * Whether a step asked for before the last one has played out waits for its turn (true) or is ignored (false).
 *
 * - Any step while a section change is still on its way waits.
 * - A swipe waits, whichever way it goes: a finger drawn across the screen is always meant. (Only a second swipe the
 *   same way did: a visitor who turned a page and at once swiped back stayed on it, and had to swipe again; review of
 *   2026-12-24.)
 * - A tap on an arrow waits only when it is the same arrow again: on Connect the tap on the one arrow brings another
 *   under the finger, pointing the other way, and a quick second tap must not be taken by a control that was not there
 *   when it began.
 */
export function waitsItsTurn(asked: PhoneStep, last: PhoneStep | null, moving: boolean) {
  if (moving || asked.source === 'swipe' || asked.source === 'key' || asked.source === 'wheel') return true;
  return asked.source === 'arrow' && last?.source === 'arrow' && last.up === asked.up;
}

/**
 * The step that waits, one at most (the latest wins); SectionPager takes it once the step before it has played. It is
 * the visitor's last word only until they ask for something else: whatever section is asked for next (the menu, a link,
 * Back and Forward, a deep link: goToSection), a link that leaves the deck, or a deck mounted or taken away drops it.
 * (It knew only a direction, and was taken from wherever the view had got to: a swipe back, then the menu's Portfolio
 * within the second, showed Portfolio and at once left it for the hero; Back went one section too far. Review of
 * 2026-12-25.)
 */
let waiting: PhoneStep | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export const waitingStep = () => waiting;

/** Keeps a step that has to wait, in place of the one that waited. */
export function keepStep(step: PhoneStep) {
  dropWaitingStep();
  waiting = step;
  if (typeof document === 'undefined') return;
  document.addEventListener('click', onClick, true);
  window.addEventListener('popstate', dropWaitingStep);
}

/** Calls `take` in `ms`, unless the waiting step is dropped or taken before. */
export function askAgainIn(ms: number, take: () => void) {
  clearTimeout(timer);
  timer = setTimeout(take, ms);
}

export function dropWaitingStep() {
  clearTimeout(timer);
  if (!waiting) return;
  waiting = null;
  if (typeof document === 'undefined') return;
  document.removeEventListener('click', onClick, true);
  window.removeEventListener('popstate', dropWaitingStep);
}

/** A link leads to a content page by the router, not by goToSection: the deck must not turn a page on the way out. */
function onClick(event: Event) {
  if (event.target instanceof Element && event.target.closest('a[href]')) dropWaitingStep();
}
