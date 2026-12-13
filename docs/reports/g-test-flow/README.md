# g-test-flow: isolated, changed-only checks for lanes; one bundled TEST-phase run (2026-12-13)

PO 12-13: "Highly optimize how we test things (try to not block any agents or make them idle) ... Think more of building
phases (like 12h of building, then 3-6h of testing and rapid fixing. Make sure things are tested in isolation; not the
full test suite each time." One runner (cx33, 2 slots), no new servers.

## Usage for lanes (paste into the rules)

```
npm run test:changed -- --plan   # what your diff vs main reaches, and why; ends with the "For the TEST phase" block
npm run test:changed             # run the chosen Vitest files locally, --maxWorkers=1, after mac-ok.sh (never waits)
npm run test:changed -- --remote # the chosen + deferred files as ONE run.sh job (at most one per lane per ~4 h)
```
- Selection: changed test files; tests importing a changed module (shortest import chain printed); for `src/levels/LN`
  code the tests under `tests/levels/LN` and the tests that name `'LN'`; name matches (NavGrid → navigation.test.ts).
  A hub module (imported by more than 12 tests) keeps its direct importers and name matches and asks for the full suite
  in the TEST phase instead. Budget 120 runner-seconds (`--budget`); the most relevant files run first, the rest is
  deferred. `batch`/`nightly`/architecture projects are always deferred to the TEST phase.
- Exit 75 = deferred: the Mac had no headroom. Keep coding and rerun later (or `--remote`); never sleep-wait.
- Paste the printed "For the TEST phase" block into your README. It lists deferred files, whether the full suite and the
  architecture guards are needed, the fingerprint levels your change can reach and the acceptance candidates (only
  those whose fingerprints actually change are run).
- Fingerprint reach: `src/levels/LN` simulation files (what `src/levels/LN/index.ts` imports) reach LN; shared code the
  fingerprint runner reaches without entering a level package reaches every level; code only some level packages
  import reaches those; render/UI/tools/docs and `src/levels/LN/views` reach none.

## Usage for the orchestrator (TEST phase)

```
sh tools/qa/test-phase.sh lane/a lane/b lane/c          # one integration, one remote job, one report
sh tools/qa/test-phase.sh --dry-run lane/a lane/b       # merges + plans + patches only (~40 s), no remote job
TEST_PHASE_SKIP=unit,architecture sh tools/qa/test-phase.sh --fingerprints L4 lane/a   # re-run one part
```
Options: `--fingerprints auto|all|none|L1,L4` (auto = union of the lanes' reach), `--accept auto|none|L4` (auto =
diverged levels; a list is added), `--jobs N` (default 3), `--keep` (keep `/tmp/mi-test-phase` and the
`test-phase/<stamp>` branch for fixes).

What it does:
1. `/tmp/mi-test-phase` (fixed path: the runner's sync cache is reused between phases), slimmed before checkout,
   branch `test-phase/<stamp>` from main; merges each lane `--no-ff` in the given order; a conflicting lane is aborted
   and reported as CONFLICT, the rest continue.
2. Per lane `test:changed --branch <lane> --json`: changed files and reachable fingerprint levels (`lanes.json`).
3. Patches (git merge-tree, no checkout): integration tree → main + one lane alone, and → main.
4. ONE `run.sh` job holding both slots (`timing-isolated.sh --whole-run`):
   `unit` (default + batch projects, 3 workers, JSON report), `architecture` (1 worker), `fingerprints` (union, `--jobs 3`),
   `attribution` (only for diverged levels: one candidate lane → owner directly; several → each candidate applied
   alone onto main in a sibling copy and only those levels re-run; main itself re-run when every candidate diverges or no
   lane reaches the level), `acceptance` (machine rows) and `threat` (threat-view flags) for the diverged levels.
   The driver's own scripts travel in `.test-phase-in/tooling`, so the bookkeeping does not depend on the lanes merged.
5. `test-results/test-phase/<stamp>/summary.md` + `summary.json`: steps, per lane (verdict PASS / CHECK / CONFLICT, failing
   tests it owns, fingerprints it changed), attribution per level, failing tests with owner (a lane owns a failure when it
   changed the test, a module the test imports, or the package of a level the test names; else "main or interaction"),
   acceptance machine rows / threat flags / open review rows kept apart. Worktree and branch are removed afterwards.

## Numbers

RESULTS_PLACEHOLDER

## Queue items fixed

- **4 workers starve long tests** → `batch-check.sh` and `test-phase.sh` run Vitest with 3 workers on the runner.
- **navigation.test.ts "chasers path through a maze…" 30 s timeout** — root cause: the test first ran the whole L7
  navigation UAT (`checkL7Navigation`: seven L7 world loads — follower bites, corpse/pharmacy catch-up, courier yield,
  pharmacy courier, route/walk-graph audit) and only then its own 46 ms maze arena. 8 s on the Mac, 33 s on the busy
  runner. The seven checks are now separate tests (`l7NavigationChecks` in `tests/helpers/l7Uat.ts`), each with its own
  30 s budget; no assertion changed. Local: longest piece 2.7 s (pharmacy courier); the maze test 46 ms.
- **"acceptance exits 1 on review-only rows"** — not what happened: in both 12-12 runs (`L4,L9` and `L3,L4`) the machine
  verdict was PASS with no policy errors; `qa:accept` exited 1 because of threat-view flags (`L4/wave/war-0@1971:
  WAVE_FIRST_ATTACK_OVER_20_SECONDS`, and `L3/criterion/L3-02 stream:FAIL`), while its last line said "review rows remain
  open". Review rows never set the exit code. `tools/qa/accept/outcome.ts` now classifies a run; both drivers report an
  `acceptance` step (machine rows, policy errors, crashes), a separate `threat` step listing the flags, and the open
  review-row count as information. The threat flags still fail their step: they are a gate since 11-01, and the L4 war-0
  flag is on main today. batch-check also passes `QA_ACCEPT_REVISION` so receipts on the runner name the revision.

## Files

- `tools/qa/test-changed.ts` (CLI), `tools/qa/changed/graph.ts` (static runtime import graph, ~0.15 s for 3,000 files),
  `tools/qa/changed/plan.ts` (selection, budget, fingerprint reach), `tools/qa/changed/timings.json` (runner seconds per
  file from the 12-12 batch run; refresh with `--record-timings <vitest json>`, e.g. a TEST phase's `unit.json`).
- `tools/qa/test-phase.sh`, `tools/qa/test-phase/report.ts` (diverged levels, attribution, owners, summary).
- `tools/qa/accept/outcome.ts`; `tools/qa/batch-check.sh` (3 workers, split acceptance outcome).
- Tests: `tests/tools/test-changed.test.ts` (10), `tests/tools/test-phase-report.test.ts` (3); `tests/engine/navigation.test.ts`
  now 12 tests (was 6).
- Docs: `docs/tools/remote-runner.md` ("Changed-only checks and the TEST phase").

## Validation
- `npx tsc --noEmit -p .` clean; eslint clean on the touched files (no new max-lines warnings); prettier on new files.
- `tests/tools/test-changed.test.ts`, `tests/tools/test-phase-report.test.ts`, `tests/engine/navigation.test.ts` pass locally.
- Driver dry run on main + 3 branches; local smoke of the inner attribution with a stub fingerprint runner (dummy-b
  attributed, dummy-a cleared, copies removed); one real remote TEST-phase run (above).

## Open items
OPEN_PLACEHOLDER

## Browser QA needed
None (tooling only).
