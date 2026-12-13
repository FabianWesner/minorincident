#!/bin/sh
# TEST-phase driver (orchestrator): integrate lane branches and test them in ONE bundled remote job.
#   sh tools/qa/test-phase.sh [options] <branch>...
# 1. Merges the branches (in the given order) onto a temporary integration branch from main in ONE worktree
#    (/tmp/mi-test-phase, fixed path so the runner's sync cache is reused; removed afterwards). A branch that conflicts is
#    skipped and reported as CONFLICT.
# 2. Plans per lane with `npm run test:changed -- --branch <lane> --json` (changed files, reachable fingerprint levels).
# 3. Two one-slot tools/remote/run.sh jobs side by side (one sync): the full Vitest suite (default + batch with 2
#    workers, architecture with 1) and the simulation part: fingerprint compare for the union of reachable levels,
#    attribution of every diverged level (a level only one lane can reach is attributed to it; otherwise each candidate
#    lane is applied ALONE onto main and that level is re-run; main itself is checked when every candidate diverges),
#    sharded native acceptance (tools/qa/accept-sharded.ts, 3 parallel parts) for the diverged levels.
# 4. One report: test-results/test-phase/<stamp>/summary.md (per lane: verdict, failing tests it owns, fingerprints it
#    changed; failing tests with owner; acceptance machine rows / threat flags / open review rows kept apart).
# Options: --fingerprints auto|all|none|L1,L4 (default auto = union of the lanes' reach)
#          --mac N (acceptance split by whole levels: runner 3 slots + N Mac slots when mac-ok.sh is GREEN; default off)
#          --accept auto|none|L4,L8 (default auto = diverged levels; a list is added to them)
#          --jobs N (fingerprint/acceptance children, default 3)   --dry-run (merge + plan + patches, no remote job)
#          --keep (keep the worktree and the integration branch)
# Exit 0 only when every step passed. Usage notes: docs/reports/g-test-flow/README.md.
set -u
OUT_REL=test-results/test-phase/out
IN_REL=.test-phase-in   # untracked, not ignored: run.sh syncs it (test-results/ is git-ignored and never synced)

