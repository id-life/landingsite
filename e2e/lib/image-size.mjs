// The intrinsic width and height of a CDN picture, so its placeholder keeps the real picture's shape (2026-11-20, the
// lead). An <img> without a box of its own takes its height from the picture: his episode logo (2144x2144) drew 96 px
// tall, the 800x450 placeholder 54 px, and every block below it moved 42 px (the content header row and the content
// snapshots both read that shift as a layout difference).
//
// Learned once per address from the first 64 KB (a Range GET from Node, never from a page; PNG, GIF, JPEG and WebP
// headers), then kept in .cache/image-sizes.json across runs: CMS pictures are named by their content, so an address
// keeps its size. A picture whose size cannot be read keeps the old 800x450 placeholder. IDLIFE_PLACEHOLDER_SIZE=fixed
// turns this off (every placeholder 800x450, the behaviour before 2026-11-20), as a control.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from './site.mjs';

const FILE = join(CACHE_DIR, 'image-sizes.json');
export const FIXED = process.env.IDLIFE_PLACEHOLDER_SIZE === 'fixed';
const DEFAULT = { w: 800, h: 450 };
let known = null;
const pending = new Map();

function load() {
  if (known) return known;
  try { known = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}; } catch { known = {}; }
  return known;
}
function save(url, size) {
  // Merge with what other workers wrote since, then replace the file in one step.
  let disk = {};
  try { disk = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}; } catch { disk = {}; }
  known = { ...disk, ...known, [url]: size };
  mkdirSync(CACHE_DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(known));
  renameSync(tmp, FILE);
}

/** Width and height from the first bytes of a PNG, GIF, JPEG or WebP; null when the header is not one of these. */
export function sizeFromBytes(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length >= 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8L') { const bits = b.readUInt32LE(21); return { w: 1 + (bits & 0x3fff), h: 1 + ((bits >> 14) & 0x3fff) }; }
    if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = b.readUInt16BE(i + 2);
      if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

/** The picture's intrinsic size ({ w, h }), learned once per address; 800x450 when it cannot be read. */
export async function intrinsicSize(url) {
  if (FIXED) return DEFAULT;
  const k = load();
  if (k[url]) return k[url];
  if (!pending.has(url)) pending.set(url, (async () => {
    try {
      const res = await fetch(url, { headers: { range: 'bytes=0-65535' }, signal: AbortSignal.timeout(8000) });
      const buf = Buffer.from(await res.arrayBuffer());
      const s = res.ok ? sizeFromBytes(buf) : null;
      const size = s && s.w > 0 && s.h > 0 && s.w < 20000 && s.h < 20000 ? s : DEFAULT;
      save(url, size);
      return size;
    } catch { return DEFAULT; } finally { pending.delete(url); }
  })());
  return pending.get(url);
}

/** A grey SVG of the given intrinsic size (about 200 bytes). */
export const placeholderSvg = ({ w, h }) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#8a8a8a"/></svg>`);
