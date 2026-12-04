// Per-worker memo of raw HTML GETs, so twenty http tests that read the same route fetch it once.
import { SITE } from './site.mjs';

const memo = new Map();
export const BOT_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

/**
 * GET a path (relative to SITE) and return { status, headers, html, movedFrom }. Cached per worker.
 * One permanent (301/308) redirect is followed when it stays on this site and moves the page deeper under the
 * same path (e.g. /podcast?c=lt -> /podcast/long-talk, plan item SEO-09): the route's content now lives there,
 * so route checks judge the new address. Any other redirect is returned as is (tests of redirects themselves
 * call request.get with maxRedirects 0 directly).
 */
export async function getPage(request, path, { ua } = {}) {
  const url = path.startsWith('http') ? path : `${SITE}${path}`;
  const key = `${ua ?? ''}|${url}`;
  if (!memo.has(key)) {
    memo.set(key, (async () => {
      const get = (u) => request.get(u, { headers: ua ? { 'user-agent': ua } : {}, maxRedirects: 0, failOnStatusCode: false, timeout: 45_000 });
      let res = await get(url);
      let movedFrom = null;
      const loc = res.headers().location;
      if ((res.status() === 301 || res.status() === 308) && loc) {
        const from = new URL(url); const to = new URL(loc, url);
        // next start writes absolute redirects for http://localhost:<port> when served on 127.0.0.1: same site.
        const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;
        if (to.port === from.port && LOOPBACK.test(to.hostname) && LOOPBACK.test(from.hostname)) to.hostname = from.hostname;
        if (to.origin === from.origin && to.pathname !== from.pathname && to.pathname.startsWith(`${from.pathname.replace(/\/$/, '')}/`)) {
          movedFrom = { url, status: res.status(), location: to.href };
          res = await get(to.href);
        }
      }
      return { status: res.status(), headers: res.headers(), html: await res.text(), movedFrom };
    })());
  }
  return memo.get(key);
}