if [ "${1:-}" = --inner ]; then
  # Runs on the runner inside the integration tree, as one of two one-slot jobs that run side by side:
  #   --inner suite <workers>                         Vitest default + batch, then architecture
  #   --inner sim <fp levels|none> <accept> <jobs>    fingerprints, attribution, sharded acceptance
  PART=$2
  if [ "$PART" = accept ]; then
    # Acceptance only, the runner's share of a runner+Mac split (levels and groups decided on the Mac).
    OUT=$OUT_REL/accept; rm -rf "$OUT"; mkdir -p "$OUT"
    NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}" node --import tsx/esm tools/qa/accept-sharded.ts --level "$3" --groups "$4" --group runner \
      --slots "$(echo "$4" | sed 's/.*runner=\([0-9]*\).*/\1/')" --root "$OUT/acceptance" > "$OUT/accept-runner.log" 2>&1
    rc=$?; tail -n 3 "$OUT/accept-runner.log"; exit $rc
  fi
  if [ "$PART" = suite ]; then WORKERS=$3 FP=none ACCEPT=none JOBS=1; else FP=$3 ACCEPT=$4 JOBS=$5; fi
  ACCEPT_SLOTS=${TEST_PHASE_ACCEPT_SLOTS:-3}
  IN=$IN_REL OUT=$OUT_REL/$PART
  # The driver's own tooling (copied by the Mac side into $IN/tooling) runs the bookkeeping; the product under test
  # (Vitest suites, fingerprint.ts, accept.ts) comes from the integration tree.
  TOOLS=$(cd "$(dirname "$0")/../.." && pwd)
  rm -rf "$OUT"; mkdir -p "$OUT/bisect"
  export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
  report() { node --import tsx/esm "$TOOLS/tools/qa/test-phase/report.ts" "$@"; }
  step() { # step <id> <command...>: run, log, time; never stops the bundle
    id=$1; shift
    echo "[test-phase] $id: $*"
    t0=$(date +%s)
    "$@" > "$OUT/$id.log" 2>&1
    rc=$?
    t1=$(date +%s)
    tail -n 6 "$OUT/$id.log" | sed "s/^/[test-phase] $id | /"
    echo "[test-phase] $id: exit $rc in $((t1 - t0)) s"
    printf '{"id":"%s","exit":%s,"seconds":%s}\n' "$id" "$rc" "$((t1 - t0))" >> "$OUT/steps.jsonl"
  }
  # TEST_PHASE_SKIP=unit,architecture,acceptance skips steps (re-runs of one part, local smoke tests of the driver).
  skip() { case ",${TEST_PHASE_SKIP:-}," in *",$1,"*) echo "[test-phase] $1: skipped (TEST_PHASE_SKIP)"; return 0 ;; esac; return 1; }
  vitest() { node node_modules/vitest/vitest.mjs run --configLoader runner "$@"; }
  if [ "$PART" = suite ]; then
    # Never four workers on the 4-vCPU runner: they starved long tests into their 30 s timeout (12-12).
    skip unit || step unit vitest --project default --project batch --maxWorkers="$WORKERS" --reporter=default --reporter=json --outputFile="$OUT/unit.json"
    skip architecture || step architecture vitest --project architecture --project architecture-fixtures --maxWorkers=1 --reporter=default --reporter=json --outputFile="$OUT/architecture.json"
    node -e 'process.exit(require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).every(l => JSON.parse(l).exit === 0) ? 0 : 1)' "$OUT/steps.jsonl"
    exit $?
  fi
  : > "$OUT/steps.jsonl"
  DIVERGED=""
  if [ "$FP" != none ]; then
    step fingerprints npx tsx tools/sim-runner/fingerprint.ts --levels "$FP" --jobs "$JOBS" --compare tests/fixtures/sim-fingerprint/base.json
    DIVERGED=$(report diverged "$OUT/fingerprints.log")
  fi
  # Attribution: apply each candidate lane alone onto main (patch from the integration tree) and re-run only its
  # diverged candidate levels. Copies are siblings of the job dir and are removed right after their run.
  if [ -n "$DIVERGED" ]; then
    t0=$(date +%s)
    lane_run() { # lane_run <name> <patch> <levels>
      copy="$PWD.tp-$1"
      rm -rf "$copy"; mkdir -p "$copy"
      rsync -a --exclude node_modules --exclude test-results ./ "$copy/" && ln -s "$PWD/node_modules" "$copy/node_modules"
      if (cd "$copy" && git apply --binary --whitespace=nowarn --exclude="docs/*" "$PWD/$2"); then
        (cd "$copy" && npx tsx tools/sim-runner/fingerprint.ts --levels "$3" --jobs "$JOBS" --compare tests/fixtures/sim-fingerprint/base.json) > "$OUT/bisect/$1.log" 2>&1
        echo "$3" > "$OUT/bisect/$1.levels"
      else
        echo "patch did not apply" > "$OUT/bisect/$1.error"
      fi
      rm -rf "$copy"
    }
    for i in $(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).map((_, i) => i).join(" "))' "$IN/lanes.json"); do
      levels=$(report bisect-levels "$IN/lanes.json" "$i" "$DIVERGED")
      [ -n "$levels" ] && lane_run "$i" "$IN/patches/$i.patch" "$levels"
    done
    main_levels=$(report needs-main "$IN/lanes.json" "$OUT" "$DIVERGED")
    [ -n "$main_levels" ] && lane_run main "$IN/patches/main.patch" "$main_levels"
    report attribute "$IN/lanes.json" "$OUT" "$DIVERGED" > "$OUT/attribution.json"
    printf '{"id":"attribution","exit":0,"seconds":%s}\n' "$(($(date +%s) - t0))" >> "$OUT/steps.jsonl"
    cat "$OUT/attribution.json"
  fi
  case "$ACCEPT" in
    none) ACCEPT_LEVELS="" ;;
    auto) ACCEPT_LEVELS=$DIVERGED ;;
    defer) ACCEPT_LEVELS=$DIVERGED; TEST_PHASE_SKIP="${TEST_PHASE_SKIP:-},acceptance" ;;  # the Mac runs it split
    *) ACCEPT_LEVELS=$(printf '%s,%s' "$DIVERGED" "$ACCEPT" | tr ',' '\n' | grep . | sort -u -t L -k2 -n | paste -sd, -) ;;
  esac
  printf '{"fingerprintLevels":%s,"acceptanceLevels":%s}\n' \
    "$(node -e 'console.log(JSON.stringify(process.argv[1] === "none" ? [] : process.argv[1].split(",")))' "$FP")" \
    "$(node -e 'console.log(JSON.stringify(process.argv[1] ? process.argv[1].split(",") : []))' "$ACCEPT_LEVELS")" > "$OUT/plan.json"
  if [ -n "$ACCEPT_LEVELS" ] && ! skip acceptance; then
    export QA_ACCEPT_ROOT="$OUT/acceptance"
    accept_machine() { # machine rows and policy errors; threat flags are their own step; review rows never fail
      # Sharded (parts in parallel processes, same rows) when the integration tree has it; else the serial qa:accept.
      if [ -f tools/qa/accept-sharded.ts ]; then
        node --import tsx/esm tools/qa/accept-sharded.ts --level "$ACCEPT_LEVELS" --slots "$ACCEPT_SLOTS" --root "$QA_ACCEPT_ROOT"; arc=$?
      else
        node --import tsx/esm tools/qa/accept.ts --level "$ACCEPT_LEVELS" --skip-browser --maxWorkers "$JOBS"; arc=$?
      fi
      node --import tsx/esm "$TOOLS/tools/qa/accept/outcome.ts" "$QA_ACCEPT_ROOT" > "$OUT/acceptance-outcome.json"; orc=$?
      cat "$OUT/acceptance-outcome.json"
      [ "$orc" = 1 ] && return 1
      [ "$arc" != 0 ] && [ "$orc" = 0 ] && return "$arc"
      return 0
    }
    step acceptance accept_machine
    step threat node -e 'const o = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); o.threatFlags.forEach(f => console.log(f));
      console.log(`${o.threatFlags.length} threat flag(s)`); process.exit(o.threatFlags.length ? 1 : 0)' "$OUT/acceptance-outcome.json"
  fi
  node -e 'process.exit(require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).every(l => JSON.parse(l).exit === 0) ? 0 : 1)' "$OUT/steps.jsonl"
  exit $?
