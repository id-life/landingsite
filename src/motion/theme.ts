/**
 * Where the section theme lives while it moves (A6).
 *
 * The section themes (src/styles/tokens.ts `themes`) are custom properties tweened by GSAP: the laptop deck's scrubbed
 * section timelines (src/hooks/anim/useHomeAnimations.tsx) and the phone deck's theme turns
 * (src/hooks/useMobileThemeTransition.ts). They were tweened on <html>, and custom properties inherit, so every frame
 * of a fade restyled the whole document: about 3,000 elements, 11 ms per frame on an M2 Max and several times that on
 * a phone, for every section step. Only about 90 elements read them.
 *
 * So the tweens move the variables on one leaf element, the page's background layer (Background.tsx, the element
 * marked data-theme-source; it draws the gradient from them itself), and this module mirrors each change onto the
 * elements that read the variables, in the same frame: a MutationObserver on the source's style attribute is called
 * before the browser restyles and paints, after every write, however it was made (a tween, a set, a scrubbed
 * timeline rendered by a refresh without callbacks, a revert). Every reader therefore has, frame by frame, the value
 * <html> would have given it, and the restyle covers the readers' own subtrees (about 400 elements) instead of the
 * document. <html> keeps the stylesheet's values (the light theme) and is never written. A reader that mounts or gains
 * its class later is given the current values by a second observer before it is painted. The page's own background
 * (body, `background: var(--background)` in the experience's style) is given the colour directly: the variable written
 * on body would restyle the document again. Inline custom properties are all this needs, so it behaves the same in
 * every browser.
 */

/** Every variable a section theme sets (src/styles/tokens.ts `themes`, plus the gradient's stop and angle). */
export const THEME_VARIABLES = [
  '--gradient-from',
  '--gradient-via',
  '--gradient-to',
  '--background',
  '--foreground',
  '--subscribe-border',
  '--subscribe-bg',
  '--gradient-via-percent',
  '--gradient-rotate',
] as const;

/**
 * The elements whose own style reads a theme variable: the background layers, the nav items' underline
 * (globals.css), any colour utility or arbitrary value naming the foreground, the background, the subscribe box or the
 * gradient (any variant: `hover:`, `group-hover:`, `/50`), SVG paint attributes and inline styles that name them.
 * test/theme-readers.test.mjs checks that every reader in src is matched. Matching a few elements that read nothing
 * only costs their restyle.
 */
export const THEME_READERS = [
  '.base-background1',
  '.nav-item',
  '.nav-page-item',
  '[class*="foreground"]',
  '[class*="bg-background"]',
  '[class*="--subscribe-"]',
  '[class*="--gradient-"]',
  '[fill*="--foreground"]',
  '[stroke*="--foreground"]',
  '[fill*="--background"]',
  '[stroke*="--background"]',
  '[style*="var(--foreground"]',
  '[style*="var(--background"]',
  '[style*="var(--subscribe-"]',
  '[style*="var(--gradient-"]',
].join(',');

type ThemeValues = Record<(typeof THEME_VARIABLES)[number], string>;

const EMPTY = Object.fromEntries(THEME_VARIABLES.map((name) => [name, ''])) as ThemeValues;

/** What the source holds (its own inline values; '' where it holds none and the stylesheet's value applies). */
export function readTheme(style: Pick<CSSStyleDeclaration, 'getPropertyValue'>): ThemeValues {
  return Object.fromEntries(THEME_VARIABLES.map((name) => [name, style.getPropertyValue(name).trim()])) as ThemeValues;
}

/** The variables whose value differs between two readings. */
export function changedVariables(before: ThemeValues, after: ThemeValues) {
  return THEME_VARIABLES.filter((name) => before[name] !== after[name]);
}

/** Writes the given variables onto an element's inline style (removing those the source does not hold). */
export function writeTheme(
  style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>,
  values: ThemeValues,
  names: readonly (typeof THEME_VARIABLES)[number][] = THEME_VARIABLES,
) {
  for (const name of names) {
    const value = values[name];
    if (value) style.setProperty(name, value);
    else style.removeProperty(name);
  }
}

let source: HTMLElement | null = null;
let watchingSource: MutationObserver | null = null;
let current: ThemeValues = EMPTY;
let readers: Element[] | null = null;
let watchingReaders: MutationObserver | null = null;

const holdsTheme = (values: ThemeValues) => THEME_VARIABLES.some((name) => values[name] !== '');

function allReaders() {
  readers ??= Array.from(document.querySelectorAll(THEME_READERS)).filter((element) => element !== source);
  return readers;
}

/** The page background (body's `background: var(--background)`), as a colour, not the inherited variable. */
function paintPage(values: ThemeValues) {
  const background = values['--background'];
  if (background) document.body.style.setProperty('background-color', background);
  else document.body.style.removeProperty('background-color');
}

/** Gives readers that appeared (mounted, or given a reader class) the current values, before they are painted. */
function onReadersMutated(records: MutationRecord[]) {
  const found = new Set<Element>();
  for (const record of records) {
    if (record.type === 'attributes') {
      if (record.target instanceof Element && record.target.matches(THEME_READERS)) found.add(record.target);
      continue;
    }
    for (const node of record.addedNodes) {
      if (!(node instanceof Element)) continue;
      if (node.matches(THEME_READERS)) found.add(node);
      for (const element of node.querySelectorAll(THEME_READERS)) found.add(element);
    }
  }
  found.delete(source as Element);
  if (!found.size) return;
  readers = null;
  for (const element of found)
    if (element instanceof HTMLElement || element instanceof SVGElement) writeTheme(element.style, current);
}

/** Copies the source's values to every reader (only the variables that changed) and keeps later readers in step. */
function mirror() {
  if (!source) return;
  const next = readTheme(source.style);
  const names = changedVariables(current, next);
  if (!names.length) return;
  current = next;
  for (const element of allReaders()) {
    if (!element.isConnected) {
      readers = null;
      continue;
    }
    if (element instanceof HTMLElement || element instanceof SVGElement) writeTheme(element.style, next, names);
  }
  if (names.includes('--background')) paintPage(next);
  // Readers that mount later inherit <html>'s values unless they are given these; with nothing held they need nothing.
  if (holdsTheme(next) && !watchingReaders) {
    readers = null;
    watchingReaders = new MutationObserver(onReadersMutated);
    watchingReaders.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  } else if (!holdsTheme(next) && watchingReaders) {
    watchingReaders.disconnect();
    watchingReaders = null;
  }
}

/**
 * The element the section themes are tweened on: the page's background layer (data-theme-source), mirrored onto the
 * readers from the first call on. <html> only if the layer is missing, which leaves the old behaviour.
 */
export function themeSource(): HTMLElement {
  if (source?.isConnected) return source;
  const element = document.querySelector<HTMLElement>('[data-theme-source]');
  if (!element) return document.documentElement;
  source = element;
  readers = null;
  watchingSource?.disconnect();
  watchingSource = new MutationObserver(mirror);
  watchingSource.observe(element, { attributes: true, attributeFilter: ['style'] });
  mirror();
  return element;
}
