// Page weight without downloading heavy bodies: the size of each URL the page asked for comes from a
// HEAD request (content-length as served with gzip/br negotiated). When HEAD gives no length:
// compressed text (JS, CSS, JSON, HTML served chunked) is measured by downloading its compressed bytes
// through node:https (small, once per run); anything else by a one-byte ranged GET (Content-Range
// total). Image and media bodies are never downloaded. Memoised per worker and on disk per run.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { classify, isBeacon } from './safety.mjs';
import { CACHE_DIR } from './site.mjs';
import { withBypassHeaders } from './preview-bypass.mjs';

const memo = new Map();
const diskFile = () => join(CACHE_DIR, 'run', process.env.IDLIFE_RUN_ID || 'adhoc', 'heads.jsonl');
let loaded = false;
function loadDisk() {
  if (loaded) return; loaded = true;
  if (!existsSync(diskFile())) return;
  for (const line of readFileSync(diskFile(), 'utf8').split('\n')) { if (!line) continue; try { const r = JSON.parse(line); memo.set(r.url, Promise.resolve(r)); } catch { /* partial line */ } }
}
export const headStats = { requests: 0 };

/** Bytes on the wire of a GET with the given headers, without decompressing (node:http or node:https by scheme). */
function compressedLength(url, headers) {
  return new Promise((resolve) => {
    const req = (url.startsWith('https:') ? https : http).get(url, { headers, timeout: 20_000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); resolve(null); return; }
      let n = 0;
      res.on('data', (c) => { n += c.length; });
      res.on('end', () => resolve(n));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function probe(url) {
  // accept: what Chrome sends for images, so /_next/image answers with the AVIF/WebP a visitor gets (PERF-01).
  // The preview-bypass headers ride along only when url is on the preview host (lib/preview-bypass.mjs).
  const headers = withBypassHeaders(url, { accept: 'image/avif,image/webp,image/apng,*/*;q=0.8', 'accept-encoding': 'gzip, br', 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36' });
  let bytes = null; let status = 0; let type = ''; let enc = '';
  try {
    headStats.requests += 1;
    // redirect: manual - a redirect is not followed to a host the safety policy has not classified.
    const res = await fetch(url, { method: 'HEAD', headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    status = res.status; type = res.headers.get('content-type') ?? ''; enc = res.headers.get('content-encoding') ?? '';
    const len = res.headers.get('content-length');
    if (len !== null) bytes = Number(len);
    // Text (JS, CSS, JSON, HTML, SVG) is measured as a raw GET's compressed bytes (no decoding), whatever HEAD says:
    // Vercel serves it chunked without a length, and `next start` answers HEAD with the UNcompressed length and no
    // content-encoding while it gzips the GET (a 677 KB chunk is 169 KB on the wire), so on a local build HEAD counted
    // every script about 4x. These files are small (memoised per run), unlike images and media, which never take this
    // path. A HEAD that already names an encoding with a length is the compressed size and is kept.
    if (res.ok && !(enc && len !== null) && /javascript|css|json|html|text|xml|svg/.test(type)) {
      headStats.requests += 1;
      bytes = await compressedLength(url, headers);
    }
    // The one-byte ranged GET fallback is never used for media (the audio file must not be touched).
    if (bytes === null && res.ok && !/^audio|^video/.test(type) && classify(url, 'GET').action !== 'audio') {
      headStats.requests += 1;
      const r2 = await fetch(url, { headers: { ...headers, range: 'bytes=0-0' }, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
      const cr = r2.headers.get('content-range');
      if (cr && /\/(\d+)$/.test(cr)) bytes = Number(cr.match(/\/(\d+)$/)[1]);
      await r2.body?.cancel().catch(() => {});
    }
  } catch { /* unknown */ }
  return { url, bytes, status, type, enc };
}

export function sizeOf(url) {
  loadDisk();
  if (!memo.has(url)) {
    memo.set(url, probe(url).then((r) => {
      try { mkdirSync(join(CACHE_DIR, 'run', process.env.IDLIFE_RUN_ID || 'adhoc'), { recursive: true }); appendFileSync(diskFile(), `${JSON.stringify(r)}\n`); } catch { /* best effort */ }
      return r;
    }));
  }
  return memo.get(url);
}

/**
 * Sum the served size of every distinct GET URL in requests ({ url, method, type } from the safety
 * recorder). Beacons and data/blob URLs are excluded. Concurrency 6.
 */
export async function weigh(requests, { filter = () => true, transferred = null } = {}) {
  // Only URLs the safety policy treats as reads, placeholders or audio are probed (never a beacon or a
  // write host such as the newsletter JSONP).
  const probeable = (r) => ['allow', 'placeholder', 'audio'].includes(classify(r.url, 'GET', r.type).action);
  const urls = [...new Set(requests.filter((r) => r.method === 'GET' && r.url.startsWith('http') && !isBeacon(r.url) && probeable(r) && filter(r)).map((r) => r.url))];
  const typeOf = new Map(requests.map((r) => [r.url, r.type]));
  const rows = [];
  for (let i = 0; i < urls.length; i += 6) rows.push(...(await Promise.all(urls.slice(i, i + 6).map(sizeOf))));
  // Audio is counted by the bytes it actually transferred (the visit's CDP count, 2026-11-20), never by the full size
  // of a file a request touched: a media element asks for ranges, and a refused try at load fetches one range or none.
  if (transferred) for (const r of rows) if (classify(r.url, 'GET', typeOf.get(r.url)).action === 'audio') { r.fullBytes = r.bytes; r.bytes = transferred.bytes?.[r.url] ?? 0; r.transferred = true; }
  const known = rows.filter((r) => r.bytes !== null);
  const total = known.reduce((a, r) => a + r.bytes, 0);
  const byType = {};
  for (const r of known) { const t = typeOf.get(r.url) ?? 'other'; byType[t] = (byType[t] ?? 0) + r.bytes; }
  return { total, count: urls.length, unknown: rows.length - known.length, rows: rows.map((r) => ({ ...r, rtype: typeOf.get(r.url) })), byType, largest: known.slice().sort((a, b) => b.bytes - a.bytes).slice(0, 5) };
}

/**
 * What one address transfers on the wire to a browser that accepts compression: a GET with accept-encoding gzip, br
 * from Node, the body counted as it arrives, never decompressed. { bytes, encoding, status }. Used for the music-player
 * list, whose wire size the browser visit cannot show truly when the suite's response cache answers it.
 */
export async function wireSize(url) {
  const { request } = await import(url.startsWith('https:') ? 'node:https' : 'node:http');
  return new Promise((resolve) => {
    const req = request(url, { method: 'GET', headers: { 'accept-encoding': 'gzip, br', 'user-agent': 'idlife-tests (read-only)' }, timeout: 30_000 }, (res) => {
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.on('end', () => resolve({ bytes, encoding: res.headers['content-encoding'] ?? 'none', status: res.statusCode }));
      res.on('error', () => resolve({ bytes: null, encoding: '?', status: res.statusCode }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ bytes: null, encoding: '?', status: 0 }); });
    req.on('error', () => resolve({ bytes: null, encoding: '?', status: 0 }));
    req.end();
  });
}
