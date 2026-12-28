'use client';

import {
  activeBookDotAtom,
  activeBookDotClickOpenAtom,
  activeMeetingDotAtom,
  activeMeetingDotClickOpenAtom,
  activeSponsorDotAtom,
  activeSponsorDotClickOpenAtom,
  tourOpenedDotAtom,
} from '@/atoms/engagement';
import { jotaiStore } from '@/atoms/store';
import { eventBus } from '@/components/event-bus/eventBus';
import { MessageType } from '@/components/event-bus/messageType';
import { cardMeasuresVersion, onMeasureRequest } from '@/hooks/anim/cardFit';
import { onPhonePresenceEntered, phonePresenceEntered } from '@/hooks/anim/useMobileEngagementAnim';
import { noteInnerPage, registerInnerPage, type InnerValue } from '@/motion/innerPages';
import { useEffect, useRef } from 'react';
import { type EngagementClickPointType, useEngagementClickPoint } from './useEngagementClickPoint';

const SECTION = 'engagement_page';
const TYPES: EngagementClickPointType[] = ['meeting', 'book', 'sponsor'];
const ACTIVE = { meeting: activeMeetingDotAtom, book: activeBookDotAtom, sponsor: activeSponsorDotAtom } as const;
const CLICK_OPEN = {
  meeting: activeMeetingDotClickOpenAtom,
  book: activeBookDotClickOpenAtom,
  sponsor: activeSponsorDotClickOpenAtom,
} as const;

/**
 * The map card the visitor opened is Presence's inner page (NAV-02): kept in the history entry and opened again, with
 * the strip panned to it on the phone, when Back, Forward or a reload brings the entry back. Cards that open by
 * themselves are not kept: a pointer passing over a point on the laptop (it closes when the pointer leaves) and the
 * phone's tour (it moves on every 2.5 s). An address with a card of its own (/presence#key) opens that card instead.
 *
 * `placed`: the map has its size, so its points stand where they belong. On a reload the section's entrance ran before
 * the map had been measured: every point was still at 0, the strip was panned there (the Americas) and the card opened
 * off the screen. The phone waits for it, and for the cards' widths, measured once the points have come in: the one pan
 * then ends where the card is as whole as it was.
 */
export function useKeptMapCard(phone: boolean, placed: boolean) {
  const { handleClickPoint } = useEngagementClickPoint(false);
  const placedNow = useRef(false);
  const onPlaced = useRef<(() => void) | null>(null);
  // Runs in the commit that draws the points at their places.
  useEffect(() => {
    placedNow.current = placed;
    if (placed) onPlaced.current?.();
  }, [placed]);

  useEffect(() => {
    const read = (): InnerValue | undefined => {
      const tour = jotaiStore.get(tourOpenedDotAtom);
      for (const type of TYPES) {
        const index = jotaiStore.get(ACTIVE[type]);
        if (index === null) continue;
        const visitorOpened = phone ? !(tour && tour.type === type && tour.index === index) : jotaiStore.get(CLICK_OPEN[type]);
        return visitorOpened ? { type, index } : undefined;
      }
      return undefined;
    };
    const apply = (value: InnerValue) => {
      if (window.location.hash) return true;
      if (!value || typeof value !== 'object' || Array.isArray(value)) return true;
      const { type, index } = value as { type?: unknown; index?: unknown };
      if (!TYPES.includes(type as EngagementClickPointType) || typeof index !== 'number') return true;
      const kind = type as EngagementClickPointType;
      // The map's points drawn (the phone's strip is .world-map-container; the laptop's map has none).
      if (!document.querySelector('.world-map-dot')) return false;
      if (phone && !(phonePresenceEntered() && placedNow.current && cardMeasuresVersion() > 0)) return false;
      handleClickPoint(kind, index, true);
      if (phone) eventBus.next({ type: MessageType.MOBILE_SCROLL_TO_ACTIVE_POINT, payload: { type: kind, index } });
      else jotaiStore.set(CLICK_OPEN[kind], true);
      return true;
    };
    // Tried again when the phone's entrance has run (it closes every card first), when its points are in their places and
    // when its cards are measured; the laptop's map is ready at once.
    const unregister = registerInnerPage(SECTION, 'card', read, apply, 0, (onChange) => {
      onPlaced.current = onChange;
      const offs = [onPhonePresenceEntered(onChange), onMeasureRequest(onChange)];
      return () => {
        onPlaced.current = null;
        offs.forEach((off) => off());
      };
    });
    const note = () => noteInnerPage(SECTION);
    const unsubscribe = [...Object.values(ACTIVE), ...Object.values(CLICK_OPEN), tourOpenedDotAtom].map((atom) =>
      jotaiStore.sub(atom, note),
    );
    return () => {
      unregister();
      unsubscribe.forEach((off) => off());
    };
  }, [phone, handleClickPoint]);
}
