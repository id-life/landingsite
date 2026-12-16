// Which SUBSCRIBE popup a scroll of the page closes. As on the original: its laptop popup closed on the window's scroll
// (its nav and the news and podcast footers), its phone popup did not (a press outside or its X closed it). A phone's
// browser scrolls the page by itself as the keyboard comes and goes, and a close on that scroll was remembered as a
// dismissal (the owner's answer 5c) when the visitor had only put the keyboard away.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { isTypingIn } from '@/hooks/useSubscribeDialog';

const source = (file) => readFileSync(`src/components/layout/footer/${file}`, 'utf8');
const SCROLL_LISTENER = /addEventListener\(\s*['"]scroll['"]/;

describe('a page scroll closes the laptop strip, not the phone sheet', () => {
  test('the strip asks for it', () => {
    expect(source('SubscribeStrip.tsx')).toMatch(/useSubscribeDialog\(\{\s*closeOnPageScroll:\s*true\s*\}\)/);
  });
  test('the sheet does not, and neither does the bridge both decks share', () => {
    expect(source('SubscribeSheet.tsx')).not.toMatch(/closeOnPageScroll/);
    expect(source('SubscribeSheet.tsx')).not.toMatch(SCROLL_LISTENER);
    expect(source('SubscribePopupHost.tsx')).not.toMatch(SCROLL_LISTENER);
  });
});

describe('a field being typed in keeps the strip open through a scroll (a tablet keyboard lifting it)', () => {
  test('the email field, other text inputs and a text area', () => {
    expect(isTypingIn({ tagName: 'INPUT', type: 'email' })).toBe(true);
    expect(isTypingIn({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isTypingIn({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(isTypingIn({ tagName: 'TEXTAREA' })).toBe(true);
  });
  test('Submit and the other controls that are inputs are not typing', () => {
    for (const type of ['submit', 'button', 'reset', 'image', 'checkbox', 'radio', 'range', 'color', 'file', 'hidden']) {
      expect(isTypingIn({ tagName: 'INPUT', type })).toBe(false);
    }
  });
  test('nothing focused, the page, a button or a link', () => {
    expect(isTypingIn(null)).toBe(false);
    expect(isTypingIn({ tagName: 'BODY' })).toBe(false);
    expect(isTypingIn({ tagName: 'BUTTON', type: 'button' })).toBe(false);
    expect(isTypingIn({ tagName: 'A' })).toBe(false);
  });
});

describe('a press outside: a tap on the phone sheet, any pointer on the laptop strip', () => {
  test('the phone sheet counts only a mousedown, which a touch screen sends for a tap, not for a drag', () => {
    expect(source('SubscribeSheet.tsx')).toMatch(/useSubscribeDialog\(\{\s*outsidePressEvent:\s*'mousedown'\s*\}\)/);
  });
  test('the laptop strip keeps the pointerdown default', () => {
    expect(source('SubscribeStrip.tsx')).not.toMatch(/outsidePressEvent/);
  });
});
