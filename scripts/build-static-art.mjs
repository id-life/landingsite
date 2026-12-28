// The pictures that stand in for the 3D models where there is no WebGL (ENG-02): the hero's glass dragon over the
// poster's wordmark, and Connect's jellyfish. They are photographs of the real scene, not drawings: this script opens a
// local production build in a browser with WebGL and saves what the canvas alone shows, with its transparency. Each
// model is photographed through its own motion, frame by frame, so that the stand-in moves as the model does: the
// dragon through its idle swing, the jellyfish through one round of its swim. A 2D canvas plays the frames
// (src/components/gl/FramePlayer.tsx); one frame of each, at full size, is the still that is drawn first.
//   npm run build && npm start            (a build of this checkout, with WebGL; any port)
//   node scripts/build-static-art.mjs http://localhost:3000
//   node scripts/build-static-art.mjs http://localhost:3000 heroPhone jellyfishPhone     (only these; the rest is kept)
// It writes public/imgs/static/<name>.<hash>.webp and two lists the components read, and removes the pictures it
// replaces: src/components/gl/static-art.json (the stills and their places: small, in the page's first scripts) and
// static-art-frames.json (the frames: read only by the code a browser without WebGL loads). Run it again after a change
// to the hero scene, the glass looks, the dragon or the jellyfish, to either scene's camera, or to the swing;
// test/static-art.test.mjs checks the files against the lists.
//
// How the pictures are taken:
// - on a clock this script steps (Playwright's page.clock): the scene runs up to its rest in real time, then time
//   stops and moves only by the steps asked for, so every frame is taken at an exact moment of the motion. Before each
//   step the page is told a pointer has moved: the phone deck draws only every other frame once it has been left alone
//   for 4 s (src/motion/runtime.ts), and under a stepped clock it then draws none of a step's frames, so the photograph
//   would be of an earlier moment;
// - the dragon's swing is a sine of that time, 2 pi seconds a round (DragonModel.tsx). Where in the round the scene is
//   cannot be read from the page, so it is measured: one round is photographed in SCAN_STEPS steps, and a sine of the
//   known period is fitted to how much of the picture lies left and right of the middle. From there the clock is
//   stepped to the swing's one end, and on to its other end through SWING_FRAMES angles at even steps of the angle;
// - the hero twice: as it is (A), and with a model whose mesh has no area (B: the wordmark alone). What differs between
//   the two is the dragon with everything seen through it; the rest is left transparent, so the poster's own vector
//   wordmark shows around it;
// - the glass look is fixed (LOOK below, the first of the six), by keeping every Math.random() inside that look's sixth;
// - the jellyfish through the length of its animation (read from the model file), in SWIM_FRAMES even steps of time,
//   in a window wider than any screen's shape, cut to what is drawn, with its place kept in units of the window's
//   height from the window's centre: the camera's field of view is vertical, so that place holds on every window.
// Playwright comes from e2e/ (npm ci there first); nothing is requested from any host but the build's own.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const OUT_DIR = new URL('../public/imgs/static/', import.meta.url);
const MANIFEST = new URL('../src/components/gl/static-art.json', import.meta.url);
const FRAMES_MANIFEST = new URL('../src/components/gl/static-art-frames.json', import.meta.url);
const MODELS = JSON.parse(readFileSync(new URL('../src/components/gl/models-manifest.json', import.meta.url), 'utf8'));
const { chromium } = createRequire(new URL('../e2e/package.json', import.meta.url))('@playwright/test');

/** The glass look photographed: index into TRANSMISSION_KEYFRAMES (visionGLConfig.ts). */
const LOOK = 0;
/** Two pixels differ when any channel, as drawn (colour times alpha), is this far apart (of 255). */
const TOLERANCE = 6;
const STILL_WEBP = { quality: 84, alphaQuality: 92, effort: 6 };
const FRAME_WEBP = { quality: 78, alphaQuality: 88, effort: 6 };

