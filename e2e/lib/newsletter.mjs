// Newsletter mocks for every subscribe path a build may use, so form tests judge the UI whatever the transport:
//   - Mailchimp's JSONP GET from the browser (builds before ENG-09);
//   - a same-origin POST to /api/subscribe answering {ok, code, message} (ENG-09; the client aborts at 6 s).
// Nothing reaches Mailchimp either way: the safety fixture aborts list-manage.com and every unmocked write.
import { SITE } from './site.mjs';

const ANSWERS = {
  success: { jsonp: { result: 'success', msg: 'mock' }, post: [200, { ok: true, code: 'subscribed', message: 'Thanks: please check your inbox to confirm.' }] },
  error: { jsonp: { result: 'error', msg: '0 - Please enter a valid email address.' }, post: [400, { ok: false, code: 'invalid_email', message: 'Please enter a valid email address.' }] },
};

/**
 * Route both paths. variant: 'success', 'error' or 'timeout' (JSONP: never calls back; POST: no answer for 9 s,
 * after the client has given up). Returns { jsonp: [URL], post: [{ url, body }] }, recorded as each request arrives.
 */
export async function mockNewsletter(page, variant) {
  const hits = { jsonp: [], post: [] };
  await page.route(/list-manage\.com\/subscribe\/post-json/, (route) => {
    const u = new URL(route.request().url());
    hits.jsonp.push(u);
    const cb = u.searchParams.get('c') || 'cb';
    const body = variant === 'timeout' ? '/* no callback: the request hangs from the page\'s point of view */' : `${cb}(${JSON.stringify(ANSWERS[variant].jsonp)})`;
    return route.fulfill({ status: 200, contentType: 'application/javascript', body });
  });
  await page.route((url) => url.origin === new URL(SITE).origin && /\/api\/subscribe\/?$/.test(url.pathname), async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    hits.post.push({ url: new URL(route.request().url()), body: route.request().postData() ?? '' });
    if (variant === 'timeout') { await new Promise((r) => { setTimeout(r, 9000); }); return route.fulfill({ status: 504, body: '' }).catch(() => {}); }
    const [status, json] = ANSWERS[variant].post;
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  });
  return hits;
}

export const newsletterHits = (hits) => hits.jsonp.length + hits.post.length;
