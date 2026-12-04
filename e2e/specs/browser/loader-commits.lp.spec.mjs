// MOT-04 A4: the loader's component (OuterLoader) commits at most 5 times during a cold load. Read with a stand-in
// React DevTools hook installed before React loads (the performance probe of wave 0,
// the recorded comparison): on every commit of the root that holds the
// loader, the ProgressLoader fiber is found by its displayName (set in the source, so it survives minification), and
// its parent, OuterLoader (a memo component that renders ProgressLoader directly), counts as rendered when it mounts or
// its hook list changed. Counted until the loader's overlay (z-[500]) has left the page. Read through CDP with
// userGesture false (rawEval), so the page has no activation and the music does not start (5a).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { rawEval } from '../../lib/experience.mjs';
import { SITE } from '../../lib/site.mjs';

const HOOK = () => {
  const stats = { commits: 0, outerLoaderRenders: 0, loaderSeen: false, done: false };
  window.__loaderStats = stats;
  const find = (fiber) => { const stack = [fiber]; while (stack.length) { const f = stack.pop(); if (!f) continue; const t = f.elementType; if (t && typeof t === 'object' && t.displayName === 'ProgressLoader') return f; if (f.sibling) stack.push(f.sibling); if (f.child) stack.push(f.child); } return null; };
  let loaderRoot = null;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject(renderer) { const id = this.renderers.size + 1; this.renderers.set(id, renderer); return id; },
    checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, setStrictMode() {},
    onCommitFiberRoot(id, root) {
      stats.commits += 1;
      if (stats.done || (loaderRoot && root !== loaderRoot)) return;
      const f = find(root.current);
      if (!f) { if (stats.loaderSeen) stats.done = true; return; }
      loaderRoot = root; stats.loaderSeen = true;
      const o = f.return;
      if (o && (!o.alternate || o.memoizedState !== o.alternate.memoizedState || o.memoizedProps !== o.alternate.memoizedProps)) stats.outerLoaderRenders += 1;
    },
  };
};

test('[MOT] the loader\'s component (OuterLoader) commits at most 5 times during a cold load', { tag: '@target', annotation: [...finding('MOT-04: OuterLoader committed once per GSAP tick (wave 0 probe loader-commits.mjs)'), ...plan('MOT-04')] }, async ({ page }, info) => {
  test.skip(!['laptop', 'phone'].includes(info.project.name), 'laptop and phone');
  await page.addInitScript(HOOK);
  await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
  await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  let s = null;
  for (const t0 = Date.now(); Date.now() - t0 < 40_000;) {
    s = await rawEval(page, () => ({ up: Boolean(document.querySelector('div[class*="z-[500]"]')), stats: window.__loaderStats }));
    if (s.stats?.loaderSeen && !s.up) break;
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(500);
  const st = await rawEval(page, () => window.__loaderStats);
  expect(st.loaderSeen && st.outerLoaderRenders <= 5, measured(st.loaderSeen ? `OuterLoader rendered in ${st.outerLoaderRenders} commits (${st.commits} commits of every root) until the overlay left` : 'no ProgressLoader fiber seen (the hook found no displayName ProgressLoader)', '<= 5')).toBe(true);
});
