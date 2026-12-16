// Wave-0 roadmap items checked in the site source (SITE_REPO, read-only): CON-12 logo timer, ENG-06 HTML
// sinks, ENG-12 agent docs, ENG-13 patched dependencies. The wave gate links items to these exact titles.
import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { cite, exists, grep, read, repoPath, srcFiles } from '../../lib/source.mjs';
import { SITE_REPO } from '../../lib/site.mjs';

const semver = (v) => String(v ?? '').replace(/^[^\d]*/, '').split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
const gte = (a, b) => { const x = semver(a); const y = semver(b); for (let i = 0; i < 3; i += 1) { if (x[i] !== y[i]) return x[i] > y[i]; } return true; };

test.describe('wave 0 source checks', () => {
  test('[CON] no setInterval in src switches the logo language', { tag: '@target', annotation: [...finding('CON-12: setInterval(() => switchLogo(), 8000) in Logo.tsx'), ...plan('CON-12')] }, async () => {
    const hits = grep(/setInterval\([^;]*switchLogo/);
    expect(hits.length, measured(`${hits.length} (${cite(hits)})`, '0')).toBe(0);
  });

  test('[ENG] every rehypeRaw is followed by rehypeSanitize, and no JSON-LD uses bare JSON.stringify', { tag: '@target', annotation: [...finding('ENG-06: rehype-raw with no sanitiser; 16 JSON-LD blocks via dangerouslySetInnerHTML + JSON.stringify', 'quality-hygiene-a11y#11'), ...plan('ENG-06')] }, async () => {
    const unsanitised = [];
    for (const f of srcFiles()) {
      const s = read(relative(SITE_REPO, f));
      // Every use of rehypeRaw in a plugin list (a JSX prop or a shared constant), not imports or comments:
      // the rest of its enclosing [...] must contain rehypeSanitize.
      for (const m of s.matchAll(/\brehypeRaw\b/g)) {
        const lineStart = s.lastIndexOf('\n', m.index) + 1;
        const line = s.slice(lineStart, s.indexOf('\n', m.index) === -1 ? undefined : s.indexOf('\n', m.index));
        if (/^\s*(import|\/\/|\*)/.test(line)) continue;
        let depth = 0; let end = m.index;
        for (; end < s.length; end += 1) { const ch = s[end]; if (ch === '[') depth += 1; else if (ch === ']') { if (depth === 0) break; depth -= 1; } else if (ch === ';' || (ch === ')' && depth === 0)) break; }
        if (!/\brehypeSanitize\b/.test(s.slice(m.index, end))) unsanitised.push(`${relative(SITE_REPO, f)}:${s.slice(0, m.index).split('\n').length}`);
      }
    }
    const ld = grep(/dangerouslySetInnerHTML=\{\{\s*__html:\s*JSON\.stringify/);
    expect({ raw: unsanitised.length, ld: ld.length }, measured(`${unsanitised.length} rehypeRaw without a later rehypeSanitize (${unsanitised.slice(0, 3).join(', ')}); ${ld.length} dangerouslySetInnerHTML={{ __html: JSON.stringify (${cite(ld)})`, '0 and 0')).toEqual({ raw: 0, ld: 0 });
  });

  test('[ENG] CLAUDE.md commands exist in package.json, it has no stale guidance, and its page list matches src/app', { tag: '@target', annotation: [...finding('ENG-12: CLAUDE.md documents npm run lint --fix ., an About page, window.api'), ...plan('ENG-12')] }, async () => {
    expect(exists('CLAUDE.md'), 'CLAUDE.md exists in the site repo').toBe(true);
    const md = read('CLAUDE.md');
    const scripts = Object.keys(JSON.parse(read('package.json')).scripts ?? {});
    // The commands section: every fenced block under the first "## ...Commands" heading.
    const section = (md.split(/^## /m).find((s) => /^[^\n]*commands/i.test(s)) ?? '');
    const cmds = [...section.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].flatMap((m) => m[1].split('\n')).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);
    const missing = cmds.map((c) => c.match(/^npm (?:run )?([\w:-]+)/)).filter(Boolean).map((m) => m[1]).filter((n) => !['install', 'ci', 'i'].includes(n) && !scripts.includes(n));
    const stale = [/window\.api/.test(md) && 'window.api', /lint --fix \./.test(md) && "'lint --fix .'"].filter(Boolean);
    // Pages named in CLAUDE.md vs top-level routable segments under src/app (a directory with a page.tsx,
    // not private (_x); route groups (x) are transparent).
    const routes = new Set();
    const walk = (d, segs) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n); if (!statSync(p).isDirectory() || n.startsWith('_') || n === 'api') continue;
        const next = /^\(.*\)$/.test(n) ? segs : [...segs, n];
        if (existsSync(join(p, 'page.tsx'))) routes.add(next[0] ?? 'home');
        walk(p, next);
      }
    };
    if (existsSync(repoPath('src', 'app', 'page.tsx'))) routes.add('home');
    walk(repoPath('src', 'app'), []);
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const pagesLine = (md.match(/\*\*Pages:?\*\*[\s\S]*?\n\s*-\s*([^\n]+)/i) ?? [])[1] ?? '';
    const named = pagesLine.replace(/\([^)]*\)/g, '').split(',').map((x) => norm(x.replace(/`[^`]*`/g, ''))).filter(Boolean);
    const routeNames = new Set([...routes].map(norm));
    const notRoutable = named.filter((n) => !routeNames.has(n));
    const undocumented = [...routeNames].filter((r) => !named.includes(r));
    const r = { missing: missing.length, stale: stale.length, notRoutable: notRoutable.length, undocumented: undocumented.length };
    expect(r, measured(`commands not in package.json: ${missing.join(', ') || '-'}; stale: ${stale.join(', ') || '-'}; listed but not routable: ${notRoutable.join(', ') || '-'}; routable but not listed: ${undocumented.join(', ') || '-'}`, 'all 0')).toEqual({ missing: 0, stale: 0, notRoutable: 0, undocumented: 0 });
  });

  // Floors from the advisories in RUN/probes/ENG/npm-audit-2026-11-15.json (the item's evidence): axios
  // vulnerable through 1.19.0, lodash-es through 4.17.23, react-use through 17.6.0 (js-cookie), swiper
  // below 12.1.2 (GHSA-hmx5-qpq5-p643), @sentry/nextjs below 9.47.2 (GHSA-mchm-gjx6-7h55), echarts below
  // 6.1.0 (or removed, the item's proposal, since only dead code imports it).
  test('[ENG] the lockfile pins patched axios, lodash-es, react-use, swiper, Sentry for Next.js and echarts, and Dependabot is configured', { tag: '@target', annotation: [...finding('ENG-13: 67 vulnerable packages; nothing updates dependencies'), ...plan('ENG-13')] }, async () => {
    const lock = JSON.parse(read('package-lock.json'));
    const FLOOR = { axios: '1.19.1', 'lodash-es': '4.17.24', 'react-use': '17.6.1', swiper: '12.1.2', '@sentry/nextjs': '9.47.2', echarts: '6.1.0' };
    const bad = [];
    for (const [name, floor] of Object.entries(FLOOR)) {
      const v = lock.packages?.[`node_modules/${name}`]?.version;
      if (v === undefined) { if (name !== 'echarts') bad.push(`${name} missing`); continue; }
      if (!gte(v, floor)) bad.push(`${name} ${v} < ${floor}`);
    }
    const dependabot = exists('.github', 'dependabot.yml') || exists('.github', 'dependabot.yaml');
    expect({ bad: bad.length, dependabot }, measured(`${bad.join(', ') || 'all patched'}; .github/dependabot.yml ${dependabot ? 'present' : 'absent'}`, 'all at or above the floor, dependabot present')).toEqual({ bad: 0, dependabot: true });
  });

  // JSX opening tags (attribute text may contain "=>" from inline handlers, but never a bare ">").
  const TAGS = (src) => [...src.matchAll(/<([A-Za-z][\w.]*)((?:[^>=]|=(?!>)|=>)*?)(\/?)>/g)].map((m) => ({ name: m[1], attrs: m[2], selfClosing: m[3] === '/', index: m.index }));

  test('[SEO] no element is both sr-only and aria-hidden, and no inline zero-height overflow-hidden wrapper holds text', { tag: '@target', annotation: [...finding('SEO-02: hidden SEO layers: aria-hidden sr-only blocks and zero-height wrappers filled with text', 'seo-geo-code#2, seo-geo-code#8'), ...plan('SEO-02')] }, async () => {
    const both = []; const zero = [];
    for (const f of srcFiles(/\.(tsx|jsx)$/)) {
      const src = read(relative(SITE_REPO, f));
      for (const t of TAGS(src)) {
        const line = `${relative(SITE_REPO, f)}:${src.slice(0, t.index).split('\n').length}`;
        if (/\bsr-only\b/.test(t.attrs) && /aria-hidden(?!=\{false\})/.test(t.attrs)) both.push(line);
        const style = (t.attrs.match(/style=\{\{([\s\S]*?)\}\}/) ?? [])[1] ?? '';
        if (!t.selfClosing && /\bheight:\s*['"]?0(px)?['"]?\s*[,}]?/.test(style) && /overflow:\s*['"]hidden['"]/.test(style)) zero.push(line);
      }
    }
    expect({ both: both.length, zero: zero.length }, measured(`${both.length} sr-only + aria-hidden elements (${both.slice(0, 3).join(', ')}); ${zero.length} inline height:0 + overflow:hidden wrappers (${zero.slice(0, 3).join(', ')})`, '0 and 0')).toEqual({ both: 0, zero: 0 });
  });
});
