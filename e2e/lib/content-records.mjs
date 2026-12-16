// The site's content records as the site itself enumerates them (CON-10, the content lane, 2026-11-20): every entry
// of src/content/validate.ts's CONTENT_ENTRIES, walked with src/content/origin.ts's eachRecord, each with its approval
// and its fingerprint, beside src/content/origin-proof.json. Grepping files for approvedBy counted files, five of which
// hold no record. The TypeScript is bundled once per run with the site's own esbuild (its node_modules, read only)
// into the suite's .cache, then imported; nothing is written into the site's checkout.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CACHE_DIR } from './site.mjs';

/** { records: [{ key, status, pendingRuling, approvedBy, fingerprint, proof }], provedAt, origin } or { missing }. */
export async function contentRecords(siteRepo) {
  const src = join(siteRepo, 'src/content');
  const need = ['validate.ts', 'origin.ts', 'origin-proof.json'].filter((f) => !existsSync(join(src, f)));
  if (need.length) return { missing: need.map((f) => `src/content/${f}`) };
  const esbuild = createRequire(join(siteRepo, 'package.json'))('esbuild');
  const dir = join(CACHE_DIR, 'content-records', String(process.pid));
  mkdirSync(dir, { recursive: true });
  const entry = join(dir, 'entry.mjs');
  writeFileSync(entry, [
    `export { CONTENT_ENTRIES } from ${JSON.stringify(join(src, 'validate.ts'))};`,
    `export { eachRecord, fingerprint } from ${JSON.stringify(join(src, 'origin.ts'))};`,
    `export { default as proof } from ${JSON.stringify(join(src, 'origin-proof.json'))};`,
  ].join('\n'));
  const out = join(dir, 'bundle.mjs');
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, alias: { '@': join(siteRepo, 'src') }, logLevel: 'silent', absWorkingDir: siteRepo, nodePaths: [join(siteRepo, 'node_modules')] });
  const m = await import(`${pathToFileURL(out).href}?t=${Date.now()}`);
  const records = [];
  for (const [name, , data] of m.CONTENT_ENTRIES) {
    // The proof's two origin kinds: his site word for word (records), or exactly what a named, dated ruling of his set
    // (rulings, with the ruling's words).
    m.eachRecord(name, data, (key, rec) => records.push({ key, status: rec.approval?.status, pendingRuling: rec.approval?.pendingRuling ?? null, approvedBy: rec.approval?.approvedBy ?? null, fingerprint: m.fingerprint(rec), proof: m.proof.records?.[key] ?? m.proof.rulings?.[key]?.fingerprint ?? null, ruling: m.proof.rulings?.[key]?.ruling ?? null }));
  }
  return { records, provedAt: m.proof.provedAt, origin: m.proof.origin };
}
