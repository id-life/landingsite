'use client';

import { useEffect } from 'react';
import { startInsightsWithGeo } from '@/hooks/insights/early';

/**
 * Rendered by the /insights layout only: starts the NEWS & TALKS list at hydration, beside the experience's code,
 * instead of after it (src/hooks/insights/early.ts). Renders nothing; at most one request per page load, and none when
 * /insights is reached by a client-side navigation.
 */
export default function InsightsListStart() {
  useEffect(() => {
    startInsightsWithGeo();
  }, []);
  return null;
}
