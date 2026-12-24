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
  if (moving || asked.source === 'swipe') return true;
  return asked.source === 'arrow' && last?.source === 'arrow' && last.up === asked.up;
}