fi

# ---- Mac side ----
FPOPT=auto ACCEPT=auto JOBS=3 DRY=0 KEEP=0 MAC=0
while [ $# -gt 0 ]; do
  case "$1" in
    --fingerprints) FPOPT=$2; shift 2 ;;
    --accept) ACCEPT=$2; shift 2 ;;
    --jobs) JOBS=$2; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    --keep) KEEP=1; shift ;;
    --mac) MAC=$2; shift 2 ;;
    -*) echo "test-phase: unknown option $1" >&2; exit 64 ;;
    *) break ;;
  esac
done
[ $# -ge 1 ] || { echo "usage: sh tools/qa/test-phase.sh [--fingerprints auto|all|none|L1,L4] [--accept auto|none|L4] [--jobs N] [--dry-run] [--keep] <branch>..." >&2; exit 64; }
case "$JOBS" in ''|*[!0-9]*|0) echo "test-phase: --jobs must be a positive integer" >&2; exit 64 ;; esac
REPO=$(git rev-parse --show-toplevel) || exit 64
MAIN_CHECKOUT=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
WT=${TEST_PHASE_WT:-/tmp/mi-test-phase}
STAMP=$(date +%Y%m%d-%H%M%S)
BRANCH="test-phase/$STAMP"
RESULTS="$REPO/test-results/test-phase/$STAMP"
for b in "$@"; do git rev-parse -q --verify "$b^{commit}" >/dev/null || { echo "test-phase: no such branch $b" >&2; exit 64; }; done
[ -e "$WT" ] && { echo "test-phase: $WT exists (an earlier run?). Remove it with: git worktree remove --force $WT" >&2; exit 64; }

