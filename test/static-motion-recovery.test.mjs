// The two optional animation layers have the same contract. Keep the still until the first successful draw and
// return it before paint if the player is removed (a motion preference change or a local boundary's fallback).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import FramePlayer from '@/components/gl/FramePlayer';

const hooks = vi.hoisted(() => ({
  effects: [],
  layouts: [],
  pictures: null,
  setPictures: vi.fn(),
  showBoundary: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...(await original()),
  useRef: (current) => ({ current }),
  useState: () => [hooks.pictures, hooks.setPictures],
  useEffect: (effect) => hooks.effects.push(effect),
  useLayoutEffect: (layout) => hooks.layouts.push(layout),
}));
vi.mock('react-error-boundary', () => ({ useErrorBoundary: () => ({ showBoundary: hooks.showBoundary }) }));
vi.mock('@/motion/preference', () => ({ isReducedMotion: () => false, onReducedMotionChange: () => () => {} }));
vi.mock('@/motion/runtime', () => ({
  isMotionPaused: () => false,
  onMotionPause: () => () => {},
  restsThisFrame: () => false,
}));

const ready = vi.fn();
const drawImage = vi.fn();
let tick;
function mount(motion, pictures, options = {}) {
  hooks.effects = [];
  hooks.layouts = [];
  hooks.pictures = pictures;
  const element = FramePlayer({
    frames: { motion, width: 1, height: 1, files: ['a', 'b'], ...options },
    playing: true,
    onReadyChange: ready,
  });
  const canvas = new EventTarget();
  canvas.getContext = () => ({ drawImage });
  element.props.ref.current = canvas;
  const restore = hooks.layouts[0]();
  const [load, play] = hooks.effects;
  return { canvas, load, play, restore };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('requestAnimationFrame', (callback) => {
    tick = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('optional 2D motion', () => {
  test('a failed animation script or render can only remove the moving layer', () => {
    for (const [file, component] of [
      ['components/gl/HeroPoster', 'HeroDragonMotion'],
      ['app/connect/StaticConnect', 'FramePlayer'],
    ]) {
      const code = readFileSync(new URL(`../src/${file}.tsx`, import.meta.url), 'utf8');
      expect(code).toMatch(
        new RegExp(
          `<ErrorBoundary fallback=\\{null\\} onError=\\{captureException\\}>\\s*<${component}\\s+[^>]+/>\\s*</ErrorBoundary>`,
        ),
      );
    }
  });

  test.each(['swing', 'loop'])('%s restores the still on removal and waits for the next first frame', (motion) => {
    const first = mount(motion, [{}, {}]);
    const stop = first.play();
    expect(drawImage).toHaveBeenCalledBefore(ready);
    expect(ready).toHaveBeenLastCalledWith(true);
    first.restore();
    expect(ready).toHaveBeenLastCalledWith(false);
    stop();
    const pending = mount(motion, null);
    pending.play();
    expect(ready).toHaveBeenCalledTimes(2);
    const next = mount(motion, [{}, {}]);
    const stopNext = next.play();
    expect(ready).toHaveBeenLastCalledWith(true);
    next.restore();
    stopNext();
  });

  test('blends across the bottom of each vertical sheet and wraps from the last pose to the first', () => {
    vi.stubGlobal('performance', { now: () => 0 });
    const a = { id: 'a' };
    const b = { id: 'b' };
    const player = mount('loop', [a, b], { width: 12, height: 7, framesPerFile: 5, seconds: 0.1 });
    const stop = player.play();
    expect(drawImage).toHaveBeenCalledWith(a, 0, 0, 12, 7, 0, 0, 12, 7);
    // Ten poses over 100 ms. At 45 and 95 ms each sheet's last pose blends into the other sheet.
    for (const [ms, from, to] of [
      [45, a, b],
      [95, b, a],
    ]) {
      drawImage.mockClear();
      tick(ms);
      expect(drawImage.mock.calls).toEqual([
        [from, 0, 28, 12, 7, 0, 0, 12, 7],
        [to, 0, 0, 12, 7, 0, 0, 12, 7],
      ]);
    }
    player.restore();
    stop();
  });

  test('a draw error in an animation frame reaches the local boundary and stops the loop', () => {
    const player = mount('swing', [{}, {}]);
    const stop = player.play();
    const failure = new Error('draw failed');
    drawImage.mockImplementationOnce(() => {
      throw failure;
    });
    tick(performance.now() + 16);
    expect(hooks.showBoundary).toHaveBeenCalledWith(failure);
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    player.restore();
    stop();
  });

  test('loss of the 2D context also retires the player', () => {
    const player = mount('loop', [{}, {}]);
    const stop = player.play();
    player.canvas.dispatchEvent(new Event('contextlost'));
    expect(hooks.showBoundary).toHaveBeenCalledOnce();
    player.restore();
    stop();
    player.canvas.dispatchEvent(new Event('contextlost'));
    expect(hooks.showBoundary).toHaveBeenCalledOnce();
  });

  test('a missing frame leaves the still and releases even a bitmap that finishes decoding later', async () => {
    const late = Promise.withResolvers();
    vi.stubGlobal(
      'Image',
      class {
        async decode() {
          if (this.src === 'b') throw new Error('missing frame');
        }
      },
    );
    vi.stubGlobal('createImageBitmap', () => late.promise);
    const player = mount('loop', null);
    const close = vi.fn();
    const release = player.load();
    await new Promise((resolve) => setImmediate(resolve));
    late.resolve({ close });
    await new Promise((resolve) => setImmediate(resolve));
    expect(close).toHaveBeenCalledOnce();
    expect(hooks.setPictures).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    release();
    expect(close).toHaveBeenCalledOnce();
  });
});
