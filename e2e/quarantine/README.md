# Quarantine

Checks that could not be made deterministic. They are skipped in the default run (with the reason in the
skip message) and do not enter `baseline/expected.json`. Fix the cause, prove 3/3 stable, then un-skip.

| check | where | why quarantined | evidence |
|---|---|---|---|
| `[NAV] /spectrum/disease-management: zero serious or critical axe violations` (laptop, phone) | `specs/browser/a11y.lp.spec.mjs` (`QUARANTINED`) | axe reports `color-contrast` x1 in some runs and nothing in others (an animated dot-matrix node changes colour) | batch 2 (14:00 UTC): laptop color-contrast x1; batch 3 (14:20 UTC): laptop 0, phone 1 |
| `[NAV] /spectrum/influence-network: zero serious or critical axe violations` (laptop, phone) | same | same pattern | same runs |

The per-rule axe ratchet guards for these two routes still run. Their `color-contrast` bar is 1 on laptop and phone,
set by hand in `baseline/axe-ratchets.json` from the production runs that showed x1 (reports/run-batch2.log), because
the gather run those bars were built from happened to see 0. So the flip between 0 and 1 cannot fail them; a
second contrast failure (x2) still does.

Removed 2026-11-15: the idle-CPU target. It was replaced by the deterministic WebGL-spy target '[PERF] off-screen canvases issue no draw calls' (specs/browser/deferred-assets.all.spec.mjs), which counts the draw calls canvases with no visible box make during 2 s on Connect.
