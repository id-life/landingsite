// The suite's reader of GA4 hits (lib/ga.mjs gaEvents) on hits made up here, so that an analytics row counts what
// left the page. No network and no browser. Each case changes one input of the first.
import { test, expect } from '@playwright/test';
import { finding } from '../../lib/annotate.mjs';
import { gaEvents } from '../../lib/ga.mjs';

const WHY = finding('the analytics worker, 2026-11-21 (the recorded comparison): gaEvents() dropped podcast_progress 50, which left in one batched hit with 75, because its de-duplication key was the same for both');
const hit = (host, s, lines) => ({ url: `https://${host}/g/collect?v=2&tid=G-TEST000&cid=111.222&sid=333&_s=${s}&dl=http%3A%2F%2F127.0.0.1%2Fpodcast%2F1`, postData: lines.join('\n'), t: 0 });
const marks = (events) => events.filter((e) => e.en === 'podcast_progress').map((e) => e.ep.percent);

test('[DATA] the GA4 reader keeps two events of one name that leave in one batched hit, and counts a hit sent to two collector hosts once', { tag: '@guard', annotation: WHY }, () => {
  const batched = hit('region1.google-analytics.com', 4, ['en=podcast_progress&epn.percent=50', 'en=podcast_progress&epn.percent=75']);
  expect(marks(gaEvents([batched])), 'both events of one batched hit').toEqual([50, 75]);
  // The same hit delivered again to the fallback host (gtag's analytics.google.com then www.google.com): once.
  expect(marks(gaEvents([batched, { ...batched, url: batched.url.replace('region1.google-analytics.com', 'www.google.com') }])), 'one hit sent to two hosts').toEqual([50, 75]);
  // A later hit (another hit number) with the same event is a second event.
  expect(marks(gaEvents([batched, hit('region1.google-analytics.com', 5, ['en=podcast_progress&epn.percent=75'])])), 'a later hit').toEqual([50, 75, 75]);
  // A hit with no body is one event from its URL.
  expect(gaEvents([{ url: `${hit('region1.google-analytics.com', 6, []).url}&en=page_view`, postData: '', t: 0 }]).map((e) => e.en), 'a hit without a body').toEqual(['page_view']);
});
