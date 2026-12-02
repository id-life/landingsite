// Which way the build under test counts its visitors (the owner's answer to question 26, B, 2026-11-20: "as his site";
// merge/w1-b4 568c265). One switch in the site, COUNT_EVERY_VISITOR in src/lib/analytics/config.ts:
// - on (his answer, the default from 568c265): every visitor is counted whatever the region: analytics storage granted
//   from the first line of the page, no region lookup, no banner; advertising storage denied, Google signals and ad
//   personalisation off; automated browsers left out; Global Privacy Control is not a refusal;
// - off, or a build from before the switch: the regional consent of DATA-01 (opt-in regions and an unknown region ask
//   with Accept / Reject before any analytics; notice regions show a Privacy choices link; GPC refuses).
// Read from what the build serves, not from a checkout (a checkout runs ahead of the build it served): an analytics
// build's head script states the switch as `I.everyone=true;` (568c265, src/lib/analytics/head-script.ts). Only the
// analytics rows ask, and they skip first on a build without analytics. The rows of each mode skip in the other, named,
// so neither mode's rows are deleted.
import { test } from '@playwright/test';
import { getPage } from './http-cache.mjs';

let memo = null;
/** True when the build under test counts every visitor (its served head script says I.everyone=true). */
export async function countsEveryVisitor(request) {
  if (memo === null) { const { html } = await getPage(request, '/'); memo = /\bI\.everyone\s*=\s*true\b/.test(html ?? ''); }
  return memo;
}
/** Skip a row of the regional consent mode on a build that counts every visitor. */
export async function regionalOnly(request) {
  test.skip(await countsEveryVisitor(request), 'regional consent rows (DATA-01): this build counts every visitor (its head script: I.everyone=true; the owner\'s answer 26 = B)');
}
/** Skip a row of the every-visitor mode on a build with the regional consent. */
export async function everyVisitorOnly(request) {
  test.skip(!(await countsEveryVisitor(request)), 'every-visitor rows (the owner\'s answer 26 = B): this build has the regional consent (no I.everyone=true in its head script)');
}
