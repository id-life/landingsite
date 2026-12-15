import { useCallback, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { fetchAudioData } from '@/apis';
import { AudioDataItem } from '@/apis/types';
import { useQuery } from '@tanstack/react-query';
import {
  audioListRequestedAtom,
  currentPlayStatusAtom,
  musicListAtom,
  PlayList,
  podcastIDAtom,
  podcastLTAtom,
} from '@/atoms/audio-player';
import { globalLoadedAtom } from '@/atoms/geo';
import { heroReadyAtom } from '@/atoms/loading';
import { cancelPlayWhenReady, isPlayWhenReadyPending } from '@/hooks/audio/useCurrentAudio';

export function useFetchAudioData() {
  const setMusicList = useSetAtom(musicListAtom);
  const setPodcastID = useSetAtom(podcastIDAtom);
  const setPodcastLT = useSetAtom(podcastLTAtom);

  // The list (every track and episode, about 60 kB, which the API sends uncompressed and has no parameter to shorten)
  // gives the player its first track: its name at rest on the laptop, as the original shows it, and the track that
  // the first click starts. It is requested once the hero is ready, while the loader fills and the intro plays (about
  // 3 s before the player is revealed), or at once on intent. Then only the start of the first track's file is read,
  // so that the first click starts it at once (useCurrentAudio); nothing more is fetched or played until the visitor
  // asks. It used to wait only for the load event, which fires as the deck renders: the list then shared the link with
  // the hero's last files. A loader that fails open, or a page without WebGL, marks the experience loaded instead.
  const enabled = useAtomValue(audioListRequestedAtom);
  const requestList = useSetAtom(audioListRequestedAtom);
  const heroReady = useAtomValue(heroReadyAtom);
  const experienceLoaded = useAtomValue(globalLoadedAtom);
  useEffect(() => {
    if (!enabled && (heroReady || experienceLoaded)) requestList(true);
  }, [enabled, heroReady, experienceLoaded, requestList]);

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['fetch_audio_data'],
    queryFn: () => fetchAudioData(),
    select: (res) => (res.code === 200 ? res.data : []),
    enabled,
  });

  useEffect(() => {
    if (!data) return;
    data.sort((a, b) => a.sequence - b.sequence);
    const musicList: AudioDataItem[] = [];
    const podcastIDList: AudioDataItem[] = [];
    const podcastLTList: AudioDataItem[] = [];

    data.forEach((item) => {
      if (item.category === PlayList.MUSIC) {
        musicList.push(item);
      }
      if (item.category === PlayList.PODCAST_ID) {
        podcastIDList.push(item);
      }
      if (item.category === PlayList.PODCAST_LT) {
        podcastLTList.push(item);
      }
    });

    setPodcastID(podcastIDList);
    setPodcastLT(podcastLTList);
    setMusicList(musicList);
  }, [data, setMusicList, setPodcastID, setPodcastLT]);

  // The list could not be fetched (it is cancelled after 15 s, and retried once): a play pressed while it was on its
  // way can no longer happen, so the control goes back to play rather than showing pause with nothing to play.
  const setPlayStatus = useSetAtom(currentPlayStatusAtom);
  useEffect(() => {
    if (!isError || isFetching || !isPlayWhenReadyPending()) return;
    cancelPlayWhenReady();
    setPlayStatus(false);
  }, [isError, isFetching, setPlayStatus]);

  /** Ask for the list again if the last request failed: a press on the player, or opening its playlist. */
  const retryIfFailed = useCallback(() => {
    if (isError && !isFetching) void refetch();
  }, [isError, isFetching, refetch]);

  return { retryIfFailed };
}
