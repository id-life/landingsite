/**
 * Crawlers whose visits are recorded (see `src/proxy.ts`): AI crawlers (`ai_crawler_visit`) and the search engines'
 * crawlers (`search_crawler_visit`), whose indexes AI answers also read (Gemini and AI Overviews read Googlebot's,
 * Copilot Bingbot's, ERNIE Baiduspider's). Neither runs the page's scripts, so neither is ever counted as a visitor.
 *
 * `token` is the product token each vendor documents for its User-Agent, matched case-sensitively.
 * The same tokens are repeated in the proxy's `matcher`, which has to be a literal: keep both in sync
 * (test/crawlers.test.mjs checks it). A User-Agent can be faked: these are the names visitors claim.
 *
 * Not listed, because they send no User-Agent of their own: Google-Extended and Applebot-Extended
 * (robots.txt switches only). ChatGPT agent browses with an ordinary Chrome User-Agent and is recognised by the
 * `Signature-Agent: "https://chatgpt.com"` header OpenAI documents for it instead (`CHATGPT_AGENT`).
 */
export type AiCrawlerPurpose =
  /** Collects pages to train models. */
  | 'training'
  /** Builds the index an AI search answers from. */
  | 'search'
  /** Fetches a page because a person asked the assistant about it. */
  | 'user';

export type AiCrawler = { token: string; vendor: string; purpose: AiCrawlerPurpose };

export const AI_CRAWLERS: AiCrawler[] = [
  { token: 'GPTBot', vendor: 'OpenAI', purpose: 'training' },
  { token: 'OAI-SearchBot', vendor: 'OpenAI', purpose: 'search' },
  { token: 'ChatGPT-User', vendor: 'OpenAI', purpose: 'user' },
  { token: 'ClaudeBot', vendor: 'Anthropic', purpose: 'training' },
  { token: 'Claude-SearchBot', vendor: 'Anthropic', purpose: 'search' },
  { token: 'Claude-User', vendor: 'Anthropic', purpose: 'user' },
  { token: 'PerplexityBot', vendor: 'Perplexity', purpose: 'search' },
  { token: 'Perplexity-User', vendor: 'Perplexity', purpose: 'user' },
  { token: 'meta-externalagent', vendor: 'Meta', purpose: 'training' },
  { token: 'meta-externalfetcher', vendor: 'Meta', purpose: 'user' },
  { token: 'Bytespider', vendor: 'ByteDance', purpose: 'training' },
  { token: 'CCBot', vendor: 'Common Crawl', purpose: 'training' },
  { token: 'Amazonbot', vendor: 'Amazon', purpose: 'search' },
  { token: 'Applebot', vendor: 'Apple', purpose: 'search' },
  { token: 'DuckAssistBot', vendor: 'DuckDuckGo', purpose: 'user' },
  { token: 'MistralAI-User', vendor: 'Mistral', purpose: 'user' },
];

/**
 * ChatGPT agent's remote browser, which signs its requests (RFC 9421) with this Signature-Agent. The signature is
 * not verified here, so like a User-Agent this is the name the request claims. It runs the page's scripts too, so
 * its visit can also show up among GA's visitors.
 */
export const CHATGPT_AGENT: AiCrawler = { token: 'ChatGPT-Agent', vendor: 'OpenAI', purpose: 'user' };
const CHATGPT_SIGNATURE_AGENT = /^"?https:\/\/chatgpt\.com"?$/;

export type SearchCrawler = { token: string; vendor: string };

export const SEARCH_CRAWLERS: SearchCrawler[] = [
  { token: 'Googlebot', vendor: 'Google' },
  { token: 'bingbot', vendor: 'Microsoft' },
  { token: 'Baiduspider', vendor: 'Baidu' },
  { token: 'YandexBot', vendor: 'Yandex' },
  { token: 'DuckDuckBot', vendor: 'DuckDuckGo' },
  { token: 'Sogou web spider', vendor: 'Sogou' },
  { token: '360Spider', vendor: '360' },
  { token: 'PetalBot', vendor: 'Huawei' },
  { token: 'YisouSpider', vendor: 'Alibaba (Shenma)' },
];

export const AI_CRAWLER_EVENT = 'ai_crawler_visit';
export const SEARCH_CRAWLER_EVENT = 'search_crawler_visit';

export const findAiCrawler = (userAgent: string | null) =>
  userAgent ? AI_CRAWLERS.find((crawler) => userAgent.includes(crawler.token)) : undefined;

export const findSearchCrawler = (userAgent: string | null) =>
  userAgent ? SEARCH_CRAWLERS.find((crawler) => userAgent.includes(crawler.token)) : undefined;

export type CrawlerVisit =
  | { event: typeof AI_CRAWLER_EVENT; crawler: AiCrawler }
  | { event: typeof SEARCH_CRAWLER_EVENT; crawler: SearchCrawler };

/** Which crawler a request comes from, if any. An AI crawler wins over a search crawler (Applebot is both). */
export function findCrawler(userAgent: string | null, signatureAgent: string | null): CrawlerVisit | undefined {
  const ai = findAiCrawler(userAgent);
  if (ai) return { event: AI_CRAWLER_EVENT, crawler: ai };
  if (signatureAgent && CHATGPT_SIGNATURE_AGENT.test(signatureAgent.trim())) {
    return { event: AI_CRAWLER_EVENT, crawler: CHATGPT_AGENT };
  }
  const search = findSearchCrawler(userAgent);
  return search ? { event: SEARCH_CRAWLER_EVENT, crawler: search } : undefined;
}
