# CLAUDE.md

Guidance for coding agents working on www.id.life (Immortal Dragons 不朽真龙), a Next.js 16 App Router site (React 19,
React Three Fiber 9, drei 10) with a scroll-driven 3D experience and server-rendered content pages. Read
this before changing anything; update it in the same commit as any change to the architecture it describes.

## Commands

```bash
npm ci            # install exactly what package-lock.json pins
npm run dev       # dev server on http://localhost:3000 (Turbopack; writes to .next/dev, so it can run beside a build)
npm run build     # production build with webpack (next build --webpack; also type-checks). Not `npx next build`:
                  # Next 16 defaults to Turbopack, which reaches the first screen about 270 ms later here on fast 4G
                  # npm run build clears .next/cache/webpack first and checks next/font classes after (scripts/next-font-guard.mjs,
                  # docs/design-tokens.md "Fonts and the build"); a Vercel build command must stay `npm run build`.
npm run build:turbopack   # the same build on Turbopack, to re-measure before switching
npm start         # serve the production build
npm run lint      # ESLint CLI with the flat config in eslint.config.mjs (next lint no longer exists in Next 16)
npm run lint:ratchet   # fails if any rule has more warnings than eslint-warnings.json (re-record with --record)
npm test          # vitest unit tests (markdown sanitising, error handling, routes, content parity)
npm run knip      # unused files and dependencies (fails); unused exports (warnings). Config: knip.jsonc
npm run perf:budget   # after a build: initial JS per route + first visit per device vs perf-budget.json
npm run typecheck                         # full type check (next typegen, then tsc --noEmit; works on a fresh checkout)
npx prettier --write --ignore-unknown .   # format
npx --yes cspell@10.4.0 --no-progress "src/**/*.{ts,tsx,md}"   # spell-check (cspell.json; docs/content-style.md)
```

The pre-commit hook (simple-git-hooks + lint-staged) runs `eslint --fix` and prettier on staged files only.

CI (`.github/workflows/ci.yml`, on every pull request and on pushes to main) runs typecheck, lint + warning ratchet +
knip, unit tests, `npm audit --omit=dev --audit-level=high`, and a production build followed by `npm run perf:budget`.
Each job is its own status check. Run the same commands locally before pushing.

## Routes

**Pages:**

- home, portfolio, insights, spectrum, presence, digitaltwin, connect (the seven experience sections), news, podcast

- `/` and the six section URLs render the same client-only experience (`src/app/(home)/_components/HomeEntry.tsx`);
  the URL selects the section. Section layouts carry metadata, JSON-LD and the server-rendered summary.
- `src/app/(experience)/spectrum` is the Spectrum section; `src/app/(content)/spectrum/disease-management` and
  `influence-network` are standalone tool pages with their own layout (no experience nav).
- There is no `/about` (the owner removed it, 2026-11-18): it answers 404 like any unknown address.
  `src/app/content-review/page.preview.tsx` is the owner's draft review page: a route only in
  non-production builds (`pageExtensions` in `next.config.mjs`), noindex, linked from nowhere.
- `/news`, `/news/[id]` and two fixed articles; `/podcast` and `/podcast/long-talk` (the two shows, static with ISR;
  `/podcast?c=lt` answers 308 from `src/proxy.ts`, as do any other `?c=` (to `/podcast`) and leading-zero ids such
  as `/podcast/056`) and `/podcast/[id]`. Unknown ids return 404. The retired `/vision`, `/value` and `/mission` answer
  308 to `/presence`, `/connect` and `/` (`redirects()` in `next.config.mjs`). `/podcast/rss` answers 307 to the main show's
  hosted feed, which the show and its episodes also name in the head (`PODCAST_FEED_URL`, `podcast/_components/constant.ts`).
- Route handlers: `robots.ts`, `sitemap.ts` (ISR hourly; only canonical URLs, dates from content), `llms.txt/route.ts`,
  `api/revalidate` (the CMS publish webhook: regenerates pages and pings IndexNow and Baidu; 404 without
  `REVALIDATE_SECRET`). The IndexNow key file is `public/<key>.txt` (`src/lib/indexnow.ts`). Error UI: `not-found.tsx` (the site header, then only
  "404" and "This page could not be found.", the owner's own 404 words), `error.tsx` (the site header, loaded only when it
  shows, then his "Reload" button and nothing else) and `global-error.tsx` (only the framework's default sentence, as
  his site draws it, no title).
- `src/app/twin` and `src/app/vision` hold section components, not routes. Unreachable modules are deleted rather
  than kept: `npm run knip` fails on an unused file or dependency.

## Architecture of the experience