/** The dragon's idle swing (DragonModel.tsx): its angle is a sine of the time in seconds, so one round is 2 pi seconds. */
const SWING_MS = 2 * Math.PI * 1000;
/** Frames from one end of the swing to the other, at even steps of the angle. Odd: the middle one is the rest pose. */
const SWING_FRAMES = 17;
/** Steps of the round photographed to find where in its swing the scene is. */
const SCAN_STEPS = 24;
// 30 real poses/s. At 12, even blending neighbours showed the arms jumping. Each WebP holds five poses vertically.
const SWIM_FRAMES = 130;
const SWIM_ROWS = 5;
const SWIM_WEBP = { quality: 66, alphaQuality: 70, effort: 5 };
/**
 * Stepped time given to the scene before the first photograph, for whatever was still moving when time stopped to play
 * out: a large canvas draws slowly here, GSAP then counts each slow frame as a short one, and an entrance that takes a
 * second on a visitor's screen can still be under way after many seconds of waiting (the phone deck's jellyfish was).
 */
const SETTLE_MS = 5000;

/**
 * The windows photographed, and the size of the frames against the photograph's (`frame`). The hero's are the poster's
 * two compositions (HeroPoster.tsx: 1577 x 1000 on the laptop deck, 390 x 844 on the phone deck), so a picture laid
 * over the poster's box lines up with its wordmark. The jellyfish's are wider than the screens of each deck: 8:3 on
 * the laptop deck, and on the phone deck the widest upright window there is (a square; the deck ends at 1024 px of
 * width). Every photograph is taken at twice the window's size; the still keeps that, the frames are smaller (there
 * are many of them, and each stays in memory while they play).
 */
const SHOTS = {
  heroDesktop: { path: '/', width: 1577, height: 1000, phone: false, frame: 0.5 },
  heroPhone: { path: '/', width: 390, height: 844, phone: true, frame: 1 },
  jellyfishDesktop: { path: '/connect', width: 2400, height: 900, phone: false, frame: 0.31 },
  jellyfishPhone: { path: '/connect', width: 1024, height: 1024, phone: true, frame: 0.22 },
};
const FILES = {
  heroDesktop: 'hero-dragon-desktop',
  heroPhone: 'hero-dragon-phone',
  jellyfishDesktop: 'connect-jellyfish-desktop',
  jellyfishPhone: 'connect-jellyfish-phone',
};

/** The length in seconds of the first animation of a binary glTF (the jellyfish's swim). */
function animationSeconds(file) {
  const glb = readFileSync(file);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
  const inputs = new Set(json.animations[0].samplers.map((sampler) => sampler.input));
  return Math.max(...[...inputs].map((input) => json.accessors[input].max[0]));
}

/** A valid binary glTF with one node "logo" whose only triangle has no area: the scene loads and draws nothing for it. */
function emptyDragon() {
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'logo', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 36 },
      { buffer: 0, byteOffset: 72, byteLength: 6 },
    ],
    buffers: [{ byteLength: 80 }],
  };
  let text = JSON.stringify(json);
  while (text.length % 4) text += ' ';
  const jsonChunk = Buffer.from(text, 'utf8');
  const bin = Buffer.alloc(80);
  for (let i = 0; i < 3; i++) bin.writeFloatLE(1, 36 + i * 12 + 8);
  [0, 1, 2].forEach((index, i) => bin.writeUInt16LE(index, 72 + i * 2));
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const chunk = (length, type) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(length, 0);
    head.writeUInt32LE(type, 4);
    return head;
  };
  return Buffer.concat([header, chunk(jsonChunk.length, 0x4e4f534a), jsonChunk, chunk(bin.length, 0x004e4942), bin]);
}

/**
 * Opens the scene, lets it come to rest in real time, then stops its clock: from here time moves only by `stepTo`. The
 * page is left showing its canvas alone over nothing (everything else transparent, not hidden: the canvas stops
 * drawing once an ancestor is hidden).
 */
