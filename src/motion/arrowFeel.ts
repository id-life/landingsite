/**
 * How a click on the laptop's arrows (and SCROLL) moves to the next section. The owner is choosing by feel on the test
 * site (2026-12-22), so builds that are not production can pick a variant with ?arrow=1 | 2 | 3 on the landing URL
 * (kept for the tab in sessionStorage, since section changes rewrite the address). Production always plays
 * ARROW_FEEL_DEFAULT: the switch is compiled out there. Remove the switch once the owner has chosen.
 *
 * - 'damped' (2): leaves at once, the scroll eases out over SECTIONS.arrowDamped and the smoother's 0.8 s lag softens
 *   the start and adds the wheel's glide at the end (about 1.7 s in all).
 * - 'wheel' (1): the wheel's own step, 2 s (3 s around Digital Twin and Connect) ease-in-out, then the glide.
 * - 'coast' (3): the smoother's own glide of his arrows until 2025-04, 1 s on expo.out: 90 % of the way in 0.34 s.
 */
export type ArrowFeel = 'damped' | 'wheel' | 'coast';

export const ARROW_FEEL_DEFAULT: ArrowFeel = 'damped';

const BY_PARAM: Record<string, ArrowFeel> = { '1': 'wheel', '2': 'damped', '3': 'coast' };
const KEY = 'idl_arrow_feel';

export function arrowFeel(): ArrowFeel {
  if (process.env.NEXT_PUBLIC_DEPLOY_ENV === 'production') return ARROW_FEEL_DEFAULT;
  try {
    const asked = new URLSearchParams(window.location.search).get('arrow');
    if (asked && BY_PARAM[asked]) sessionStorage.setItem(KEY, BY_PARAM[asked]);
    const kept = sessionStorage.getItem(KEY) as ArrowFeel | null;
    return kept && Object.values(BY_PARAM).includes(kept) ? kept : ARROW_FEEL_DEFAULT;
  } catch {
    return ARROW_FEEL_DEFAULT;
  }
}