- **Device profile and the two trees (RWD-02, in progress).** `src/styles/device-classes.ts` is the one definition of the
  width classes (compact < 600, medium 600-839, expanded 840-1199, large >= 1200), compact height (< 480), pointer and
  the tree query: the phone experience for `(max-width: 768px), (max-height: 479.98px), (orientation: portrait) and
  (max-width: 1024.98px)` (so phones in landscape, upright tablets and a laptop at 200 % zoom get it too), the desktop
  experience otherwise. Tailwind `mobile:` / `notMobile:` and the
  `compact: medium: expanded: large: shortScreen: coarse: navRow:` screens are built from it; JavaScript reads
  `useDeviceProfile()` (one matchMedia store, tree debounced 200 ms, mirrored as `<html data-tree data-width-class
data-pointer>`); `useIsMobile()` is a wrapper. Never write `max-width: 768px` again (`test/device-classes.test.mjs`).
  `HomeEntry` still renders `MobileHome` or `Home`, separate trees with `Mobile*` sections; they are being merged
  section by section, so a change usually still needs both.
  Merged so far (one component taking `deck`): Connect, Vision, Portfolio's type, Presence (`Engagement`, `WorldMap` and
  its dots; portrait windows get a sideways-panning map) and Digital Twin (`Twin` plus its controls; `avatar` is
  'canvas' on the desktop deck, 'media' on the phone deck, `src/app/twin/twin-deck.ts`). The twin canvas stage
  (`TwinThreeWrapper`) is mounted once by the shell outside ScrollSmoother's `#content` (Home today), inside
  `TwinStageFrame` (`#twin-three-wrapper`, the element Twin's timeline animates, always in the deck's first commit).
  **Deck-only code.** The desktop deck's own parts (the twin stage, `SubscribeStrip`, `ContactBand`) are one chunk,
  `(home)/_components/DesktopParts.tsx`, rendered through `desktop-parts.tsx`: the phone deck never waits for it (it
  is fetched after the intro only on a screen that can turn into the desktop deck, `screenCanShowDesktopTree`), and
  `DesktopPartsGate` in HomeEntry's boundary makes a first desktop commit wait for it, so it lands as when it was
  static. Never let a part suspend HomeEntry's boundary after its first commit (the fallback would take the canvas
  away); a part that only a turned window can miss waits in its own boundary, so it must be fixed or a portal, never
  part of `#content`'s layout.
  **Deck code from the head (PERF, phase 2).** On a laptop screen the laptop deck's code (the `deck-canvas`, `deck-home`,
  `deck-desktop-parts`, `deck-lower` chunk groups, named by webpackChunkName comments) is preloaded from the HTML's head
  with the laptop tree's media query, at low priority: `scripts/deck-chunks-plugin.mjs` writes the build's file list to
  `.next/deck-chunks.json` and `HeroPreloads` reads it (shipped with the experience routes by
  `outputFileTracingIncludes`; no list, as under `next dev`, means no such preloads). HomeEntry also asks for the same
  code when its module runs, and renders its Suspense boundary only once the first commit's code has all arrived, so
  the boundary never shows its fallback and React 19's 300 ms reveal hold never applies. The two belong together: the
  preloads alone made a 10 Mbps first visit 0.12 s slower (they took bandwidth from React's own scripts, which then met
  the hold). Phones request none of it.
  **Hero-first phone deck.** The lower sections (Insights to Connect, with Connect's `ContactPanel`) are one chunk,
  `(home)/_components/LowerSections.tsx`, drawn in place through `DeckSection` (`deck-sections.tsx`; when each mounts:
  `src/motion/deckSections.ts`); Mission, Portfolio and the `SubscribeSheet` (5c) stay in Home. `DeckSectionsGate`
  (`lower-sections.tsx`, in HomeEntry's boundary) makes the first commit wait for the chunk on the laptop deck
  (ScrollSmoother's pins need every section laid out) and on any phone visit but one to / (a deep link, a hash, a
  return to a section). Otherwise the chunk is asked for after `revealIdle.ts` or the visitor's first move, and its
  sections mount one per idle period, nearest first, never while a section's entrance plays (`entranceHold.ts`;
  read again when the idle period comes, which is asked for only once the code is in). A phone move to a section not mounted yet is shown once it has
  committed (`usePhoneSectionDriver`); a window that turns into the laptop deck keeps the phone deck until the chunk is
  in (`keepsPhoneDeck`). One chunk, not one per section: per-section chunks repeated the modules they share and added
  16 requests and about 50 kB to every first visit of / (PERF-09). Never make the loader wait for code asked for after
  the first commit, never import a lower section statically from the shell, and keep `lower-sections.tsx` light: it is
  in the route's first scripts, and what it imports changes how those are split on every route
  (`test/deck-sections.test.mjs`).
- **Site header and footer (NAV-04).** One `SiteHeader` (`src/components/site`) on every route: hook-free, so content
  pages render it on the server; client islands are `SubscribeTrigger` (an `idl:subscribe` DOM event,
  `subscribe-events.ts`; `SubscribePopup` / `useSubscribeBridge` connect it to the popup), `MenuToggle` (+ `SiteMenu`,
  fetched on the phone tree when the page is idle after load, see Content pages) and `LinkTracker` (delegated clicks on `data-nav-id` / `data-channel`). The experience renders it as
  the fixed overlay through `ExperienceHeader` (section controller, ids `#nav` / `#mobile-nav` assigned once mounted;
  the suite reads their opacity as "ready"). Exactly one item has aria-current. Keep jotai, tailwind-merge and
  prefetching links out of the content pages' header and footer (PERF-10: <= 180 kB first-party JS).
- **Loader gate.** `src/components/gl/ProgressLoader.tsx` gates on the hero assets only and sets `globalLoadedAtom`
  (`src/atoms/geo.ts`); later-section 3D mounts on approach. A fail-open after 15 s of visible time reveals the UI
  if loading stalls (`setVisibleTimeout`, `src/utils/visible-timeout.ts`): a tab opened in the background draws no
  frame, so the hero cannot report itself ready there, and the loader waits until the tab is shown instead of skipping
  the loader and intro (`experience_ready`, sent when the hero's resources are ready, carries `hidden_ms` and
  `hidden_at_start`; `loader_exit` is sent when the loader has actually left the screen, after its fill and fade; only then is the load
  stage `ready`, so a visitor who leaves in between still sends `load_abandon`, which carries the page load's id).
  `HeroPreloads` (in each section layout) preloads the hero model and wordmark textures.
- **Later sections' files.** Images and lists of a section more than one past the landing section wait for
  `useSectionAssets` (`src/hooks/useDeferredAssets.ts`; how far the visitor has come is kept by `Home`, `useTrackFurthestSection`): the visitor approaching it, or `revealIdle.ts` (the intro has
  revealed the UI, the bar has faded in and the page is idle). Images use `SectionImage`; Insights' three lists are
  held back in `src/hooks/insights/fetch.ts` (the rows' query keys through query defaults). Nothing a far section
  needs may be requested with the deck again. On a page loaded at /insights the NEWS & TALKS list starts at hydration
  (`InsightsListStart` in its layout, `src/hooks/insights/early.ts`) and is handed to the list's query, so its covers
  are not chained behind the deck's code; the covers are not preloaded in the head (they would share the phone's link
  with the hero).
- **Files an interaction needs are fetched before it** (the loading plan of 2026-12-21: never move a wait to after
  the visitor's hover, tap or click). `src/lib/prefetch-queue.ts` is the background queue (two pictures or one clip
  at a time, pictures decoded and held; `promotePrefetch` puts what is being opened first). The Presence map cards use
  it (`src/hooks/engagement/mapPrefetchStart.ts`, started by HomeEntry once the hero is in, and `mapMedia.ts`): the
  photo, cover and logo each card opens with (about 1.4 MB) on the visitor's first move off the hero, the strips' other
  photos at Insights (what loads ahead of the visitor reads `knownTarget(state)`, not `target`: a wheel step counts
  once it has landed, since a light touch goes back); later on a 3G link, less with Save-Data. The cards' clips are not fetched ahead (owner, 2026-12-23, on the site's visit statistics): a card shows its cover at once and its clip when loaded, as on the original. A section change holds the queue for 1 s, so the section being entered gets the link first. Card photos are not `loading="lazy"` (a cached photo waited for layout, so a second
  hover drew a blank card). A visit that stays on the hero pays nothing, and one that never nears the map only the first stage; keep it that way.
  A map card opens only on a hover the visitor made (`src/motion/visitorHover.ts`): while the view moves, a point that
  comes to lie under a resting pointer waits for the pointer's own next move (its card's photo strip keeps the wheel, so
  a card opened by the page itself left the next swipes without effect). Every hover the visitor makes is answered: the
  points' enter and leave handlers are not throttled, and a meeting card is inert while it fades out (it lies over its
  own point).
