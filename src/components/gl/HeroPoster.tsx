'use client';

import { atom, useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { heroTimedOutAtom } from '@/atoms/loading';
import { currentPageAtom, initialRouteHandledAtom, phoneSectionShownAtom } from '@/atoms/nav';
import { HOME_HEADING } from '@/constants/home-heading';
import { experienceModeAtom } from '@/hooks/useExperienceMode';
import { useIsMounted } from '@/hooks/useIsMounted';
import { captureException } from '@/lib/sentry-client';
import { useReducedMotionPref } from '@/motion/preference';
import { cn } from '@/utils';
import LogoEnSVG from '@/../public/svgs/logo-en.svg?component';
import TaglineSVG from '@/../public/svgs/main-description.svg?component';
import { HERO_POSTER_STAGE_ID, heroPosterScrubbedAtom } from './heroPosterStage';
import ART from './static-art.json';

const desktopOnHeroAtom = atom((get) => get(currentPageAtom).id === 'vision_page');
// The laptop deck's hero is still on screen while Portfolio's entrance fades it out (Portfolio.tsx).
const desktopHeroInViewAtom = atom((get) => {
  const id = get(currentPageAtom).id;
  return id === 'vision_page' || id === 'portfolio_page';
});

type Art = { src: string; box: { left: number; top: number; width: number; height: number } };
type Deck = 'desktop' | 'phone';

// The dragon's swing (the frames of the real one, played on a 2D canvas): code and frames that only a browser whose
// poster is drawn ever asks for.
const HeroDragonMotion = dynamic(() => import(/* webpackChunkName: "static-motion" */ './HeroDragonMotion'), {
  ssr: false,
});

/**
 * The glass dragon over one of the poster's two compositions: a photograph of the real scene at rest, everything but the
 * dragon transparent (scripts/build-static-art.mjs), laid in the composition's own box so it meets the vector wordmark
 * under it at every window size. The file is a CSS background named by a custom property, so it is requested only where
 * the poster is drawn, and only the picture of the deck the window shows (globals.css: hero-art-desktop,
 * hero-art-phone): never by a visitor whose 3D hero works. `children` is the swing, drawn in the same box; once it
 * draws (`swinging`) the still under it goes, or the two would show beside each other at every angle but the middle.
 */
function Dragon({
  art,
  aspect,
  className,
  swinging,
  children,
}: {
  art: Art;
  aspect: number;
  className: string;
  swinging: boolean;
  children?: ReactNode;
}) {
  return (
    // Spans: the poster's pictures are the content of its heading, which takes no block element.
    <span aria-hidden className={cn('hero-art', className)} style={{ '--hero-art-aspect': aspect } as CSSProperties}>
      <span
        style={
          {
            '--hero-art-src': `url(${art.src})`,
            left: `${art.box.left}%`,
            top: `${art.box.top}%`,
            width: `${art.box.width}%`,
            height: `${art.box.height}%`,
            ...(swinging ? { backgroundImage: 'none' } : null),
          } as CSSProperties
        }
      >
        {children}
      </span>
    </span>
  );
}

/**
 * The hero as plain DOM (ENG-02, VIS-03): the IMMORTAL DRAGONS wordmark and the tagline, drawn from the same vector
 * files as the WebGL hero and laid out where the WebGL planes sit, on a full-viewport layer exactly like the hero
 * canvas. Rendered by HomeEntry outside the client-only 3D tree, so it is in the server HTML:
 * - without WebGL or without JavaScript: it is drawn from the first paint;
 * - healthy WebGL: it is never drawn (the loader and the 3D hero are the first screen, owner's answer 7A);
 * - no WebGL ('static'), a lost hero context or a failed hero scene ('poster'): it stays, and is the hero, with a
 *   picture of the glass dragon over the wordmark (Dragon above).
 *
 * Interim art direction from existing assets only; the designed poster is a VIS deliverable (owner ask).
 *
 * Layout: the desktop tree fits a 3.1-high wordmark plane (aspect 277:58) to the frustum: 28.4 % of the viewport
 * height when that fits, else 86 % of the width (heroFit.ts). A viewBox of 1577 x 1000 with "meet" scaling gives
 * exactly that rule: 1577 / 1000 is the aspect at which both limits meet. The tagline sits 3.5 units below the
 * wordmark centre (CenterLogo.tsx). The phone tree's wordmark spans 86 % of the width with its tagline nearer
 * (CenterLogo.tsx, phone deck); its layer is the 390 x 844 composition, width-fitted.
 */
export default function HeroPoster({ phone }: { phone: boolean }) {
  const mode = useAtomValue(experienceModeAtom);
  // The URL identifies the server-rendered section. Once the deck has applied it, follow the visible
  // section directly: scrolling can replace the address without updating Next's pathname.
  const pathname = usePathname();
  const routeApplied = useAtomValue(initialRouteHandledAtom);
  const missionVisible = useAtomValue(phone ? phoneSectionShownAtom('vision_page') : desktopOnHeroAtom);
  const onHero = routeApplied ? missionVisible : pathname === '/';
  // Drawn only when it is the hero: no WebGL ('static') or a lost or failed hero scene ('poster'). While the 3D hero
  // loads nothing of the first screen is drawn before the loader (owner's answer 7A: his site shows its blank
  // background, then his loader); the markup stays in the document, the page's h1 for crawlers and assistive
  // technology. Without WebGL the inline probe marks <html data-webgl="0"> during parsing, so the poster is drawn from
  // the first paint (globals.css); without JavaScript a <noscript> rule draws it (HomeEntry).
  // Keep the first client render identical to the server while CSS handles the early WebGL probe.
  const mounted = useIsMounted();
  const shown = mounted && onHero && mode !== 'full';
  // Without WebGL on the laptop deck the poster leaves as the 3D hero does: Portfolio's scrubbed timeline fades its
  // stage over the stretch of the scroll in which it fades the canvas, so the hero follows the wheel, a key and a
  // return exactly as with the dragon. The layer itself then only has to be there while that plays (the hero and
  // Portfolio), without a fade of its own, which would run on top of the scrubbed one.
  const scrubbed = useAtomValue(heroPosterScrubbedAtom) && mounted && !phone && mode === 'static';
  const heroInView = useAtomValue(desktopHeroInViewAtom);
  const inView = scrubbed && routeApplied && heroInView;
  // The dragon's picture is asked for the first time the poster is drawn and then kept: taking its rule away as the
  // hero is left would drop the picture in the middle of the fade.
  const [art, setArt] = useState(false);
  if ((shown || inView) && !art) setArt(true);
  // The dragon swings, as in the scene (FramePlayer.tsx plays the frames of its real swing). Its code and frames are
  // asked for once the poster itself has been on screen (not on Portfolio, where the still is only held ready for the
  // way back up: a landing there fetched the whole swing for a hero nobody was looking at) and the page has an idle
  // moment, so they take nothing from the first screen; never with the reduced-motion preference (the still is that
  // preference's hero) or with Save-Data.
  const reduced = useReducedMotionPref();
  // While the real hero is still in flight its temporary poster must not compete for bandwidth.
  const timedOut = useAtomValue(heroTimedOutAtom);
  const [seen, setSeen] = useState(false);
  if (shown && !timedOut && !seen) setSeen(true);
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    if (!seen || timedOut || reduced || motion) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const start = () => setMotion(true);
    if (typeof window.requestIdleCallback !== 'function') {
      const timer = window.setTimeout(start, 1200);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(start, { timeout: 3000 });
    return () => window.cancelIdleCallback(idle);
  }, [seen, timedOut, reduced, motion]);
  // The deck whose swing has drawn its first frame (each deck has its own frames).
  const [swinging, setSwinging] = useState<Deck | null>(null);
  const deck: Deck = phone ? 'phone' : 'desktop';
  const onSwinging = useCallback((ready: boolean) => setSwinging(ready ? deck : null), [deck]);
  // Only the moving layer can fail. The still, wordmark and navigation are independent of this chunk.
  const swing = motion && !timedOut && !reduced && (
    <ErrorBoundary fallback={null} onError={captureException}>
      <HeroDragonMotion deck={deck} playing={shown} onReadyChange={onSwinging} />
    </ErrorBoundary>
  );
  // The poster is the page's h1 (CON-05) in the document served as the home route, and only there: a document served
  // as a section's route has its h1 in that route's summary, and a second one would join it when the visitor came to
  // the hero. It is decided once, by the address the document was opened at, and holds while the visitor moves through
  // the sections (the experience changes the address, not the document): the home document keeps its one h1 on every
  // section, and the element never changes type, so the wordmark's pictures inside it are never built again. (It
  // followed the current address: after one click in the navigation the home document had no h1 left, the hero
  // included.) For the same reason the home document's poster is never taken out of the accessibility tree: off the
  // hero it is only transparent.
  const [homeDocument] = useState(pathname === '/');
  const Heading = homeDocument ? 'h1' : 'span';
  const away = homeDocument ? 'visible opacity-0' : 'invisible opacity-0';

  return (
    <div
      id="hero-poster"
      data-both-versions
      data-shown={shown ? 'true' : undefined}
      // The route it is the hero of: only there does the no-JavaScript rule draw it (HomeEntry).
      data-hero-route={onHero ? 'true' : undefined}
      data-art={art ? 'true' : undefined}
      aria-hidden={homeDocument ? undefined : true}
      className={cn(
        'pointer-events-none fixed inset-0 z-[1]',
        scrubbed
          ? inView
            ? 'visible opacity-100'
            : away
          : [
              'transition-[opacity,visibility] duration-300 motion-reduce:transition-none',
              shown ? 'visible opacity-100' : away,
            ],
      )}
    >
      <Heading className="contents">
        {/* The heading's text, his site's own h1 on / ("Immortal Dragons 不朽真龙"): real text in the document, read
            once, not drawn (the pictures below draw the wordmark and are hidden from assistive technology), and no
            hover tooltip (no <title>, no title attribute). */}
        <span className="sr-only">{HOME_HEADING}</span>
        <span id={HERO_POSTER_STAGE_ID} className="absolute inset-0 block">
          <svg
            aria-hidden
            className="block size-full mobile:hidden"
            viewBox="0 0 1577 1000"
            preserveAspectRatio="xMidYMid meet"
          >
            <LogoEnSVG x={110.25} y={358} width={1356.5} height={284} />
            <TaglineSVG x={512.7} y={809.2} width={551.6} height={22.9} />
          </svg>
          <svg
            aria-hidden
            className="hidden size-full mobile:block"
            viewBox="0 0 1000 2164"
            preserveAspectRatio="xMidYMid meet"
          >
            <LogoEnSVG x={70} y={992} width={860} height={180} />
            <TaglineSVG x={225} y={1288.5} width={550} height={22.9} />
          </svg>
          <Dragon
            art={ART.heroDesktop}
            aspect={1577 / 1000}
            className="hero-art-desktop mobile:hidden"
            swinging={swinging === 'desktop' && !phone}
          >
            {!phone && swing}
          </Dragon>
          <Dragon
            art={ART.heroPhone}
            aspect={1000 / 2164}
            className="hero-art-phone hidden mobile:block"
            swinging={swinging === 'phone' && phone}
          >
            {phone && swing}
          </Dragon>
        </span>
      </Heading>
    </div>
  );
}
