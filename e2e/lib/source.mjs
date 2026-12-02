// Read-only scans of the site source (SITE_REPO). Nothing here writes to SITE_REPO; the only
// subprocess is `git ls-files` (read-only).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { SITE_REPO } from './site.mjs';

export const repoPath = (...p) => join(SITE_REPO, ...p);
export const exists = (...p) => existsSync(repoPath(...p));
export const read = (...p) => readFileSync(repoPath(...p), 'utf8');

// The site carries a generated copy of this suite in e2e/ (scripts/export-to-site.mjs; e2e/EXPORT.json marks it).
// Its files quote the very ids and strings these checks look for (the GA4 id in the analytics specs and the
// baseline), so they are never counted as the site's source.
const SUITE_COPY = 'e2e/';

/** The site's tracked files, without the generated copy of this suite. */
export function gitFiles() {
  const all = execFileSync('git', ['-C', SITE_REPO, 'ls-files'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
  return all.includes(`${SUITE_COPY}EXPORT.json`) ? all.filter((f) => !f.startsWith(SUITE_COPY)) : all;
}

/** Every source file under src/ with the given extensions (default ts/tsx/js/jsx). */
export function srcFiles(exts = /\.(tsx?|jsx?|mjs)$/) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (exts.test(name)) out.push(p);
    }
  };
  walk(repoPath('src'));
  return out;
}

/** Lines matching re across src files: [{ file (repo-relative), line, text }]. */
export function grep(re, exts) {
  const hits = [];
  for (const f of srcFiles(exts)) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((text, i) => { if (re.test(text)) hits.push({ file: relative(SITE_REPO, f), line: i + 1, text: text.trim().slice(0, 160) }); });
  }
  return hits;
}

export const cite = (hits, n = 3) => hits.slice(0, n).map((h) => `${h.file}:${h.line}`).join(', ');

/** JSX opening tags of the given names (multi-line aware: braces and => are skipped). */
export function jsxTags(names) {
  const out = [];
  const open = new RegExp(`<(${names.join('|')})(?=[\\s>/])`, 'g');
  for (const f of srcFiles(/\.(tsx|jsx)$/)) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(open)) {
      let depth = 0; let i = m.index + m[0].length;
      for (; i < src.length; i += 1) {
        const c = src[i];
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        else if (c === '>' && depth === 0 && src[i - 1] !== '=') break;
      }
      const text = src.slice(m.index, i + 1);
      out.push({ file: relative(SITE_REPO, f), line: src.slice(0, m.index).split('\n').length, tag: m[1], text });
    }
  }
  return out;
}

// ---- ratchet counters (guards: these counts may only go down) ----
export const RATCHETS = {
  rawImg: () => grep(/<img\b/),
  clickOnNonInteractive: () => jsxTags(['div', 'span', 'p', 'li', 'section', 'svg', 'img', 'h1', 'h2', 'h3', 'h4', 'ul', 'article']).filter((t) => /\sonClick=/.test(t.text)),
  eslintDisable: () => grep(/eslint-disable/),
  consoleLog: () => grep(/console\.log\(/),
  targetBlank: () => grep(/target=["']_blank["']|target:\s*["']_blank["']|window\.open\(/),
};
