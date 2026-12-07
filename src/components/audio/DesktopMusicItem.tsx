import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import WaveSurfer from 'wavesurfer.js';
import { AudioDataItem } from '@/apis/types';
import { currentPlayStatusAtom, currentTimeAtom, durationAtom } from '@/atoms/audio-player';
import { jotaiStore } from '@/atoms';

import { color } from '@/styles/tokens';

type DesktopMusicItemProps = {
  onClick?: () => void;
  data: AudioDataItem;
  currentMusicId?: number;
  onSeekTo?: (value: number) => void;
  className?: string;
};

const BARS = 'repeating-linear-gradient(to right, currentColor 0 2px, transparent 2px 4px)';

/**
 * The row's progress bar while its waveform is not drawn yet. The waveform needs the whole track downloaded a second
 * time (WaveSurfer decodes it), which on a slow link takes tens of seconds while the track is already playing; until
 * then the row was empty. This draws flat bars with the played part in the accent colour, and seeks on a click.
 */
function LoadingProgress({ onSeekTo }: { onSeekTo?: (value: number) => void }) {
  const time = useAtomValue(currentTimeAtom);
  const duration = useAtomValue(durationAtom);
  const played = duration > 0 ? Math.min(1, time / duration) : 0;
  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-0 bottom-0 h-[20px] cursor-pointer mobile:h-[1.25rem]"
      onClick={(event) => {
        if (!duration) return;
        const box = event.currentTarget.getBoundingClientRect();
        onSeekTo?.(((event.clientX - box.left) / box.width) * duration);
      }}
    >
      <div className="absolute inset-x-0 bottom-0 h-[4px] text-tone-650" style={{ backgroundImage: BARS }} />
      <div
        className="absolute bottom-0 left-0 h-[4px] text-accent"
        style={{ backgroundImage: BARS, width: `${played * 100}%` }}
      />
    </div>
  );
}

function DesktopMusicItem({ onClick, data, currentMusicId, onSeekTo, className }: DesktopMusicItemProps) {
  const playStatus = useAtomValue(currentPlayStatusAtom);
  const isCurrent = useMemo(() => currentMusicId === data.id, [currentMusicId, data.id]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const [waveReady, setWaveReady] = useState(false);

  useEffect(() => {
    if (wavesurferRef.current) return;
    if (!containerRef.current || !isCurrent) return;
    const wavesurfer = WaveSurfer.create({
      container: containerRef.current,
      height: 'auto',
      waveColor: color['tone-650'],
      progressColor: color.accent,
      cursorWidth: 0,
      barWidth: 2,
      barGap: 2,
      barAlign: 'bottom',
      url: data.url,
    });
    wavesurfer.setMuted(true);
    wavesurfer.on('ready', () => setWaveReady(true));
    wavesurfer.on('interaction', (newTime) => {
      onSeekTo?.(newTime);
    });
    wavesurferRef.current = wavesurfer;
  }, [data.url, isCurrent, onSeekTo]);

  // The playlist now unmounts when it closes: release the waveform (its audio buffer and listeners) with it.
  useEffect(
    () => () => {
      wavesurferRef.current?.destroy();
      wavesurferRef.current = null;
    },
    [],
  );

  // The waveform follows the playing time without re-rendering the row: the time is read from the store as it changes.
  useEffect(() => {
    if (!playStatus || !isCurrent) return;
    const follow = () => wavesurferRef.current?.setTime(jotaiStore.get(currentTimeAtom));
    follow();
    return jotaiStore.sub(currentTimeAtom, follow);
  }, [playStatus, isCurrent]);

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-[2px] mobile:gap-[0.125rem]">
        {isCurrent ? <img className="w-[16px] mobile:w-[1rem]" src="/svgs/player/play_status.svg" alt="" /> : null}
        {/* A button (Tab stop, Enter and Space), drawn as the text it was: left-aligned. */}
        <button
          type="button"
          onClick={onClick}
          className={clsx(
            'flex-1 cursor-pointer truncate text-left text-[12px]/[20px] font-semibold hover:text-accent mobile:text-[0.75rem]/[1.25rem]',
            isCurrent && 'text-accent',
          )}
        >
          {data.title} - {data.artist}
        </button>
      </div>
      <div className="relative">
        <div
          ref={containerRef}
          className={clsx(
            'relative mt-[4px] h-[20px] cursor-pointer overflow-hidden mobile:mt-[0.25rem] mobile:h-[1.25rem]',
            !isCurrent && 'hidden',
          )}
        />
        {isCurrent && !waveReady && <LoadingProgress onSeekTo={onSeekTo} />}
      </div>
    </div>
  );
}

export default React.memo(DesktopMusicItem);
