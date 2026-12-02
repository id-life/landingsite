// The production guard: the suite never reaches the owner's live site (id.life, www.id.life) unless he said yes.
// Two layers, both failing closed (the lead, 2026-11-18, after a run with AUDIT_SITE unset ran the default suite against
// https://www.id.life for three minutes):
//   1. the address: playwright.config.mjs and every script that starts the suite refuse to start when AUDIT_SITE is
//      unset or not a URL, and when it names the production host, unless AUDIT_ALLOW_PRODUCTION=owner-said-yes;
//   2. the wire: the safety route (lib/safety.mjs classify) and every Node-side request of the suite (the http fixture,
//      context.request, siteFetch, each redirect hop followed by hand) abort a request to the production host under
//      the same override, and Chrome is launched unable to resolve it (RESOLVER_RULES), because Playwright's routes
//      never see a redirect's follow-up request: a hard-coded address in a spec, or a redirect, cannot reach it either.
// Only the two production hosts are refused. resources.id.life, cdn.id.life and the content API are other hosts that a
// preview build itself loads, and pass. A spec that needs the production address as text (canonical links, the
// sitemap) keeps reading it as text. Pure functions only, so each rule is proven without a browser
// (specs/static/production-guard.spec.mjs).

export const PRODUCTION_HOSTS = ['id.life', 'www.id.life'];
export const OVERRIDE_VARIABLE = 'AUDIT_ALLOW_PRODUCTION';
export const OVERRIDE_VALUE = 'owner-said-yes';

/** Chrome's resolver rule that makes the two production hosts unresolvable (a redirect's follow-up never meets a route). */
export const RESOLVER_RULES = `--host-resolver-rules=${PRODUCTION_HOSTS.map((h) => `MAP ${h} ~NOTFOUND`).join(', ')}`;

/** True when the owner's yes is given for this process (the exact value, nothing looser). */
export const productionAllowed = (env = process.env) => env[OVERRIDE_VARIABLE] === OVERRIDE_VALUE;

/** True for id.life and www.id.life in any case, with or without a port or a trailing dot. */
export function isProductionHost(host) {
  const h = String(host ?? '').trim().toLowerCase().replace(/:\d*$/, '').replace(/\.+$/, '');
  return PRODUCTION_HOSTS.includes(h);
}

/** True when `url` (any scheme) is on a production host. A string that is not a URL is not judged here. */
export function isProductionUrl(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  return isProductionHost(u.hostname);
}

/** Why the suite must not start with this environment, or null when it may. */
export function siteRefusal(env = process.env) {
  const raw = env.AUDIT_SITE;
  if (!raw || !String(raw).trim()) {
    return 'AUDIT_SITE is not set. The suite has no default address, so that a forgotten variable can never reach the owner\'s live site. Name the build to test, e.g. AUDIT_SITE=http://127.0.0.1:4547.';
  }
  let u;
  try { u = new URL(String(raw).trim()); } catch {
    return `AUDIT_SITE=${raw} is not a URL (write it with its scheme, e.g. http://127.0.0.1:4547).`;
  }
  if (isProductionHost(u.hostname) && !productionAllowed(env)) {
    return `AUDIT_SITE=${raw} is the owner's live site, and the suite never runs against it without his yes. Set ${OVERRIDE_VARIABLE}=${OVERRIDE_VALUE} only when he has said so.`;
  }
  return null;
}

/** For scripts that start the suite: print the refusal and exit 2 before anything starts. */
export function requireSite(who, env = process.env) {
  const why = siteRefusal(env);
  if (!why) return;
  console.error(`${who}: refusing to start. ${why}`);
  process.exit(2);
}

/**
 * Follow redirects by hand for a Node-side GET or HEAD: `send(url)` makes one hop with redirects off; every Location is
 * refused when it names the live site, so a redirect cannot carry a request there. `limit` hops (20, as browsers).
 */
export async function followSafely(url, send, { limit = 20, location = (r) => r.headers()['location'], status = (r) => r.status() } = {}) {
  refuseProduction(url);
  let at = String(url);
  let r = await send(at);
  for (let hop = 0; hop < limit; hop += 1) {
    const loc = [301, 302, 303, 307, 308].includes(status(r)) ? location(r) : null;
    if (!loc) return r;
    at = new URL(loc, at).href;
    refuseProduction(at);
    r = await send(at);
  }
  return r;
}

/** For Node-side requests (the http fixture, context.request, siteFetch): throws on a production URL without the yes. */
export function refuseProduction(url, env = process.env) {
  if (isProductionUrl(url) && !productionAllowed(env)) {
    throw new Error(`safety: a request to the owner's live site (${String(url).slice(0, 120)}) is refused; the suite never reaches it without ${OVERRIDE_VARIABLE}=${OVERRIDE_VALUE}`);
  }
}
