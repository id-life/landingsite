'use client';

import CheckedSVG from '@/../public/svgs/checked.svg?component';
import CloseSVG from '@/../public/svgs/close.svg?component';
import LoadingSVG from '@/../public/svgs/loading.svg?component';
import { subscribeTypeAtom } from '@/atoms/footer';
import InfoSVG from '@/../public/svgs/info.svg?component';
import { useSubscribeDialog } from '@/hooks/useSubscribeDialog';
import { useReturnFocusWithoutScroll } from '@/hooks/useReturnFocusWithoutScroll';
import { clsx } from 'clsx';
import { submitNewsletter } from '@/utils/newsletter';
import HoneypotField from '@/components/forms/HoneypotField';
import { validateEmail } from '@/components/forms/validate-email';
import { FloatingFocusManager, FloatingPortal, useMergeRefs } from '@floating-ui/react';
import { useAtomValue } from 'jotai';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { SUBSCRIBE_PROMISE } from '@/content/subscribe';
import { DURATION } from '@/motion/tokens';

const QUAD_OUT = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
const QUAD_IN = 'cubic-bezier(0.55, 0.085, 0.68, 0.53)';

/**
 * The desktop deck's SUBSCRIBE popup, a strip that rises from the bottom edge (its phone counterpart is
 * SubscribeSheet: a different drawing and motion, so two parts, chosen by deck in SubscribePopupHost). It opens when
 * the visitor asks and, until a close is remembered, by itself on arrival (subscribePopupAtom, the owner's answer 5c).
 * Asked for, it is a modal dialog: role="dialog" labelled by its heading, focus moves to the email field and stays
 * inside, and focus returns to the button that opened it. Escape, the X or a click outside close it either way, and so
 * does a scroll of the page, as the original's desktop popup did (its nav and the news and podcast footers closed it on
 * the window's scroll).
 */
