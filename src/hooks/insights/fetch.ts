import { fetchInsights, fetchInsightsWithGeo } from '@/apis';
import { InsightsCategory, InsightsItem, InsightsWithGeoItem } from '@/apis/types';
import { NAV, NAV_LIST } from '@/components/nav/nav';
import { sectionAssetsWantedNow, useSectionAssets } from '@/hooks/useDeferredAssets';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { INSIGHTS_WITH_GEO_KEY, takeEarlyInsightsWithGeo } from './early';
import { extractYouTubeVideoId, toInsightItems } from './insightItems';

export { extractYouTubeVideoId, type InsightItem } from './insightItems';

export function useFetchInsights() {
  return useQuery({
    queryKey: ['fetch_insights'],
    queryFn: () => fetchInsights(),
    select: (res) => (res.code === 200 ? res.data : undefined),
  });
}

const filterByCategory = (data: InsightsItem[], categories: InsightsCategory[]) =>
  data.filter((item) => categories.includes(item.category)).sort((a, b) => a.sequence - b.sequence);

// Hook to get filtered and formatted insights data
export function useInsightsData() {
  const { data, isLoading, error } = useFetchInsights();

  const categorizedData = useMemo(() => {
    if (!data) return { news: [], talks: [], podcasts: [] };

    const news = filterByCategory(data, ['news', 'coverage']).map((item) => ({
      id: item.id,
      title: item.title,
      date: item.publishDate,
      tag: item.category === 'coverage' ? ('Coverage' as const) : ('News' as const),
      url: item.url,
      sequence: item.sequence,
    }));

    const talks = filterByCategory(data, ['talk', 'essay']).map((item) => ({
      id: item.id,
      title: item.title,
      description: '',
      videoId: item.url ? extractYouTubeVideoId(item.url) || '' : '',
      url: item.url || '#',
      date: item.publishDate,
      essayPic: item.essayPic,
      category: item.category,
      sequence: item.sequence,
    }));
    const podcasts = filterByCategory(data, ['podcast']).map((item, index) => ({
      id: item.id,
    }));

    return { news, talks, podcasts };
  }, [data]);

  return {
    ...categorizedData,
    isLoading,
    error,
    rawData: data,
  };
}

const INSIGHTS_INDEX = NAV_LIST.indexOf(NAV.insights_page);

/**
 * The lists the podcast and longevity weekly rows query in their own components (PodcastSection, LongevitySection),
 * by the start of their query keys (test/section-assets.test.mjs checks the rows still use them).
 */
export const INSIGHTS_ROW_LIST_KEYS = [['podcast_list'], ['longevity_weekly_list']] as const;
const rowListsEnabled = () => sectionAssetsWantedNow(INSIGHTS_INDEX);
const gatedClients = new WeakSet<QueryClient>();

/**
 * When Insights' three lists start (about 80 kB and three requests, then the first covers): once the section's data
 * may load (useSectionAssets): at once on /insights, on the sections around it and on any address further on, and from
 * the first screen once the visitor reaches Portfolio or the intro has revealed the UI. They were requested as the
 * deck rendered, on the hero's link and before the nav. The news list is this module's own query; the rows' two
 * queries take `enabled` from query defaults that are set here, while Insights renders and so before its rows create
 * their queries (it reads the same rule outside React), and are started below when it turns true later.
 */
function useInsightsListsWanted() {
  const client = useQueryClient();
  const wanted = useSectionAssets(INSIGHTS_INDEX);
  if (!gatedClients.has(client)) {
    gatedClients.add(client);
    for (const queryKey of INSIGHTS_ROW_LIST_KEYS) client.setQueryDefaults([...queryKey], { enabled: rowListsEnabled });
  }
  useEffect(() => {
    if (!wanted) return;
    // Only what has not loaded yet (prefetchQuery leaves fresh data alone; the rows' own query functions are used).
    for (const queryKey of INSIGHTS_ROW_LIST_KEYS) {
      for (const query of client.getQueryCache().findAll({ queryKey: [...queryKey] })) {
        void client.prefetchQuery({ queryKey: query.queryKey });
      }
    }
  }, [client, wanted]);
  return wanted;
}

// On /insights the first fetch takes the request started at hydration (early.ts, InsightsListStart).
export function useFetchInsightsWithGeo(enabled = true) {
  return useQuery({
    queryKey: [...INSIGHTS_WITH_GEO_KEY],
    queryFn: () => takeEarlyInsightsWithGeo() ?? fetchInsightsWithGeo(),
    select: (res) => (res.code === 200 ? res.data : undefined),
    enabled,
  });
}

// Hook to get formatted insights data for NewsAndTalksSection. Called by Insights, so it also schedules the rows' lists.
export function useInsightsWithGeoData() {
  const wanted = useInsightsListsWanted();
  const query = useFetchInsightsWithGeo(wanted);
  const { data, error, isError, refetch } = query;
  // A list that has not started yet shows as loading, as it did while it was on its way from the deck's first render.
  const isLoading = query.isLoading || (!wanted && query.isPending);

  const insightItems = useMemo(() => {
    if (!data) return [];

    return toInsightItems(data);
  }, [data]);

  return {
    items: insightItems,
    isLoading,
    error,
    isError,
    refetch,
  };
}
