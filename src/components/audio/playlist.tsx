import { createElement } from 'react';
import type DesktopMusicContent from './DesktopAudioContent';
import { retryImport } from '@/utils/retry-import';

/**
 * The music player's playlist (its rows, the waveforms' wavesurfer and the episode rows: about 15 kB gzip), loaded on
 * its own: it shows only once the visitor opens it, and it used to arrive with the player, before the nav. Both
 * players ask for it on intent (pointing at, focusing or pressing the player) and once the intro has revealed the UI
 * and the page is idle, so it is in by the time anyone opens it; a playlist opened before it arrived opens as it lands.
 */
let Playlist: typeof DesktopMusicContent | null = null;
let pending: Promise<typeof DesktopMusicContent> | null = null;

export function loadPlaylist(): Promise<typeof DesktopMusicContent> {
  pending ??= retryImport(() => import('./DesktopAudioContent')).then(
    (module) => (Playlist = module.default),
    (error: unknown) => {
      pending = null;
      throw error;
    },
  );
  return pending;
}

/** True once the playlist's code has arrived. */
export const playlistLoaded = () => Playlist !== null;

/** The playlist, once its code has arrived (the players open it only then). */
export function PlaylistContent(props: { isPlaying: boolean }) {
  return Playlist ? createElement(Playlist, props) : null;
}
