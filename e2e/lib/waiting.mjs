// What a guard tagged @waiting waits for, in the form the wave gate checks (the lead's ruling of 2026-11-21). No
// dependencies: waves/wave-gate.mjs and scripts/lint-tests.mjs import it too.
//   waitingFor(commit, why): a commit of the site (full or short hash). The gate asks git whether it is an ancestor of
//     the gated commit: once it is, the guard is not waiting any more and must be green.
//   waitingOn(ask): something that is not a commit of the site (an answer of the owner, a change on his API server).
//     Exempt until someone removes it; the gate lists it under its ask.
// Any other waiting note counts as not waiting.

const HASH = /^[0-9a-f]{7,40}$/;

export const waitingFor = (commit, why) => {
  if (!HASH.test(String(commit))) throw new Error(`waitingFor: "${commit}" is not a commit hash`);
  return { type: 'waiting', description: `commit ${commit}: ${why}` };
};
export const waitingOn = (ask) => {
  if (!String(ask ?? '').trim()) throw new Error('waitingOn: the ask is empty');
  return { type: 'waiting', description: `ask: ${String(ask).trim()}` };
};

/** { commit, why } or { ask }, or null for a note in neither form. */
export function parseWaiting(description) {
  const d = String(description ?? '').trim();
  const c = d.match(/^commit ([0-9a-f]{7,40}):\s*(.*)$/s);
  if (c) return { commit: c[1], why: c[2] };
  const a = d.match(/^ask:\s*(\S.*)$/s);
  if (a) return { ask: a[1].trim() };
  return null;
}
