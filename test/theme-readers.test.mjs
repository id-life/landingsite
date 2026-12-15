// A6: the section themes are tweened on the background layer and mirrored onto the elements that read them
// (src/motion/theme.ts), not tweened on <html>, where every frame of a fade restyled the whole document. Each reader is
// given only the variables of the groups it matches (THEME_READER_GROUPS); an element that reads a theme variable but
// is not matched by that variable's group would keep the stylesheet's light value through every fade, so these tests
// find every reader in src and check that it is matched by the group of each variable it reads, or painted directly
// (body).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  changedVariables,
  readTheme,
  THEME_READER_GROUPS,
  THEME_READERS,
  THEME_VARIABLES,
  variablesReadBy,
  writeTheme,
} from '@/motion/theme';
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
const groupOf = (variable) => THEME_READER_GROUPS.find((group) => group.variables.includes(variable));
/** A group's substring selectors, as [attribute, substring]. */
const substrings = (group) =>
  group.selectors.flatMap((selector) => {
    const match = selector.match(/^\[([\w-]+)\*="(.+)"\]$/);
    return match ? [[match[1], match[2]]] : [];
  });
/** Whether an element whose `attribute` holds `value` is given `variable` (matched by that variable's group). */
const given = (variable, attribute, value) =>
  substrings(groupOf(variable)).some(([name, part]) => name === attribute && value.includes(part));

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

/** Every rule of a stylesheet (a .css file, or a component's <style> text) that reads a theme variable, with it. */
function cssReaders() {
  const found = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const css = file.endsWith('.css') || /<style>\{/.test(text);
    if (!css) continue;
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      // Any line of a declaration (a gradient's stops sit on lines of their own).
      for (const [read] of line.matchAll(new RegExp(VAR_READ, 'g')))
        found.push([`${relative(ROOT, file)}: ${ruleOf(lines, i)}`, read.slice(4)]);
    });
  }
  return found;
}

describe('every reader of a theme variable is mirrored', () => {
  test("the stylesheet rules that read one are the known ones, each matched by its variables' groups or painted directly", () => {
    // A new rule here needs its element in the group of each variable it reads (THEME_READER_GROUPS in
    // src/motion/theme.ts), or it keeps the light theme. body is painted with the colour itself (paintPage): the
    // variable written on body would restyle the document again.
    const KNOWN = {
      'src/styles/globals.css: @layer base > .base-background1': '.base-background1',
      'src/styles/globals.css: @layer components > .nav-item, .nav-page-item > &::after': '.nav-item',
      'src/app/(home)/_components/Style.tsx: body': 'body',
      // The news pages: no experience, so no theme moves there.
      'src/app/news/_components/NewsStyle.tsx: body': 'body',
    };
    const found = cssReaders();
    expect([...new Set(found.map(([rule]) => rule))].sort()).toEqual(Object.keys(KNOWN).sort());
    for (const [rule, variable] of found) {
      const reader = KNOWN[rule];
      if (reader === 'body') expect(variable).toBe('--background');
      else expect(groupOf(variable).selectors).toContain(reader);
    }
    expect(selectors).toContain('.nav-page-item');
  });

  test("every utility and attribute that reads one in a component is matched by that variable's group", () => {
    const unmatched = [];
    for (const file of files.filter((f) => /\.tsx?$/.test(f))) {
      const text = readFileSync(file, 'utf8');
      if (/<style>\{/.test(text)) continue;
      const where = (token) => `${relative(ROOT, file)}: ${token}`;
      for (const [token] of text.matchAll(UTILITY)) {
        const variable = /-foreground/.test(token) ? '--foreground' : '--background';
        if (!given(variable, 'class', token)) unmatched.push(where(token));
      }
      // Any other read: a paint attribute (fill="var(--foreground)"), else a class token (text-[var(--foreground)]).
      for (const match of text.matchAll(/(?:([\w-]+)=")?([^\s"'`]*var\(--([\w-]+)\)[^\s"'`]*)/g)) {
        const [, attribute, token, name] = match;
        const variable = `--${name}`;
        if (!THEME_VARIABLES.includes(variable)) continue;
        if (attribute && !['fill', 'stroke', 'className'].includes(attribute)) unmatched.push(where(`${attribute}=${token}`));
        else if (!given(variable, attribute && attribute !== 'className' ? attribute : 'class', token))
          unmatched.push(where(token));
      }
    }
    expect(unmatched).toEqual([]);
  });

  test('a reader is given the variables of each group it matches, and nothing else', () => {
    const element = (classes, attributes = {}) => ({
      matches: (list) =>
        list.split(',').some((selector) => {
          if (selector.startsWith('.')) return classes.split(' ').includes(selector.slice(1));
          const [, attribute, part] = selector.match(/^\[([\w-]+)\*="(.+)"\]$/);
          const value = attribute === 'class' ? classes : attributes[attribute];
          return typeof value === 'string' && value.includes(part);
        }),
    });
    expect(variablesReadBy(element('nav-item'))).toEqual(['--foreground']);
    expect(variablesReadBy(element('text-foreground/50 hover:bg-background'))).toEqual(['--foreground', '--background']);
    expect(variablesReadBy(element('border-[var(--subscribe-border)] text-[var(--foreground)]'))).toEqual([
      '--foreground',
      '--subscribe-border',
      '--subscribe-bg',
    ]);
    expect(variablesReadBy(element('', { fill: 'var(--foreground)' }))).toEqual(['--foreground']);
    expect(variablesReadBy(element('base-background1'))).toEqual([
      '--gradient-from',
      '--gradient-via',
      '--gradient-to',
      '--gradient-via-percent',
      '--gradient-rotate',
    ]);
    expect(variablesReadBy(element('text-white'))).toEqual([]);
    // Every variable is some group's, and only one's.
    expect(THEME_READER_GROUPS.flatMap((group) => group.variables).sort()).toEqual([...THEME_VARIABLES].sort());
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
