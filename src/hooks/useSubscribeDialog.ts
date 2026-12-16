import { isSubscribeShowAtom, subscribePopupAtom, subscribeTypeAtom } from '@/atoms/footer';
import { useDismiss, useFloating, useInteractions, useRole } from '@floating-ui/react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useId } from 'react';
import { SUBSCRIBE_TRIGGER } from '@/hooks/subscribe-trigger';

export { SUBSCRIBE_TRIGGER };

/** Input types nobody types in: a focused Submit (a laptop's click focuses it) is not a field in use. */
const NOT_TYPED = new Set(['button', 'submit', 'reset', 'image', 'checkbox', 'radio', 'range', 'color', 'file', 'hidden']);

/** Whether `element` (the focused one) is a field being typed in: a text area, or an input that takes text. */
export function isTypingIn(element: { tagName: string; type?: string } | null) {
  if (!element) return false;
  if (element.tagName === 'TEXTAREA') return true;
  return element.tagName === 'INPUT' && !NOT_TYPED.has(element.type ?? 'text');
}

/**
 * Dialog behaviour shared by the desktop and phone SUBSCRIBE popups (APG modal dialog): role="dialog"
 * labelled by its heading, Escape and a press outside close it, and the caller wraps it in a
 * FloatingFocusManager so focus moves in, stays inside and returns to the control that opened it.
 * With `closeOnPageScroll` (the laptop strip) a scroll of the page closes it too. `outsidePressEvent` is the event that
 * counts as a press outside: 'pointerdown' (the laptop strip), or 'mousedown' (the phone sheet), which a touch screen
 * sends only for a tap, so a finger that lands outside the sheet to scroll the page leaves it open.
 */
export function useSubscribeDialog({
  closeOnPageScroll = false,
  outsidePressEvent = 'pointerdown',
}: { closeOnPageScroll?: boolean; outsidePressEvent?: 'pointerdown' | 'mousedown' } = {}) {
  const open = useAtomValue(isSubscribeShowAtom);
  const dispatch = useSetAtom(subscribePopupAtom);
  const titleId = useId();
  // Opened by itself (on arrival, the owner's answer 5c): the popup does not take the focus and does not hold Tab
  // inside it, as on the original, where it opens beside what the visitor is doing. Escape, its X and a press
  // outside still close it.
  const auto = useAtomValue(subscribeTypeAtom) === 'auto';

  const { refs, context } = useFloating({
    open,
    onOpenChange: (next, _event, reason) => {
      if (next) return;
      dispatch({ type: 'close', method: reason === 'escape-key' ? 'escape' : 'outside' });
    },
  });
  const dismiss = useDismiss(context, {
    outsidePressEvent,
    outsidePress: (event) => !(event.target instanceof Element && event.target.closest('[data-subscribe-trigger]')),
  });
  const role = useRole(context, { role: 'dialog' });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  const closeWithX = () => dispatch({ type: 'close', method: 'x' });

  // Escape is the dialog's: its browser default is cancelled while the popup is open. A real Escape keydown left
  // with its default closed the popup's state but stopped its closing motion, so the strip stayed drawn, closed and
  // inert, over the page (on aa44969 too; a press on the X closed it). With the default cancelled it runs.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  // A scroll while a field is being typed in is not the visitor moving on: a tablet's browser pans the page itself to
  // lift the focused field above its on-screen keyboard, and closing on that scroll took the keyboard away before a
  // letter was typed.
  useEffect(() => {
    if (!open || !closeOnPageScroll) return;
    const onScroll = () => {
      if (!isTypingIn(document.activeElement)) dispatch({ type: 'close', method: 'scroll' });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [open, closeOnPageScroll, dispatch]);

  // A closed popup stays mounted for its closing animation; `inert` keeps it out of the Tab order and away
  // from assistive technology. Set as a render attribute so it is gone before the focus manager moves focus in.
  // React 19 types inert as a boolean and treats the empty string React 18 needed as false.
  const closedProps: { inert?: boolean; 'aria-hidden'?: 'true' } = open ? {} : { inert: true, 'aria-hidden': 'true' };

  return { open, auto, refs, context, getFloatingProps, titleId, closeWithX, closedProps };
}
