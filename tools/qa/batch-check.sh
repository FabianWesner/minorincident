#!/bin/sh
# One bundled remote check: ONE tools/remote/run.sh job (one sync, one queue ticket) instead of one queued job per suite.
#   sh tools/qa/batch-check.sh [L4,L8]            batch: full Vitest suite (default + batch + architecture projects),
#                                                  all-level fingerprint compare (parallel) and native acceptance for
#                                                  the given levels (none if omitted). Holds both runner slots.
#   sh tools/qa/batch-check.sh --fast              per merge: npm test (4 workers, both slots), plus the architecture projects only when the
#                                                  branch (vs main) or the working tree adds/removes import lines.
# Options: --fingerprints all|none|L1,L4 (default all; --fast: none)  --jobs N (fingerprint children, default 3)
#          --shared (do not hold the second runner slot; Vitest then uses 3 workers instead of 4)
# Both modes hold both runner slots by default: measured 12-12, npm test beside another runner job ran out of its
# 240 s budget with 75 of 101 files done; alone with 4 workers the default project needs ~600 CPU-s.
# Writes test-results/batch-check/{summary.json,summary.md,<step>.log} and acceptance receipts under
# test-results/batch-check/acceptance (QA_ACCEPT_ROOT). Exit 0 only when every step passed. docs/tools/remote-runner.md
set -u
if [ "${1:-}" = --inner ]; then
  shift
  MODE=$1 ARCH=$2 FP=$3 JOBS=$4 LEVELS=$5 WORKERS=$6
  OUT=test-results/batch-check
  rm -rf "$OUT"; mkdir -p "$OUT"
  export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
  STEPS=""
  FAILED=0
  step() { # step <id> <command...>: run, log, time; never stops the bundle
    id=$1; shift
    echo "[batch-check] $id: $*"
    t0=$(date +%s)
    "$@" > "$OUT/$id.log" 2>&1
    rc=$?
    t1=$(date +%s)
    tail -n 6 "$OUT/$id.log" | sed "s/^/[batch-check] $id | /"
    echo "[batch-check] $id: exit $rc in $((t1 - t0)) s"
    [ "$rc" -eq 0 ] || FAILED=1
    STEPS="$STEPS{\"id\":\"$id\",\"exit\":$rc,\"seconds\":$((t1 - t0)),\"log\":\"$OUT/$id.log\"},"
  }
  T0=$(date +%s)
  if [ "$MODE" = fast ]; then
    step unit npm test -- --maxWorkers="$WORKERS"
  else
    step unit node node_modules/vitest/vitest.mjs run --project default --project batch --configLoader runner --maxWorkers="$WORKERS"
  fi
  # The architecture guards type-check the whole repository; one worker keeps them inside 8 GB.
  [ "$ARCH" = 1 ] && step architecture node node_modules/vitest/vitest.mjs run --project architecture --project architecture-fixtures --configLoader runner --maxWorkers=1
  if [ "$FP" != none ]; then
    if [ "$FP" = all ]; then set -- ; else set -- --levels "$FP"; fi
    step fingerprints npx tsx tools/sim-runner/fingerprint.ts "$@" --jobs "$JOBS" --compare tests/fixtures/sim-fingerprint/base.json
  fi
  if [ -n "$LEVELS" ]; then
    export QA_ACCEPT_ROOT="$OUT/acceptance"
    step acceptance node --import tsx/esm tools/qa/accept.ts --level "$LEVELS" --skip-browser --maxWorkers "$JOBS"
  fi
  T1=$(date +%s)
  printf '{"mode":"%s","architecture":%s,"fingerprints":"%s","acceptance":"%s","seconds":%s,"ok":%s,"steps":[%s]}\n' \
    "$MODE" "$([ "$ARCH" = 1 ] && echo true || echo false)" "$FP" "$LEVELS" "$((T1 - T0))" \
    "$([ "$FAILED" = 0 ] && echo true || echo false)" "${STEPS%,}" > "$OUT/summary.json"
  node -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const rows = s.steps.map(x => `| ${x.id} | ${x.exit === 0 ? "pass" : "FAIL (" + x.exit + ")"} | ${x.seconds} s | ${x.log} |`);
    require("fs").writeFileSync(process.argv[2], [`# batch-check (${s.mode}): ${s.ok ? "PASS" : "FAIL"} in ${s.seconds} s`, "",
      "| step | result | wall | log |", "|---|---|---|---|", ...rows, ""].join("\n"));' "$OUT/summary.json" "$OUT/summary.md"
  cat "$OUT/summary.md"
  exit "$FAILED"
fi

# Local entry: decide the steps, then exactly one run.sh call.
WT=$(cd "$(dirname "$0")/../.." && pwd)
MODE=batch FP="" JOBS=3 LEVELS="" ISOLATE=1
while [ $# -gt 0 ]; do
  case "$1" in
    --fast) MODE=fast; shift ;;
    --fingerprints) FP=$2; shift 2 ;;
    --jobs) JOBS=$2; shift 2 ;;
    --shared) ISOLATE=0; shift ;;
    L[0-9]*) LEVELS=$1; shift ;;
    *) echo "usage: sh tools/qa/batch-check.sh [--fast] [--fingerprints all|none|L1,L4] [--jobs N] [--shared] [L4,L8]" >&2; exit 64 ;;
  esac
done
ARCH=1
if [ "$MODE" = fast ]; then
  [ -n "$FP" ] || FP=none
  # Architecture guards only when import edges can have changed (committed branch diff or working tree).
  base=$(git -C "$WT" merge-base HEAD main 2>/dev/null || echo HEAD)
  if { git -C "$WT" diff -U0 "$base" -- '*.ts' '*.mts' '*.js' '*.mjs'; git -C "$WT" ls-files -o --exclude-standard -- '*.ts' '*.mts' | sed 's/^/+import /'; } \
      | grep -Eq '^[+-][[:space:]]*(import|export[^=]*from)[[:space:]]'; then ARCH=1; else ARCH=0; fi
  echo "[batch-check] fast: architecture $([ "$ARCH" = 1 ] && echo 'yes (import lines changed)' || echo 'skipped (no import line changed)')"
fi
[ -n "$FP" ] || FP=all
case "$JOBS" in ''|*[!0-9]*|0) echo "batch-check: --jobs must be a positive integer" >&2; exit 64 ;; esac
if [ "$ISOLATE" = 1 ]; then
  set -- bash tools/remote/timing-isolated.sh --whole-run sh tools/qa/batch-check.sh --inner "$MODE" "$ARCH" "$FP" "$JOBS" "$LEVELS" 4
else
  set -- sh tools/qa/batch-check.sh --inner "$MODE" "$ARCH" "$FP" "$JOBS" "$LEVELS" 3
fi
exec sh "$WT/tools/remote/run.sh" "$WT" --pull test-results/batch-check --env NODE_OPTIONS=--max-old-space-size=4096 -- "$@"
