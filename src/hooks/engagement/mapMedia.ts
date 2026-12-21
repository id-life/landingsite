import {
  MAP_BOOK_DOTS,
  MAP_SPONSOR_DOTS,
  MOBILE_DOT_SHOW_ORDER,
  WORLD_MAP_DOTS,
  type MapBookDotData,
  type MapDotData,
  type MapSponsorDotData,
} from '@/constants/engagement';
import type { PrefetchItem } from '@/lib/prefetch-queue';

/**
 * The Presence map cards' pictures and clips, in the order they are fetched ahead of the visitor (the loading plan of
 * 2026-12-21: a card opens on its first hover as it does on its second, with nothing left to download). First what
 * each card opens with (the first photo of each strip, its covers and logos), then the rest of its photos, then the
 * clips. On the phone deck the cards come in the order its tour opens them; on the mouse deck in the data's order.
 */
export type MapCardType = 'meeting' | 'book' | 'sponsor';
export type MapCard = { type: MapCardType; index: number };
export type MapDeckKind = 'desktop' | 'phone';
/** The address a clip is played from in this browser, or null where clips are not played (the still cover stays). */
export type ClipAddress = ((original: string) => string) | null;

// The photos of a strip fetched in the first stage: the one the card opens with (its photos come in one after another,
// 0.1 s apart). The others follow from two sections before Presence; all of a strip is about 1.5 MB on the map.
export const FIRST_VIEW_PHOTOS = 1;

type CardMedia = { first: string[]; rest: string[]; clips: string[] };

type MapData = { meetings: MapDotData[]; books: MapBookDotData[]; sponsors: MapSponsorDotData[] };
const DATA: MapData = { meetings: WORLD_MAP_DOTS, books: MAP_BOOK_DOTS, sponsors: MAP_SPONSOR_DOTS };

export function cardMedia(card: MapCard, data: MapData = DATA): CardMedia {
  if (card.type === 'meeting') {
    const dot = data.meetings[card.index];
    if (!dot) return { first: [], rest: [], clips: [] };
    const photos = (dot.imgs ?? []).map((img) => img.src);
    const second = (dot.secondImgs ?? []).map((img) => img.src);
    const sponsors = dot.extraSponsor ?? [];
    return {
      first: [...photos.slice(0, FIRST_VIEW_PHOTOS), ...second.slice(0, FIRST_VIEW_PHOTOS), ...sponsors.map((s) => s.coverUrl)],
      rest: [...photos.slice(FIRST_VIEW_PHOTOS), ...second.slice(FIRST_VIEW_PHOTOS)],
      clips: sponsors.map((s) => s.videoUrl),
    };
  }
  if (card.type === 'book') {
    const dot = data.books[card.index];
    return { first: dot?.coverUrl ? [dot.coverUrl] : [], rest: [], clips: dot?.videoUrl ? [dot.videoUrl] : [] };
  }
  const dot = data.sponsors[card.index];
  return { first: (dot?.data ?? []).map((d) => d.coverUrl), rest: [], clips: (dot?.data ?? []).map((d) => d.videoUrl) };
}

/** Every card, in the order the deck shows them. */
export function cardOrder(deck: MapDeckKind, data: MapData = DATA): MapCard[] {
  const all: MapCard[] = [
    ...data.meetings.map((_, index) => ({ type: 'meeting' as const, index })),
    ...data.sponsors.map((_, index) => ({ type: 'sponsor' as const, index })),
    ...data.books.map((_, index) => ({ type: 'book' as const, index })),
  ];
  if (deck === 'desktop') return all;
  const toured = MOBILE_DOT_SHOW_ORDER.map(({ type, index }) => ({ type, index }));
  const key = (c: MapCard) => `${c.type}-${c.index}`;
  const seen = new Set(toured.map(key));
  return [...toured, ...all.filter((c) => !seen.has(key(c)))];
}

const items = (urls: string[], kind: PrefetchItem['kind']): PrefetchItem[] =>
  urls.filter(Boolean).map((url) => ({ url, kind }));

/** One card's files, first view first (for when the visitor is about to open it). */
export function cardPrefetchItems(card: MapCard, clip: ClipAddress, data: MapData = DATA): PrefetchItem[] {
  const media = cardMedia(card, data);
  return [
    ...items(media.first, 'image'),
    ...items(media.rest, 'image'),
    ...(clip ? items(media.clips.map(clip), 'video') : []),
  ];
}

/**
 * The whole map's files in three stages, each in the deck's card order and none repeating an earlier one: `first`,
 * what each card opens with (the first photo of each strip, covers and logos); `rest`, the strips' other photos;
 * `clips`, the clips at the address this browser plays (none with `clip` null).
 */
export function mapPrefetchStages(deck: MapDeckKind, clip: ClipAddress, data: MapData = DATA) {
  const cards = cardOrder(deck, data).map((card) => cardMedia(card, data));
  const seen = new Set<string>();
  const fresh = (list: PrefetchItem[]) => list.filter((item) => !seen.has(item.url) && seen.add(item.url));
  const first = fresh(cards.flatMap((c) => items(c.first, 'image')));
  const rest = fresh(cards.flatMap((c) => items(c.rest, 'image')));
  const clips = clip ? fresh(cards.flatMap((c) => items(c.clips.map(clip), 'video'))) : [];
  return { first, rest, clips };
}