async function openScene(browser, shot, { withDragon = true, swimSeconds } = {}) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 2,
    hasTouch: shot.phone,
    isMobile: shot.phone,
  });
  await context.addInitScript((look) => {
    const random = Math.random;
    Math.random = () => (look + random()) / 6;
    try {
      localStorage.setItem('subscribe_popup_dismissed_v2', '1');
    } catch {}
  }, LOOK);
  const page = await context.newPage();
  await page.clock.install();
  const origin = new URL(base).hostname;
  await page.route(
    (url) => url.hostname !== origin,
    (route) => route.abort(),
  );
  if (!withDragon) {
    await page.route(/\/models\/hero\.[^/]*\.glb/, (route) =>
      route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: emptyDragon() }),
    );
  }
  await page.goto(base + shot.path, { waitUntil: 'load' });
  const header = shot.phone ? '#mobile-nav' : '#nav';
  await page.waitForFunction(
    (selector) => {
      const el = document.querySelector(selector);
      return el && getComputedStyle(el).opacity === '1';
    },
    header,
    { timeout: 60_000 },
  );
  await page.waitForFunction(() => document.documentElement.dataset.sectionPhase === 'idle', null, { timeout: 30_000 });
  // In real time: the intro has to end (the swing starts after the fly-in), and a section's models arrive after its text.
  await new Promise((resolve) => setTimeout(resolve, shot.path === '/' ? 4000 : 8000));
  const state = await page.evaluate(() => ({
    webgl: document.documentElement.dataset.webgl,
    tree: document.documentElement.dataset.tree,
    poster: document.querySelector('#hero-poster')?.getAttribute('data-shown') ?? null,
    // The canvas must still be drawn at the full size asked for (it steps down when frames come too slowly).
    dpr: document.querySelector('#vision-canvas')?.getAttribute('data-dpr'),
  }));
  if (state.webgl !== '1' || state.poster) throw new Error(`the build did not draw its 3D scene: ${JSON.stringify(state)}`);
  if ((state.tree === 'phone') !== shot.phone) throw new Error(`wrong deck for ${shot.width} x ${shot.height}: ${state.tree}`);
  if (state.dpr !== '2')
    throw new Error(`the canvas is drawn at ${state.dpr}x, not 2x: this machine is too slow for the photograph`);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
  await page.addStyleTag({
    content:
      'html, body { background: transparent !important; } body *:not(:has(#vision-canvas)):not(#vision-canvas):not(#vision-canvas *) { opacity: 0 !important; }',
  });
  // On the window itself: the motion runtime listens there; the pointer's ink listens on the document and hears nothing.
  const stir = () => page.evaluate(() => void window.dispatchEvent(new Event('pointermove')));
  for (let settled = 0; settled < SETTLE_MS; settled += 500) {
    await stir();
    await page.clock.runFor(500);
  }
  // Playwright advances rAF every 16 ms. Always give the scene two ticks per pose, scaling the frame driver's clock
  // to fit the animation exactly. Rounding each 33.33 ms step to the next rAF would occasionally give it three ticks.
  const swimStep = 32;
  if (swimSeconds) {
    await page.evaluate(
      (rate) => {
        const now = performance.now.bind(performance);
        const start = now();
        Object.defineProperty(performance, 'now', { configurable: true, value: () => start + (now() - start) * rate });
      },
      (swimSeconds * 1000) / (SWIM_FRAMES * swimStep),
    );
  }
  let elapsed = 0;
  return {
    async swimFrame() {
      await stir();
      await page.clock.runFor(swimStep);
      return page.screenshot({ omitBackground: true });
    },
    /** Moves the scene's time on to `ms` after the stop (never back), in short steps, the page kept awake for each. */
    async stepTo(ms) {
      let by = Math.round(ms - elapsed);
      while (by > 0) {
        const part = Math.min(by, 500);
        await stir();
        await page.clock.runFor(part);
        elapsed += part;
        by -= part;
      }
    },
    elapsed: () => elapsed,
    /** What the canvas shows now, as RGBA pixels. */
    async photograph() {
      const png = await page.screenshot({ omitBackground: true });
      return sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    },
    close: () => context.close(),
  };
}

