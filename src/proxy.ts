import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

import { AI_CRAWLER_EVENT, findAiCrawler } from '@/constants/ai-crawlers';
import { DEPLOY_ENV } from '@/constants/env';

function recordCrawler(request: NextRequest, event: NextFetchEvent) {
  if (DEPLOY_ENV !== 'production') return;
  const measurementId = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID;
  const apiSecret = process.env.GA_MP_API_SECRET;
  const crawler = findAiCrawler(request.headers.get('user-agent'));

  if (crawler && measurementId && apiSecret) {
    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${measurementId}&api_secret=${apiSecret}`;
    const body = JSON.stringify({
      // One fixed id per crawler, so each crawler shows up in GA as a single "user".
      client_id: `ai-crawler.${crawler.token}`,
      non_personalized_ads: true,
      events: [
        {
          name: AI_CRAWLER_EVENT,
          params: {
            crawler_name: crawler.token,
            crawler_vendor: crawler.vendor,
            crawler_purpose: crawler.purpose,
            page_path: request.nextUrl.pathname,
          },
        },
      ],
    });
    event.waitUntil(fetch(url, { method: 'POST', body }).catch(() => undefined));
  }
}

/**
 * Permanent redirects that need the query string or a computed path (ENG-07), so a next.config redirect cannot
 * express them. Each keeps any other parameter (utm_*):
 * - /podcast?c=lt: the Long Talk show used to live there. It has its own path now, so /podcast can be a static page
 *   cached at the edge: the old address answers 308 to /podcast/long-talk, without the `c` parameter (a next.config
 *   redirect would carry the query over).
 * - /podcast?c=<anything else>: one URL per page, so 308 to /podcast without the parameter.
 * - /podcast/056: one URL per episode, so 308 to the id without leading zeros (/podcast/56).
 * The matcher limits this to those URLs; no other request runs the proxy (Next 16's name for middleware).
 */
export function proxy(request: NextRequest, event: NextFetchEvent) {
  recordCrawler(request, event);
  const url = request.nextUrl.clone();
  if (url.pathname === '/podcast' && url.searchParams.has('c')) {
    if (url.searchParams.get('c') === 'lt') url.pathname = '/podcast/long-talk';
    url.searchParams.delete('c');
    return NextResponse.redirect(url, 308);
  }
  const zeros = /^\/podcast\/0+(\d+)$/.exec(url.pathname);
  if (zeros) {
    url.pathname = `/podcast/${zeros[1]}`;
    return NextResponse.redirect(url, 308);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    {
      // Pages and text files (llms.txt, robots.txt, sitemap.xml), not build output, API routes or media.
      source:
        '/((?!_next/|api/|.*\\.(?:js|css|map|json|png|jpe?g|gif|webp|avif|svg|ico|glb|gltf|hdr|bin|woff2?|ttf|otf|mp3|mp4|webm|wav)$).*)',
      // Only requests from the crawlers in `AI_CRAWLERS` reach this function; everyone else skips it.
      has: [
        {
          type: 'header',
          key: 'user-agent',
          value:
            '.*(?:GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|meta-externalagent|meta-externalfetcher|Bytespider|CCBot|Amazonbot|Applebot|DuckAssistBot|MistralAI-User).*',
        },
      ],
    },

    { source: '/podcast', has: [{ type: 'query', key: 'c' }] },
    '/podcast/:id(0\\d+)',
  ],
};
