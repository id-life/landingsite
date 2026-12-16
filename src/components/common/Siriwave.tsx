import React, { useEffect, useRef } from 'react';
import type * as SiriWave from 'siriwave';
import { onMotionPause } from '@/motion/runtime';
import { isReducedMotion, onReducedMotionChange } from '@/motion/preference';

declare type CurveStyle = 'ios' | 'ios9';

export declare type IReactSiriwaveProps = {
  theme?: CurveStyle;
  ratio?: number;
  speed?: number;
  amplitude?: number;
  frequency?: number;
  color?: string;
  cover?: boolean;
  width?: number;
  height?: number;
  autostart?: boolean;
  pixelDepth?: number;
  lerpSpeed?: number;
  curveDefinition?: SiriWave.ICurveDefinition[];
  onInit?: (siriwave: SiriWave.default) => void;
};

// The frames a still wave draws before it holds (see below): from the fifth on, a frame at rest changes no pixel.
const STILL_FRAMES = 5;

const ReactSiriwave = (props: IReactSiriwaveProps) => {
  const wrapperRef = useRef<HTMLDivElement>(null);

  // The library loads with the first wave, not with the page (PERF-10: about 3 kB gzip of the episode page's first
  // load). A wave whose component is gone, or re-rendered, before the import resolves is never created.
  useEffect(() => {
    let siriwave: SiriWave.default | null = null;
    let disposed = false;
    // Starts the wave again as it was (still or running), for MOT-03's resume below.
    let resume: (() => void) | null = null;
    void import('siriwave').then(({ default: Wave }) => {
      if (disposed || !wrapperRef.current) return;
      siriwave = new Wave({
        container: wrapperRef.current!,
        style: props.theme ?? 'ios',
        width: props.width ?? 640,
        height: props.height ?? 200,
        speed: props.speed ?? 0.2,
        amplitude: props.amplitude ?? 1,
        frequency: props.frequency ?? 6,
        color: props.color ?? '#fff',
        cover: props.cover ?? false,
        // Started below, so that a still wave draws its first frame too.
        autostart: false,
        pixelDepth: props.pixelDepth ?? 0.02,
        lerpSpeed: props.lerpSpeed ?? 0.01,
        curveDefinition: props.curveDefinition,
        ratio: 2,
      });
      // Reduced motion (MOT-02): the visualiser holds still; start() does nothing until motion is back.
      // A disposed wave ignores start(): a caller can still hold this instance after a prop change replaced it (the
      // new one is created a moment later, when the import resolves), and the library's start() throws on a disposed
      // instance. That exception, raised in an effect when the music player's play button was pressed, took the
      // whole page to the error screen.
      const wave = siriwave;
      const start = wave.start.bind(wave);
      // A still wave (autostart false: the music player while nothing plays) draws only until its picture has settled,
      // then holds it. Each frame clears only part of the one before, so at rest the ios9 style's support line reaches
      // its resting brightness on the fifth frame; that is what the wave used to show once its draw loop, left running
      // for at least half a second (about 130 ms of frames at start-up on a throttled phone, and again on every
      // re-creation), was stopped. A call to start() (play) lets it run.
      let stillFrames = (props.autostart ?? true) ? 0 : STILL_FRAMES;
      const library = wave as unknown as { draw: () => void };
      const draw = library.draw.bind(wave);
      library.draw = () => {
        draw();
        // After the cycle that drew it has asked for its next frame, which stop() then cancels.
        if (stillFrames > 0 && --stillFrames === 0) queueMicrotask(() => wave.stop());
      };
      resume = () => {
        if (!disposed && !isReducedMotion()) start();
      };
      start();
      if (isReducedMotion()) wave.stop();
      wave.start = () => {
        stillFrames = 0;
        resume?.();
      };
      if (typeof props.onInit === 'function') props.onInit(siriwave);
    });
    const offReduced = onReducedMotionChange((reduced) => {
      if (reduced && siriwave?.run) siriwave.stop();
    });

    // MOT-03: the visualiser stops with the rest of the experience (60 s idle, hidden tab) and resumes as it was.
    let wasRunning = false;
    const offPause = onMotionPause((paused) => {
      if (!siriwave) return;
      if (paused) {
        wasRunning = siriwave.run;
        if (wasRunning) siriwave.stop();
      } else if (wasRunning) resume?.();
    });

    return () => {
      disposed = true;
      offPause();
      offReduced();
      siriwave?.dispose();
    };
  }, [
    props,
    props.amplitude,
    props.autostart,
    props.color,
    props.cover,
    props.curveDefinition,
    props.frequency,
    props.height,
    props.lerpSpeed,
    props.pixelDepth,
    props.speed,
    props.theme,
    props.width,
  ]);
  return <div ref={wrapperRef}></div>;
};

export default React.memo(ReactSiriwave);
