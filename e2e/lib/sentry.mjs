// Read recorded Sentry envelopes (never sent: the safety fixture answers them locally). The site may post them to
// Sentry's ingest host or through its same-origin tunnel route (/monitoring, Sentry's `tunnelRoute`); 3be6cc3 uses
// the tunnel. An envelope is newline-delimited JSON: an envelope header, then (item header, item payload) pairs.
const SENTRY_URL = /\.ingest(\.us)?\.sentry\.io\/api\/\d+\/envelope|sentry\.io\/api\/\d+\/envelope|\/monitoring(\?|$)/;

export const isSentryEnvelope = (b) => SENTRY_URL.test(b.url);

/** Every event item in the recorded envelopes: [{ type, exception: [{ type, value }], tags, url }]. */
export function sentryEvents(beacons) {
  const out = [];
  for (const b of beacons) {
    if (!isSentryEnvelope(b)) continue;
    const lines = (b.postData || '').split('\n').filter(Boolean);
    for (let i = 1; i + 1 < lines.length; i += 2) {
      let head; let body;
      try { head = JSON.parse(lines[i]); body = JSON.parse(lines[i + 1]); } catch { continue; }
      if (head.type !== 'event') continue;
      out.push({ type: head.type, exception: body.exception?.values ?? [], tags: body.tags ?? {}, url: b.url });
    }
  }
  return out;
}

/**
 * Init script: every sampling coin of the page lands on "sampled". Sentry samples a page load's trace with
 * Math.random() < tracesSampleRate (0.05 on the site), so a test that asks "is a trace ever sent here" would otherwise
 * see one on about 1 load in 20 and pass or fail by chance. Math.random keeps returning varied values, all below
 * 0.04, so code that draws random numbers still runs (only its distribution is skewed).
 */
export const SAMPLE_EVERY_TRACE = () => {
  let s = 0x2545f491;
  Math.random = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 0.04; };
};

/** The item types of one recorded envelope (event, session, sessions, transaction, span, replay_event, ...). */
export function envelopeItemTypes(b) {
  const types = [];
  const lines = (b.postData || '').split('\n').filter(Boolean);
  // Envelope header, then (item header, item payload) pairs, as sentryEvents reads them.
  for (let i = 1; i < lines.length; i += 2) { try { const head = JSON.parse(lines[i]); if (typeof head?.type === 'string') types.push(head.type); } catch { types.push('unreadable'); } }
  return types;
}

/** Exception events tagged with the given area (the site tags WebGL failures area=webgl). */
export const sentryExceptions = (beacons, area) => sentryEvents(beacons).filter((e) => e.exception.length > 0 && (!area || e.tags.area === area));
