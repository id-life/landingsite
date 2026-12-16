// A silent stub as long as the real track (2026-11-20, the lead): the suite's 4 s silent stub ended every track after
// 4 s, so wherever music played the playlist walked a track every 4 s, which a visitor never sees (the 17.8 MB, the idle
// row). With IDLIFE_AUDIO_STUB=long each audio address is answered by silence of the real file's duration, served with
// Range support like a real file (206 and Content-Range for a ranged request). The duration is learned once per address
// from its first 64 KB (a Range GET from Node: ID3 skipped, the first MPEG frame's bitrate and sample rate, a Xing or
// Info frame count when there is one, otherwise the file's size over its bitrate) and kept in .cache/audio-durations.json.
// The silence is a 10.058 s CBR block (8 kb/s mono, no ID3, no Xing: lib/assets/silence-10s.mp3) repeated.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CACHE_DIR } from './site.mjs';

export const LONG_STUB = process.env.IDLIFE_AUDIO_STUB === 'long';
const BLOCK = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'assets', 'silence-10s.mp3'));
const BLOCK_S = 10.058;
const FILE = join(CACHE_DIR, 'audio-durations.json');
let known = null; const pending = new Map(); const bodies = new Map();
const load = () => { if (!known) { try { known = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}; } catch { known = {}; } } return known; };
const save = (url, s) => { let disk = {}; try { disk = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}; } catch { disk = {}; } known = { ...disk, ...known, [url]: s }; mkdirSync(CACHE_DIR, { recursive: true }); const tmp = `${FILE}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(known)); renameSync(tmp, FILE); };

const BITRATES = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
/** Duration in seconds of an MP3 from its first bytes and its total size; null when no frame header is found. */
export function mp3Duration(b, total) {
  let i = 0;
  if (b.toString('latin1', 0, 3) === 'ID3') i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  for (; i + 4 < b.length; i += 1) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const ver = (b[i + 1] >> 3) & 3; const layer = (b[i + 1] >> 1) & 3; const bi = b[i + 2] >> 4; const ri = (b[i + 2] >> 2) & 3;
    if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || ri === 3) continue; // layer III only
    const kbps = BITRATES[ver === 3 ? 1 : 2][bi]; const rate = RATES[ver][ri]; const spf = ver === 3 ? 1152 : 576;
    const x = b.indexOf('Xing', i) >= 0 && b.indexOf('Xing', i) < i + 64 ? b.indexOf('Xing', i) : (b.indexOf('Info', i) >= 0 && b.indexOf('Info', i) < i + 64 ? b.indexOf('Info', i) : -1);
    if (x >= 0 && (b.readUInt32BE(x + 4) & 1)) return b.readUInt32BE(x + 8) * spf / rate;
    return ((total - i) * 8) / (kbps * 1000);
  }
  return null;
}

/** The real track's duration in seconds (learned once per address); 240 when it cannot be read. */
export async function trackDuration(url) {
  const k = load(); if (k[url]) return k[url];
  if (!pending.has(url)) pending.set(url, (async () => {
    try {
      const res = await fetch(url, { headers: { range: 'bytes=0-65535' }, signal: AbortSignal.timeout(10_000) });
      const buf = Buffer.from(await res.arrayBuffer());
      const total = Number(res.headers.get('content-range')?.match(/\/(\d+)$/)?.[1] ?? res.headers.get('content-length') ?? 0);
      const d = mp3Duration(buf, total);
      const s = d && d > 1 && d < 7200 ? Math.round(d) : 240;
      save(url, s); return s;
    } catch { return 240; } finally { pending.delete(url); }
  })());
  return pending.get(url);
}

/** The route answer for an audio request: silence as long as the real track, with Range support. */
export async function longStubResponse(url, rangeHeader) {
  const secs = await trackDuration(url);
  if (!bodies.has(secs)) bodies.set(secs, Buffer.concat(Array.from({ length: Math.max(1, Math.ceil(secs / BLOCK_S)) }, () => BLOCK)));
  const body = bodies.get(secs); const total = body.length;
  const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader ?? '');
  const base = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-type': 'audio/mpeg' };
  if (!m) return { status: 200, headers: { ...base, 'content-length': String(total) }, body };
  let start = m[1] === '' ? Math.max(0, total - Number(m[2])) : Number(m[1]);
  let end = m[1] === '' ? total - 1 : (m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1));
  if (start >= total) { start = 0; end = total - 1; }
  return { status: 206, headers: { ...base, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(end - start + 1) }, body: body.subarray(start, end + 1) };
}
