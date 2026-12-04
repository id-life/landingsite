#!/bin/bash
# The whole guard set against one build, in three parts: everything but font parity and the slow guards, then font
# parity (STATUS, "Selecting font parity"), then the @slow guards. Each part keeps its own log, JSON report, HTML
# report and failure artefacts under <out>/<part>/, so another Playwright run in the same folder (a single spec, another
# part) never overwrites them, and a `done` file with the exit code marks the end of each part. The log gets one line
# per test as it finishes.
#
#   scripts/guard-run.sh <site url> <site checkout> <out dir> [playwright arguments...]
#   scripts/guard-run.sh http://127.0.0.1:4546 /path/to/the/checkout/that/server/serves /path/to/run/after
#   node scripts/run-summary.mjs <out dir>/guards/results.json <out dir>/font-parity/results.json <out dir>/slow/results.json
#
# IDLIFE_TESTS_DIR runs another copy of the suite (a second worktree kept at an older commit) with this script.
# On the audit Mac start it from a plain shell, never inside tmux: a browser started there has no GPU and hangs.
set -u
if [ $# -lt 3 ]; then sed -n '2,12p' "$0"; exit 2; fi
SITE=$1; REPO=$2; OUT=$3; shift 3
# Fail closed on the address before anything starts (lib/production.mjs): never the live site without the owner's yes.
AUDIT_SITE="$SITE" node --input-type=module -e "import { requireSite } from '$(cd "$(dirname "$0")/.." && pwd)/lib/production.mjs'; requireSite('guard-run.sh');" || exit 2
EXTRA=("$@")
TESTS_DIR=${IDLIFE_TESTS_DIR:-$(cd "$(dirname "$0")/.." && pwd)}
cd "$TESTS_DIR" || exit 2
mkdir -p "$OUT"

half() {
  local name=$1; shift
  local d="$OUT/$name"
  mkdir -p "$d"
  echo "[guard-run] $name: $(date -u +%FT%TZ) $SITE (suite $(git rev-parse --short HEAD 2>/dev/null), site checkout $(git -C "$REPO" rev-parse --short HEAD 2>/dev/null))" | tee "$d/run.log"
  # Tracing off unless the caller asks for it (a --trace in the extra arguments comes later and wins): a trace records
  # the page through the DevTools protocol, which gives it a user activation and keeps it drawing, so the music and
  # idle rows read a page no visitor has (bd58f46, 2026-11-20: the player's "first press on the menu" variant red with
  # tracing on, green with it off).
  AUDIT_SITE="$SITE" SITE_REPO="$REPO" IDLIFE_BLOB_NAME="$name" \
    PLAYWRIGHT_JSON_OUTPUT_FILE="$d/results.json" PLAYWRIGHT_HTML_OUTPUT_DIR="$d/html" PLAYWRIGHT_BLOB_OUTPUT_DIR="$d/blob" \
    npx playwright test "$@" --trace off ${EXTRA[@]+"${EXTRA[@]}"} --output "$d/test-results" 2>&1 | tee -a "$d/run.log"
  local code=${PIPESTATUS[0]}
  cp reports/safety-summary.json "$d/safety-summary.json" 2>/dev/null
  echo "exit $code $(date -u +%FT%TZ)" > "$d/done"
  echo "[guard-run] $name: playwright exited $code" | tee -a "$d/run.log"
}

# A guard tagged @waiting waits for the site commit or the ask in its "waiting" annotation (lib/waiting.mjs) and is
# left out here; run it against a build that has the commit with --grep @waiting, and drop the tag once the commit is
# merged. (The wave gate holds it green as soon as its commit is in the gated commit's history.)
# A guard tagged @slow (minutes of waiting, such as 66 s without input) skips itself unless IDLIFE_SLOW=1: it is left
# out of the first half and runs in a third half of its own.
half guards --grep @guard --grep-invert '@font-parity|@waiting|@slow'
half font-parity --grep @font-parity
IDLIFE_SLOW=1 half slow --grep @slow --grep-invert @waiting --pass-with-no-tests
