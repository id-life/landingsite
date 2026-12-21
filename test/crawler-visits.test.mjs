// Crawlers and scripts are counted apart from people: the proxy records AI and search-engine crawlers, and /api/t
// records browsers driven by scripts (automation_visit). Measurement Protocol is a fake here: nothing reaches GA.
import { describe, expect, test, vi } from 'vitest';
import { AI_CRAWLERS, SEARCH_CRAWLERS, findCrawler } from '@/constants/ai-crawlers';
import { config } from '@/proxy';
import { browserFamily, handleBeacon, osFamily } from '@/app/api/t/handler';

describe('crawler recognition', () => {
  test('every listed token is in the proxy matcher, which has to be a literal', () => {
    const ua = config.matcher.find((m) => typeof m === 'object' && m.has?.[0]?.key === 'user-agent').has[0].value;
    for (const { token } of [...AI_CRAWLERS, ...SEARCH_CRAWLERS]) {
      expect(new RegExp(ua).test(`Mozilla/5.0 (compatible; ${token}/2.1)`), token).toBe(true);
    }
    expect(new RegExp(ua).test('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36')).toBe(false);
  });
  test('AI crawler, search crawler and ChatGPT agent', () => {
    const google = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    expect(findCrawler(google, null)).toMatchObject({ event: 'search_crawler_visit', crawler: { token: 'Googlebot' } });
    expect(findCrawler('Mozilla/5.0 (compatible; GPTBot/1.2)', null)).toMatchObject({ event: 'ai_crawler_visit' });
    expect(findCrawler('Mozilla/5.0 Chrome/131 Safari/537.36', '"https://chatgpt.com"')).toMatchObject({
      event: 'ai_crawler_visit',
      crawler: { token: 'ChatGPT-Agent', purpose: 'user' },
    });
    expect(findCrawler('Mozilla/5.0 Chrome/131 Safari/537.36', '"https://evil.example"')).toBeUndefined();
    expect(findCrawler('Mozilla/5.0 Chrome/131 Safari/537.36', null)).toBeUndefined();
  });
});

const post = (body, headers = {}) =>
  new Request('http://local/api/t', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const env = { secret: 's', measurementId: 'G-TEST', deployEnv: 'production' };
const run = async (body, { headers, deployEnv = 'production' } = {}) => {
  const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
  const res = await handleBeacon(post(body, headers), { env: { ...env, deployEnv }, fetchImpl, log: () => {} });
  const sent = fetchImpl.mock.calls.map(([, init]) => JSON.parse(init.body));
  return { status: res.status, sent };
};

describe('POST /api/t', () => {
  const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0.0.0 Safari/537.36';
  test('automation_visit is forwarded under one fixed client id, with browser, OS and country', async () => {
    const r = await run(
      { e: 'automation_visit', sig: 'headless', path: '/insights' },
      { headers: { 'user-agent': ua, 'x-vercel-ip-country': 'us' } },
    );
    expect(r.status).toBe(204);
    expect(r.sent).toEqual([
      {
        client_id: 'automation.headless',
        non_personalized_ads: true,
        events: [
          {
            name: 'automation_visit',
            params: {
              automation_signal: 'headless',
              page_path: '/insights',
              browser: 'HeadlessChrome/131',
              os: 'Linux',
              ip_country: 'US',
            },
          },
        ],
      },
    ]);
  });
  test('automation_visit from a preview or local build is not forwarded', async () => {
    const r = await run({ e: 'automation_visit', sig: 'webdriver', path: '/' }, { deployEnv: 'preview' });
    expect(r).toEqual({ status: 204, sent: [] });
  });
  test('load_abandon is still forwarded with a throw-away client id', async () => {
    const r = await run({ e: 'load_abandon', stage: 'assets', ms: 1234.4, layout: 'mobile', conn: '4g' });
    expect(r.sent[0].events[0]).toEqual({
      name: 'load_abandon',
      params: { stage: 'assets', load_ms: 1234, layout: 'mobile', conn: '4g' },
    });
    expect(r.sent[0].client_id).toMatch(/^\d+\.\d+$/);
  });
  test('load_abandon carries the page left, when the beacon names one', async () => {
    const r = await run({ e: 'load_abandon', stage: 'html', ms: 900, layout: 'desktop', conn: '4g', path: '/portfolio' });
    expect(r.sent[0].events[0].params.page_path).toBe('/portfolio');
    const bad = await run({ e: 'load_abandon', stage: 'html', ms: 900, path: 'https://x' });
    expect(bad.sent[0].events[0].params).not.toHaveProperty('page_path');
  });
  test('load_abandon carries the page load id, so a load that finished after a switch-away is counted once', async () => {
    const lid = '0b9c1c62-6a52-4b0e-9a55-0d2f7b1f0c11';
    const r = await run({ e: 'load_abandon', lid, stage: 'exit', ms: 2100, layout: 'desktop', conn: '4g', path: '/' });
    expect(r.sent[0].events[0].params).toMatchObject({ stage: 'exit', page_load_id: lid });
    const bad = await run({ e: 'load_abandon', lid: 'x"; drop', stage: 'html', ms: 1 });
    expect(bad.sent[0].events[0].params).not.toHaveProperty('page_load_id');
    expect((await run({ e: 'load_abandon', stage: 'ready', ms: 1 })).status).toBe(400);
  });
  test('anything else is a 400 and nothing is sent', async () => {
    for (const body of [
      { e: 'automation_visit', sig: 'bogus', path: '/' },
      { e: 'automation_visit', sig: 'webdriver', path: 'https://x' },
      { e: 'page_view' },
      'not json',
    ]) {
      expect(await run(body)).toEqual({ status: 400, sent: [] });
    }
  });
  test('browser and OS families', () => {
    const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0';
    expect(browserFamily(edge)).toBe('Edg/131');
    expect(osFamily(edge)).toBe('Windows');
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1';
    expect(browserFamily(safari)).toBe('Safari/18');
    expect(osFamily(safari)).toBe('iOS');
  });
});