- **Fixed UI** (nav, arrows, player) is revealed from `fadeInAnimCompletedAtom`, not by imperative tweens; the intro
  tween in `DragonModel` only runs on a first visit. Each deck loads only its own music player (`next/dynamic` in
  `FixedUI.tsx`), and the playlist's code loads on intent or after the reveal (`src/components/audio/playlist.tsx`).
- **Desktop scrolling.** GSAP ScrollSmoother (created in `src/hooks/anim/useHomeAnimations.tsx`) with one scrubbed
  ScrollTrigger timeline per section. Each ends its entrance on a `'rest'` label, where every arrival lands
  (`src/utils/section-step.ts`); add one to any new section timeline. A window resize is refreshed once, by
  `useResizeRefresh`, which re-snaps to the section read at the burst's first event in the same task; ScrollTrigger's
  own resize refresh is off while the desktop deck is mounted (`autoRefreshEvents` without `resize`).
- **Section themes (A6).** Both decks tween the theme variables (`--foreground`, `--background`, `--gradient-*`,
  `--subscribe-*`) on the background layer (`themeSource()`, the root layout's `Background` marked
  `data-theme-source`), never on `<html>`: inherited from there, every frame of a fade restyled the whole document.
  `src/motion/theme.ts` mirrors each change onto the elements that read them in the same frame (each given only the
  variables its own style reads, `THEME_READER_GROUPS`), gives later readers the current values, and paints body's
  background colour directly. A new reader must be matched by the group of each variable it reads
  (`test/theme-readers.test.mjs`).
- **Section controller** (MOT-01, `src/motion/sectionController.ts`): the one way to change section, on both trees:
  `goToSection(indexOrId, source)` and `stepSection(dir, source)`. State is `sectionStateAtom` (`index`, `target`,
  `phase`, `direction`; mirrored as `<html data-section-phase data-section-target>`); `isSectionMoving()`,
  `isLayoutRefreshing()` and `afterSectionSettles()` replace the old window flags. Each tree registers a driver: the
  desktop deck in `src/hooks/anim/useDesktopSections.ts` (wheel, keys, tablet touch; one gesture = one step, re-armed
  after 200 ms of wheel silence, on a turn, or when the stream's sizes rise again after fading: fingers pushing again
  during the last swipe's momentum; a wheel step follows the fingers (owner, 2026-12-23): the gesture's travel is the
  step's progress, 900 px from one rest to the next, put through the page's own scroll so the smoother trails it with
  its 0.8 s lag, and once the swipe slows it settles on the next section from the speed it has, not following the
  momentum to a stand, in `settleMin` to `settleMax` (0.6 to 0.7 s) however short the swipe was, so the view never
  hangs between two sections (`src/motion/wheelDrag.ts`); a new gesture in the direction of a step that is settling
  and is seen to have nearly arrived (`chainFrom` of the way as drawn, `chainAfterMs`) ends that step where it is and begins the next from there (a chained step,
  `standingOn`); earlier it takes the same step up, so a hesitant swipe is one step; one against it takes the step back
  with the fingers; a
  stretch of the way with nothing on screen, between Spectrum and Presence, takes a tenth of its length of the travel
  (`BLANK_BELOW`, `pathShare`); other
  neighbour steps tween the smoother's `scrollTop`
  for `DURATION.section` (a key or swipe into Connect then glides the camera path for his 3 s at an even speed); far
  jumps fade a cover; an opposite step reverses, anything else retargets; a wheel step tells the controller where it
  is heading (`heading` on its move: null in the fingers, the section it left when it falls short), so a nav link, a
  key or Back for the section it set out for takes over then instead of being taken for "already going there"; the nav
  is never dimmed), the phone in
  `usePhoneSectionDriver` (`src/hooks/useMobileNavigation.tsx`). When a transition ends the controller writes the URL
  and title (push for explicit navigation, replace for scrolling, nothing for deep links) and calls
  `noteSectionView` exactly once; Back and Forward record one view. `useNavigation` and `useMobileNavigation` are thin
  wrappers. Never tween the window or change `smoother.smooth()` from a section. A resize re-snaps in the same task as
  `useResizeRefresh`'s refresh (`markSection()` at the first resize event, `resnapSection()`); a transition still
  running is not stopped but re-measured by its move's `relayout`, so it lands on its section's new rest.
