// Which steps of the phone deck asked for within a second of the last one wait for it to play out, and which are
// ignored (src/motion/phoneStep.ts).
import { describe, expect, test } from 'vitest';
import { waitsItsTurn } from '@/motion/phoneStep';

const up = (source) => ({ up: true, source });
const down = (source) => ({ up: false, source });

describe('a phone step asked for before the last one has played out', () => {
  test('a swipe waits whichever way it goes: the same way, or straight back', () => {
    expect(waitsItsTurn(down('swipe'), down('swipe'), false)).toBe(true);
    expect(waitsItsTurn(up('swipe'), down('swipe'), false)).toBe(true);
    expect(waitsItsTurn(up('swipe'), down('arrow'), false)).toBe(true);
  });

  test('the same arrow again waits; the arrow that came under the finger is ignored', () => {
    expect(waitsItsTurn(down('arrow'), down('arrow'), false)).toBe(true);
    expect(waitsItsTurn(up('arrow'), down('arrow'), false)).toBe(false);
  });

  test('an arrow tapped just after a swipe is ignored, as before', () => {
    expect(waitsItsTurn(down('arrow'), down('swipe'), false)).toBe(false);
    expect(waitsItsTurn(up('arrow'), null, false)).toBe(false);
  });

  test('while a section change is still on its way everything waits', () => {
    expect(waitsItsTurn(up('arrow'), down('arrow'), true)).toBe(true);
    expect(waitsItsTurn(up('swipe'), null, true)).toBe(true);
  });
});
