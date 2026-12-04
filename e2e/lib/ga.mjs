// Parse recorded GA4 beacons (never sent: the safety fixture aborts them) into events.
// A GA4 /g/collect hit carries shared params in the URL and, when batched, one event per line of the
// POST body; each line's params override the URL's.
export function gaEvents(beacons) {
  const out = [];
  for (const b of beacons) {
    let u; try { u = new URL(b.url); } catch { continue; }
    if (!/\/g\/collect$/.test(u.pathname)) continue;
    const shared = Object.fromEntries(u.searchParams);
    const lines = (b.postData || '').split('\n').map((l) => l.trim()).filter(Boolean);
    const rows = lines.length ? lines.map((l) => ({ ...shared, ...Object.fromEntries(new URLSearchParams(l)) })) : [shared];
    for (const [line, r] of rows.entries()) {
      if (!r.en) continue;
      // Event parameters: ep.<name> (strings) and epn.<name> (numbers), as GA4 encodes them.
      const ep = {};
      for (const [k, v] of Object.entries(r)) { if (k.startsWith('ep.')) ep[k.slice(3)] = v; else if (k.startsWith('epn.')) ep[k.slice(4)] = Number(v); }
      const numericKeys = Object.keys(r).filter((k) => k.startsWith('epn.')).map((k) => k.slice(4));
      out.push({ en: r.en, dl: r.dl ?? '', dt: r.dt ?? '', dr: r.dr ?? '', tid: r.tid ?? '', cid: r.cid ?? '', sid: r.sid ?? '', hit: r._s ?? '', line, host: u.host, t: b.t, ep, numericKeys });
    }
  }
  // One hit can be delivered to more than one collector host (gtag falls back from analytics.google.com to
  // www.google.com): count each event of a hit once, by (client, session, hit number, its line in the hit). The line
  // is part of the key (the analytics worker, 2026-11-21, the recorded comparison): two events of one name
  // that leave in one batched hit (podcast_progress 50 and 75) share every other field, and the second was dropped.
  const seen = new Set();
  return out.filter((e) => { const k = `${e.tid}|${e.cid}|${e.sid}|${e.hit}|${e.line}|${e.en}|${e.dl}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

export const pathOf = (dl) => { try { return new URL(dl).pathname; } catch { return dl; } };

const isCollect = (b) => /\/g\/collect/.test(b.url);
/**
 * Wait until GA4 has flushed what the page queued. gtag sends the first hit at once and batches later ones, flushing
 * about 5 s after the first queued event (or at once when the page is hidden): measured on 3be6cc3, two section
 * page_views queued at 7.8 s and 10.1 s left together at 12.7 s. So: wait until `until(events)` holds (when given),
 * then until no new collect hit has arrived for quietMs (default 7 s, past one batch window), at most maxMs.
 */
export async function settleGa(safety, { until, quietMs = 7000, maxMs = 30_000 } = {}) {
  const t0 = Date.now();
  while (until && !until(gaEvents(safety.beacons)) && Date.now() - t0 < maxMs) await new Promise((r) => setTimeout(r, 250));
  let n = safety.beacons.filter(isCollect).length; let since = Date.now();
  while (Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, 250));
    const m = safety.beacons.filter(isCollect).length;
    if (m !== n) { n = m; since = Date.now(); } else if (Date.now() - since >= quietMs) break;
  }
  return gaEvents(safety.beacons);
}

/** Sentry envelopes that carry session-replay data, and Clarity collect payloads. */
export function replayPayloads(beacons) {
  const sentry = beacons.filter((b) => /sentry\.io\/api\/\d+\/envelope/.test(b.url) && /replay_event|"type":"replay_recording"|replay_recording/.test(b.postData || ''));
  const clarity = beacons.filter((b) => /clarity\.ms\/collect/.test(b.url));
  return { sentry: sentry.length, clarity: clarity.length };
}
