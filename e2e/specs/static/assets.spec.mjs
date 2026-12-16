// Static checks of the shipped binary assets in SITE_REPO/public (read-only): GLB structure and texture
// sizes, and raster images that are too heavy. No network.
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { finding, kb, measured, plan } from '../../lib/annotate.mjs';
import { repoPath } from '../../lib/source.mjs';
import { MODEL_RE } from '../../lib/models.mjs';

/**
 * Estimated GPU memory of one texture, the way gltf-transform inspect estimates it: decoded to RGBA8 (4 bytes a pixel)
 * with a full mip chain (x 4/3). A KTX2 (Basis) texture is transcoded to a block format at 1 byte a pixel.
 */
const gpuTextureBytes = (t, json) => Math.round(t.w * t.h * ((json.extensionsUsed ?? []).includes('KHR_texture_basisu') && t.mime === 'image/ktx2' ? 1 : 4) * (4 / 3));

/** Parse a .glb: JSON chunk size, and the pixel size of every embedded PNG/JPEG/WebP/AVIF texture. */
function parseGlb(file) {
  const buf = readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'glTF') return null;
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  const textures = [];
  for (const img of json.images ?? []) {
    if (img.bufferView === undefined) { textures.push({ mime: img.uri ? 'external' : '?', w: 0, h: 0 }); continue; }
    const bv = json.bufferViews[img.bufferView];
    const b = buf.subarray(binStart + (bv.byteOffset ?? 0), binStart + (bv.byteOffset ?? 0) + bv.byteLength);
    let w = 0; let h = 0;
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8 ') { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; }
      else if (kind === 'VP8L') { w = 1 + (((b[22] & 0x3f) << 8) | b[21]); h = 1 + (((b[24] & 0xf) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)); }
      else if (kind === 'VP8X') { w = 1 + b.readUIntLE(24, 3); h = 1 + b.readUIntLE(27, 3); }
    } else if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') { w = b.readUInt32BE(16); h = b.readUInt32BE(20); }
    else if (b.toString('ascii', 4, 8) === 'ftyp' && /avi[fs]/.test(b.toString('ascii', 8, 12))) {
      // AVIF (EXT_texture_avif): the image spatial extents box, 'ispe': version and flags, then width and height.
      const i = b.indexOf('ispe', 0, 'ascii');
      if (i > 0) { w = b.readUInt32BE(i + 8); h = b.readUInt32BE(i + 12); }
    }
    else if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i += 1; continue; }
        const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xc3) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; }
        i += 2 + len;
      }
    }
    textures.push({ mime: img.mimeType ?? '?', w, h, bytes: bv.byteLength });
  }
  return { jsonLen, textures, gpuBytes: textures.reduce((a, t) => a + gpuTextureBytes(t, json), 0), morphTargets: (json.meshes ?? []).reduce((a, m) => a + (m.primitives ?? []).reduce((x, p) => x + (p.targets?.length ?? 0), 0), 0), ktx2: (json.extensionsUsed ?? []).includes('KHR_texture_basisu') };
}

const models = () => readdirSync(repoPath('public', 'models')).filter((f) => f.endsWith('.glb')).map((f) => ({ f, ...parseGlb(repoPath('public', 'models', f)) }));

test.describe('shipped assets', () => {
  // PERF-14's acceptance sets a GPU-memory bar and a size cap, not a container: "twin ... <= 40 MB estimated GPU texture
  // memory" (gltf-transform inspect's estimate) and textures at most 1024 px. AVIF, WebP or KTX2 are all fine; w1-3d
  // measured AVIF as the smallest download at equal SSIM.
  test('[PERF] the Digital Twin\'s textures need at most 40 MB of estimated GPU memory, and no GLB texture is over 1024 px', { tag: '@target', annotation: [...finding('gl-3d#6, gl-3d#7, assets-images-fonts#7: 35 embedded textures decode to about 206 MB of RGBA, two 2048 px textures'), ...plan('PERF-14')] }, async () => {
    const res = models();
    const big = res.flatMap((m) => m.textures.filter((t) => Math.max(t.w, t.h) > 1024).map((t) => `${m.f} ${t.w}x${t.h}`));
    const unread = res.flatMap((m) => m.textures.filter((t) => !t.w).map(() => m.f));
    const twin = res.find((m) => MODEL_RE.twin.test(`/models/${m.f}`));
    const mb = (n) => (n / 1e6).toFixed(1); // decimal MB, as gltf-transform inspect reports it (the acceptance unit)
    const r = { twinFound: Boolean(twin), twinOver: twin ? twin.gpuBytes > 40e6 : true, big: big.length, unread: unread.length };
    expect(r, measured(`${res.map((m) => `${m.f}: ${m.textures.length} textures, ${mb(m.gpuBytes)} MB estimated GPU`).join('; ')}; ${big.length} textures above 1024 px (${big.slice(0, 3).join(', ')}); ${unread.length} unreadable`, 'twin <= 40 MB, 0 above 1024 px')).toEqual({ twinFound: true, twinOver: false, big: 0, unread: 0 });
  });

  test('[PERF] every GLB JSON chunk is 300 KB or smaller', { tag: '@target', annotation: finding('assets-images-fonts#7, gl-3d#6: a 1.27 MB glTF JSON chunk with 1,403 morph targets') }, async () => {
    const res = models();
    const big = res.filter((m) => m.jsonLen > 300e3);
    expect(big.length, measured(res.map((m) => `${m.f}: JSON ${kb(m.jsonLen)} KB, ${m.morphTargets} morph targets`).join('; '), 'every JSON chunk <= 300 KB')).toBe(0);
  });

  test('[PERF] no particle stencil or twin still in public/ is over 300 KB', { tag: '@target', annotation: finding('assets-images-fonts#9, assets-images-fonts#10: papers-reviews.png 736 KB, M0.png 430 KB') }, async () => {
    const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
    const files = ['particle', 'twin'].flatMap((d) => walk(repoPath('public', 'imgs', d))).filter((p) => /\.(png|jpe?g|webp)$/i.test(p));
    const big = files.map((p) => ({ p: p.split('/public/')[1], s: statSync(p).size })).filter((x) => x.s > 300e3);
    expect(big.length, measured(`${big.length}/${files.length} over 300 KB (${big.slice(0, 3).map((x) => `${x.p} ${kb(x.s)} KB`).join(', ')})`, '0')).toBe(0);
  });
});
