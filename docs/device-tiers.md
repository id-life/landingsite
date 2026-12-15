# Device tiers for the 3D experience (MOT-06)

**Rule (owner, 2026-11-16): every device starts at the original site's quality.** His verdict on the glass was "just
keep the original glass effect", with no device named, so no device may start below what the original renders on it.
A reduction is allowed only if it is invisible in a side-by-side at device pixel ratio 2 and 3 with the difference
amplified, or if it is adaptive: applied only after the device has failed to hold its frame rate for a sustained
period, never in the first seconds.

## What every device renders

Source: `src/motion/gpuTier.ts` (`TIER_BUDGETS`, the same original values on every tier).

| Setting                   | Value (as the original)                                                    |
| ------------------------- | -------------------------------------------------------------------------- |
| Hero pixel ratio          | the device's own, up to 2 (then adaptive, below)                           |
| Hero canvas               | high-performance context; MSAA in the composer (below), none on the canvas |
| Hero composer MSAA        | 8                                                                          |
| Glass transmission        | 10 samples; buffer 128 px on the desktop deck, 256 px on the phone deck    |
| Pointer fluid             | 128 grid                                                                   |
| Digital Twin canvas       | pixel ratio 1 to 2, antialias on                                           |
| Particle canvases (p5.js) | p5.js default: the full device pixel ratio                                 |

The tier (`low` / `mid` / `high`, from the inline capability probe in `src/components/gl/HeroPreloads.tsx`) is still
detected: it is a parameter of GA4's `experience_ready` (`gpu_tier`, or none without WebGL), and every WebGL error
report to Sentry carries `gpu_tier` and `webgl_caveat` (failIfMajorPerformanceCaveat, recorded only) as tags.

## Adaptive pixel ratio

drei's `PerformanceMonitor` (`src/components/gl/AdaptiveDpr.tsx`) is mounted 10 s after the canvas (loading, shader
compilation and the intro run before it) and judges 5 s windows: when 75 % of a window's samples are below the frame
rate floor it steps the pixel ratio down by 0.25 (never below 1), and back up on recovery, never above the start; it
stops after three direction changes. The canvas wrapper exposes `data-tier` and `data-dpr`.

## Invisible savings kept

- **The fluid solver idles** 180 frames after the last pointer movement: the dye has faded by 0.96 per frame to
  under 0.1 % (below one 8-bit step), and the post pass reads only the dye.
- **Hidden canvases draw nothing** (FrameDriver), and a reduced-motion visitor gets a still frame.
- **The hero canvas has no buffers of its own** (antialias and depth off, stencil off as three's default;
  `ExperienceCanvas.tsx`): the composer draws every frame, the scene into its own multisampled buffer, and its last
  pass is one full-screen triangle, which covers every sample of every pixel. With the canvas's 4x colour and depth
  buffers the frame resolved to the same bytes (readPixels of the drawing buffer against the unchanged code, laptop
  2880 x 1800 and phone 780 x 1688, three glass looks each, idle, with pointer ink, through the wordmark swap and with
  reduced motion); they cost the GPU process about 180 MB at 2880 x 1800 (45 MB on a phone) and a multisample resolve
  every frame.
- **Phone wordmark layers at opacity 0 are not drawn** (`MergedSvg.tsx`): the lockup not shown (the Chinese one until
  a tap) drew two passes per layer, in the main pass and in the glass's transmission pass, for no pixel (no colour, no
  depth write): the idle phone frame drops from 26 draws (37k triangles) to 14 (15k). Each layer is still drawn once
  after it mounts (that draw uploads its geometry, which the reduced-motion still frame settles after, as before). Same
  pixels, byte for byte, through the swap's fades and with reduced motion.
- **Shaders compile before the hero is shown** (`HeroShaderWarmup.tsx`, `shaderWarmup.ts`), in the background where
  the browser can (KHR_parallel_shader_compile), for the render targets the scene is drawn into, while the loader
  covers the screen. The first frame that draws the dragon compiled its glass on the main thread (on the phone, the
  intro's first frame), and drei's `<Preload all>` did it at mount on the desktop deck, twice (once for the screen,
  where nothing on this canvas draws).