- **Phone.** No document scroll: sections switch through the controller from the arrows (`SectionPager.tsx`,
  which also owns the inner pages), the menu and `useMobileSwipe` (a swipe counts only if nothing scrolled and no
  `aria-modal` dialog is open; content at its end, or within 8 px of it, does not count as scrolled, whatever iOS
  reports while it bounces there). Steps are at least 1 s apart, as the original's arrows were: a second tap on the same
  arrow, or a swipe either way, within that second waits and is taken when it has passed, so it never cuts the step
  before it (the tap of another arrow is ignored: `src/motion/phoneStep.ts`). The waiting step is dropped by whatever is
  asked for after it (`goToSection`, a link, Back): what the visitor did last wins. A paged section's inner pages (`innerPageIndexAtom`,
  `innerPageTotalAtom`) belong to the phone deck: the section's own component sets them, the driver resets them only when
  the section changes (not when the deck is put back on the same section after a turn), and the laptop deck's arrows
  never touch them. A menu tap drops the items out first and closes the sheet 600 ms later, as the section changes.
  A section's entrance is given to itself: what a change animates begins with the first frame drawn after it
  (`src/motion/stall.ts`: the change is one long task on a phone, and GSAP had every entrance part of the way in by the
  next frame; a frame that comes on time moves nothing), and what can wait is done once it has played
  (`src/motion/entranceHold.ts`, 0.9 s from `show`: background mounts, the measuring of touch areas, Insights' further
  covers, the map's picture queue; the map measures its cards in the pause before its tour). Insights' card pages out of
  sight are not laid out (`content-visibility`, globals.css), and the jellyfish is made ready on the section before
  Connect, in idle moments (`warmJellyfish.ts`). Never add work to the task or the first second of a phone section change: no
  layout readings there (the page-top tween runs only when the page is not at the top; the Twin resets only when it is
  left), no downloads, no renders of sections that are not on screen.
  A page turn renders only the section left and the one entered: `Home` follows the current section for its hooks and
  returns the same `DeckTree` element each time, and a section reads `phoneSectionShownAtom(id)`, never
  `mobileCurrentPageAtom` (every section, hidden ones too, used to render on each turn and again as the theme's turn
  began and ended: more than half of the time between the finger lifting and the next frame). An effect that puts a
  section back when it is left must run when that section is left, not on every change of the current one. Particle
  sketches are made one a frame (`ParticleCanvas`).
- **URL and history.** `HashRouter` (loaded by `ExperienceRouter` in the root layout on the first experience URL, then
  never unmounted) applies the URL once per mount of the experience
  (`useExperienceLifecycle` bumps `experienceMountIdAtom`); `useSectionUrlSync` replaces the URL and title as the
  visitor scrolls; nav clicks push. Scroll restoration is 'manual' only while the experience is mounted.
- **Spectrum and Presence hash routes** are data in `src/hooks/spectrum/spectrum-routes.ts` (unit-tested in
  `test/spectrum-routes.test.mjs`); deep links replace the history entry.
- **Section ids**: use `NAV.<id>` from `src/components/nav/nav.ts`, never `NAV_LIST[<number>]` (lint rule).
- **Bundling.** SVGs import as React components with `?component` (SVGR) and shaders (`.glsl/.vert/.frag`) import as
  strings, in both `webpack()` (production) and `turbopack.rules` (dev) in `next.config.mjs`. Production builds use
  webpack: Turbopack 16.4 merges three, swiper and the GL code into one 1.8 MB lazy chunk on the path to the first
  canvas. Request APIs are async (`await props.params`, `await props.searchParams`).
- **Hero gate.** `HeroAssetsGate` (`src/components/gl/heroAssets.ts`) mounts the hero only once its resources are in
  R3F's loader cache, so it never suspends: React 19 holds back the reveal of a Suspense boundary that resolves within
  300 ms of its fallback, which delayed every first screen. Add any new hero resource to its cache keys.
- **Experience canvas buffers.** The canvas has no antialias, depth or stencil buffer of its own: the composer draws
  every frame (the scene into its own multisampled buffer with its own depth), and the only draw to the canvas is its
  last full-screen pass. Its depth is never resolved, and on the phone the resting hero's buffer has 8 bits a channel;
  the jellyfish needs 16 (`BufferDepth.tsx`). Anything drawn straight to this canvas, or a frame that skips the composer, would be aliased
  and have no depth test.
- **Fail safe (ENG-02).** `HeroPreloads` runs an inline WebGL probe while the HTML is parsed (`window.__idlWebGL`,
  `__idlGpu`) and preloads the hero model only when WebGL works. `useExperienceMode` (`full` | `static` | `poster`):
  without WebGL no canvas, loader or model mounts (`StaticReveal`); a lost hero context or a failed hero scene shows the
  poster, and so does a loader that gave up after 15 s before the hero drew (`heroTimedOutAtom`: the hero goes on
  loading behind the poster and takes its place at rest, without the fly-in). A hero file that fails is seen from the
  first request on (`heroLoadingManager.onError` in `heroAssets.ts`, the phone's wordmark SVGs included, which load
  through `usePhoneSvg`). `HeroPoster` (server-rendered by `HomeEntry`) is the DOM wordmark: first paint, the no-WebGL
  hero, the stand-in during context loss. A stand-in's moving layer sits in its own boundary and can only take itself
  away: the still comes back (`onReadyChange`); a Twin whose renderer fails shows the avatar's picture. Each model sits in its own `ModelBoundary`; the UI is revealed from `OuterLoader`, never
  from a model. Canvases use `onCanvasCreated(name)` from `GLBoundary.tsx`.
  **Without WebGL the site is still the whole design**, each 3D model replaced by pictures of itself: the glass dragon
  over the poster's wordmark and Connect's jellyfish are photographs of the real scenes, taken frame by frame through
  the model's own motion (`scripts/build-static-art.mjs` steps the scene's clock and writes `public/imgs/static/*.webp`
  with `src/components/gl/static-art.json`, the stills, and `static-art-frames.json`, the frames; run it again after a
  change to either scene), and the Twin's avatar is the phone deck's still (`TwinStage` in `DesktopParts.tsx`). The
  still is drawn first; then the frames play on a 2D canvas (`FramePlayer.tsx`: the dragon's swing as the sine of the
  time, the jellyfish's swim over its animation's length), under the rules of every loop (MOT-02, MOT-03). The
  motion is the section's own, not a copy: on the laptop deck the poster's stage (`heroPosterStage.ts`) is faded by
  Portfolio's scrubbed timeline where that timeline fades the canvas, and Connect's stand-in (`StaticConnect.tsx`, a
  chunk only such a browser requests) builds the same timeline under the same id from the same pieces as `ConnectGL`
  (`src/hooks/connectGL/connectDom.ts`, `phoneConnectTurn.ts`), with the jellyfish where the camera's flight is. Keep a
  section's page motion in such a shared module, so the two cannot drift, and never let a stand-in's file or code be
  requested by a visitor whose 3D works: the dragon's still is a CSS background named by a custom property
  (`globals.css`, `data-art`), its swing a chunk asked for once the poster is drawn, the other pictures are
  `SectionImage`s (`test/static-art.test.mjs`, `test/connect-fallback.test.mjs`).
  The mode is 'static' where the WebGL 2 probe fails (WebGL 1 alone does not run three.js) and when the experience's own
  canvas cannot be created (`markCanvasFailed`); a Twin whose avatar model fails shows the still too
  (`twinAvatarFailedAtom`). The loader gives the scroll back whichever way it leaves.
  The poster is the h1 of the document opened at /, for that document's whole life; its pictures never remount.
  A failed hero model reports why (`failure_class` on `experience_error`, from what the model's loader itself saw:
  `heroModelFailureNote()` in `heroAssets.ts`, `src/lib/analytics/asset-failure.ts`; never the error's text, which can
  quote an address or the answer's body), and `experience_ready` says whether the page had its styles (`css_applied`,
  the stylesheet's own mark `--idl-css`). These describe a visit; they are never a reason to leave one out of the count.
- **Rendering (MOT-03).** Every `<Canvas>` has `frameloop="never"` and a `FrameDriver`: it renders from the GSAP ticker
  and only while the canvas can be seen (hide a canvas with opacity 0 or visibility hidden and it stops drawing in the
  same frame). `src/motion/runtime.ts` pauses everything (ticker, particle sketches, held animation frames) after 60 s
  without input and in a hidden tab; `onMotionPause` / `useMotionPaused` for any new loop. On the phone deck, 4 s after
  the last touch or section change (`isCalm`), the canvases and Portfolio's particles are drawn 30 times a second instead
  of 60 (a phone that gives 36 to 50 too: a frame is due by the clock, not by the last one drawn), at the same speed, so
  an open page does not heat the phone; the next touch brings back every frame. Portfolio's particles then also take a
  lighter arithmetic (`Particle.show`: one wander for the two steps of a picture, dots of a near colour in one fill). A new loop
  there asks `restsThisFrame` (one answer a frame for all, so that they rest together; `playAtCalmPace` for a GSAP loop), and moves by time or by the frames left out, never by frames drawn. Particle sketches loop only
  while active and on screen (`ParticleCanvas`), and the Spectrum one draws nothing once its particles have settled.
  The pointer's ink (`fluid/Fluid.tsx`) runs its solver once on the canvas's first frame, behind the loader, so its
  eight programs are not compiled by the visitor's first touch; while the phone's hero flies out it only lets the ink
  drift and fade (one pass a frame, not eight).
- **Reduced motion (MOT-02, `src/motion/preference.ts`)**: the only reader of `prefers-reduced-motion` (plus the CSS
  guard in `globals.css`); the OS setting is its only input. There is no on-page motion control: the owner rejected
  the Motion switch (it clutters the header), so do not add one back. Read `isReducedMotion()` /
  `useReducedMotionPref()` when starting a movement and `onReducedMotionChange` for loops; every `DURATION` token reads 0
  while reduced, `<html>` gets `.motion-reduced`, motion components follow `MotionPreferenceConfig`.
  Reduced mode is designed: section changes are 0.2 s crossfades (at least 400 ms apart), canvases render a settled
  still frame and stop (`FrameDriver`), particle logos draw at their targets once (`ParticleCanvas` never loops), and the
  ripples, carousel, marquee, map pulses, map auto-cards, Twin attention loops and visualiser stay still. Any new loop
  must stop when reduced. Scrubbed entrances are `fromTo` with explicit end values, not `from`.
- **Quality tiers (MOT-06).** Every device starts at the original's quality (owner, 2026-11-16): `src/motion/gpuTier.ts`
  still detects low / mid / high, but `TIER_BUDGETS` holds the same original values on every tier, and the tier is only
  reported (GA4 `experience_ready`, Sentry tags). `AdaptiveDpr` steps DPR down on sustained drops; canvases expose
  `data-tier` / `data-dpr`. The phone dragon's ripple (twelve 3D noises a pixel, 6 of the 17 ms an iPhone 13 Pro Max's GPU
  took for a frame of the hero) is computed at the vertices of a mesh cut finely enough for it (`glassRipple.ts`, which
  rewrites drei's shader: `test/glass-ripple.test.mjs` fails when an update of drei changes it); the jellyfish's glass
  does the arithmetic its samples share once (`jellyfishGlass.ts`, the same picture; `test/jellyfish-glass.test.mjs`). The hero glass is one of six looks drawn at random once per page load, as on the original
  (`heroGlass()` in `components/gl/config/visionGLConfig.ts`); there is no URL switch, so a pixel comparison fixes the
  look by stubbing `Math.random` for `heroGlass` in a Playwright init script. `docs/device-tiers.md`.
- **Assets (PERF-05, PERF-14).** Particle logos read precomputed points (`scripts/precompute-particles.mjs` ->
  `public/particles/*.bin` + `particle-points.json`; re-run it after changing a particle image or parameter, the unit
  test fails otherwise) and start only once the visitor leaves the hero. Models come from
  `scripts/optimize-models.mjs` with hashed names in `src/components/gl/models-manifest.json`; never hand-edit a file
  under `public/models` (`docs/models.md`). The desktop wordmark is rasterised from the SVGs at screen resolution
  (`useLogoTextures`). Spectrum's institution logos are lossless WebP at their PNG's own pixel size (drawn in the layout
  unit, they grow with the window), made from the PNGs beside them by `scripts/build-sponsor-logos.mjs`; add or change
  a logo there, not by hand.
- **Entering on a slow device.** The loader's fill and fade and the intro after it (fly-in, wordmark, nav and fixed
  controls) run on `playOnVisibleTime` (`src/motion/visibleClock.ts`): a paused animation moved by GSAP's own step on
  ordinary ticks (a normal device sees exactly GSAP's motion), and by real elapsed time only where every tick is slower
  than GSAP's 500 ms lag threshold, which otherwise counts each as 33 ms (the 0.8 s exit took ~14 s and hit the 15 s
  limit; the nav took a minute). Hidden and paused time is taken out of the next tick's gap, however short. All clocks
  are moved by one ticker listener, at most once per frame (GSAP dispatches from a live list). GSAP's global
  lagSmoothing stays as it is; do not turn it off. The intro's ends are User Timing marks (`intro_fly_in_end`, `intro_ui_shown`).
