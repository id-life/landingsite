// Connect without WebGL (ENG-02): its stand-in plays the section's own motion, not a copy of it, and only a browser
// without WebGL ever loads it.
import { readFileSync } from 'node:fs';
import { createStore, Provider } from 'jotai';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import Connect from '@/app/connect/Connect';
import { useDeviceProfile } from '@/hooks/useDeviceProfile';
import { useExperienceMode } from '@/hooks/useExperienceMode';

vi.mock('@/hooks/useDeviceProfile', () => ({ useDeviceProfile: vi.fn() }));
vi.mock('@/hooks/useExperienceMode', () => ({ useExperienceMode: vi.fn() }));

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const connect = read('src/app/connect/Connect.tsx');
const stand = read('src/app/connect/StaticConnect.tsx');
const scene = read('src/hooks/connectGL/useConnectCrossAnimations.ts');
const sceneGL = read('src/components/gl/ConnectGL.tsx');
const dom = read('src/hooks/connectGL/connectDom.ts');

describe('Connect without a WebGL canvas', () => {
  test('the section is the same frame in every mode; the stand-in comes on demand', () => {
    const render = (tree, mode) => {
      useDeviceProfile.mockReturnValue({ tree });
      useExperienceMode.mockReturnValue(mode);
      return renderToStaticMarkup(createElement(Provider, { store: createStore() }, createElement(Connect)));
    };
    for (const tree of ['desktop', 'phone']) {
      const full = render(tree, 'full');
      expect(render(tree, 'static')).toBe(full);
      expect(render(tree, 'poster')).toBe(full);
      // No rule that shows the copy at once: it enters by the section's timeline.
      expect(full).not.toContain('<style');
    }
    // Connect.tsx is in every visitor's lower-sections chunk: the stand-in and Connect's motion are not.
    const flat = connect.replace(/\s+/g, ' ');
    expect(
      flat.match(
        /dynamic\( \(\) => retryImport\(\(\) => import\(\/\* webpackChunkName: "static-connect" \*\/ '\.\/StaticConnect'\)\)/g,
      ),
    ).toHaveLength(2);
    expect(connect).not.toMatch(/from '\.\/StaticConnect'|connectDom|phoneConnectTurn|from 'gsap/);
    expect(flat).toContain('{noWebGL && ( <ErrorBoundary fallback={<PlainConnect');
    expect(flat).toContain('{phone ? <StaticPhoneConnect /> : <StaticDesktopConnect />}');
  });

  test('the laptop stand-in builds the timeline the section controller and the glide read', () => {
    // The same id and the same span of the scroll as ConnectGL's, so the section rests and glides as with the scene.
    for (const source of [stand, sceneGL]) {
      expect(source).toMatch(/id: 'connect-page1-scroll-trigger'/);
      expect(source).toMatch(/trigger: [`']#connect-page1[`'],\s*start: 'top bottom',\s*end: 'bottom bottom',\s*scrub: true/);
    }
    expect(read('src/utils/section-step.ts')).toContain("connect_page: 'connect-page1-scroll-trigger'");
    // The page's part of the motion is one piece of code, used by both.
    for (const piece of ['addCopyFade(tl', 'addCopyEntrance(tl)', 'restAndHold(tl)']) {
      expect(stand).toContain(piece);
      expect(scene).toContain(piece);
    }
    for (const call of ['playFooterEnterAnim()', 'playFooterLeaveAnim()', 'playEnToCnAnim()']) expect(stand).toContain(call);
    // Each timeline places its long stretch (the camera's flight, or the photograph's way) after two leads, so the
    // copy's entrance and the rest label fall on the same beats.
    expect(scene).toMatch(
      /duration: CONNECT_LEAD \}\);\s*tl\.to\(camera\.rotation, [^;]*CONNECT_LEAD \}, '<'\);\s*addCopyFade\(tl, '<'\);\s*tl\.to\('#vision-canvas', [^;]*duration: CONNECT_LEAD \}\);/,
    );
    expect(scene).toMatch(
      /duration: CONNECT_FLIGHT,\s*\}\);\s*tl\.to\(camera\.rotation, [^;]*duration: CONNECT_FLIGHT \}, '<'\);\s*addCopyEntrance\(tl\);\s*restAndHold\(tl\);/,
    );
    expect(stand).toMatch(
      /addCopyFade\(tl, 0\);[\s\S]*?duration: CONNECT_LEAD \}, CONNECT_LEAD\);[\s\S]*?duration: CONNECT_FLIGHT, ease: EASE\.linear \}\);\s*addCopyEntrance\(tl\);\s*restAndHold\(tl\);/,
    );
  });

  test('the motion shared with the stand-in brings no 3D code and no plugin', () => {
    expect(dom).not.toMatch(/from 'three'|@react-three|gsap\/|registerPlugin/);
    // The stand-in's own imports: the phone turn's SplitText is the only plugin, registered by its one module.
    expect(stand).not.toMatch(/from 'three'|@react-three|MotionPath|registerPlugin/);
    expect(read('src/hooks/connectGL/phoneConnectTurn.ts')).toContain('gsap.registerPlugin(SplitText)');
    expect(sceneGL).not.toContain('registerPlugin(SplitText)');
  });

  test("the phone stand-in keeps the scene's times", () => {
    expect(sceneGL).toMatch(
      /tl\.to\('#mobile-connect-content', \{ opacity: 1, duration: PHONE\.connectContent\.duration \}, 0\.2\);/,
    );
    expect(stand).toMatch(
      /tl\.to\('#mobile-connect-content', \{ opacity: 1, duration: PHONE\.connectContent\.duration \}, 0\.2\);/,
    );
    // The photograph arrives when and as the jellyfish does.
    expect(stand).toMatch(/duration: PHONE\.connectModel\.duration, ease: PHONE\.connectModel\.ease \},\s*0\.5,/);
    for (const source of [stand, sceneGL]) expect(source).toMatch(/turn\.playAfter\(1, /);
  });
});
