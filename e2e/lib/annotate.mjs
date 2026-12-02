// Annotation helpers. Every test carries a static { type: 'finding' } annotation (and 'plan' once
// plan items exist); target tests push { type: 'measured' } at runtime so the report shows the
// distance to the bar. scripts/traceability.mjs reads both.
import { test } from '@playwright/test';
import { crashMessage } from './crash.mjs';

export { parseWaiting, waitingFor, waitingOn } from './waiting.mjs';
export const finding = (...refs) => refs.map((description) => ({ type: 'finding', description }));
export const plan = (...ids) => ids.map((description) => ({ type: 'plan', description }));

/** Record the measured value against its bar; returns the message to use in the assertion. */
export function measured(value, bar, unit = '') {
  const v = typeof value === 'number' ? `${+value.toFixed(2)}${unit}` : String(value);
  // A crash during the test is said first, before the test's own measure (lib/crash.mjs).
  const crashed = crashMessage();
  const description = `${crashed ? `${crashed} | ` : ''}measured: ${v}, bar: ${bar}`;
  const info = test.info();
  // Keep one measured annotation per test (the last), so repeats do not pile up.
  for (let i = info.annotations.length - 1; i >= 0; i -= 1) if (info.annotations[i].type === 'measured') info.annotations.splice(i, 1);
  info.annotations.push({ type: 'measured', description });
  return description;
}

export const mb = (bytes) => +(bytes / 1e6).toFixed(2);
export const kb = (bytes) => +(bytes / 1e3).toFixed(1);
