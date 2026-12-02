// The consent control (DATA-01). Builds before it have none; from it on, opt-in regions (and an unknown region, such
// as a local build without a region cookie) show Accept / Reject buttons before any analytics runs. Tests that
// judge what analytics SAYS accept first, the way a consenting visitor does.
import { envelopeItemTypes, isSentryEnvelope } from './sentry.mjs';

export const ACCEPT = /^\s*(accept( all)?|agree|allow( all)?|同意|接受)\b/i;
export const REJECT = /^\s*(reject( all)?|decline|deny|only necessary|necessary only|拒绝)\b/i;

/**
 * Beacons allowed before a consent choice, and after Reject (DATA-01 acceptance): the disclosed cookieless counters
 * (same-origin /_vercel/insights and /_vercel/speed-insights) and Sentry error and session envelopes. A Sentry envelope
 * is allowed only when every item in it is an error event, a session update or the SDK's client report: a performance
 * trace (transaction, span, profile) or a replay is not an error report, so it needs consent.
 */
const SENTRY_ERRORS_AND_SESSIONS = new Set(['event', 'session', 'sessions', 'client_report']);
export const preConsentAllowed = (b) => /\/_vercel\/(insights|speed-insights)\//.test(b.url)
  || (isSentryEnvelope(b) && envelopeItemTypes(b).length > 0 && envelopeItemTypes(b).every((t) => SENTRY_ERRORS_AND_SESSIONS.has(t)));

/**
 * Answer the consent bar with Reject if it is showing (wait at most `ms` for it). For tests that use the page under
 * the bar: it is fixed over the bottom of the viewport, so a footer form cannot be clicked until the visitor chooses.
 */
export async function dismissConsentIfShown(page, ms = 2000) {
  const b = page.getByRole('button', { name: REJECT }).filter({ visible: true }).first();
  try { await b.waitFor({ state: 'visible', timeout: ms }); } catch { return false; }
  await b.click();
  return true;
}

/** Click Accept if a consent control shows up within `ms`. Returns whether one was found. */
export async function acceptIfAsked(page, ms = 6000) {
  const b = page.getByRole('button', { name: ACCEPT }).filter({ visible: true }).first();
  try { await b.waitFor({ state: 'visible', timeout: ms }); } catch { return false; }
  await b.click();
  return true;
}

/**
 * In-page probe (page.evaluate): with the consent panel showing, hit-test the centre of every control a visitor needs
 * with document.elementFromPoint and report whether the panel is on top of it. The panel is the dialog that holds the
 * Accept and Reject buttons. Groups: START pill, header controls, section arrows and the SCROLL cue, player controls,
 * and on / the hero h1. Also returns the panel's buttons with their size and style. Pass { accept, reject } as the
 * sources of ACCEPT and REJECT.
 */
export const CONSENT_COVER_PROBE = ({ accept, reject }) => {
  const reA = new RegExp(accept, 'i'); const reR = new RegExp(reject, 'i');
  const txt = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ');
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
    for (let p = el; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; }
    return true;
  };
  const choice = [...document.querySelectorAll('button, [role="button"]')].filter((b) => vis(b) && (reA.test(txt(b)) || reR.test(txt(b))));
  const bar = choice[0]?.closest('[role="dialog"], [data-consent-banner], aside, section') ?? null;
  const label = (el) => (txt(el) || el.getAttribute('href') || el.tagName).slice(0, 40);
  const byText = (sel, t) => [...document.querySelectorAll(sel)].filter((el) => el.textContent.trim() === t);
  const groups = {
    start: byText('p, span, div, button', 'START').map((p) => p.closest('button, [role="button"], div.cursor-pointer') || p),
    header: [...document.querySelectorAll('#nav a, #nav button, #mobile-nav a, #mobile-nav button, header a, header button')],
    arrows: [...document.querySelectorAll('button[aria-label$=" section" i], [role="button"][aria-label$=" section" i], button[aria-label*=" in this section" i], div.h-10.w-10.rounded-full'),
      ...byText('p, span, div, button', 'SCROLL').map((el) => el.closest('button, [role="button"], div.cursor-pointer') || el)],
    player: [...document.querySelectorAll('button[aria-label$=" music" i], button[aria-label*="playlist" i]')],
    hero: location.pathname === '/' ? [...document.querySelectorAll('h1')] : [],
  };
  const controls = {};
  for (const [g, els] of Object.entries(groups)) {
    controls[g] = [...new Set(els)].filter((el) => !(bar && bar.contains(el)) && vis(el)).map((el) => {
      const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { label: label(el), onPanel: Boolean(bar && hit && bar.contains(hit)), hit: hit ? `${hit.tagName} ${label(hit)}` : null };
    });
  }
  const b = bar?.getBoundingClientRect();
  const buttons = choice.filter((x) => !bar || bar.contains(x)).map((x) => {
    const r = x.getBoundingClientRect(); const cs = getComputedStyle(x);
    return { label: label(x), w: Math.round(r.width), h: Math.round(r.height), font: `${cs.fontSize} ${cs.fontWeight} ${cs.fontFamily.split(',')[0]}`, border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, bg: cs.backgroundColor, color: cs.color, radius: cs.borderTopLeftRadius };
  });
  return { panel: b ? [b.left, b.top, b.width, b.height].map(Math.round) : null, buttons, controls };
};
