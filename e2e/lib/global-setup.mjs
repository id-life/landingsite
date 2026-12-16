// One id per run: names the per-run response cache, the run memo and the safety stats folder.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR, SITE } from './site.mjs';

const KEEP_MS = 12 * 3600 * 1000; // a run folder is deleted only when untouched for 12 hours

export default async function globalSetup() {
  const id = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  process.env.IDLIFE_RUN_ID = process.env.IDLIFE_RUN_ID || id;
  // Prune by age, never by name, so a concurrent or in-progress run's cache and memo are never removed.
  for (const sub of ['run', 'stats']) {
    const dir = join(CACHE_DIR, sub);
    mkdirSync(dir, { recursive: true });
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      try { if (Date.now() - statSync(p).mtimeMs > KEEP_MS) rmSync(p, { recursive: true, force: true }); } catch { /* raced */ }
    }
  }
  mkdirSync(join(CACHE_DIR, 'stats', process.env.IDLIFE_RUN_ID), { recursive: true });
  if (!existsSync(join(CACHE_DIR, 'immutable'))) mkdirSync(join(CACHE_DIR, 'immutable'), { recursive: true });
  console.log(`[idlife] run ${process.env.IDLIFE_RUN_ID} against ${SITE}`);
}
