import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { PHONE } from '@/motion/original';

// SplitText has one user, the phone deck's turn into Chinese, so it is registered here rather than with the
// experience's other plugins (gsap-plugins.ts): it loads with Connect's scene (ConnectGL) or, without WebGL, with
// Connect's stand-in (StaticConnect), never in the experience pages' first-load JavaScript.
gsap.registerPlugin(SplitText);

/** The original's phone turn into Chinese: each letter fades in 0.05 s, 0.05 s after the one before. */
const TURN_FADE = 0.05;
const TURN_STAGGER = 0.05;

/**
 * The phone deck's turn of Connect's red words into Chinese, letter by letter, as on the original (the owner's answer
 * 1A, reversing CON-12): the English letters go out 0.05 s apart, then the Chinese come in. One per mounted Connect
 * scene; each entry starts again from English (`reset`).
 */
export function createPhoneConnectTurn() {
  let splits: SplitText[] = [];
  let pending: gsap.core.Tween | null = null;

  /** Cancels a turn that is waiting and puts the markup back as it was: English read, Chinese hidden. */
  const reset = () => {
    pending?.kill();
    pending = null;
    splits.forEach((split) => split.revert());
    splits = [];
  };

  const play = () => {
    reset();
    gsap.set('#mobile-connect-content .connect-text-cn', { opacity: 1 });
    // Screen readers read each red word once, in the language drawn (CON-12 with 1A): the Chinese spans are
    // aria-hidden in the markup until the turn; at the turn the English goes hidden and the Chinese is read. The
    // splitter itself adds no accessible text (aria: 'none'; its default puts an aria-label on each span, which ARIA
    // prohibits on a span), and its letters are spans, read as the word they spell. A revert restores the markup's
    // state (English read, Chinese hidden), which is what each entry starts from.
    const en = new SplitText('#mobile-connect-content .connect-text-en.text-accent', {
      type: 'chars',
      aria: 'none',
      tag: 'span',
    });
    const cn = new SplitText('#mobile-connect-content .connect-text-cn', { type: 'chars', aria: 'none', tag: 'span' });
    splits.push(en, cn);
    en.elements.forEach((el) => el.setAttribute('aria-hidden', 'true'));
    cn.elements.forEach((el) => el.removeAttribute('aria-hidden'));
    gsap.set(cn.chars, { opacity: 0 });
    const enTotal = en.chars.length * TURN_STAGGER + TURN_FADE;
    en.chars.forEach((char, i) =>
      gsap.to(char, { opacity: 0, duration: TURN_FADE, delay: i * TURN_STAGGER, ease: PHONE.connectTurnEase }),
    );
    cn.chars.forEach((char, i) =>
      gsap.to(char, { opacity: 1, duration: TURN_FADE, delay: enTotal + i * TURN_STAGGER, ease: PHONE.connectTurnEase }),
    );
  };

  /** Plays the turn `seconds` from now, if Connect is still shown then. */
  const playAfter = (seconds: number, stillShown: () => boolean) => {
    pending = gsap.delayedCall(seconds, () => {
      pending = null;
      if (stillShown()) play();
    });
  };

  return { reset, play, playAfter };
}
