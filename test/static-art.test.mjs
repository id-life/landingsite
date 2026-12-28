// The pictures that stand in for the 3D models without WebGL (ENG-02; scripts/build-static-art.mjs): the manifest names
// the files that are there, and a visitor whose 3D works never requests one.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { describe, expect, test, vi } from 'vitest';
import { framePosition } from '@/components/gl/FramePlayer';
import { HERO_POSTER_STAGE_ID } from '@/components/gl/heroPosterStage';
import MODELS from '@/components/gl/models-manifest.json';
import FRAMES from '@/components/gl/static-art-frames.json';
import ART from '@/components/gl/static-art.json';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/') }));
vi.mock('@/../public/svgs/logo-en.svg?component', () => ({ default: () => null }));
vi.mock('@/../public/svgs/main-description.svg?component', () => ({ default: () => null }));

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

describe('static art', () => {
  test.each(Object.entries(ART))('%s is the file its manifest entry describes', async (name, art) => {
    expect(art.src).toMatch(/^\/imgs\/static\/[a-z-]+\.[0-9a-f]{10}\.webp$/);
    const file = new URL(`public${art.src}`, root);
    expect(existsSync(file)).toBe(true);
    const bytes = readFileSync(file);
    // The name carries the content's hash: a new picture is a new address (public images are cached for a day).
    expect(art.src).toContain(`.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.webp`);
    const meta = await sharp(bytes).metadata();
    expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(['webp', art.width, art.height, true]);
    // Its box keeps the picture's shape. The hero's is in percent of the poster's composition (1577 x 1000 on the laptop
    // deck, 1000 x 2164 on the phone deck), the jellyfish's in percent of the window's height.
    const composition = { heroDesktop: 1577 / 1000, heroPhone: 1000 / 2164 }[name] ?? 1;
    expect((art.box.width / art.box.height) * composition).toBeCloseTo(art.width / art.height, 1);
    if (name.startsWith('hero')) {
      expect(art.box.left).toBeGreaterThanOrEqual(0);
      expect(art.box.top).toBeGreaterThanOrEqual(0);
      expect(art.box.left + art.box.width).toBeLessThanOrEqual(100);
      expect(art.box.top + art.box.height).toBeLessThanOrEqual(100);
    }
  });

  test.each(Object.entries(FRAMES))('%s moves: its frames are the files their list describes', async (name, set) => {
    const rows = set.framesPerFile ?? 1;
    // The dragon swings from one end to the other through a middle frame (its rest pose, the still); the jellyfish
    // swims one round of its own animation, whose length is the model file's.
    if (name.startsWith('hero')) {
      expect(set.motion).toBe('swing');
      expect(set.files.length % 2).toBe(1);
      expect(set.files.length).toBeGreaterThanOrEqual(13);
    } else {
      expect(set.motion).toBe('loop');
      const glb = readFileSync(new URL(`public${MODELS.jellyfish}`, root));
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
      const length = Math.max(...json.animations[0].samplers.map((sampler) => json.accessors[sampler.input].max[0]));
      expect(set.seconds).toBeCloseTo(length, 3);
      const poses = rows * set.files.length;
      expect(poses / set.seconds).toBeCloseTo(30, 2);
      expect(set.files.length).toBeLessThanOrEqual(30);
      expect(poses * set.width * set.height * 4).toBeLessThan(85 * 1024 * 1024);
    }
    // The frames are drawn in the still's box.
    expect(set.width / set.height).toBeCloseTo(ART[name].width / ART[name].height, 2);
    for (const [index, src] of set.files.entries()) {
      expect(src).toMatch(new RegExp(`^/imgs/static/[a-z-]+-${String(index).padStart(2, '0')}\\.[0-9a-f]{10}\\.webp$`));
      const bytes = readFileSync(new URL(`public${src}`, root));
      expect(src).toContain(`.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.webp`);
      const meta = await sharp(bytes).metadata();
      expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(['webp', set.width, set.height * rows, true]);
    }
  });

  test('the folder holds the pictures of the two lists and nothing older', () => {
    const named = [...Object.values(ART).map((art) => art.src), ...Object.values(FRAMES).flatMap((set) => set.files)];
    expect(readdirSync(new URL('public/imgs/static/', root)).sort()).toEqual(named.map((src) => src.split('/').pop()).sort());
  });

  test("the frames play at the model's own pace", () => {
    // The dragon's swing: the sine of the time in seconds (DragonModel.tsx), starting at its middle, the still's pose.
    const swing = { motion: 'swing' };
    expect(framePosition(swing, 17, 0)).toBeCloseTo(8, 9);
    expect(framePosition(swing, 17, Math.PI / 2)).toBeCloseTo(0, 9);
    expect(framePosition(swing, 17, (3 * Math.PI) / 2)).toBeCloseTo(16, 9);
    expect(framePosition(swing, 17, 2 * Math.PI + 1.234)).toBeCloseTo(framePosition(swing, 17, 1.234), 9);
    // Even steps of the angle: a third of the swing's angle is a third of the way from the middle to the end.
    expect(framePosition(swing, 17, Math.asin(1 / 3))).toBeCloseTo(8 - 8 / 3, 9);
    expect(read('src/components/gl/model/vision/DragonModel.tsx')).toContain(
      'modelRef.current.rotation.y = rotationRef.current.y + Math.sin(swingPhaseRef.current) * AUTO_SWING_AMPLITUDE;',
    );
    // A loop: even steps of time over its length, round after round.
    const loop = { motion: 'loop', seconds: 4 };
    expect(framePosition(loop, 26, 0)).toBe(0);
    expect(framePosition(loop, 26, 1)).toBeCloseTo(6.5, 9);
    expect(framePosition(loop, 26, 4 + 1)).toBeCloseTo(6.5, 9);
    expect(framePosition(loop, 26, 3.999)).toBeLessThan(26);
  });

  test('only a browser that shows the stand-ins loads their motion', () => {
    // The poster is in every visitor's first scripts: it names the player and the frame list only in a dynamic import.
    const poster = read('src/components/gl/HeroPoster.tsx');
    expect(poster.replace(/\s+/g, ' ')).toContain(
      `dynamic(() => import(/* webpackChunkName: "static-motion" */ './HeroDragonMotion'), { ssr: false, })`,
    );
    expect(poster).not.toMatch(/from '\.\/(FramePlayer|HeroDragonMotion|static-art-frames\.json)'/);
    // And asks for it only once the still is drawn and the page is idle, never with reduced motion or Save-Data.
    // (`seen`: the poster itself was on screen. On Portfolio only the still is held ready, for the way back up.)
    expect(poster).toContain('if (shown && !timedOut && !seen) setSeen(true);');
    expect(poster).toContain('if (!seen || timedOut || reduced || motion) return;');
    expect(poster).toContain('connection?.saveData');
    expect(poster).toContain('requestIdleCallback(start');
    // The list of frames is read by the two static-only modules alone.
    for (const [file, reads] of [
      ['src/components/gl/HeroDragonMotion.tsx', true],
      ['src/app/connect/StaticConnect.tsx', true],
      ['src/components/gl/HeroPreloads.tsx', false],
      ['src/app/connect/Connect.tsx', false],
      ['src/app/(home)/_components/DesktopParts.tsx', false],
    ]) {
      expect(read(file).includes('static-art-frames.json')).toBe(reads);
    }
    // The player follows the rules of every loop here.
    const player = read('src/components/gl/FramePlayer.tsx');
    for (const rule of [
      'isMotionPaused()',
      'isReducedMotion()',
      'restsThisFrame()',
      'onMotionPause(sync)',
      'onReducedMotionChange(sync)',
    ]) {
      expect(player).toContain(rule);
    }
  });

  test("the hero's dragon is requested only where the poster is drawn", async () => {
    const { default: HeroPoster } = await import('@/components/gl/HeroPoster');
    const html = renderToStaticMarkup(createElement(HeroPoster, { phone: false }));
    // In the server's markup the pictures are only named, in a custom property: no element or attribute that fetches.
    expect(html).toContain(`--hero-art-src:url(${ART.heroDesktop.src})`);
    expect(html).toContain(`--hero-art-src:url(${ART.heroPhone.src})`);
    expect(html).not.toMatch(/<img|<image|href=|background-image|data-art/);
    expect(html).toContain(`id="${HERO_POSTER_STAGE_ID}"`);
    // The stylesheet turns the name into a background where the probe found no WebGL (first paint) and once the poster
    // has been shown (data-art), each deck's picture only in that deck's windows; and nowhere else.
    const css = read('src/styles/globals.css').replace(/\s+/g, ' ');
    expect(css.match(/var\(--hero-art-src\)/g)).toHaveLength(2);
    for (const [screen, deck] of [
      ['notMobile', 'desktop'],
      ['mobile', 'phone'],
    ]) {
      expect(css).toContain(
        `@media screen(${screen}) { html[data-webgl='0'] #hero-poster[data-hero-route] .hero-art-${deck} > span, #hero-poster[data-art] .hero-art-${deck} > span { background-image: var(--hero-art-src); } }`,
      );
      expect(html).toMatch(
        new RegExp(
          `class="hero-art hero-art-${deck} [^"]*"[^>]*><span style="--hero-art-src:url\\(${ART[deck === 'desktop' ? 'heroDesktop' : 'heroPhone'].src.replace(/[.]/g, '\\.')}\\)`,
        ),
      );
    }
    expect(css).toContain(`#${HERO_POSTER_STAGE_ID} {`);
    // Without JavaScript the home route's poster carries it too, by the same two windows.
    const entry = read('src/app/(home)/_components/HomeEntry.tsx');
    expect(entry).toContain(
      '@media ${DESKTOP_TREE_QUERY}{#hero-poster[data-hero-route] .hero-art-desktop>span{background-image:var(--hero-art-src)}}',
    );
    expect(entry).toContain(
      '@media ${PHONE_TREE_QUERY}{#hero-poster[data-hero-route] .hero-art-phone>span{background-image:var(--hero-art-src)}}',
    );
  });

  test("without WebGL the poster leaves on Portfolio's timeline, where the canvas leaves with it", () => {
    const portfolio = read('src/app/portfolio/_components/Portfolio.tsx');
    expect(portfolio).toMatch(
      /if \(canvas\) tl\.to\(canvas, \{ zIndex: -1, opacity: 0, duration: beats\(2\) \}\);\s*else if \(poster\) tl\.fromTo\(poster, \{ opacity: 1 \}, \{ opacity: 0, duration: beats\(2\) \}\);/,
    );
    expect(portfolio).toContain('document.getElementById(HERO_POSTER_STAGE_ID)');
  });

  test('the jellyfish and the avatar stand-ins wait for their sections', () => {
    // SectionImage asks for a later section's picture as the visitor comes near, never with the first screen.
    const connect = read('src/app/connect/StaticConnect.tsx');
    expect(connect).toMatch(/<SectionImage\s+section="connect_page"\s+src=\{still\.src\}/);
    expect(connect).not.toMatch(/<img/);
    const parts = read('src/app/(home)/_components/DesktopParts.tsx');
    expect(parts).toMatch(/<SectionImage\s+section="twin_page"\s+src="\/imgs\/twin\/model\/safari\/M0\.png"/);
    expect(existsSync(new URL('public/imgs/twin/model/safari/M0.png', root))).toBe(true);
    expect(parts).toContain("if (mode !== 'static' && !avatarFailed) return <TwinThreeWrapper />;");
  });
});
