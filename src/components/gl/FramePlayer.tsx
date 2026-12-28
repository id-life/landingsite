'use client';

import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useErrorBoundary } from 'react-error-boundary';
import { isReducedMotion, onReducedMotionChange } from '@/motion/preference';
import { isMotionPaused, onMotionPause, restsThisFrame } from '@/motion/runtime';

/**
 * A 3D model's own motion as pictures (scripts/build-static-art.mjs photographs the real scene frame by frame):
 * - 'swing': the hero dragon's idle swing. The frames run from one end of the swing to the other at even steps of the
 *   angle, and the angle is the sine of the time in seconds, as in the scene (DragonModel.tsx): 2 pi seconds a round;
 * - 'loop': one round of an animation (the jellyfish's swim), `seconds` long, at even steps of time.
 */
export type FrameSet = {
  width: number;
  height: number;
  files: string[];
  /** Poses stacked top to bottom in each image. Width and height describe one pose. */
  framesPerFile?: number;
  motion: 'swing' | 'loop';
  seconds?: number;
};

/** Where in the set the motion is `seconds` after it started: a frame's index, with the share of the next one. */
export function framePosition(set: Pick<FrameSet, 'motion' | 'seconds'>, count: number, seconds: number) {
  // The swing starts at its middle (the rest pose, which is also the still drawn before the frames arrive).
  if (set.motion === 'swing') return ((1 - Math.sin(seconds)) / 2) * (count - 1);
  const round = set.seconds ?? 1;
  return ((((seconds % round) + round) % round) / round) * count;
}

type Drawable = ImageBitmap | HTMLImageElement;

/**
 * Plays a frame set on a 2D canvas: the stand-in of a 3D model moves as the model does, without WebGL (ENG-02). The
 * same kind of drawing as the particle logos, which have always run on a 2D canvas. Between two frames the picture is
 * their mix, so a few frames give an even motion.
 *
 * It follows the rules of every loop here (MOT-02, MOT-03): it draws only while `playing` (its section is on screen),
 * stops while the experience is paused (a hidden tab, a minute without input) and with the reduced-motion preference,
 * takes the phone deck's calm pace, and moves by time, never by frames drawn. Nothing is asked for until it mounts:
 * mount it once the still is on screen, at a moment that takes nothing from the page's own loading.
 */
export default function FramePlayer({
  frames,
  playing,
  onReadyChange,
  className,
  style,
}: {
  frames: FrameSet;
  playing: boolean;
  /** Hide the still only while this canvas has a frame to replace it. */
  onReadyChange: (ready: boolean) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { showBoundary } = useErrorBoundary();
  const [pictures, setPictures] = useState<Drawable[] | null>(null);
  // Seconds the motion has played. It stands while the loop does, so the motion goes on from where it stopped.
  const played = useRef(0);
  // A preference change or a local error removes the player. Restore the still before the next paint.
  useLayoutEffect(() => () => onReadyChange(false), [onReadyChange]);

  useEffect(() => {
    let live = true;
    const made: ImageBitmap[] = [];
    const release = () => {
      live = false;
      for (const bitmap of made) bitmap.close();
      made.length = 0;
    };
    const load = async (src: string): Promise<Drawable> => {
      const image = new Image();
      image.decoding = 'async';
      // Behind everything the page itself is loading.
      image.fetchPriority = 'low';
      image.src = src;
      await image.decode();
      if (!live || typeof createImageBitmap !== 'function') return image;
      // Decoded once and kept: a frame decoded again as it is drawn would stall the motion.
      const bitmap = await createImageBitmap(image);
      // A sibling may have failed (or this player unmounted) while decoding.
      if (live) made.push(bitmap);
      else bitmap.close();
      return bitmap;
    };
    void Promise.all(frames.files.map(load)).then(
      (all) => {
        if (live) setPictures(all);
      },
      // A frame that did not arrive: the still stays.
      release,
    );
    return release;
  }, [frames]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!pictures || !canvas || !context || context.isContextLost?.()) return;
    const { framesPerFile = 1, width, height } = frames;
    const count = pictures.length * framesPerFile;
    const paint = (pose: number) => {
      if (framesPerFile === 1) return context.drawImage(pictures[pose], 0, 0);
      const sheet = pictures[Math.floor(pose / framesPerFile)];
      const y = (pose % framesPerFile) * height;
      context.drawImage(sheet, 0, y, width, height, 0, 0, width, height);
    };
    const draw = () => {
      const position = framePosition(frames, count, played.current);
      const index = Math.floor(position);
      const mix = position - index;
      const next = frames.motion === 'loop' ? (index + 1) % count : Math.min(count - 1, index + 1);
      // The two frames mixed as drawn (colour times alpha): the first at its share, the second added at the rest.
      context.globalCompositeOperation = 'copy';
      context.globalAlpha = 1 - mix;
      paint(Math.min(count - 1, index));
      if (mix > 0.002) {
        context.globalCompositeOperation = 'lighter';
        context.globalAlpha = mix;
        paint(next);
      }
    };
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // A frame left out at the calm pace: the next one drawn makes up its time.
      if (restsThisFrame()) return;
      // A long gap (a stalled page) is not played through at once.
      played.current += Math.min(0.1, (now - last) / 1000);
      last = now;
      try {
        draw();
      } catch (error) {
        // React does not catch errors from requestAnimationFrame. Retire only this player.
        cancelAnimationFrame(frame);
        frame = 0;
        showBoundary(error instanceof Error ? error : new Error('Static animation failed to draw', { cause: error }));
      }
    };
    const sync = () => {
      const run = playing && !isMotionPaused() && !isReducedMotion();
      if (run && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else if (!run && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    draw();
    onReadyChange(true);
    const lost = () => showBoundary(new Error('Static animation lost its 2D context'));
    canvas.addEventListener('contextlost', lost);
    sync();
    const offPause = onMotionPause(sync);
    const offReduced = onReducedMotionChange(sync);
    return () => {
      canvas.removeEventListener('contextlost', lost);
      offPause();
      offReduced();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pictures, playing, frames, onReadyChange, showBoundary]);

  return <canvas ref={canvasRef} aria-hidden width={frames.width} height={frames.height} className={className} style={style} />;
}
