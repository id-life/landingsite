// After a minute without input, the browser's Back lands on the section drawn as at rest (round l, 2026-11-17). An
// independent checker (check B of the lead's no045 pre-UAT check, also_noticed[0]; its 86-idle-back script): the
// experience pauses every animation after 60 s without input (MOT-03, src/motion/runtime.ts) and wakes on a pointer,
// a key, the wheel, a touch or the tab coming back, and the browser's Back is none of those. Phone: the address and
// Spectrum's text arrive, but the look stays half-way (Spectrum's white text on Insights' pale ground, pale arrows) until
// the page is touched; laptop: the address becomes /spectrum while the screen stays on Insights until the pointer moves.
// On the merged build and on the build the owner reviewed alike; the fix is the motion worker's (roadmap/w1-jump
// 317ba6c). The guard waited for it until the UAT build merge/w1-b3 62f9fde held it, and passes there on both decks
// (the lead's run of 2026-11-17).
// Steps (the checker's): /spectrum at rest, Insights by the menu (one history entry), 66 s without any input, Back;
// 3.5 s later the section in view, its text drawn against Spectrum at rest in the same run, and the theme the page
// shows (its colour variables) against Spectrum's at rest.
// SLOW: 66 s of waiting per device, about 95 s per device and 3 minutes for both, so it is out of the default run.
// It runs only with IDLIFE_SLOW=1 (scripts/guard-run.sh runs the @slow guards in a half of their own); otherwise it
// skips at once, and says why.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const SLOW = process.env.IDLIFE_SLOW === '1';
// IDLIFE_IDLE_SECONDS=15 shows the reading green on the same build (the pause starts at 60 s): never set in a normal run.
const IDLE_SECONDS = Number(process.env.IDLIFE_IDLE_SECONDS || 66);

/** What a visitor sees: the text drawn (characters at opacity above 0.9, outside the header, the slogan and the player), the theme, the address. */
const SEEN = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  let chars = 0;
  const range = document.createRange();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const node = w.currentNode; const el = node.parentElement; const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    if (el.closest('#nav, #mobile-nav, header, .scroll-title, [aria-label$="playlist" i]')) continue;
    range.selectNodeContents(node); const r = range.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let o = 1; let away = hidden(el);
    for (let p = el; p && !away && p !== document.documentElement; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') { away = true; break; } o *= parseFloat(c.opacity); }
    if (!away && o > 0.9) chars += t.length;
  }
  // The theme: the page's colour variables, each resolved to one colour notation.
  const probe = document.createElement('i'); document.body.append(probe);
  const root = getComputedStyle(document.documentElement);
  const theme = {};
  for (const k of ['--background', '--foreground']) { probe.style.color = ''; probe.style.color = root.getPropertyValue(k).trim(); theme[k] = getComputedStyle(probe).color; }
  probe.remove();
  return { path: location.pathname, chars, theme, webglError: document.body.innerText.includes('WebGL loading error') };
};

// Skipped before any browser starts unless the slow guards are asked for.
test.skip(!SLOW, 'slow: 66 s without input; runs with IDLIFE_SLOW=1 (the gate\'s @slow part)');

test('[MOT] after 66 s without input, the browser\'s Back lands on the section drawn as at rest: in view, its text drawn, its own theme', {
  tag: ['@guard', '@slow'],
  annotation: [
    ...finding('check B of 2026-11-17 (the lead\'s no045 pre-UAT check, also_noticed[0], its 86-idle-back script): after 66 s untouched, Back on the phone left Spectrum\'s white text on Insights\' pale ground (3 of 3 on staging 3cf61db, 1 of 1 on the build before); on the laptop the address became /spectrum while Insights stayed on the screen (1 of 1 each)'),
    ...plan('MOT-03', 'NAV-11'),
  ],
}, async ({ page }, info) => {
  test.setTimeout(300_000);
  const phone = info.project.name === 'phone';
  const section = async () => (phone ? null : activeSection(page));
  await arriveAt(page, '/spectrum');
  await page.waitForTimeout(1500);
  const rest = await page.evaluate(SEEN);
  // To Insights by the menu: one history entry, as a visitor makes it.
  if (phone) {
    const menu = await page.evaluate(() => { const e = document.querySelector('button[aria-label="Menu"]'); if (!e) return { x: innerWidth - 41, y: 41 }; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(menu.x, menu.y);
    await page.waitForTimeout(2000);
    const item = await page.evaluate(() => { const a = [...document.querySelectorAll('a.mobile-nav-item, .mobile-nav-item')].find((x) => /^insights/i.test((x.innerText || '').trim())); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    expect(item, 'the phone menu lists INSIGHTS').toBeTruthy();
    await page.touchscreen.tap(item.x, item.y);
  } else {
    const link = await page.evaluate(() => { const a = [...document.querySelectorAll('#nav a, header a')].find((x) => /^insights/i.test((x.innerText || '').trim())); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    expect(link, 'the header lists INSIGHTS').toBeTruthy();
    await page.mouse.click(link.x, link.y);
  }
  await page.waitForTimeout(3500);
  const away = await page.evaluate(SEEN);
  expect(away.path, 'the menu took the deck to Insights').toBe('/insights');
  // No input of any kind for 66 s: the experience pauses after 60.
  await page.waitForTimeout(IDLE_SECONDS * 1000);
  await page.goBack({ waitUntil: 'commit', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const back = await page.evaluate(SEEN);
  const inView = await section();
  const rows = [];
  if (back.path !== '/spectrum') rows.push(`the address is ${back.path}, not /spectrum`);
  if (!phone && inView !== 'spectrum_page') rows.push(`the address is ${back.path} while ${inView ?? 'no section'} is in view`);
  if (back.chars < 0.9 * rest.chars) rows.push(`${back.chars} characters of text drawn, ${rest.chars} at rest`);
  const off = Object.keys(rest.theme).filter((k) => back.theme[k] !== rest.theme[k]);
  if (off.length) rows.push(`the theme is not Spectrum's: ${off.map((k) => `${k} ${back.theme[k]} (at rest ${rest.theme[k]}; Insights ${away.theme[k]})`).join(', ')}`);
  if (back.webglError || rest.webglError) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
  expect(rows, measured(rows.join('; ') || `Back after ${IDLE_SECONDS} s landed on Spectrum drawn as at rest: ${back.chars} characters (${rest.chars} at rest), its theme`, 'the address /spectrum with Spectrum in view, at least 90 % of its text drawn as at rest, Spectrum\'s own theme')).toEqual([]);
});