cleanup() {
  [ "$KEEP" = 1 ] && { echo "[test-phase] kept $WT on $BRANCH"; return; }
  git worktree remove --force "$WT" 2>/dev/null
  git branch -D "$BRANCH" >/dev/null 2>&1
  return 0
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

T0=$(date +%s)
# Slim before the checkout (no QA evidence binaries; assets stay, the suite reads GLBs). The post-checkout hook
# provides node_modules; the symlink is only a fallback.
git worktree add -q --no-checkout -b "$BRANCH" "$WT" main || exit 1
sh "$REPO/tools/ops/slim-worktree.sh" "$WT" >/dev/null && git -C "$WT" checkout -q -f HEAD || exit 1
[ -e "$WT/node_modules" ] || ln -s "$MAIN_CHECKOUT/node_modules" "$WT/node_modules"
mkdir -p "$WT/$IN_REL/patches" "$RESULTS"
g() { git -C "$WT" "$@"; }
i=0
LANES="["
for b in "$@"; do
  head=$(git rev-parse "$b")
  if g merge -q --no-ff --no-edit -m "test-phase: merge $b" "$b" >/dev/null 2>&1; then merged=true conflict=""
  else
    conflict=$(g diff --name-only --diff-filter=U | head -5 | paste -sd' ' -)
    g merge --abort
    merged=false
    echo "[test-phase] CONFLICT $b: $conflict"
  fi
  plan=$(cd "$WT" && node --import tsx/esm "$REPO/tools/qa/test-changed.ts" --branch "$b" --json)
  LANES="$LANES$(node -e '
    const [branch, head, merged, conflict, plan] = process.argv.slice(1); const p = JSON.parse(plan);
    console.log(JSON.stringify({ branch, head, merged: merged === "true", ...(conflict ? { conflict: "conflict: " + conflict } : {}),
      changed: p.changed, fingerprintLevels: p.fingerprintLevels.map(r => r.level) }));' "$b" "$head" "$merged" "$conflict" "$plan"),"
  i=$((i + 1))
done
LANES="${LANES%,}]"
printf '%s\n' "$LANES" > "$WT/$IN_REL/lanes.json"
SHA=$(g rev-parse HEAD)
# Patches from the integration tree to main + one lane alone (git merge-tree, no checkout) and to main itself.
i=0
for b in "$@"; do
  tree=$(g merge-tree --write-tree main "$b" 2>/dev/null | head -1)
  if [ -n "$tree" ] && g cat-file -e "$tree^{tree}" 2>/dev/null; then g diff --binary HEAD "$tree" > "$WT/$IN_REL/patches/$i.patch"; else : > "$WT/$IN_REL/patches/$i.patch"; fi
  i=$((i + 1))
done
g diff --binary HEAD main > "$WT/$IN_REL/patches/main.patch"
# The driver's tooling travels with the job, so it does not depend on which lanes (or which main) are integrated.
for f in tools/qa/test-phase.sh tools/qa/test-phase/report.ts tools/qa/changed/graph.ts tools/qa/changed/plan.ts tools/qa/accept/outcome.ts; do
  mkdir -p "$WT/$IN_REL/tooling/$(dirname "$f")" && cp "$REPO/$f" "$WT/$IN_REL/tooling/$f"
done
if [ "$FPOPT" = auto ]; then
  FP=$(node -e 'const l = JSON.parse(process.argv[1]).filter(x => x.merged).flatMap(x => x.fingerprintLevels);
    console.log([...new Set(l)].sort((a, b) => a.slice(1) - b.slice(1)).join(",") || "none")' "$LANES")
elif [ "$FPOPT" = all ]; then FP=L1,L2,L3,L4,L5,L6,L7,L8,L9,L10
else FP=$FPOPT; fi
cp "$WT/$IN_REL/lanes.json" "$RESULTS/lanes.json"
echo "[test-phase] integration $SHA ($BRANCH, $(($(date +%s) - T0)) s): fingerprints $FP, acceptance $ACCEPT"
node -e 'for (const l of JSON.parse(process.argv[1])) console.log(`  ${l.merged ? "merged  " : "CONFLICT"} ${l.branch} ${l.head.slice(0, 8)}: ${l.changed.length} files, fingerprints ${l.fingerprintLevels.join(",") || "none"}`)' "$LANES"
if [ "$DRY" = 1 ]; then
  echo "[test-phase] dry run: would run two one-slot jobs: --inner suite 2 | --inner sim $FP $ACCEPT $JOBS"
  ls -la "$WT/$IN_REL/patches" | tail -n +2
  exit 0
fi
# Two one-slot jobs side by side instead of one job holding both slots (which waited ~63 min for the second slot on
# 12-13): the suite (2 Vitest workers, then architecture) and the simulation part (fingerprints, attribution, sharded
# acceptance). Each takes the next free slot in the runner FIFO; a lane job in the other slot only slows them down.
remote() { # remote <part> <args...>
  part=$1; shift
  sh "$WT/tools/remote/run.sh" "$WT" --pull "$OUT_REL/$part" --env NODE_OPTIONS=--max-old-space-size=4096 --env QA_ACCEPT_REVISION="$SHA" \
    ${TEST_PHASE_ACCEPT_SLOTS:+--env TEST_PHASE_ACCEPT_SLOTS=$TEST_PHASE_ACCEPT_SLOTS} ${TEST_PHASE_SKIP:+--env TEST_PHASE_SKIP=$TEST_PHASE_SKIP} \
    -- sh "$IN_REL/tooling/tools/qa/test-phase.sh" --inner "$part" "$@" > "$RESULTS/remote-$part.log" 2>&1
}
remote suite "${TEST_PHASE_SUITE_WORKERS:-2}" & SUITE_PID=$!
sleep 20   # let the suite job win the sync lock; the second sync is then a no-op rsync
# --mac N: acceptance runs after the sim job, split by whole levels between the runner (3 slots) and N Mac slots
# (only when mac-ok.sh says GREEN at that moment; Mac and runner gave identical L1 rows on 12-13).
SIM_ACCEPT=$ACCEPT
[ "$MAC" != 0 ] && [ "$ACCEPT" = auto ] && SIM_ACCEPT=defer
remote sim "$FP" "$SIM_ACCEPT" "$JOBS" & SIM_PID=$!
echo "[test-phase] remote jobs running: suite (log $RESULTS/remote-suite.log), sim (log $RESULTS/remote-sim.log)"
wait $SIM_PID; RC_SIM=$?
if [ "$SIM_ACCEPT" = defer ]; then
  LEVELS_ACC=$(node -e 'try { console.log(require(process.argv[1]).acceptanceLevels.join(",")) } catch { console.log("") }' "$WT/$OUT_REL/sim/plan.json")
  if [ -n "$LEVELS_ACC" ]; then
    MACOK=${MAC_OK:-/private/tmp/claude-501/s/703325048040/scratchpad/mac-ok.sh}
    if [ -f "$MACOK" ] && sh "$MACOK" heavy >/dev/null; then SPLIT="runner=3,mac=$MAC@${TEST_PHASE_MAC_SPEED:-2.5}"; else SPLIT="runner=3"; fi
    echo "[test-phase] acceptance $LEVELS_ACC split $SPLIT"
    ta=$(date +%s)
    remote accept "$LEVELS_ACC" "$SPLIT" & ACC_PID=$!
    MAC_ROOT="$RESULTS/accept-mac"
    case "$SPLIT" in *mac=*)
      (cd "$WT" && QA_ACCEPT_REVISION="$SHA" NODE_OPTIONS=--max-old-space-size=4096 node --import tsx/esm tools/qa/accept-sharded.ts \
        --level "$LEVELS_ACC" --groups "$SPLIT" --group mac --slots "$MAC" --root "$MAC_ROOT" > "$RESULTS/accept-mac.log" 2>&1) ;;
    esac
    wait $ACC_PID
    (cd "$WT" && QA_ACCEPT_REVISION="$SHA" node --import tsx/esm tools/qa/accept-sharded.ts --level "$LEVELS_ACC" --slots 1 \
      --assemble-from "$WT/$OUT_REL/accept/acceptance,$MAC_ROOT" --root "$RESULTS/acceptance" > "$RESULTS/accept-assemble.log" 2>&1)
    arc=$?
    node --import tsx/esm "$REPO/tools/qa/accept/outcome.ts" "$RESULTS/acceptance" > "$RESULTS/acceptance-outcome.json"; orc=$?
    # acceptance fails on machine rows/policy errors (or a crash), threat on flags; review rows never fail.
    acc=0; [ "$orc" = 1 ] && acc=1; [ "$arc" != 0 ] && [ "$orc" = 0 ] && acc=$arc
    thr=0; [ "$orc" = 2 ] && thr=1
    printf '{"id":"acceptance","exit":%s,"seconds":%s}\n{"id":"threat","exit":%s,"seconds":0}\n' "$acc" "$(($(date +%s) - ta))" "$thr" \
      >> "$WT/$OUT_REL/sim/steps.jsonl"
    [ "$acc" = 0 ] && [ "$thr" = 0 ] || RC_SIM=1
  fi
fi
wait $SUITE_PID; RC_SUITE=$?
grep -h '^\[remote\] done' "$RESULTS/remote-suite.log" "$RESULTS/remote-sim.log"
for part in suite sim; do cp -R "$WT/$OUT_REL/$part/." "$RESULTS/" 2>/dev/null; done
cat "$WT/$OUT_REL/suite/steps.jsonl" "$WT/$OUT_REL/sim/steps.jsonl" > "$RESULTS/steps.jsonl" 2>/dev/null
RC=$((RC_SUITE || RC_SIM))
(cd "$WT" && node --import tsx/esm "$REPO/tools/qa/test-phase/report.ts" collect "$RESULTS" "$RESULTS" "$SHA" &&
  node --import tsx/esm "$REPO/tools/qa/test-phase/report.ts" summary "$RESULTS" "$RESULTS" "$WT")
echo "[test-phase] done exit=$RC (suite $RC_SUITE, sim $RC_SIM) in $(($(date +%s) - T0)) s; report $RESULTS/summary.md"
exit "$RC"
