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

### A lane's focused check, before / after

| Lane change | Before (12-12 practice) | After: `npm run test:changed` |
|---|---|---|
| This lane (navigation test split + tooling, 13 files) | `batch-check --fast` remote: queue 432–3,485 s + sync 312–361 s + `npm test` 240 s budget (over budget beside another job, 75/101 files) → **~16–68 min**, lane idle or context-switching | 4 files chosen (2 changed tool tests, navigation.test.ts, combat.test.ts via `l7Uat.ts`), local, 1 worker: **28 s** wall, 33 tests pass |
| A typical sim lane (astra-startcell's diff: NavGrid, steer, archetypeBrain, 2 tests; replayed with `--branch lane/astra-startcell --base 1677e996~1`) | same as above | 10 files chosen (both changed tests, 3 name matches, 5 nearest importers), 6 deferred (2 nightly, 2 batch, npcs/world-systems over budget), local, 1 worker: **29 s** wall, 41 tests pass. Plan: full suite yes (steer.ts reaches 92 tests), architecture yes, fingerprints all 10 levels |
| Render-only lane (g-l8-corpses' diff) | same | 8 files ~101 runner-s, 5 deferred, **fingerprints none, acceptance none** |

Planning itself takes 0.8 s (graph of ~3,000 files in 0.15 s).

### TEST phase: current main + this lane + 2 dummy branches (one remote job)

Branches: `lane/g-test-flow`, `lane/tp-dummy-a` (comment in `src/levels/L1/data.ts`), `lane/tp-dummy-b`
(`src/levels/L1/LevelOneOutbreak.ts` takeBoxS 1.5 → 1.6). Both dummies reach L1, so L1 had two candidates and was bisected.

| Phase | Wall |
|---|---|
| Mac: worktree (slimmed) + 3 merges + 3 plans + patches | 37 s |
| run.sh queue / sync (11,213 files, first sync of the fixed `/tmp/mi-test-phase` cache) | 1 s / 312 s |
| Waiting for the second runner slot (another job held it) | ~63 min |
| `unit` default + batch projects, 3 workers: 108 files, 472 pass, 0 fail (navigation.test.ts passes; 12-12: 640 s with the maze timeout) | 508 s |
| `architecture` (13 files) | 217 s |
| `fingerprints` L1 `--jobs 3`: 4 of 6 cases DIVERGED (complete/retry, first tick 3000) | 59 s |
| `attribution`: dummy-a alone → identical, dummy-b alone → 4 DIVERGED → **L1 owner lane/tp-dummy-b** | 124 s |
| `acceptance` L1 native (machine rows: none failing; 0 policy errors; 160 open review rows reported, not failed) | 1,481 s |
| `threat` L1: 0 flags | 0 s |
| **Active test time** | **2,389 s (40 min)** |
| run.sh "run" incl. the slot wait / whole driver | 6,152 s / 6,504 s |

Summary verdict: g-test-flow PASS, tp-dummy-a PASS, tp-dummy-b CHECK (L1 fingerprints); exit 1 because the
fingerprint step diverged (as intended). Worktree and integration branch were removed afterwards.

Scaling estimate for a real TEST phase (10 levels reachable): suite ~12 min + fingerprints all levels `--jobs 3`
~15 min + attribution (only diverged levels with ≥2 candidate lanes, one level run per candidate) + acceptance
~25–85 min per diverged level (L1 25 min; L4 70–85 min on 12-12). With 2–3 diverged levels that is 2–4.5 h, inside the
3–6 h TEST window; `--accept none` and a second run for acceptance only (`TEST_PHASE_SKIP=unit,architecture`) split it.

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
- The bundled job waits until it holds BOTH runner slots (`timing-isolated.sh --whole-run`); this run waited ~63 min
  behind another job. Start the TEST phase when no lane job is queued (the 22:00 cut-off), or lanes' remote jobs wait
  behind it for its whole duration.
- Acceptance dominates (25 min for L1). Several diverged levels run in one `qa:accept --maxWorkers 3`; no per-level
  parallelism beyond that was measured.
- Attribution assumes a lane's plan names every level it can reach. A level that diverges with no candidate lane is
  checked on main and otherwise reported "missed reach?" — the planner's reach rules may then need a new edge
  (e.g. data read with readFileSync instead of import).
- `test:changed` budget uses runner seconds from 12-12 (`timings.json`); refresh after a TEST phase with
  `npm run test:changed -- --record-timings test-results/test-phase/<stamp>/unit.json`.
- `docs/qa/test-strategy.md`/deploy-gate.md not rewritten for the BUILD/TEST phases; the orchestrator's rules file is the
  place for the lane usage block above.

## Browser QA needed
None (tooling only).