/** The pixels of `a` that differ from `b`, the rest transparent. */
function difference(a, b) {
  const { width, height } = a.info;
  if (b.info.width !== width || b.info.height !== height) throw new Error('the two photographs differ in size');
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    const alphaA = a.data[i + 3] / 255;
    const alphaB = b.data[i + 3] / 255;
    const apart = Math.max(
      Math.abs(a.data[i] * alphaA - b.data[i] * alphaB),
      Math.abs(a.data[i + 1] * alphaA - b.data[i + 1] * alphaB),
      Math.abs(a.data[i + 2] * alphaA - b.data[i + 2] * alphaB),
      Math.abs(a.data[i + 3] - b.data[i + 3]),
    );
    if (apart > TOLERANCE) a.data.copy(out, i, i, i + 4);
  }
  return { data: out, info: a.info };
}

/** The box of everything drawn in any of the pictures (alpha above 2 of 255), in pixels. */
function drawnBox(pictures, previous) {
  const { width, height } = pictures[0].info;
  let left = previous?.left ?? width;
  let top = previous?.top ?? height;
  let right = previous ? left + previous.width - 1 : -1;
  let bottom = previous ? top + previous.height - 1 : -1;
  for (const { data } of pictures) {
    for (let p = 0, i = 3; p < width * height; p++, i += 4) {
      if (data[i] <= 2) continue;
      const x = p % width;
      const y = (p / width) | 0;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) throw new Error('nothing was drawn');
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** How much more of the picture's drawn pixels lie left of the middle than right of it: it follows the swing's angle. */
function leftMinusRight({ data, info }) {
  let left = 0;
  let right = 0;
  const middle = info.width / 2;
  for (let p = 0, i = 3; p < info.width * info.height; p++, i += 4) {
    if (data[i] <= 128) continue;
    if (p % info.width < middle) left += 1;
    else right += 1;
  }
  return left - right;
}

/**
 * Where in its swing the scene is: one round in SCAN_STEPS even steps, and the sine of that period that fits the
 * measure best. Returns the phase (radians) the measure has at time 0 of the stopped clock, and how well it fits.
 */
async function swingPhase(scene) {
  const samples = [];
  for (let i = 1; i <= SCAN_STEPS; i++) {
    await scene.stepTo((i * SWING_MS) / SCAN_STEPS);
    samples.push([scene.elapsed(), leftMinusRight(await scene.photograph())]);
  }
  const speed = (2 * Math.PI) / SWING_MS;
  const mean = samples.reduce((sum, [, y]) => sum + y, 0) / samples.length;
  let onSine = 0;
  let onCosine = 0;
  for (const [t, y] of samples) {
    onSine += (y - mean) * Math.sin(speed * t);
    onCosine += (y - mean) * Math.cos(speed * t);
  }
  const amplitude = (2 / samples.length) * Math.hypot(onSine, onCosine);
  const phase = Math.atan2(onCosine, onSine);
  const off = Math.sqrt(
    samples.reduce((sum, [t, y]) => sum + (y - mean - amplitude * Math.sin(speed * t + phase)) ** 2, 0) / samples.length,
  );
  // A sine fits to about 1 % on the laptop deck; on the phone deck the dragon is small and its edge ripples, so the
  // measure is rougher (about 8 %), which over these samples still places the phase to a few hundredths of a radian.
  if (!(off / amplitude < 0.15)) {
    throw new Error(`the swing was not found: the fit is ${((off / amplitude) * 100).toFixed(1)} % off`);
  }
  return { phase, speed, misfit: off / amplitude };
}

const round = (value, digits = 3) => Number(value.toFixed(digits));

/** Writes one picture cut to `box` and scaled by `scale`; returns its address and size. */
async function write(name, picture, box, scale, options) {
  const { width, height } = picture.info;
  let image = sharp(picture.data, { raw: { width, height, channels: 4 } }).extract(box);
  const size = { width: Math.round(box.width * scale), height: Math.round(box.height * scale) };
  if (scale !== 1) image = image.resize({ ...size, fit: 'fill' });
  return encode(name, image, size, options);
}

async function encode(name, image, size, options) {
  const webp = await image.webp(options).toBuffer();
  const file = `${name}.${createHash('sha256').update(webp).digest('hex').slice(0, 10)}.webp`;
  writeFileSync(new URL(file, OUT_DIR), webp);
  return { src: `/imgs/static/${file}`, ...size, bytes: webp.length };
}

/** The still (one picture at the photograph's own size) and the frames (all of them, smaller), cut to one box. */
async function save(key, still, frames, frameScale, box = drawnBox(frames), rows = 1) {
  const name = FILES[key];
  if (frames.length % rows) throw new Error(`${key}: incomplete sheet`);
  for (const old of readdirSync(OUT_DIR)) {
    if (old.startsWith(`${name}.`) || old.startsWith(`${name}-`)) unlinkSync(new URL(old, OUT_DIR));
  }
  const picture = await write(name, still, box, 1, STILL_WEBP);
  const files = [];
  for (let i = 0; i < frames.length; i += rows) {
    const file = `${name}-${String(files.length).padStart(2, '0')}`;
    if (rows === 1) {
      files.push(await write(file, frames[i], box, frameScale, FRAME_WEBP));
      continue;
    }
    const width = Math.round(box.width * frameScale);
    const height = Math.round(box.height * frameScale);
    const tiles = [];
    for (const png of frames.slice(i, i + rows)) {
      tiles.push(await sharp(png).ensureAlpha().extract(box).resize(width, height, { fit: 'fill' }).raw().toBuffer());
    }
    const sheet = sharp(Buffer.concat(tiles), { raw: { width, height: height * rows, channels: 4 } });
    files.push(await encode(file, sheet, { width, height }, SWIM_WEBP));
  }
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(
    `${name}: still ${picture.width} x ${picture.height}, ${(picture.bytes / 1024).toFixed(0)} kB; ${frames.length} frames of ${files[0].width} x ${files[0].height}, ${(total / 1024).toFixed(0)} kB in all`,
  );
  return {
    box,
    entry: { src: picture.src, width: picture.width, height: picture.height },
    frames: {
      width: files[0].width,
      height: files[0].height,
      ...(rows > 1 && { framesPerFile: rows }),
      files: files.map((file) => file.src),
    },
  };
}

mkdirSync(OUT_DIR, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
// Named on the command line: only those are photographed again, the others keep their entries. Each one's entry is
// written as soon as its pictures are, so a later failure loses nothing.
const only = process.argv.slice(3);
for (const key of only) if (!(key in SHOTS)) throw new Error(`unknown picture "${key}": ${Object.keys(SHOTS).join(', ')}`);
const wanted = (key) => !only.length || only.includes(key);
const kept = (file) => (only.length && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const manifest = kept(MANIFEST);
const frameSets = kept(FRAMES_MANIFEST);
const record = (key, entry, set) => {
  manifest[key] = entry;
  frameSets[key] = set;
  const inOrder = (list) =>
    Object.fromEntries(Object.keys(SHOTS).flatMap((name) => (name in list ? [[name, list[name]]] : [])));
  writeFileSync(MANIFEST, `${JSON.stringify(inOrder(manifest), null, 2)}\n`);
  writeFileSync(FRAMES_MANIFEST, `${JSON.stringify(inOrder(frameSets), null, 2)}\n`);
};
try {
  for (const key of ['heroDesktop', 'heroPhone'].filter(wanted)) {
    const shot = SHOTS[key];
    const bare = await openScene(browser, shot, { withDragon: false });
    const wordmark = await bare.photograph();
    await bare.close();
    const scene = await openScene(browser, shot);
    const { phase, speed, misfit } = await swingPhase(scene);
    // From the measure's crest (phase pi / 2) to its trough (3 pi / 2), at even steps of the angle: the angle is the
    // sine of the phase, so the phase of the angle a (from 1 down to -1) is pi - asin(a).
    const start = scene.elapsed();
    const untilCrest = (((Math.PI / 2 - (speed * start + phase)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const frames = [];
    for (let i = 0; i < SWING_FRAMES; i++) {
      const angle = 1 - (2 * i) / (SWING_FRAMES - 1);
      await scene.stepTo(start + (untilCrest + (Math.PI / 2 - Math.asin(angle))) / speed);
      frames.push(difference(await scene.photograph(), wordmark));
    }
    await scene.close();
    console.log(`${key}: swing found (the fit is ${(misfit * 100).toFixed(1)} % off)`);
    const { width, height } = wordmark.info;
    const { box, entry, frames: set } = await save(key, frames[(SWING_FRAMES - 1) / 2], frames, shot.frame);
    // Its place in the poster's box, in percent of the box. The frames run from one end of the swing to the other.
    record(
      key,
      {
        ...entry,
        box: {
          left: round((box.left / width) * 100),
          top: round((box.top / height) * 100),
          width: round((box.width / width) * 100),
          height: round((box.height / height) * 100),
        },
      },
      { ...set, motion: 'swing' },
    );
  }
  const seconds = animationSeconds(new URL(`../public${MODELS.jellyfish}`, import.meta.url));
  for (const key of ['jellyfishDesktop', 'jellyfishPhone'].filter(wanted)) {
    const shot = SHOTS[key];
    const scene = await openScene(browser, shot, { swimSeconds: seconds });
    // Keep the full-size photographs compressed. A whole swim as raw pixels would occupy over 4 GB.
    const pixels = (png) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const frames = [];
    let bounds;
    for (let i = 0; i < SWIM_FRAMES; i++) {
      const png = await scene.swimFrame();
      bounds = drawnBox([await pixels(png)], bounds);
      frames.push(png);
    }
    // One round on, the picture must be the first again: the frames are a loop.
    const again = await pixels(await scene.swimFrame());
    await scene.close();
    const first = await pixels(frames[0]);
    const apart = (other) => {
      let sum = 0;
      for (let i = 3; i < other.data.length; i += 4) sum += Math.abs(other.data[i] - first.data[i]);
      return sum / (other.data.length / 4);
    };
    const closes = apart(again);
    const moves = apart(await pixels(frames[SWIM_FRAMES / 2]));
    console.log(
      `${key}: a round later the picture is ${closes.toFixed(2)} of 255 from the first (half a round: ${moves.toFixed(2)})`,
    );
    if (!(closes < moves / 4)) throw new Error(`${key}: the frames do not close into a loop of ${seconds} s`);
    const { width, height } = first.info;
    const { box, entry, frames: set } = await save(key, first, frames, shot.frame, bounds, SWIM_ROWS);
    // On the phone deck the jellyfish is larger than any upright window and is cut by the window's own edges, as in the
    // scene; on the laptop deck it must lie within the photograph.
    if (!shot.phone && (box.left === 0 || box.left + box.width === width)) {
      throw new Error(`${key}: the jellyfish reaches the side of the window; photograph it wider`);
    }
    // Its place from the window's centre, in percent of the window's height. The frames are one round of its swim.
    record(
      key,
      {
        ...entry,
        box: {
          left: round(((box.left - width / 2) / height) * 100),
          top: round(((box.top - height / 2) / height) * 100),
          width: round((box.width / height) * 100),
          height: round((box.height / height) * 100),
        },
      },
      { ...set, motion: 'loop', seconds: round(seconds, 4) },
    );
  }
} finally {
  await browser.close();
}
console.log(`wrote ${fileURLToPath(MANIFEST)} and ${fileURLToPath(FRAMES_MANIFEST)}`);
