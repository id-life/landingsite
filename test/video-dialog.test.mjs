// The video popup (VideoModal: Insights NEWS & TALKS, the /news cards) is a modal dialog to assistive technology:
// role="dialog", aria-modal and the video's title as its name, on the one element inside Floating UI's focus manager.
// The focus manager hides everything outside that element from assistive technology (aria-hidden) and keeps Tab inside
// it, so the close button must be in it with the video: beside it, the close button was hidden and out of reach.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import VideoModal from '@/app/insights/_components/VideoModal';

// A static render has no document to put a portal in: draw the popup in place.
vi.mock('@floating-ui/react', async (importOriginal) => ({
  ...(await importOriginal()),
  FloatingPortal: ({ children }) => children,
}));
vi.mock('@/lib/analytics/track', () => ({ track: () => {} }));

const render = (title) =>
  renderToStaticMarkup(createElement(VideoModal, { isOpen: true, onClose: () => {}, videoId: 'abc123', title }));

/** What the focus manager keeps: the markup between its two focus guards. */
function inside(html) {
  const parts = html.split(/<span[^>]*data-floating-ui-focus-guard=""[^>]*><\/span>/);
  expect(parts).toHaveLength(3);
  return parts[1];
}

/** Whether the markup is a single <div> element (its first tag closes only at the very end). */
function oneDiv(markup) {
  if (!markup.startsWith('<div') || !markup.endsWith('</div>')) return false;
  let depth = 0;
  for (const tag of markup.matchAll(/<\/?div\b/g)) {
    depth += tag[0] === '<div' ? 1 : -1;
    if (depth === 0 && tag.index + '</div>'.length !== markup.length) return false;
  }
  return depth === 0;
}

describe('video popup', () => {
  test('the open popup is a modal dialog named by the video title', () => {
    const open = inside(render('Beyond Tomorrow: Gene Therapy & Ageing')).match(/^<div[^>]*>/)?.[0] ?? '';
    expect(open).toContain('role="dialog"');
    expect(open).toContain('aria-modal="true"');
    expect(open).toContain('aria-label="Beyond Tomorrow: Gene Therapy &amp; Ageing"');
  });

  test('the dialog is the only element the focus manager keeps, and it holds the close button and the video', () => {
    const kept = inside(render('A talk'));
    expect(oneDiv(kept)).toBe(true);
    expect(kept).toMatch(/^<div[^>]*role="dialog"/);
    expect(kept).toContain('aria-label="Close video"');
    expect(kept).toMatch(/<iframe[^>]*title="A talk"/);
  });
});
