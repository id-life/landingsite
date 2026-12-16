// The Long Talk podcast show lives at /podcast?c=lt until SEO-09 and at /podcast/long-talk after it (the old
// address then answers 308). Tests resolve it per build instead of hard-coding either, so the suite judges the
// baseline (4540), a UAT without SEO-09 and a build with it alike. Redirect checks compare paths only: next start
// writes http://localhost:<port> into Location headers when the site is served on 127.0.0.1.
import { SITE } from './site.mjs';

export const LONG_TALK_OLD = '/podcast?c=lt';
export const LONG_TALK_NEW = '/podcast/long-talk';
/** The Long Talk show page: its title (or first heading) names the show. */
export const isLongTalkPage = (html) => /Long Talk|龙门阵/i.test(`${html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''} ${html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? ''}`);

const memo = new Map();
/** The address of the Long Talk show on this build: /podcast/long-talk when it answers 200 with the show, else /podcast?c=lt. */
export function longTalkPath(request) {
  if (!memo.has(SITE)) {
    memo.set(SITE, (async () => {
      const res = await request.get(`${SITE}${LONG_TALK_NEW}`, { maxRedirects: 0, failOnStatusCode: false });
      return res.status() === 200 && isLongTalkPage(await res.text()) ? LONG_TALK_NEW : LONG_TALK_OLD;
    })());
  }
  return memo.get(SITE);
}

/**
 * Follow /podcast?c=lt the way a visitor does: { status, steps, page } where status is the first answer, steps the
 * path of each hop (host-agnostic) and page { status, longTalk } the page finally reached.
 */
export async function followLongTalk(request) {
  const steps = []; let url = `${SITE}${LONG_TALK_OLD}`; let first = 0; let res;
  for (let hop = 0; hop < 3; hop += 1) {
    res = await request.get(url, { maxRedirects: 0, failOnStatusCode: false });
    if (!first) first = res.status();
    const loc = res.headers().location;
    if (![301, 302, 307, 308].includes(res.status()) || !loc) break;
    const to = new URL(loc, url);
    const site = new URL(SITE);
    const sameSite = to.host === site.host || (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(to.hostname) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(site.hostname) && to.port === site.port);
    steps.push(`${res.status()} ${sameSite ? '' : to.host}${to.pathname}${to.search}`);
    if (!sameSite) break; // a move off the site is reported, never followed
    url = `${SITE}${to.pathname}${to.search}`;
  }
  const html = await res.text();
  return { status: first, steps, page: { status: res.status(), longTalk: isLongTalkPage(html) } };
}