export default function SubscribeStrip({
  ease = 'quad',
}: {
  /**
   * The curve of the GSAP timeline this replaces, fitted to its frames on both kinds of page: on the experience the
   * motion token 'out' that src/motion/gsap.ts makes GSAP's default (0.3 s; reversed, its mirror 'in'); on the content
   * pages, where those defaults are not loaded, GSAP's own power1.out (a quadratic ease-out) and its mirror.
   */
  ease?: 'token' | 'quad';
} = {}) {
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const placement = useAtomValue(subscribeTypeAtom);
  const {
    open: isSubscribeShow,
    auto,
    refs,
    context,
    getFloatingProps,
    titleId,
    closeWithX,
    closedProps,
  } = useSubscribeDialog({ closeOnPageScroll: true });
  useReturnFocusWithoutScroll(isSubscribeShow);
  const footerRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  // True once the portal content exists. Content pages mount this popup on its first open (SubscribePopup), so
  // the open state arrives before the portal has rendered the box; the open effect waits for it.
  const [portalReady, setPortalReady] = useState(false);

  // Plain form state, not react-hook-form (PERF-09: on the laptop's /news and episodes this popup opens by itself, and
  // react-hook-form was 9.6 kB of its 44 kB there, for one email field), as in FooterContactForm. The same behaviour:
  // validated on submit (the invalid field takes focus), then re-validated on every change, and a server error shows
  // under the field until the next change or submit.
  const formRef = useRef<HTMLFormElement>(null);
  const websiteRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submittedOnce, setSubmittedOnce] = useState(false);
  const errors = { EMAIL: error ? { message: error } : undefined };

  const trackPortal = useCallback((node: HTMLDivElement | null) => setPortalReady(!!node), []);
  const boxMergedRef = useMergeRefs([refs.setFloating, boxRef, trackPortal]);

  // Opened, the strip rises and grows by CSS transitions (it was a GSAP timeline: 26 kB of GSAP on pages that load
  // nothing else of it, and a popup that opens by itself there, PERF-09). Drawn open one frame after the portal
  // exists, so the transition starts from the closed box.
  //
  // Neither box moves in layout while it does: the rise by `bottom` and the growth from the centre were every layout
  // shift of the laptop's /news, /podcast and Insights (CLS 0.017 to 0.034). While it moves, the strip sits where it
  // ends and is drawn lower by a transform of --strip-rise, a registered length that transitions on the main thread, in
  // the same frames as the box's growth, as the timeline's tweens did (a transform transition would run on the
  // compositor, ahead of a busy page's growth); the box still grows by width and height, which reflows its form as
  // before, but from the top-left corner of its open place, drawn centred by a transform (subscribe-strip-box,
  // globals.css). Once it is open (`settled`, at the end of the growth) both are laid out as they always were: the
  // absolute place can differ from the flex box's centre by a 64th of a pixel, which moved the subpixel phase of the
  // text of the open strip.
  const [settled, setSettled] = useState(false);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (!isSubscribeShow || !portalReady) {
      const frame = requestAnimationFrame(() => {
        setSettled(false);
        setDrawn(false);
      });
      return () => cancelAnimationFrame(frame);
    }
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, [isSubscribeShow, portalReady]);
  const moving = !(drawn && settled);
  // Up on the timeline's ease, down on the same run backwards (its mirror), as the timeline played and reversed.
  const motionStyle = {
    transitionDuration: `${DURATION.base}s`,
    transitionTimingFunction: ease === 'token' ? (drawn ? 'var(--ease-out)' : 'var(--ease-in)') : drawn ? QUAD_OUT : QUAD_IN,
  };

  useEffect(() => {
    if (!isSubscribeShow) return;
    if (auto) return;
    // Focus the email field once the popup is on screen, without scrolling: a plain focus() on the
    // still-offscreen field scrolled the page, and on the experience a scroll changes the section. (The
    // focus manager's own initial focus is off, initialFocus -1; it still traps Tab and returns focus.)
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => emailRef.current?.focus({ preventScroll: true }));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [isSubscribeShow, portalReady, auto]);

  // Each opening starts from an empty form, as react-hook-form's reset() made it: the fields (the honeypot too) back to
  // their default values, no error, and no re-validation until the next submit.
  useEffect(() => {
    if (isSubscribeShow) {
      setIsSubmitted(false);
      formRef.current?.reset();
      setError(null);
      setSubmittedOnce(false);
    }
  }, [isSubscribeShow]);

  const onFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedOnce(true);
    const email = emailRef.current?.value ?? '';
    const invalid = validateEmail(email);
    setError(invalid);
    if (invalid) {
      emailRef.current?.focus();
      return;
    }
    setIsSubmitting(true);
    const result = await submitNewsletter({ email, website: websiteRef.current?.value ?? '' }, placement ?? 'nav');
    setIsSubmitting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setIsSubmitted(true);
  };

  return (
    <>
      <FloatingPortal>
        <div
          ref={footerRef}
          style={{
            ...motionStyle,
            transitionProperty: '--strip-rise',
            transform: moving ? 'translateY(var(--strip-rise))' : undefined,
          }}
          className={clsx(
            'page-footer pointer-events-none fixed bottom-9 z-[52] flex h-52 w-full items-center justify-center mobile:inset-x-5 mobile:h-auto mobile:w-auto',
            // Closed, 12.25 units lower: where bottom -10 units (-bottom-40) drew it, open at bottom 2.25 (bottom-9).
            drawn ? '[--strip-rise:0px]' : '[--strip-rise:calc(var(--u)*12.25)]',
          )}
        >
          <FloatingFocusManager context={context} disabled={!isSubscribeShow || auto} initialFocus={-1} returnFocus={false}>
            <div
              {...getFloatingProps({ ref: boxMergedRef })}
              aria-labelledby={titleId}
              aria-modal={isSubscribeShow && !auto ? 'true' : undefined}
              {...closedProps}
              style={motionStyle}
              onTransitionEnd={(event) => {
                if (drawn && event.target === event.currentTarget && event.propertyName === 'width') setSettled(true);
              }}
              className={clsx(
                'footer-box-clip pointer-events-auto relative overflow-visible border-2 border-[var(--subscribe-border)] bg-[var(--subscribe-bg)] px-7.5 py-9 text-[var(--foreground)] backdrop-blur-md transition-[width,height] mobile:px-4 mobile:py-7.5',
                // While it grows or shrinks: from the top-left corner of its open place, drawn centred (globals.css).
                moving && 'subscribe-strip-box',
                // Closed, the box is its padding and border (what h-0 w-0 drew): the transition runs from that size, as
                // the timeline did from the computed size, and not from a zero the padding hides.
                drawn ? 'h-[13rem] w-[40rem]' : 'h-[calc(4.5rem_+_4px)] w-[calc(3.75rem_+_4px)]',
              )}
            >
              <span className="absolute left-0 top-0 block rotate-90 border-[1.02rem] border-[var(--subscribe-border)] border-r-transparent border-t-transparent" />
              <span className="absolute bottom-0 right-0 block rotate-90 border-[1.02rem] border-[var(--subscribe-border)] border-b-transparent border-l-transparent" />
              <button
                type="button"
                aria-label="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  closeWithX();
                }}
                className="absolute right-2 top-2 z-10 flex size-[44px] items-center justify-center transition-opacity hover:opacity-70"
              >
                <CloseSVG aria-hidden="true" className="size-5 stroke-[var(--foreground)] stroke-2" />
              </button>
              <h3 id={titleId} className="flex items-center justify-between pr-8 font-display text-3xl font-bold">
                SUBSCRIBE
              </h3>
              <form
                ref={formRef}
                id="subscribe-form"
                noValidate
                className="relative mt-7.5 flex items-center gap-4 mobile:mt-5 mobile:gap-3 mobile:px-0"
                onSubmit={(event) => void onFormSubmit(event)}
              >
                {errors.EMAIL && (
                  <span
                    id="popup-subscribe-error"
                    role="alert"
                    className="absolute -top-6 font-text text-xs/5 font-semibold text-accent"
                  >
                    {errors.EMAIL?.message}
                  </span>
                )}
                <HoneypotField ref={websiteRef} />
                <div className="relative flex h-11 flex-1 justify-center p-2">
                  <div
                    className={clsx(
                      'absolute inset-0 -z-10 border-[.0938rem] border-foreground opacity-50',
                      errors.EMAIL && 'border-accent opacity-100',
                    )}
                  />
                  <input
                    className="w-full bg-transparent text-xs/5 font-semibold placeholder:text-tone-600 coarse:text-[16px]"
                    aria-label="Please enter email"
                    placeholder="Please enter email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    aria-invalid={errors.EMAIL ? true : undefined}
                    aria-describedby={errors.EMAIL ? 'popup-subscribe-error' : undefined}
                    defaultValue=""
                    ref={emailRef}
                    name="EMAIL"
                    onChange={(event) => {
                      if (submittedOnce) setError(validateEmail(event.target.value));
                    }}
                  />
                </div>
                <div className="footer-submit-clip relative w-[10.5rem] bg-accent text-white mobile:w-[5.625rem]">
                  {isSubmitting ? (
                    <div className="absolute left-0 top-0 z-[20] flex h-full w-full items-center justify-center bg-accent">
                      <LoadingSVG className="w-6 animate-spin stroke-white stroke-[3]" />
                    </div>
                  ) : null}
                  {isSubmitted ? (
                    <div className="absolute left-0 top-0 z-[20] flex h-full w-full items-center justify-center bg-accent font-bold">
                      <CheckedSVG className="w-6 stroke-white stroke-[3]" /> Success
                    </div>
                  ) : null}
                  <input
                    className="w-full cursor-pointer py-3 text-base/5 font-bold mobile:font-semibold"
                    type="submit"
                    value="Submit"
                  />
                </div>
              </form>
              <div className="mt-3.5 flex items-center gap-1.5 text-xs/5 font-semibold text-[var(--foreground)] opacity-50">
                <InfoSVG className="size-4 shrink-0" />
                {SUBSCRIBE_PROMISE.latestInsights}
              </div>
            </div>
          </FloatingFocusManager>
        </div>
      </FloatingPortal>
    </>
  );
}
