'use client';

import type { ComponentType } from 'react';
import Insights from '@/app/insights/Insights';
import Spectrum from '@/components/spectrum/Spectrum';
import Engagement from '@/components/engagement/Engagement';
import Twin from '@/app/twin/Twin';
import Connect from '@/app/connect/Connect';
import ContactPanel from '@/components/layout/footer/ContactPanel';
import type { DeferredPart } from '@/motion/deckSections';
import type { Deck } from './Home';

/**
 * The experience's lower sections (Insights to Connect, with Connect's phone contact panel): one chunk, loaded through
 * lower-sections.tsx and drawn in place by DeckSection (deck-sections.tsx). One chunk rather than one per section:
 * the laptop deck needs them all in its first commit, and separate chunks repeated the modules they share (with each
 * other and with Home) and added sixteen requests to every first visit (PERF-09's budget).
 */
export const LOWER_SECTIONS: Record<DeferredPart, ComponentType<{ deck: Deck }>> = {
  insights_page: Insights,
  spectrum_page: Spectrum,
  engagement_page: Engagement,
  twin_page: Twin as ComponentType<{ deck: Deck }>,
  connect_page: Connect,
  contact_panel: ContactPanel,
};
