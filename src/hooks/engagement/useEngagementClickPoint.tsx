import {
  activeBookDotAtom,
  activeMeetingDotAtom,
  activeSponsorDotAtom,
  toggleDotIndex,
  tourOpenedDotAtom,
} from '@/atoms/engagement';
import { jotaiStore } from '@/atoms/store';
import { useAtom } from 'jotai';
import { useCallback } from 'react';
import { slugId, track } from '@/lib/analytics/track';
import { MAP_BOOK_DOTS, MAP_SPONSOR_DOTS, WORLD_MAP_DOTS } from '@/constants/engagement';
import { hoverByVisitor } from '@/motion/visitorHover';

export type EngagementClickPointType = 'meeting' | 'book' | 'sponsor';

/**
 * Hook to manage engagement click points (meeting, book, sponsor) on the world map.
 * It handles click and hover events, tracks user interactions, and manages active states.
 * @param {boolean} needTrack - Whether to track events with Google Analytics.
 */
export function useEngagementClickPoint(needTrack = true) {
  const [activeMeetingDot, setActiveMeetingDot] = useAtom(activeMeetingDotAtom);
  const [activeBookDot, setActiveBookDot] = useAtom(activeBookDotAtom);
  const [activeSponsorDot, setActiveSponsorDot] = useAtom(activeSponsorDotAtom);

  // DATA-11: a click or tap that opens a dot is one item_inspect per dot per page; hovers are not reported
  // (they were a stream of presence_view events from every mouse pass over the map).
  const trackEngagementEvent = useCallback(
    (type: EngagementClickPointType, activeDot: number, action: 'click' | 'hover') => {
      if (!needTrack || action !== 'click') return;
      let title: string | undefined;
      switch (type) {
        case 'meeting': {
          const dot = WORLD_MAP_DOTS[activeDot];
          title = `${dot.label ? `${dot.label}, ` : ''}${dot.country}`;
          break;
        }
        case 'book':
          title = MAP_BOOK_DOTS[activeDot].title;
          break;
        case 'sponsor':
          title = MAP_SPONSOR_DOTS[activeDot].title;
          break;
        default:
          return;
      }
      const itemId = `${type}:${slugId(title)}`;
      track('item_inspect', { item_id: itemId, section_id: 'engagement_page' }, { once: `inspect:${itemId}` });
    },
    [needTrack],
  );

  const handleClickPoint = useCallback(
    (type: EngagementClickPointType, index: number, openState?: boolean) => {
      // The open card as it is now (the store), not as this render saw it: the tour may have opened or closed one since.
      const store = jotaiStore;
      const now = {
        meeting: store.get(activeMeetingDotAtom),
        book: store.get(activeBookDotAtom),
        sponsor: store.get(activeSponsorDotAtom),
      };
      // A tap on the point of the card the tour opened keeps it open (the tour is stopped by the same touch).
      const tour = store.get(tourOpenedDotAtom);
      const keep = openState === undefined && tour?.type === type && tour.index === index;
      if (tour) store.set(tourOpenedDotAtom, null);
      const want = keep ? true : openState;
      if (type === 'meeting') {
        const newState = want === undefined ? toggleDotIndex(index, now.meeting) : want ? index : null;
        setActiveMeetingDot(newState);
        setActiveBookDot(null);
        setActiveSponsorDot(null);
        newState !== null && trackEngagementEvent(type, newState, 'click');
      } else if (type === 'book') {
        const newState = want === undefined ? toggleDotIndex(index, now.book) : want ? index : null;
        setActiveBookDot(newState);
        setActiveMeetingDot(null);
        setActiveSponsorDot(null);
        newState !== null && trackEngagementEvent(type, newState, 'click');
      } else if (type === 'sponsor') {
        const newState = want === undefined ? toggleDotIndex(index, now.sponsor) : want ? index : null;
        setActiveSponsorDot(newState);
        setActiveMeetingDot(null);
        setActiveBookDot(null);
        newState !== null && trackEngagementEvent(type, newState, 'click');
      }
    },
    [setActiveMeetingDot, setActiveBookDot, setActiveSponsorDot, trackEngagementEvent],
  );

  // Every hover is answered. (Entering and leaving were each let through once per 400 ms per point: a hover held back
  // while the view moved (visitorHover) used that one up without opening anything, so leaving the point and coming
  // straight back found no card. Opening and closing set a value that is already there when repeated.)
  const handleMouseEnter = useCallback(
    (e: React.MouseEvent, index: number, type: EngagementClickPointType) => {
      e.stopPropagation();
      // Only a hover the visitor made opens a card, not the map sliding in under a resting pointer (visitorHover).
      hoverByVisitor(e.currentTarget as Element, () => {
        if (type === 'meeting') {
          setActiveMeetingDot(index);
          setActiveBookDot(null);
          setActiveSponsorDot(null);
          trackEngagementEvent(type, index, 'hover');
        } else if (type === 'book') {
          setActiveBookDot(index);
          setActiveMeetingDot(null);
          setActiveSponsorDot(null);
          trackEngagementEvent(type, index, 'hover');
        } else if (type === 'sponsor') {
          setActiveSponsorDot(index);
          setActiveMeetingDot(null);
          setActiveBookDot(null);
          trackEngagementEvent(type, index, 'hover');
        }
      });
    },
    [setActiveMeetingDot, setActiveBookDot, setActiveSponsorDot, trackEngagementEvent],
  );

  const handleMouseLeave = useCallback(
    (e: React.MouseEvent, index: number, type: EngagementClickPointType) => {
      e.stopPropagation();
      // 检查鼠标是否移动到内容区域
      const relatedTarget = e.relatedTarget as Element;

      // 检查相关目标是否是内容区域的一部分
      if (relatedTarget && typeof relatedTarget.closest === 'function') {
        if (type === 'meeting' && relatedTarget?.closest('.world-map-dot-meeting-content')) {
          return; // 如果移动到了meeting内容区域，不关闭
        }
        if (type === 'book' && relatedTarget?.closest('.world-map-dot-book-content')) {
          return; // 如果移动到了book内容区域，不关闭
        }
        if (type === 'sponsor' && relatedTarget?.closest('.world-map-dot-sponsor-content')) {
          return; // 如果移动到了sponsor内容区域，不关闭
        }
      }

      // 当鼠标离开且不是进入内容区域时才关闭内容
      if (type === 'meeting' && activeMeetingDot === index) {
        setActiveMeetingDot(null);
      } else if (type === 'book' && activeBookDot === index) {
        setActiveBookDot(null);
      } else if (type === 'sponsor' && activeSponsorDot === index) {
        setActiveSponsorDot(null);
      }
    },
    [activeMeetingDot, activeBookDot, activeSponsorDot, setActiveMeetingDot, setActiveBookDot, setActiveSponsorDot],
  );

  return {
    handleClickPoint,
    handleMouseEnter,
    handleMouseLeave,
    activeMeetingDot,
    activeBookDot,
    activeSponsorDot,
  };
}
