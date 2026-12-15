// A6: the section themes are tweened on the background layer and mirrored onto the elements that read them
// (src/motion/theme.ts), not tweened on <html>, where every frame of a fade restyled the whole document. An element
// that reads a theme variable but is not matched by THEME_READERS would keep the stylesheet's light values through
// every fade, so these tests find every reader in src and check that it is matched, or painted directly (body).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { changedVariables, readTheme, THEME_READERS, THEME_VARIABLES, writeTheme } from '@/motion/theme';
import { themes } from '@/styles/tokens';
import { THEME_TRANSITIONS } from '@/utils/gsap-config';
import { BACKGROUND_COLORS } from '@/constants/config';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const SKIP = /(^|\/)(tokens\.(ts|css)|theme\.ts)$/;
const files = walk(join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f) && !SKIP.test(f));
const names = THEME_VARIABLES.map((v) => v.slice(2));
/** A read of a theme variable (not a declaration of one): var(--foreground), var(--gradient-via) but not --gradient-via-percent. */
const VAR_READ = new RegExp(`var\\(--(?:${names.join('|')})(?![\\w-])`);
/** A colour utility made from the theme colours (tailwind.config.ts: background, foreground), with any variant. */
const UTILITY =
  /(?<![\w-])(?:[^\s"'`]+:)?(?:text|bg|fill|stroke|border(?:-[trblxy])?|outline|ring|decoration|divide|placeholder|caret|accent|shadow|from|via|to)-(?:foreground|background)(?:\/\d+)?(?![\w-])/g;
const selectors = THEME_READERS.split(',');

/** The rule a CSS declaration sits in: the nearest line above that opens a block. */
function ruleOf(lines, index) {
  const path = [];
  let depth = 0;
  for (let i = index; i >= 0; i--) {
    const line = lines[i];
    depth += (line.match(/\}/g) || []).length;
    const opens = (line.match(/\{/g) || []).length;
    if (opens && i !== index) {
      if (depth === 0) {
        // A selector list may run over several lines (`.a,` then `.b {`).
        let selector = line.replace(/\{.*$/, '').trim();
        for (let j = i - 1; j >= 0 && /,\s*$/.test(lines[j]); j--) selector = `${lines[j].trim()} ${selector}`;
        path.unshift(selector);
      } else depth -= Math.min(depth, opens);
    }
  }
  return path.filter(Boolean).join(' > ');
}

/** Every rule of a stylesheet (a .css file, or a component's <style> text) that reads a theme variable. */
function cssReaders() {
  const found = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const css = file.endsWith('.css') || /<style>\{/.test(text);
    if (!css) continue;
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      // Any line of a declaration (a gradient's stops sit on lines of their own).
      if (VAR_READ.test(line)) found.push(`${relative(ROOT, file)}: ${ruleOf(lines, i)}`);
    });
  }
  return found;
}

describe('every reader of a theme variable is mirrored', () => {
  test('the stylesheet rules that read one are the known ones, each matched by THEME_READERS or painted directly', () => {
    // A new rule here needs its element in THEME_READERS (src/motion/theme.ts), or it keeps the light theme.
    // body is painted with the colour itself (paintPage): the variable written on body would restyle the document.
    const KNOWN = {
      'src/styles/globals.css: @layer base > .base-background1': '.base-background1',
      'src/styles/globals.css: @layer components > .nav-item, .nav-page-item > &::after': '.nav-item',
      'src/app/(home)/_components/Style.tsx: body': 'body',
      // The news pages: no experience, so no theme moves there.
      'src/app/news/_components/NewsStyle.tsx: body': 'body',
    };
    const found = [...new Set(cssReaders())];
    expect(found.sort()).toEqual(Object.keys(KNOWN).sort());
    for (const reader of Object.values(KNOWN)) expect(reader === 'body' || selectors.includes(reader)).toBe(true);
  });

  test('every utility and attribute that reads one in a component is matched by a substring selector', () => {
    const unmatched = [];
    for (const file of files.filter((f) => /\.tsx?$/.test(f))) {
      const text = readFileSync(file, 'utf8');
      if (/<style>\{/.test(text)) continue;
      for (const [token] of text.matchAll(UTILITY)) {
        if (!/foreground|bg-background/.test(token)) unmatched.push(`${relative(ROOT, file)}: ${token}`);
      }
      for (const [token, attribute] of text.matchAll(/([\w-]+)=["{][^"}]*var\(--([\w-]+)/g)) {
        if (!names.includes(token.match(/var\(--([\w-]+)/)[1])) continue;
        // className tokens are matched by [class*=…], paint attributes by [fill*=…] / [stroke*=…], style by [style*=…].
        if (!['className', 'fill', 'stroke', 'style'].includes(attribute)) unmatched.push(`${relative(ROOT, file)}: ${token}`);
      }
      for (const [token] of text.matchAll(/[^\s"'`]*var\(--(?:subscribe-[\w-]+|gradient-[\w-]+)\)[^\s"'`]*/g)) {
        if (!/--subscribe-|--gradient-/.test(token)) unmatched.push(`${relative(ROOT, file)}: ${token}`);
      }
    }
    expect(unmatched).toEqual([]);
  });

  test('THEME_VARIABLES are every variable a section theme sets, on both decks', () => {
    const set = new Set([...Object.values(THEME_TRANSITIONS), ...Object.values(BACKGROUND_COLORS)].flatMap(Object.keys));
    for (const theme of Object.values(themes)) for (const name of Object.keys(theme)) set.add(name);
    expect([...set].sort()).toEqual([...THEME_VARIABLES].sort());
  });
});

describe('mirroring helpers', () => {
  const fakeStyle = (values = {}) => {
    const map = new Map(Object.entries(values));
    return {
      map,
      getPropertyValue: (name) => map.get(name) ?? '',
      setProperty: (name, value) => map.set(name, value),
      removeProperty: (name) => void map.delete(name),
    };
  };

  test('reads what the source holds, blank where the stylesheet applies', () => {
    const values = readTheme(fakeStyle({ '--foreground': ' #ffffff ', '--background': '#000000' }));
    expect(values['--foreground']).toBe('#ffffff');
    expect(values['--background']).toBe('#000000');
    expect(values['--gradient-from']).toBe('');
  });

  test('writes only what changed, and removes what the source no longer holds', () => {
    const before = readTheme(fakeStyle({ '--foreground': '#000000', '--gradient-rotate': '90deg' }));
    const after = readTheme(fakeStyle({ '--foreground': 'rgba(12,12,12,1)' }));
    const names = changedVariables(before, after);
    expect(names).toEqual(['--foreground', '--gradient-rotate']);
    const reader = fakeStyle({ '--foreground': '#000000', '--gradient-rotate': '90deg', '--subscribe-bg': 'kept' });
    writeTheme(reader, after, names);
    expect(Object.fromEntries(reader.map)).toEqual({ '--foreground': 'rgba(12,12,12,1)', '--subscribe-bg': 'kept' });
  });
});
