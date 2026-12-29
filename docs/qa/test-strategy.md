# Test strategy

PO 2026-10-27: "Let an agent reduce the overall number of tests by a full rewrite. We have far too much tests. Even the shorter 16m is ridiculous slow. I think we should have 3-5% of all tests and only test cover that represent game engine logic or code that is used on more than one place to avoid side effects. Also make sure the new test strategy is applied afterwards so it doesn't grow fast again."

## BUILD and TEST phases (PO 2026-12-13)

PO: "Highly optimize how we test things (try to not block any agents or make them idle). Trust them more to do build proper software and test things on bulk and less often; not one by one. Think more of building phases (like 12h of building, then 3-6h of testing and rapid fixing. Make sure things are tested in isolation; not the full test suite each time."

| Phase | Who | What runs | Command |
|---|---|---|---|
| BUILD (~12 h) | each lane | only the tests its diff reaches, in isolation, locally with 1 worker (never waits: busy Mac = "deferred") | `npm run test:changed` (`--plan` for the README block) |
| BUILD | each lane | `tsc` a few times, eslint on changed files; at most one remote job per ~4 h when a focused sim check is too heavy locally | `npm run test:changed -- --remote` |
| TEST (3–6 h) | orchestrator | all lane branches integrated, ONE bundled remote run: full suite (default + batch + architecture), fingerprints for the union of reachable levels with per-lane attribution, native acceptance for changed levels; one report with owners | `sh tools/qa/test-phase.sh <lane branch>...` |
| TEST | lanes (resumed) | rapid fixes for the findings they own, again with `test:changed` | |
| before PROD | orchestrator | the deploy gate ([deploy-gate.md](deploy-gate.md)) on merged main | `npm run gate` |

Never during BUILD: the full suite, all-level fingerprints, native acceptance, `test:gate`, `batch-check.sh`, browsers.
A lane's README carries the "For the TEST phase" block that `test:changed --plan` prints (deferred files, full suite
yes/no, architecture yes/no, fingerprint levels, acceptance candidates). Selection rules and numbers:
[g-test-flow report](../reports/g-test-flow/README.md).

## The rule

**Keep only tests for game-engine logic, or for code used in more than one place (to catch side effects).**

Everything else is covered elsewhere and gets no test:

| Concern                                                                                                           | Covered by                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine logic (sim, combat, AI, navigation, collision, spawning, save/handover, input)                             | `tests/engine` (per change)                                                                                                                                                                       |
| Code shared by many levels or tools (render contracts, asset validator, sim architecture, gate tools, QA drivers) | `tests/shared`, `tests/tools` (per change)                                                                                                                                                        |
| "Does the game boot and draw on both backends?"                                                                   | `tests/e2e` (6 browser tests, `npm run test:smoke`)                                                                                                                                               |
| Can every level be finished with real handovers?                                                                  | `tests/nightly/campaign.test.ts` (one seed-1 bot run L1 → credits)                                                                                                                                |
| Content ratchets over all assets/districts (LOD fidelity, decorations, seams, placement)                          | `tests/nightly/content-invariants.test.ts`                                                                                                                                                        |
| Waves, scripted scenes, accessories, load times                                                                   | `tests/qa/invariants` (`npm run qa:invariants`)                                                                                                                                                   |
| Performance                                                                                                       | `tests/nightly/sim-budget.test.ts`, `tests/nightly/render-budget.spec.ts` (`npm run test:perf`, quiet window), frame hitches `tools/perf/frame-hitch.ts`                                          |
| Level tuning, look, feel, one scripted scene                                                                      | Scene Lab (`npm run scene:catalog`; deploy gate `npm run scene:gate`; full matrix nightly: `npm run scene:matrix:nightly`), the Opus visual QA and the PO-style QA (`docs/qa/regression-gate.md`) |

Not allowed as tests: level-specific tuning checks, numbers or pixels pinned without an engine reason, lane receipts ("AC-xx passed once"), a second test for behaviour another test already covers, perf micro-assertions, visual goldens, tests of one-off scripted scenes.

## Layout and commands

