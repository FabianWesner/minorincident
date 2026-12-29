# QA acceptance audit closure

Scope: B2 and B1b from `audit-closure-2026-12-07.md`. Targets and measurements remain unchanged. No source runtime files or specification files were edited.

## B2: shared evaluators

| Shared row | Previous acceptance owner | Previous threat owner(s) | Shared evaluator now used by both views |
|---|---|---|---|
| G-13 follower pace and wait share | `tools/qa/accept/sharedRows.ts` | `tools/qa/accept/census.ts` (`phaseFlags`), `tools/qa/acceptance/levels/registry.ts` (`followerCoverageFlags`), `tools/qa/threat/followerPace.ts`, and `tools/qa/threat/report.ts` | `tools/qa/accept/followerPace.ts` (`measureFollowerPaceGroup`, `measureFollowerPace`, `measureFollowerWait`) |
| G-22 announced cohort count and first-attack deadline | `tools/qa/accept/sharedRows.ts` | `tools/qa/threat/waves.ts` (`waveFlags`) and `tools/qa/threat/verdict.ts` (receipt flags) | `tools/qa/accept/cohort.ts` (`evaluateCohort`) |
| Combat attack-rate rows: L1-08, L2-07, L3-03, L4-07, L5-05, L6-05, L7-05, L8-06, L10-11; extra windows L2-12 and L6-07 | `tools/qa/accept/sharedRows.ts` for L1-08 through L8-06; level `rows.ts` for L2-12, L6-07, and L10-11 | `tools/qa/threat/verdict.ts` and `tools/qa/threat/report.ts` | `tools/qa/accept/rateVerdict.ts` (`evaluateRate`) |

The threat report now derives the displayed follower ratios, pace findings, cohort flags, and attack-rate verdicts through those shared evaluators. G-13's human group median excludes the corgi. The corgi remains an evaluated follower row in threat receipts and is compared with the human group median. This can clear a human `SLOW_FOLLOWER:<id>` flag when a faster corgi had inflated the old median, or add that flag for the corgi when its own pace is below the human median. Missing pace coverage continues to use `FOLLOWER_PACE_UNOBSERVED:<id>`.

### Recorded receipt comparison

Compared the recorded L7 receipt in `docs/reports/r13-followers/targeted.json` before and after the shared human-group calculation. The archive has companion ID 20 on seeds 2–3 but omits it from seed 1; the comparison carries the known ID 20 across the three seed records. Overall skilled pace changes PASS → FAIL and adds the threat flag `step/departure:SLOW_FOLLOWER:65`. The sole follower/phase verdict change is `step/departure`, follower 65, PASS → FAIL. The recorded passive pace verdict and flags do not change. Its seed ratios change from 0.918904 / 0.951270 / 0.997685 to 0.918754 / 0.946490 / 0.997159; two valid seeds now fall below 0.95. No other follower/phase verdict changed in this receipt. This is the expected G-13 threat-side change caused by using the human-only median.

The archived native route receipts in this worktree do not contain a full comparable acceptance receipt with initial/final snapshots, so an acceptance report-level replay was not possible. A synthetic native receipt is fed through `evaluateSharedRows`, and matching seed observations are fed through the threat pace evaluator; the test asserts the same G-13 verdict and verifies the corgi's own row. The same test checks G-22 and rate-floor parity.

## B1b: target ownership

`tools/qa/acceptance/targets.ts` is now the sole source for the follower ratio (`0.95`), wait share (`0.1`), kiting landed-hit floor (`2`), and circle movement floor (`0.95`). The census, level registry, multi-seed follower verdict, and threat report read those targets through the shared evaluator or target object. Values and measured inputs are unchanged.

## Validation

- `npx tsc --noEmit && npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run lint` — 0 errors; 118 existing warnings.
- `node --import tsx/esm tools/qa/lint-ratchet.ts` — passed: 1,998 files, 0 errors, 118 warnings; ratchet `{ "max-lines": 1, "max-lines-per-function": 117 }`.
- `npx vitest run tests/tools/gate-tools.test.ts --maxWorkers=1 --configLoader runner` — passed: 1 file, 8 tests.

The package-script `npm run lint:ratchet` invocation could not open tsx's IPC pipe under the sandbox (`listen EPERM`); running the same script through Node's tsx ESM loader succeeded. No browsers or acceptance runs were started.
