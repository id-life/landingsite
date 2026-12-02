# e2e: the id.life Playwright suite (generated)

**Generated; do not edit here.** Changes made in this folder are overwritten by the next export.
`EXPORT.json` names the suite commit (`1a833a0a3be8f0ae327fa75b272a7b2528d517e1`) and a hash of
every exported file.

## Run it

    npm ci --prefix e2e

    AUDIT_SITE=http://127.0.0.1:3000 npm --prefix e2e test                    # against a local build (next build && next start)
    AUDIT_SITE=http://127.0.0.1:3000 npm --prefix e2e test -- --project=phone # one device project

- `@guard` tests protect what works; `@target` tests encode open defects (red until their plan item ships).
  `node e2e/scripts/compare.mjs e2e/reports/results.json` compares a run with `baseline/expected.json` (each
  test's expected state and kind only): it fails only on a guard that broke.
- Static checks read this checkout (the folder above `e2e/`); `SITE_REPO` overrides it.
- `AUDIT_SITE` is required: there is no default address. The suite refuses to start on id.life or www.id.life,
  and the fixtures abort any request to them, unless `AUDIT_ALLOW_PRODUCTION=owner-said-yes` (`lib/production.mjs`).

## Safety

`lib/safety.mjs` and `lib/fixtures.mjs` route every browser request. No test can write to the newsletter, the
content API or analytics: writes are aborted unless a test mocks them with `route.fulfill`, analytics beacons are
answered locally and recorded, heavy CDN images and audio are stubbed. The http fixture may only GET and HEAD.

On a protected Vercel preview, CI sets `VERCEL_AUTOMATION_BYPASS_SECRET`. The fixtures add Vercel's bypass header
to requests for the preview host only, and remove it from every other request, so the secret never leaves that host
(`lib/preview-bypass.mjs`; proven on the wire by `specs/browser/safety.laptop.spec.mjs`). It is never set as a
context-wide header.

## Profiles

| | default (the audit Mac) | CI (`IDLIFE_PROFILE=ci`, a Linux runner without a GPU) |
|---|---|---|
| browser | branded Chrome | Playwright's bundled Chromium |
| WebGL | hardware, ANGLE on Metal; the setup project fails on anything else | SwiftShader (`--use-angle=swiftshader --enable-unsafe-swiftshader`); the setup project's smoke check fails if no WebGL context exists, so no experience test silently runs the no-WebGL path |
| pixel snapshots (`snapshots/`) | judged (3 % bar) | skipped with a reason: they are recorded on macOS Chrome and Linux rasterises fonts differently. Never re-based or loosened on CI |
| tests tagged `@timing` (settle times, frame rates, wall-clock bars) | judged | skipped unless `IDLIFE_TIMING=1`; the advisory CI job runs them and may fail without blocking a merge, until their flake rate on the runner is known |
| tests tagged `@gpu` (two nav-walk guards) | judged | skipped: on SwiftShader the experience draws at 0.5 to 4 fps (60 on the audit Mac) and a nav click from Presence on waits 74 to 119 s, so their outcome cannot be reached without a GPU |
| workers | 2 | 1 (Playwright's advice for CI; SwiftShader draws on the CPU). The site's workflow shards each device class with `--shard` and merges the blob reports before `compare.mjs` |
| traces | kept for failed tests | off: about 180 targets are red by design and a WebGL trace is megabytes; the failure screenshot and the measured message stay |

Other switches: `IDLIFE_ANALYTICS_BUILD=1` on a build with analytics compiled in (the DATA tests skip elsewhere);
`IDLIFE_WORKERS` (default 2).

## Left out of this folder

Run output (`reports/`, `test-results/`, `.cache/`), the raw runs and measured values behind the baseline,
the tools that write the baseline, and machine-specific scripts.