- **Motion tokens** (MOT-08, `src/motion/tokens.ts`): every duration, ease, stagger and distance. GSAP gets the eases
  under their token names and `gsap.defaults` from `src/motion/gsap.ts` (imported by `gsap-plugins.ts`); CSS gets
  `--dur-*` / `--ease-*` (Tailwind `duration-<token>`, `ease-token-<name>`); motion gets `MOTION.*` (`presets.ts`).
  Inside a scrubbed timeline lengths are `beats(n)`. Lint rejects a numeric `duration:`, a string `ease:` and timing
  among a `gsap.timeline()`'s own vars outside `src/motion`. `docs/motion-inventory.md` has the mapping.
- **GSAP stays in the experience.** Plugins are registered in `src/utils/gsap-plugins.ts`, imported by the experience's
  entry points (HomeEntry, ClientNav, HashRouter), not by the root providers. Two plugins with one user each are
  registered by that user instead, so they load with the 3D canvas rather than in the experience pages' first-load
  JavaScript: SplitText (the phone deck's turn into Chinese, `phoneConnectTurn.ts`) and MotionPathPlugin (Connect's
  camera path, `useConnectCrossAnimations.ts`). Shared dialogs pause the smoother through `src/utils/smoother.ts`; never import
  `gsap/*` plugins from code that content pages load.

