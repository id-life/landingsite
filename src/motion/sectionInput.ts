/** Both decks can be displayed on a computer, including a narrow desktop window. */
export const GESTURE_GAP_MS = 200;
export const WHEEL_TOLERANCE = 10;

export const MODAL = '[role="dialog"], [aria-modal="true"]';
export const EDITABLE =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"], [role="textbox"]';
const ACTIVATABLE = 'button, a[href], [role="button"], summary';

const KEY_STEPS: Record<string, -1 | 1> = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 };

/** A modal dialog (the SUBSCRIBE popup) is open: the deck behind it takes no input. */
export const modalOpen = () => document.querySelector('[aria-modal="true"]') !== null;

/** The nearest ancestor that scrolls vertically and can still move in the direction of deltaY. */
export function scrollsInside(target: EventTarget | null, deltaY: number) {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** Keep shortcuts, text editing and the space bar on a focused control with their owner. */
export function sectionKey(event: KeyboardEvent): -1 | 1 | 'Home' | 'End' | undefined {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  const target = event.target instanceof Element ? event.target : null;
  if (modalOpen() || target?.closest(EDITABLE) || target?.closest(MODAL)) return;
  if (event.key === 'Home' || event.key === 'End') return event.key;
  if (event.key !== ' ') return KEY_STEPS[event.key];
  if (target?.closest('a[href]')) {
    event.preventDefault();
    return;
  }
  if (!target?.closest(ACTIVATABLE)) return event.shiftKey ? -1 : 1;
}
