// The owner's answers 12a to 12j (2026-11-18, waves/owner-qa.md, his full answers), as the raw HTML and /llms.txt show
// them: every served route, the hidden layers included (meta, JSON-LD, the server-rendered summaries), and /llms.txt.
// His general rule with 12b: "It is correct but if I never put it in the website, then you shouldn't put it in." So the
// facts below hold for hidden text as much as for shown text. Each guard quotes his answer line. Not parity: his site
// states some of these differently in different places (that was the question), so these are red where his site
// disagrees with his answer, and wait for the content worker's commits (roadmap/w1-answers-content).
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { ROUTES, SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'the content worker\'s answers of 2026-11-18 (roadmap/w1-answers-content: 12b, 12c, 12e, 12f, 12h, 12j), not on the preview yet' };
const his = (line) => `the owner, 2026-11-18 (waves/owner-qa.md, his full answers): "${line}"`;
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/\\u0026/g, '&');
/** Every served text: each route's raw HTML (tags kept out, JSON-LD and meta content in) and /llms.txt. */
async function corpus(request) {
  const out = [];
  for (const r of ROUTES) {
    const html = (await getPage(request, r.path)).html ?? '';
    const metas = [...html.matchAll(/<meta[^>]+content="([^"]*)"/g)].map((m) => m[1]);
    const ld = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const text = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
    out.push({ where: r.path, text: decode([text, ...metas, ...ld].join(' \n ')).replace(/\s+/g, ' ') });
  }
  const llms = await request.get(`${SITE}/llms.txt`);
  if (llms.ok()) out.push({ where: '/llms.txt', text: (await llms.text()).replace(/\s+/g, ' ') });
  return out;
}
const near = (text, re, width = 60) => { const m = re.exec(text); return m ? text.slice(Math.max(0, m.index - width), m.index + m[0].length + width) : ''; };

test.describe('the owner\'s facts (12a to 12j)', () => {
  test('[CON] no stage of investment is stated anywhere, shown or hidden (12j)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(his('j. Stage wording: seed or pre-seed? -> we invest in both!! And series A, and series pre-A, and sometimes more. Why ask all these? Don\'t mention it. Delete text that tallks about "which stage we invest"'), 'the content worker\'s table of 2026-11-18 (its 12j-stage-table.md, rows S1 to S4 and H1 to H7)'), ...plan('CON-20')],
  }, async ({ request }) => {
    const STAGE = /pre-?seed|seed (?:to|and|or) series|series[- ]a startups|to series[- ]a|种子轮|前种子轮|投资阶段|种子前/i;
    const hits = (await corpus(request)).filter((c) => STAGE.test(c.text)).map((c) => `${c.where}: "…${near(c.text, STAGE).trim()}…"`);
    expect(hits, measured(hits.slice(0, 6).join('; ') || 'no stage wording in any served text', 'no "pre-seed", "seed to Series A", 种子轮, 前种子轮 or 投资阶段 anywhere')).toEqual([]);
  });

  test('[CON] the founding year is not stated in any hidden layer, and no founder but him is named (12b, 12c)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(his('b. Founding year 2024 (in hidden data): correct, and may it be stated? -> 2023.Dec. It is correct but if I never put it in the website, then you shouldn\'t put it in.'), his('c. Founders: you alone, or "Boyang and RK" as an old hidden article said? -> Boyang alone. The hidden article should be removed or at least RK should be removed')), ...plan('CON-16')],
  }, async ({ request }) => {
    const rows = [];
    for (const c of await corpus(request)) {
      if (/"foundingDate"|founded in 20\d\d|成立于\s*20\d\d|founded:? 20\d\d/i.test(c.text)) rows.push(`${c.where}: a founding year ("…${near(c.text, /"foundingDate"|founded in 20\d\d|成立于\s*20\d\d|founded:? 20\d\d/i).trim()}…")`);
      if (/\bRK\b/.test(c.text)) rows.push(`${c.where}: "RK" ("…${near(c.text, /\bRK\b/).trim()}…")`);
    }
    expect(rows, measured(rows.slice(0, 6).join('; ') || 'no founding year and no "RK" in any served text', 'no founding year in hidden data; no founder but Boyang')).toEqual([]);
  });

  test('[CON] every stated count is his: 21 sponsored institutions, 16 portfolio companies; "Healthy Longevity and Medicine Conference"; R3 Bio a stealth mode biotech (12d, 12e, 12f, 12h)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(his('e. Sponsored institutions: 20 or 21? -> 21'), his('f. Portfolio companies: 15 or 16, and does "15+" stay? -> 16'), his('h. "Health" or "Healthy" Longevity and Medicine Conference? -> healthy'), his('d. R3 Bio: stay "Stealth mode biotech" everywhere, or may its business be described? -> Stealth mode biotech')), ...plan('CON-20')],
  }, async ({ request }) => {
    const rows = [];
    for (const c of await corpus(request)) {
      for (const m of c.text.matchAll(/(\d+)\+?\s*(?:sponsored institutions|institutions sponsored|家受资助机构|所机构)/gi)) if (m[1] !== '21') rows.push(`${c.where}: "${m[0]}" (his: 21)`);
      for (const m of c.text.matchAll(/(\d+)(\+|余)?\s*(?:portfolio companies|investments|项投资|家被投企业)/gi)) if (m[1] !== '16' || m[2]) rows.push(`${c.where}: "${m[0]}" (his: 16)`);
      if (/Health Longevity and Medicine Conference/i.test(c.text)) rows.push(`${c.where}: "Health Longevity and Medicine Conference" (his: Healthy)`);
      for (const m of c.text.matchAll(/R3 Bio/g)) { const around = c.text.slice(m.index, m.index + 120); if (!/stealth mode biotech/i.test(around) && /biotech|develop|therap|platform|company that/i.test(around)) rows.push(`${c.where}: R3 Bio described as "${around.slice(0, 80)}"`); }
    }
    expect([...new Set(rows)], measured([...new Set(rows)].slice(0, 8).join('; ') || 'every count and name as he answered', '21 sponsored institutions, 16 portfolio companies (no "15+"), Healthy Longevity and Medicine Conference, R3 Bio a stealth mode biotech')).toEqual([]);
  });
  test('[CON] Connect\'s criteria, values and the strengths "Industry Expertise" and "Founder Focused" are in no served text, shown or hidden (question 25: hidden until he answers)', {
    tag: ['@guard'], annotation: [WAITING, ...finding('waves/owner-qa.md question 25 (Connect\'s criteria, values and two strengths): open, the default is hidden; the lead, 2026-11-18: drawn nowhere and in no hidden summary'), ...plan('CON-20')],
  }, async ({ request }) => {
    const HIDDEN = ['A Virtuous Cycle', '胆量与发展并进', 'Promising Early-Stage Ventures', '聚焦早期企业投资', 'Industry Expertise', 'Founder Focused'];
    const hits = (await corpus(request)).flatMap((c) => HIDDEN.filter((t) => c.text.includes(t)).map((t) => `${c.where}: "${t}"`));
    expect(hits, measured(hits.slice(0, 8).join('; ') || 'none of them in any served text', 'none of the six in any route\'s HTML (hidden summaries included) or /llms.txt')).toEqual([]);
  });
});
