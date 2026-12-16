// Run-scoped memo on disk. Playwright restarts a worker after every failed test, and @target tests
// fail by design, so worker-scoped caches would be thrown away after each target. Measurements that
// several tests share (a cold first visit, an axe run, a sweep measurement) are stored as JSON under
// .cache/run/<run id>/memo/ and reused by any worker of the same run. A failed measurement is not stored.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { CACHE_DIR } from './site.mjs';

const dir = () => join(CACHE_DIR, 'run', process.env.IDLIFE_RUN_ID || 'adhoc', 'memo');
const inMemory = new Map();

export async function runMemo(key, fn) {
  if (inMemory.has(key)) return inMemory.get(key);
  const file = join(dir(), `${createHash('sha1').update(key).digest('hex')}.json`);
  if (existsSync(file)) {
    try { const v = JSON.parse(readFileSync(file, 'utf8')); inMemory.set(key, Promise.resolve(v)); return v; } catch { /* partial: recompute */ }
  }
  const p = (async () => {
    const v = await fn();
    mkdirSync(dir(), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(v));
    renameSync(tmp, file);
    return v;
  })();
  inMemory.set(key, p);
  try { return await p; } catch (e) { inMemory.delete(key); throw e; }
}
