// The error states' words, as served (the lead's rows of 2026-11-20, under the owner's rule of no text he never showed;
// specs/static/error-copy.spec.mjs holds the source). An unknown address and /about answer 404 with his framework's
// words, "404" and "This page could not be found.", and the site's header (633ddb2); no page of the site serves the
// build's retired error words. The visible text is the HTML's text outside scripts and styles.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { NOT_FOUND_PATH, ROUTES } from '../../lib/site.mjs';

const RETIRED = ['PAGE NOT FOUND', 'Something went wrong', 'Try again 重试', '页面加载出错', '加载失败', '节目列表暂时无法加载'];
const WAITING = { type: 'waited', description: 'merge/w1-b4 633ddb2, 183715f and a7cbd18 (in the source from b007da4), until a build holds them' };
const WHY = finding('the lead, 2026-11-20: the 404 page draws only "404" and "This page could not be found." under the site\'s header; the retired words are served nowhere');
/** The text a visitor could read: the body without scripts, styles and tags, white space collapsed (the <title> holds
 *  his sentence on every build, so the head is left out). */
const textOf = (html) => (html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
/** A retired word anywhere in the HTML or its payload, in any case: "Page not found" is drawn as PAGE NOT FOUND by CSS. */
const serves = (html, s) => html.toLowerCase().includes(s.toLowerCase());

test('[CON] an unknown address and /about answer 404 with only his words: "404" and "This page could not be found."', { tag: ['@guard'], annotation: [WAITING, ...WHY, ...plan('CON-01')] }, async ({ request }) => {
  const rows = []; const seen = [];
  for (const path of [NOT_FOUND_PATH, '/about']) {
    const { status, html } = await getPage(request, path);
    const text = textOf(html);
    if (status !== 404) rows.push(`${path}: status ${status}`);
    for (const s of ['404', 'This page could not be found.']) if (!text.includes(s)) rows.push(`${path}: no "${s}"`);
    for (const s of RETIRED) if (serves(html, s)) rows.push(`${path}: serves "${s}"`);
    seen.push(`${path}: ${status}, "${text.slice(0, 80)}"`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), '404, his two strings, none of the retired error words')).toEqual([]);
});

test('[CON] no page of the site serves the retired error words (in its HTML or its payload)', { tag: ['@guard'], annotation: [WAITING, ...WHY, ...plan('CON-01')] }, async ({ request }) => {
  const rows = [];
  for (const r of ROUTES) {
    const { html } = await getPage(request, r.path);
    for (const s of RETIRED) if (serves(html, s)) rows.push(`${r.path}: "${s}"`);
  }
  expect(rows, measured(rows.join('; ') || `${ROUTES.length} routes, none serves a retired error word`, 'none of the retired error words served on any route')).toEqual([]);
});
