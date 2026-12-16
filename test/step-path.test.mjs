// MOT-01: a resize (or a browser zoom) during a neighbour step on the desktop deck moves both ends of the step's path
// to the new layout's rests, so the step carries on from the same point of its path and lands on its section's new
// rest. It used to keep the old layout's end and land there: at 125 % zoom during a wheel step from Spectrum, at
// y = 14167, about 2,800 px below Presence's new rest (11334).
import { describe, expect, test } from 'vitest';
import { relayStepPath } from '@/motion/stepPath';

// Spectrum and Presence rests at 1440x900, then at 125 % zoom (1152x720), as measured on the dev build.
const OLD = { spectrum: 11850, presence: 14167 };
const NEW = { spectrum: 9480, presence: 11334 };
const AT_REST_PX = 8;

describe('relayStepPath', () => {
  test('a step under way keeps its progress and lands on the destination’s new rest', () => {
    const path = { start: OLD.spectrum, end: OLD.presence, leftRest: OLD.spectrum };
    const { path: next, y } = relayStepPath(path, { left: NEW.spectrum, to: NEW.presence }, 0.25, AT_REST_PX);
    expect(next).toEqual({ start: NEW.spectrum, end: NEW.presence, leftRest: NEW.spectrum });
    expect(y).toBe(NEW.spectrum + (NEW.presence - NEW.spectrum) * 0.25);
    // At the end of the tween the view is on the new rest; reversed to 0, on the left section's new rest.
    expect(next.start + (next.end - next.start) * 1).toBe(NEW.presence);
    expect(next.start + (next.end - next.start) * 0).toBe(NEW.spectrum);
  });

  test('a start within the rest tolerance is taken as the rest itself', () => {
    const path = { start: OLD.spectrum + 3, end: OLD.presence, leftRest: OLD.spectrum };
    expect(relayStepPath(path, { left: NEW.spectrum, to: NEW.presence }, 0, AT_REST_PX).path.start).toBe(NEW.spectrum);
  });

  test('a start well off the rest (the footer below Connect) keeps its distance from it', () => {
    const path = { start: 21900, end: 21240, leftRest: 21240 };
    const { path: next, y } = relayStepPath(path, { left: 16986, to: 16986 }, 0.5, AT_REST_PX);
    expect(next.start).toBe(16986 + 660);
    expect(next.end).toBe(16986);
    expect(y).toBe(16986 + 330);
  });

  test('a step not drawn yet goes to the left section’s new rest and moves to the new end from there', () => {
    const path = { start: null, end: OLD.presence, leftRest: OLD.spectrum };
    const { path: next, y } = relayStepPath(path, { left: NEW.spectrum, to: NEW.presence }, 0, AT_REST_PX);
    expect(next).toEqual({ start: null, end: NEW.presence, leftRest: NEW.spectrum });
    expect(y).toBe(NEW.spectrum);
  });

  test('a second resize measures from the first one’s layout', () => {
    const first = relayStepPath(
      { start: OLD.spectrum, end: OLD.presence, leftRest: OLD.spectrum },
      { left: NEW.spectrum, to: NEW.presence },
      0.4,
      AT_REST_PX,
    );
    const second = relayStepPath(first.path, { left: OLD.spectrum, to: OLD.presence }, 0.6, AT_REST_PX);
    expect(second.path).toEqual({ start: OLD.spectrum, end: OLD.presence, leftRest: OLD.spectrum });
    expect(second.y).toBeCloseTo(OLD.spectrum + (OLD.presence - OLD.spectrum) * 0.6);
  });
});