## Design tokens and type (VIS-02, VIS-07)

- `src/styles/tokens.ts` is the one source of colours, font roles, type roles and the grid; `tokens.css` is generated
  from it (`node scripts/build-tokens.mjs`, checked by `test/tokens.test.mjs`). `theme.colors` in tailwind.config.ts
  REPLACES Tailwind's palette: a palette utility (`text-red-600`) renders nothing, and no six-digit hex may appear in
  src outside the token files (unit test and suite). After merging new colours run `node scripts/codemod-color-tokens.mjs`.
- Components name a font role (`font-display`, `font-text`, `font-title`, `font-button`, `font-menu`,
  `font-brand`), never a face; `FONT_PALETTE` in tokens.ts is the owner's open font choice. Chinese display strings
  are the closed list in `src/constants/display-strings.ts`, set from a generated Source Han subset
  (`UPDATE_CJK_SUBSET=1 npx vitest run test/cjk-display.test.mjs`); all other Chinese uses the system faces.
- The root is a fixed 100 % (16 px) on every route (RWD-01). `--u`, the layout unit, is 0.8333vw on the desktop
  experience (what the root used to be) and 1rem elsewhere; `scripts/postcss-layout-unit.js` turns every rem in the
  compiled CSS into `--u` (layout) or `--t` (font-size and line-height, no floor), so rem in a class draws exactly as in
  the original. `--t` is `--u` except in the experience's tablet tiers (desktop deck below 1200 px), where it is a fixed
  12 px (the original's 1440 size). The owner's rule (2026-11-16): from 1200 px and on phones every text has the
  original's size; do not enlarge text with roles, floors or minimums there. GSAP and inline styles use `u(n)` from
  `src/utils/layout-unit.ts`. The nine type roles are custom properties, so they stay real rem. Touch targets: the
  `tap` / `tap-area` utilities (RWD-06, 44 px on coarse pointers). Guide: `docs/design-tokens.md`; device tiers:
  `docs/support-matrix.md`.

## Content pages

- `/news` and `/podcast` layouts are server components. Client code there is limited to islands: the headers, the
  footer form, the cards, the player and the transcript's delegated timeline click. The SUBSCRIBE popup
  (`SubscribePopup`), the video modal and the comments load on first use (`next/dynamic`); on /news and /podcast the
  popup's first use is the page's arrival (it opens by itself, as on the original). The phone menu sheet (`SiteMenu`)
  is the exception: `MenuToggle` fetches it when the page is idle after load (on the 3D pages once the experience is
  ready), so its first opening is drawn as quickly as the original's (about 80 ms; loaded on the tap it took about
  365 ms on a 4G link, 56f5bd74). That costs every phone visit about 70 kB of JavaScript after load, mostly GSAP,
  floating-ui and tailwind-merge that the sheet brings; slimming the sheet is the way to lower it, not loading it later.
