# Device tiers for the 3D experience (MOT-06)

**Rule (owner, 2026-11-16): every device starts at the original site's quality.** His verdict on the glass was "just
keep the original glass effect", with no device named, so no device may start below what the original renders on it.
A reduction is allowed only if it is invisible in a side-by-side at device pixel ratio 2 and 3 with the difference
amplified, or if it is adaptive: applied only after the device has failed to hold its frame rate for a sustained
period, never in the first seconds.

## What every device renders

Source: `src/motion/gpuTier.ts` (`TIER_BUDGETS`, the same original values on every tier).

| Setting                | Value (as the original)                                                    |
| ---------------------- | -------------------------------------------------------------------------- |
| Hero pixel ratio       | the device's own, up to 2 (then adaptive, below)                           |
| Hero canvas            | high-performance context; MSAA in the composer (below), none on the canvas |
| Hero composer MSAA     | 8                                                                          |
| Glass transmission     | 10 samples; buffer 128 px on the desktop deck, 256 px on the phone deck    |
| Pointer fluid          | 128 grid                                                                   |
| Digital Twin canvas    | pixel ratio 1 to 2, antialias on                                           |
| Particle canvases (2D) | the device pixel ratio rounded up (as p5.js had it)                        |

The tier (`low` / `mid` / `high`, from the inline capability probe in `src/components/gl/HeroPreloads.tsx`) is still
detected: it is a parameter of GA4's `experience_ready` (`gpu_tier`, or none without WebGL), and every WebGL error
report to Sentry carries `gpu_tier` and `webgl_caveat` (failIfMajorPerformanceCaveat, recorded only) as tags.

## Adaptive pixel ratio

drei's `PerformanceMonitor` (`src/components/gl/AdaptiveDpr.tsx`) is mounted 10 s after the canvas (loading, shader
compilation and the intro run before it) and judges 5 s windows: when 75 % of a window's samples are below the frame
rate floor it steps the pixel ratio down by 0.25 (never below 1), and back up on recovery, never above the start; it
stops after three direction changes. The canvas wrapper exposes `data-tier` and `data-dpr`.

## The phone left alone

Nothing on the phone deck needs 60 frames a second while nobody touches it, but the hero, Portfolio and Connect never stop
moving, and drawing them at 60 kept the GPU of an iPhone 13 Pro Max busy 11 to 16 ms of every 16.7 for as long as the page
lay open: it grew hot, slowed its own clock, and page turns then stuttered too (2026-12-25). Four seconds after the last
touch or section change, and once the intro has played (`isCalm`, `src/motion/runtime.ts`), these are drawn 30 times a
second: the 3D by time, so at the same speed; Portfolio's particles moved twice for each picture. A touch brings back every
frame at once. The adaptive pixel ratio judges this pace by its own limits. The laptop deck always draws every frame.

Drawing Portfolio half as often saved little: its 1,600 dots were still moved 60 times a second, and the noise they wander
by was nine tenths of that arithmetic. At rest the two steps of a picture therefore share one wander, whose cosines come
from a table (`Particle.show`, `noise2(…, light)`): a dot is 0.1 px from its former path on average and 1.4 px at most, does
not stray further with time, and wanders as far as before (1 to 4.5 px about its place; `test/calm-pace.test.mjs`). The dots
are kept in the order of the colours they settle in, and at rest a dot at most 3 of 255 from the last fill in each channel
is drawn in it (`settledColorKey`, `isNearColor`): almost every dot used to change the fill.

The START button's ripples are part of it (`playAtCalmPace`): written 60 times a second, they alone kept the phone putting
the whole page together at that rate. All of these loops leave out the same frames (`restsThisFrame`).

## Invisible savings kept

- **The phone dragon's ripple is computed at the vertices** (`glassRipple.ts`), on a mesh whose long edges are cut
  first, not at every pixel: a smooth noise, interpolated within 1 to 4 % of its size. Still frames of the six looks
  (428 x 926 at ratio 3, the time and the swing held) against the build before it: at most 0.8 % of the hero's pixels
  differ by more than 4 of 255, at most 0.2 % by more than 12. On an iPhone 13 Pro Max the noise was 6 of the 17 ms of a
  frame.
- **The buffer the scene is drawn into** (`BufferDepth.tsx`), four samples a pixel in every frame. Its depth is no longer
  resolved into a plain buffer that nothing read (both decks). The phone's hero, once it lies untouched, is drawn into 8
  bits a channel (sRGB) instead of 16: with the time held, at most 0.02 % of its pixels differ by more than 4 of 255 in any
  of the six looks. The jellyfish keeps 16: in 8, 1.8 % of the picture differed by more than 4, its bright parts darker.
- **The jellyfish's glass does the arithmetic its samples share once** (`jellyfishGlass.ts`, both decks): the same
  picture (phone and laptop, the time held: the pixels that differ from the library's are as many as between two shots of
  the library's own, 0.02 %). On an iPhone 13 Pro Max Connect ran at 39 fps with this glass as the library draws it and
  at 58 without it.
- **The phone's Portfolio canvases hold the part of each sketch the page shows** (`setView` in `sketch.ts`): 8.9 instead
  of 20.2 million pixels for the six, every one the pixel it was.
- **The fluid solver idles** 180 frames after the last pointer movement: the dye has faded by 0.96 per frame to
  under 0.1 % (below one 8-bit step), and the post pass reads only the dye.
- **Hidden canvases draw nothing** (FrameDriver), and a reduced-motion visitor gets a still frame.
- **The hero canvas has no buffers of its own** (antialias and depth off, stencil off as three's default;
  `ExperienceCanvas.tsx`): the composer draws every frame, the scene into its own multisampled buffer, and its last
  pass is one full-screen triangle, which covers every sample of every pixel. With the canvas's 4x colour and depth
  buffers the frame resolved to the same bytes (readPixels of the drawing buffer against the unchanged code, laptop
  2880 x 1800 and phone 780 x 1688, all six glass looks, idle, with pointer ink, through the wordmark swap and with
  reduced motion), but for one colour channel of one pixel, one step apart, in one of those frames (laptop, look 1;
  it goes with the canvas attributes: forced back on, that frame matched too). They cost the GPU process 160-185 MB
  at 2880 x 1800 (about 45 MB on a phone) and a multisample resolve every frame.
- **Phone wordmark layers at opacity 0 are not drawn** (`MergedSvg.tsx`): the lockup not shown (the Chinese one until
  a tap) drew two passes per layer, in the main pass and in the glass's transmission pass, for no pixel (no colour, no
  depth write): the idle phone frame drops from 26 draws (37k triangles) to 14 (15k). Each layer is still drawn once
  after it mounts (that draw uploads its geometry, which the reduced-motion still frame settles after, as before). Same
  pixels, byte for byte, through the swap's fades and with reduced motion.