| Path                                                       | Runs                                 | Command                                                                                                 |
| ---------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `tests/engine/*.test.ts`                                   | every change: the files it reaches; all in the TEST phase | `npm run test:changed`; `npm test` (Vitest project `default`)                       |
| `tests/shared/*.test.ts`                                   | every change                         | `npm test`                                                                                              |
| `tests/engine/{l4-contact,determinism,vehicles,tick-fields}.test.ts` | once per merge batch (Vitest project `batch`) | `npm run test:batch`, `sh tools/qa/batch-check.sh`, deploy gate step `batch` |
| `tests/tools/*.test.ts`                                    | every change                         | `npm test`                                                                                              |
| `tests/e2e/*.spec.ts`                                      | every change touching runtime/render | `npm run test:smoke` (builds `build:qa` first; inside `npm run gate` it reuses the gate's public build) |
| `tests/nightly/*.test.ts`, `tests/qa/invariants/*.test.ts` | nightly, once per merged batch       | `npm run test:nightly` (remote: `npm run test:nightly:remote`)                                          |
| `tests/nightly/*.spec.ts`                                  | nightly perf window                  | `npm run test:perf`                                                                                     |
| `tests/qa/invariants` (+ browser part)                     | before PROD batches                  | `npm run qa:invariants`                                                                                 |

The deploy gate (`npm run gate`, [deploy-gate.md](deploy-gate.md)) runs `npm test` with the other steps. `npm run verify -- E<NN>` runs typecheck, lint and `npm test` (per-epic AC tests were lane receipts and are gone).

Helpers that tools import (not tests) live in `tests/helpers`, `tests/e2e/{fixtures,canvas-frame,console-allowlist}.ts`, `tests/fixtures/{scenarios,perf}` (the game itself imports the scenarios) and `tests/scenes` (Scene Lab specs). Evidence archives do not belong under `tests/` (the old `tests/fixtures/reports` lives in git history before 2026-11-30).

## Budget (enforced)

`tools/qa/test-budget.mjs` wraps `npm test`, `test:smoke`, `test:nightly` and `qa:threat` and enforces wall time only:
`npm test` 4 min, smoke 4 min, nightly 20 min, threat 10 min. It fails when the command fails or runs over its budget,
reaps the command's processes, and writes `test-results/timings/<name>.json`.

There is no case or file cap (dropped 2026-11-30): the time budget controls cost, and a cap only pushed assertions into
mega-cases and untested tool scripts (audit render-qa B4). Split a check into as many named cases as readability needs.

At the rewrite (2026-10-27) the suite had 120 collected (133 run) cases in 37 files; `npm test` took 10-15 s on the Mac and 45 s on a runner.

## How to add a test

1. Ask: is this engine logic, or code used in more than one place? If it is one level, one scene, one asset or a tuning value, it does not get a test: use a Scene Lab spec (`specs/scenes`, `tests/scenes/catalog`) or the PO checklist.
2. Put the test in the matching file, as its own named `test(...)`. Every loop iteration labels its assertions (`expect(x, label)`).
3. Name tests after the behaviour, not the ticket ("aim assist picks the zombie closest to the aim ray", not "Q-196 @E05-AC11"). Quote the PO finding in a comment when it motivated the test.
4. Run the real system (SimWorld scenarios, the real validator, the real lock script); avoid mocks except for devices and the DOM.
5. One behaviour per case: a case that checks several unrelated things hides every failure after the first and cannot run alone. Name each case after its behaviour.
6. Stay inside the time budget: a new per-change test must keep `npm test` well under 4 min; anything slower than ~15 s belongs in `tests/nightly`. Never raise the time limits in `test-budget.mjs` without a PO decision.
7. No timing assertions (frame times, wall clock) in functional tests: they belong in the perf window (`npm run test:perf`, `tools/perf/frame-hitch.ts`).

## Regression check

The rewrite was validated by injecting representative regressions into `src/` and confirming the new suite fails (determinism, save/carry-over, aim, collision, spawn admission, GPU limits, asset contract, skinned crowd). Numbers, coverage map and injection table: [test rewrite report](../reports/test-rewrite/README.md).