- Not in the content pages' first-load JavaScript (PERF-10; `npm run perf:budget` measures it): the Sentry SDK (lazy,
  above), React Query (`ReactQueryProvider` is mounted by the experience, the Influence Network tool and the podcast
  comments, around themselves, sharing one client; not by the root providers), react-hook-form, the consent and
  Google tag boot and Vercel's scripts (`src/lib/analytics/lazy.tsx`). Keep it that way.
- Episode transcripts are rendered to HTML on the server (`podcast/[id]/page.tsx`); do not move react-markdown back
  into a client component. SVG icons are imported per file (there is no `src/components/svg` barrel: it pulled the
  3,085-circle world map into every page that used one icon).

## Content, data and SEO

- **Content layer** (`src/content/`): fund facts, people, themes, companies, press, grants, books, papers, labs, the
  profile behind llms.txt, slogans, Connect, Digital Twin and subscribe copy, each route's metadata topic and
  description (`pages.ts`, passed to `buildMetadata` in `src/lib/seo/metadata.ts`), and the two long articles
  (`src/content/articles/*.md`). Records are data only (`{ en, zh }` text, URLs, image paths, dates), typed with
  `import type` from the zod schemas in `schema.ts` (so zod never ships to the browser) and validated by
  `src/content/validate.ts`, which the root layout imports: `next build` fails on an invalid record. Presentation
  (logo sizes, particle images, icons, Tailwind classes) stays in the component, keyed by the record's slug. Never type
  a fund fact (contact@id.life, US$40 million, 15+, the Biopolis address) outside `src/content`; `entity.ts`,
  llms.txt and the About page derive from it (`test/content-layer.test.mjs` fails otherwise). The feed fields the
  site needs from id-platform are specified in `docs/id-platform-content-api.md`.
- **Approval** (CON-10, `docs/content-approval.md`): every record carries `approval` (`legacy` = live at the 6a90671
  baseline, `approved` = approvedBy + approvedAt). Agent-written copy is a `draft` in `src/content/drafts/`, which only
  the review page may import (ESLint) and which throws in a production build. A legacy fact with `pendingRuling` keeps
  rendering where it was but no new placement shows it (`isConfirmed`). Never ship new wording without the owner's
  approval; write a draft instead. `docs/content-inventory.md` lists every copy deliverable and its status.
- API layer: `src/apis/request.ts` (axios, `ApiError`, `isApiNotFound`) and `src/apis/index.ts`. The base URL is
  `NEXT_PUBLIC_API_PREFIX`; public defaults for every `NEXT_PUBLIC_*` value live in `next.config.mjs`
  (see `.env.example`). Never commit `.env`.
- Markdown from the CMS goes through `src/utils/markdown.ts` (sanitised; no raw HTML from JSX). Structured data
  goes through `src/components/seo/JsonLd.tsx`; links from API data through `src/utils/safe-href.ts`.
- Server-rendered summaries for crawlers and assistive tech: `PageSEOContent`. Never hide text from people while
  serving it to crawlers (no `aria-hidden` text, no zero-height wrappers).
- The particle logos (Portfolio, Spectrum) are 2D-canvas sketches without p5.js (A9): `sketch.ts` is the part of
  p5 1.11 they used (canvas at the pixel ratio rounded up, the 60 fps frame rule, the pointer, point() as arc + fill),
  `sketch-color.ts` p5's colour arithmetic and `noise.ts` a value noise of the same shape as p5's noise(); the
  particles keep p5's arithmetic to the operation, so a logo moves and looks exactly as it did (a seeded run matches
  p5's frames pixel for pixel). They mount through `src/components/gl/particle/ParticleCanvas.tsx` (one instance per
  sketch, props through `updateWithProps`). On the phone each Portfolio canvas holds only the part of its 800 px sketch
  that the page shows (`setView`). Do not bring p5 or `@p5-wrapper/react` back: p5 was 245 KB gzip (the
  sketches are 8 KB) and took about twice as long a frame on the phone's Portfolio.
- No `console.log` in src (ESLint `no-console`; `console.warn` and `console.error` are allowed for real problems).
  The drei `StatsGl` overlay loads only in development (`NEXT_PUBLIC_ENABLE_PREF=1 npm run dev`).
- `reactStrictMode` is on (ENG-16): in development every effect mounts, unmounts and mounts again, so effects must be
  idempotent. Create the ScrollSmoother before any ScrollTrigger (`ScrollSmootherRoot` in `Home.tsx`): a pinned
  trigger created before it keeps its spacer through a revert, and the remount nests a second one.
