// SEO-02: the first screen's h1 carries text, his site's own h1 on / ("Immortal Dragons 不朽真龙"), read once (the
// wordmark pictures are hidden from assistive technology) and with no hover tooltip (no SVG <title>, no title
// attribute).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createStore, Provider } from 'jotai';
import { usePathname } from 'next/navigation';
import { currentPageAtom, initialRouteHandledAtom, mobileCurrentPageAtom } from '@/atoms/nav';
import { NAV } from '@/components/nav/nav';
import { describe, expect, test, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/') }));
vi.mock('@/../public/svgs/logo-en.svg?component', () => ({ default: () => null }));
vi.mock('@/../public/svgs/main-description.svg?component', () => ({ default: () => null }));

describe('hero heading', () => {
  test('the h1 on / has his text, once, and makes no tooltip', async () => {
    const { default: HeroPoster } = await import('@/components/gl/HeroPoster');
    const html = renderToStaticMarkup(createElement(HeroPoster, { phone: false }));
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    expect(h1).not.toBeNull();
    expect(h1[1].replace(/<[^>]+>/g, '')).toBe('Immortal Dragons 不朽真龙');
    expect(html).not.toMatch(/<title>|\stitle="/);
    expect((html.match(/<svg[^>]*aria-hidden="true"/g) ?? []).length).toBe(2);
    expect(html).not.toContain('aria-label="Immortal Dragons');
  });

  test.each([false, true])(
    'the poster is drawn for the section on screen, even when the pathname is stale (phone=%s)',
    async (phone) => {
      const { default: HeroPoster } = await import('@/components/gl/HeroPoster');
      const store = createStore();
      const render = (path) => {
        usePathname.mockReturnValueOnce(path);
        return renderToStaticMarkup(createElement(Provider, { store }, createElement(HeroPoster, { phone })));
      };
      // The server renders the direct URL before the deck has applied it.
      expect(render('/portfolio')).not.toMatch(/data-hero-route/);
      store.set(initialRouteHandledAtom, true);
      const active = phone ? mobileCurrentPageAtom : currentPageAtom;
      store.set(active, NAV.portfolio_page);
      expect(render('/')).not.toMatch(/data-hero-route/);
      store.set(active, NAV.vision_page);
      expect(render('/portfolio')).toContain('data-hero-route="true"');
    },
  );

  test.each([false, true])('one h1 per document, whatever section is on screen (phone=%s)', async (phone) => {
    const { default: HeroPoster } = await import('@/components/gl/HeroPoster');
    const store = createStore();
    store.set(initialRouteHandledAtom, true);
    const active = phone ? mobileCurrentPageAtom : currentPageAtom;
    const render = (path) => {
      usePathname.mockReturnValueOnce(path);
      return renderToStaticMarkup(createElement(Provider, { store }, createElement(HeroPoster, { phone })));
    };
    for (const section of [NAV.vision_page, NAV.portfolio_page, NAV.connect_page]) {
      store.set(active, section);
      // The document served as the home route keeps its h1 on every section, in the accessibility tree.
      const home = render('/');
      expect(home.match(/<h1/g)).toHaveLength(1);
      expect(home).not.toMatch(/id="hero-poster"[^>]*aria-hidden|id="hero-poster"[^>]*\binvisible\b/);
      // A document served as a section's route has its h1 in that route's summary: the poster never adds a second.
      const section_ = render('/portfolio');
      expect(section_).not.toContain('<h1');
      expect(section_).toMatch(/id="hero-poster"[^>]*aria-hidden="true"/);
    }
    // The heading holds nothing but text and pictures (no block element), and its type is fixed for the document, so
    // a change of section never builds the wordmark again.
    const poster = (await import('node:fs')).readFileSync(
      new URL('../src/components/gl/HeroPoster.tsx', import.meta.url),
      'utf8',
    );
    expect(poster).toMatch(
      /const \[homeDocument\] = useState\(pathname === '\/'\);\s*const Heading = homeDocument \? 'h1' : 'span';/,
    );
    expect(render('/').match(/<h1[^>]*>([\s\S]*)<\/h1>/)[1]).not.toMatch(/<div|<p[ >]/);
  });
});
