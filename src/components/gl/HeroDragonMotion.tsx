'use client';

import FramePlayer, { type FrameSet } from './FramePlayer';
import FRAMES from './static-art-frames.json';

/**
 * The hero dragon's idle swing where the 3D hero cannot be drawn (HeroPoster.tsx): the frames of the real swing, played
 * in the dragon's place over the poster's wordmark. Its own chunk with the list of its frames: only a browser whose
 * poster is on screen ever asks for it, once the still is drawn and the page is idle.
 */
export default function HeroDragonMotion({
  deck,
  playing,
  onReadyChange,
}: {
  deck: 'desktop' | 'phone';
  playing: boolean;
  onReadyChange: (ready: boolean) => void;
}) {
  const frames = (deck === 'phone' ? FRAMES.heroPhone : FRAMES.heroDesktop) as FrameSet;
  return (
    <FramePlayer frames={frames} playing={playing} onReadyChange={onReadyChange} className="absolute inset-0 block size-full" />
  );
}
