import { isSectionMoving } from '@/motion/sectionController';

/**
 * A hover the visitor made, as opposed to one the page made by moving under a pointer at rest.
 *
 * The browser reports a hover whenever the element under the pointer changes, also when the pointer has not moved
 * and the page has: during a section change the Presence map slides in under the pointer, and a point that came to
 * lie under it opened its card. The card then lay under the pointer too, and its photo strip keeps the wheel to
 * itself (WorldMapDot), so the swipe that had brought the visitor there, and every swipe after it, did nothing until
 * the pointer was moved away (owner, 2026-12-23: back from Digital Twin with the pointer on the right, where the
 * map's Asian points are, "the swipe stops working").
 *
 * While the view moves, a hover is held back: it opens on the visitor's first own pointer move after the view has
 * come to rest, if the pointer is still on that element, and is dropped otherwise.
 */

/** px between the scroll position and where the laptop deck's content is drawn, under which the view is at rest. */
const AT_REST_PX = 2;

/**
 * The scroll position the laptop deck is drawn at: ScrollSmoother's content trails the page's scroll by its lag, so
 * this is what the visitor sees, not where the scroll has got. Null without that content (the phone deck has none).
 */
export function drawnScrollTop(): number | null {
  const content = document.getElementById('content');
  if (!content) return null;
  const transform = getComputedStyle(content).transform;
  if (!transform || transform === 'none') return 0;
  return -new DOMMatrixReadOnly(transform).m42;
}

/** True while a section change runs, or the laptop deck's content still glides to the scroll position. */
export function isViewMoving() {
  if (isSectionMoving()) return true;
  const drawn = drawnScrollTop();
  if (drawn === null) return false;
  return Math.abs(drawn - window.scrollY) > AT_REST_PX;
}

let cancelPending: (() => void) | null = null;

/** Runs `open` for a hover on `el`: at once when the view is at rest, else on the visitor's next own move onto it. */
export function hoverByVisitor(el: Element, open: () => void) {
  cancelPending?.();
  if (!isViewMoving()) return open();
  const onMove = (event: PointerEvent) => {
    if (isViewMoving()) return;
    cancel();
    if (event.target instanceof Node && el.contains(event.target)) open();
  };
  const cancel = () => {
    window.removeEventListener('pointermove', onMove, true);
    if (cancelPending === cancel) cancelPending = null;
  };
  window.addEventListener('pointermove', onMove, { capture: true, passive: true });
  cancelPending = cancel;
}