- **Analytics** (`src/lib/analytics`) run only in analytics builds (`ANALYTICS_ENABLED`: production by default,
  `NEXT_PUBLIC_ANALYTICS_ENABLED=1` to force). One Google tag, gtag, owned in code: `HeadScript` (first in <head>:
  Consent Mode v2 defaults, landing URL, load stage) and `AnalyticsBoot` (consent, then gtag/js after
  experience_ready or the first input, at least 2 s in). Never add GTM, `@next/third-parties/google` or a second
  loader (lint rules). Send events only with `track()`; names and parameters are typed by the catalog in
  `events.ts` (`EVENTS.md` and `events.json` beside it are generated from it; `UPDATE_ANALYTICS_DOCS=1 npm test` refreshes it).
  Section views: the landing page_view is sent explicitly and a section change made before gtag/js ran is counted
  on its load event (`stream.ts`); every later change is GA4's own page_view on history events, so set
  `document.title` before changing the URL and never send a manual page_view for it. Config holds nothing
  page-specific (config values stick to every hit). GA4 queues hits after the first and sends them in batches
  (about 5 s, or at once when the page is hidden): a test reading the wire must hide the page first. Consent (`consent.ts`): the owner's decision of 2026-11-20 (question 26, B,
  `COUNT_EVERY_VISITOR` in `config.ts`) counts every visitor without asking, as on his site, whatever the region;
  automated browsers (navigator.webdriver, headless UA) are still never visitors: they get no tag and send one
  cookieless `automation_visit` to `/api/t` instead (`api/t/handler.ts`; forwarded to GA from production only, one fixed
  client id per signal). Crawlers are counted apart the same way, by `src/proxy.ts` on production:
  `ai_crawler_visit` (AI crawlers, and ChatGPT agent by its Signature-Agent header) and `search_crawler_visit`
  (Googlebot, bingbot, Baiduspider ...), lists in `src/constants/ai-crawlers.ts`. With the switch off, the regional consent
  comes back: opt-in in the EEA, UK, CH, CN and unknown regions, opt-out elsewhere, GPC a refusal; `/api/geo` gives the
  country (`idl_region` cookie overrides it outside production). Banner text is a draft in `consent-copy.ts` and is
  not rendered by production builds until approved. The banner itself is `src/components/consent/ConsentBanner.tsx`: Tailwind scans
  `src/{app,components,hooks,constants,pages}` only, so a component with classes must not live in `src/lib`. Vercel Analytics and Speed Insights render only with
  `NEXT_PUBLIC_VERCEL_INSIGHTS=1` (paid beyond quota); otherwise the one Core Web Vitals stream is `vitals.ts`
  (web_vital with attribution, filed under the landing URL and section; `perf/vitals-p75.sql` reads it from the GA4
  BigQuery export, `scripts/crux-weekly.mjs` adds CrUX). Sentry only on Vercel production and preview: errors plus
  light tracing, no Replay or profiling (`src/lib/sentry-options.ts`, tunnel `/monitoring`); report caught errors
  with `reportError` (`src/lib/report.ts`). The browser SDK is not in the first-load bundle (PERF-10):
  `src/lib/sentry-client.ts` queues captures and uncaught errors and loads `src/lib/sentry-init.ts` when the page is
  idle or on the first error; client code never imports `@sentry/nextjs` directly (use `reportError` or
  `captureException` from `sentry-client`).
- Newsletter: every form posts to `POST /api/subscribe` (`src/app/api/subscribe`: validation, honeypot, rate limit,
  optional Turnstile, Mailchimp upstream with double opt-in) through `submitNewsletter` (`src/utils/newsletter.ts`);
  the browser never contacts Mailchimp. Typed result codes in `src/lib/newsletter/result.ts`, 6 s browser timeout.
  The popup opens on request and, as on the original (owner's answer 5c), by itself on arrival: on the experience
  when the intro ends, on /news and /podcast at once, never on the Spectrum tools. Any value stored under
  `subscribe_popup_dismissed_v2` (written by every close but the SUBSCRIBE button again) stops that for good; so does
  the reduced-motion preference.
- Security headers (CSP, HSTS, COOP, CORP) come from `security-headers.mjs`; a new third-party host must be added
  there (CSP is enforced outside production, report-only in production until `CSP_MODE=enforce`).
- Incidents, rollback and uptime checks: `RUNBOOK.md`.
- Images: `NEXT_PUBLIC_IMAGE_OPTIMIZER` (next.config.mjs) decides who resizes next/image images: `off` on Vercel by
  default (Vercel Image Optimization is metered and not approved), `next` on self-hosted builds, `cdn` for the CMS
  cover loader in `src/lib/image-loader.ts`. Never turn the Vercel optimizer on in code; it is the owner's switch.

## Analytics build (for the e2e suite)

`DEPLOY_ENV=preview NEXT_PUBLIC_ANALYTICS_ENABLED=1 NEXT_PUBLIC_GOOGLE_ANALYTICS_ID=<QA stream id> npm run build` (the id is never committed: without it no tag loads),
then `npm start`. Use the production stream only when every beacon is answered locally (the suite's safety fixture
does); never browse such a build outside the harness. Set `idl_region=DE` (opt-in) or `idl_region=SG` (opt-out) as a
cookie to pick the consent path, and mask `navigator.webdriver` and the headless user agent, or the site treats the
browser as automation and loads no analytics. The QA stream's enhanced measurement must match production (page views
on history changes on, Scrolls off).

## Testing safely

- **Never submit the newsletter or Influence Network forms** against any build, local ones included: they write
  to the real Mailchimp list and the production API. Mock them (Playwright `route.fulfill`).
- Emulation measures the main thread only. What a phone's GPU cannot keep up with shows on a phone alone, and three
  things there decide a number: Low Power Mode (iOS holds every page's animation frames at about 24 a second), the glass
  look drawn at random, and the phone's heat (the same page 59 fps cold, 30 warm). Compare builds alternately in one
  sitting, with the look fixed.
- Run browser checks against a local production build (`npm run build && npm start`) or a Vercel preview. Do not
  point automated browsers at www.id.life: Vercel's firewall challenges them, and it skews analytics.
- The end-to-end suite (Playwright, laptop / phone / tablet / WebKit, guards and targets) lives outside this repo
  in `idlife-audit/tests` of the maintainers' scripts repository; run it with `AUDIT_SITE=<build URL>` and
  `SITE_REPO=<this checkout>`.

## Definition of done

1. `npm run typecheck`, `npm run lint` (errors fail; the React Compiler rules of eslint-plugin-react-hooks 7 warn),
   `npm test` and `npm run knip` pass.
2. `npm run build` succeeds.
3. The e2e suite shows no guard regression against the baseline, and the targets of the item you worked on are green.
4. Checked on a preview or local build on phone, tablet and laptop; screenshots or a recording for visible changes.
5. This file is updated if the architecture changed.
