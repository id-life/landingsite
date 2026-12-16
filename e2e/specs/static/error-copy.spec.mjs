// The error states' words, in the source (the lead's rows of 2026-11-20, under the owner's rule "if I never put it in
// the website, then you shouldn't put it in", waves/owner-qa.md 12b). His site's error states draw only what his
// framework draws: the 404 page "404" and "This page could not be found." (the build adds the site's header, 633ddb2);
// a failed route the header and "Reload", the global error the framework's default sentence only (183715f); a failed
// section, section data or podcast list "Reload" only (a7cbd18). The words the build used to show instead must not be
// in any shipped source file, so they can be neither served nor drawn. Read-only on SITE_REPO, no network. The served
// pages are held by specs/http/error-copy.spec.mjs.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { srcFiles } from '../../lib/source.mjs';
import { SITE_REPO } from '../../lib/site.mjs';

/** The build's own error words that his site never showed (the lead, 2026-11-20). */
export const RETIRED_ERROR_COPY = ['PAGE NOT FOUND', 'Something went wrong', 'Try again 重试', '页面加载出错', '加载失败', '节目列表暂时无法加载'];

test.beforeAll(() => {
  if (!existsSync(join(SITE_REPO, 'package.json'))) throw new Error(`SITE_REPO=${SITE_REPO} has no package.json: point SITE_REPO at a checkout of id-life/landingsite`);
});

test('[CON] the error states\' retired words are in no shipped source file (404, failed route, global error, failed section or list)', {
  tag: ['@guard'],
  annotation: [{ type: 'waited', description: 'merge/w1-b4 633ddb2, 183715f and a7cbd18 (in the source from b007da4), until a build holds them' }, ...finding('the lead, 2026-11-20: the 404 page draws only "404" and "This page could not be found." under the header; a failed route the header and "Reload"; a failed section, section data or podcast list "Reload" only; the global error the framework\'s sentence'), ...plan('CON-01')],
}, async () => {
  const hits = [];
  for (const f of srcFiles(/\.(tsx?|jsx?|mjs|json|md|css)$/)) {
    const text = readFileSync(f, 'utf8');
    for (const s of RETIRED_ERROR_COPY) if (text.toLowerCase().includes(s.toLowerCase())) hits.push(`"${s}" in ${relative(SITE_REPO, f)}`);
  }
  expect(hits, measured(hits.join('; ') || `none of ${RETIRED_ERROR_COPY.length} retired strings in src/`, 'none of the retired error words in src/')).toEqual([]);
});

// The podcast list fails on the server (a server component: src/app/podcast/_components/PodcastList.tsx fetches before
// it renders), where no browser can make it fail, so its failure branch is read here: the JSX it returns when there is
// no list draws the words "Reload" and nothing else (a7cbd18).
test('[CON] the podcast list\'s failure branch draws "Reload" and no other words (a server component, read in the source)', {
  tag: ['@guard'],
  annotation: [{ type: 'waited', description: 'merge/w1-b4 a7cbd18 (in the source from b007da4), until a build holds it' }, ...finding('the lead, 2026-11-20: a failed podcast list draws "Reload" only'), ...plan('CON-01', 'ENG-08')],
}, async () => {
  const f = join(SITE_REPO, 'src', 'app', 'podcast', '_components', 'PodcastList.tsx');
  const src = existsSync(f) ? readFileSync(f, 'utf8') : '';
  const i = src.indexOf('if (!list)'); const j = i >= 0 ? src.indexOf('\n  }\n', i) : -1;
  const whole = i >= 0 && j > i ? src.slice(i, j) : ''; const branch = whole.includes('return (') ? whole.slice(whole.indexOf('return (')) : whole; // its JSX only
  // Its JSX text: what lies between a tag's end and the next tag, comments and expressions left out.
  const words = [...branch.replace(/\/\/[^\n]*/g, '').matchAll(/>([^<>{}]*)</g)].map((m) => m[1].replace(/\s+/g, ' ').trim()).filter(Boolean);
  expect(branch ? words : ['no `if (!list)` branch found'], measured(branch ? `the branch draws ${JSON.stringify(words)}` : `no failure branch in ${relative(SITE_REPO, f)}`, 'exactly ["Reload"]')).toEqual(['Reload']);
});
