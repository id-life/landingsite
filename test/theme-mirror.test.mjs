// A6: src/motion/theme.ts copies the theme from the background layer (the source) onto the elements that read it.
// These tests drive the module's two MutationObservers on a small stand-in for the DOM (the unit tests run in Node):
// a write to the source reaches every reader, a reader that appears while a theme is held is given it, one that stops
// reading gives it back, and a reader that appeared while no theme was held (nothing watched the page then) is found
// when the next theme is written, even by a single write such as the phone deck's first, instant theme.
import { afterEach, describe, expect, test, vi } from 'vitest';

/** A stand-in DOM: elements with a class, an inline style, children, and the observers watching them. */
function fakeDom() {
  const observers = new Set();
  const queue = (observer, record) => observer.records.push(record);
  const notify = (element, record) => {
    for (const observer of observers) {
      for (const [target, options] of observer.targets) {
        const inside = target === element || (options.subtree && target.contains(element));
        if (!inside) continue;
        if (record.type === 'attributes' && options.attributes && options.attributeFilter.includes(record.attributeName))
          queue(observer, record);
        if (record.type === 'childList' && options.childList) queue(observer, record);
      }
    }
  };

  class FakeElement {
    constructor(className = '', attributes = {}) {
      this.className = className;
      this.attributes = attributes;
      this.children = [];
      this.parent = null;
      const values = new Map();
      const changed = () => notify(this, { type: 'attributes', target: this, attributeName: 'style' });
      this.style = {
        values,
        getPropertyValue: (name) => values.get(name) ?? '',
        setProperty: (name, value) => {
          values.set(name, value);
          changed();
        },
        removeProperty: (name) => {
          values.delete(name);
          changed();
        },
      };
    }
    get isConnected() {
      return body.contains(this);
    }
    contains(other) {
      for (let node = other; node; node = node.parent) if (node === this) return true;
      return false;
    }
    descendants() {
      return this.children.flatMap((child) => [child, ...child.descendants()]);
    }
    /** The selectors theme.ts uses: `.class`, `[attribute*="part"]` and `[data-theme-source]`. */
    matches(list) {
      return list.split(',').some((selector) => {
        if (selector.startsWith('.')) return this.className.split(' ').includes(selector.slice(1));
        const has = selector.match(/^\[([\w-]+)\]$/);
        if (has) return has[1] in this.attributes;
        const [, attribute, part] = selector.match(/^\[([\w-]+)\*="(.+)"\]$/);
        const value = attribute === 'class' ? this.className : this.attributes[attribute];
        return typeof value === 'string' && value.includes(part);
      });
    }
    querySelectorAll(list) {
      return this.descendants().filter((element) => element.matches(list));
    }
    querySelector(list) {
      return this.querySelectorAll(list)[0] ?? null;
    }
    append(child) {
      child.parent = this;
      this.children.push(child);
      notify(this, { type: 'childList', target: this, addedNodes: [child] });
    }
    remove() {
      const parent = this.parent;
      parent.children = parent.children.filter((child) => child !== this);
      this.parent = null;
      notify(parent, { type: 'childList', target: parent, addedNodes: [] });
    }
    setClass(className) {
      this.className = className;
      notify(this, { type: 'attributes', target: this, attributeName: 'class' });
    }
  }

  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.records = [];
      this.targets = [];
      observers.add(this);
    }
    observe(target, options) {
      this.targets.push([target, options]);
    }
    disconnect() {
      this.targets = [];
      this.records = [];
      observers.delete(this);
    }
  }

  const body = new FakeElement();
  const html = new FakeElement();
  const document = {
    body,
    documentElement: html,
    querySelector: (list) => body.querySelector(list),
    querySelectorAll: (list) => body.querySelectorAll(list),
  };
  /** The microtask checkpoint: every observer with records is called, in the order they were created. */
  const flush = () => {
    for (const observer of [...observers]) {
      const records = observer.records;
      observer.records = [];
      if (records.length) observer.callback(records);
    }
  };
  return { FakeElement, FakeMutationObserver, document, body, flush };
}

describe('the theme is mirrored from the background layer onto its readers', () => {
  const setup = async () => {
    const dom = fakeDom();
    vi.stubGlobal('document', dom.document);
    vi.stubGlobal('MutationObserver', dom.FakeMutationObserver);
    vi.stubGlobal('Element', dom.FakeElement);
    vi.stubGlobal('HTMLElement', dom.FakeElement);
    vi.stubGlobal('SVGElement', class {});
    vi.resetModules();
    const theme = await import('@/motion/theme');
    const source = new dom.FakeElement('base-background base-background1', { 'data-theme-source': '' });
    dom.body.append(source);
    return { ...dom, theme, source };
  };
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('a write to the source reaches the readers of that variable in the same checkpoint, and only them', async () => {
    const { FakeElement, body, flush, theme, source } = await setup();
    const text = new FakeElement('nav-item text-foreground');
    const fill = new FakeElement('', { fill: 'var(--background)' });
    const other = new FakeElement('text-white');
    for (const element of [text, fill, other]) body.append(element);
    expect(theme.themeSource()).toBe(source);
    source.style.setProperty('--foreground', 'rgb(1, 2, 3)');
    source.style.setProperty('--background', 'rgb(4, 5, 6)');
    flush();
    expect(Object.fromEntries(text.style.values)).toEqual({ '--foreground': 'rgb(1, 2, 3)' });
    expect(Object.fromEntries(fill.style.values)).toEqual({ '--background': 'rgb(4, 5, 6)' });
    expect(other.style.values.size).toBe(0);
    // body's own background is painted with the colour, not given the variable.
    expect(Object.fromEntries(body.style.values)).toEqual({ 'background-color': 'rgb(4, 5, 6)' });
  });

  test('a reader that appears while a theme is held is given it; one that stops reading gives it back', async () => {
    const { FakeElement, body, flush, theme, source } = await setup();
    theme.themeSource();
    source.style.setProperty('--foreground', 'red');
    flush();
    const late = new FakeElement('wrapper');
    const inner = new FakeElement('text-foreground/50');
    late.children.push(inner);
    inner.parent = late;
    body.append(late);
    flush();
    expect(inner.style.getPropertyValue('--foreground')).toBe('red');
    inner.setClass('text-white');
    flush();
    expect(inner.style.getPropertyValue('--foreground')).toBe('');
  });

  test('a reader that appeared while no theme was held is found by the next single write', async () => {
    const { FakeElement, body, flush, theme, source } = await setup();
    const header = new FakeElement('text-foreground');
    body.append(header);
    theme.themeSource();
    source.style.setProperty('--foreground', 'red');
    flush();
    expect(header.style.getPropertyValue('--foreground')).toBe('red');
    // The theme is taken back (a deck's timelines reverted): nothing is held, so nothing watches the page.
    source.style.removeProperty('--foreground');
    flush();
    expect(header.style.getPropertyValue('--foreground')).toBe('');
    // A reader mounts meanwhile, then the next deck sets its first theme with one write.
    const section = new FakeElement('fill-foreground');
    body.append(section);
    source.style.setProperty('--foreground', 'blue');
    flush();
    expect(header.style.getPropertyValue('--foreground')).toBe('blue');
    expect(section.style.getPropertyValue('--foreground')).toBe('blue');
  });

  test('without the background layer the theme stays on <html>, as before', async () => {
    const dom = fakeDom();
    vi.stubGlobal('document', dom.document);
    vi.stubGlobal('MutationObserver', dom.FakeMutationObserver);
    vi.resetModules();
    const theme = await import('@/motion/theme');
    expect(theme.themeSource()).toBe(dom.document.documentElement);
  });
});
