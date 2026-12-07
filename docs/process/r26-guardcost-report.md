# Round 26 guard-cost report

## Changes

- `vitest.config.ts`: the 12 ordinary architecture files share the existing `architectureProgram.ts` `globalThis` cache with isolation disabled. The cross-level ESLint fixture stays in a one-worker isolated project because sharing ESLint's filtered configuration with other files changes fixture results. The architecture per-test timeout is 90 s, down from 120 s.
- `tools/qa/architectureCostReporter.js` and `tests/shared/architecture/cost-baseline.json`: record each architecture file's measured duration (replaced by a program-count ratchet, see below).
- `tools/lint/level/inlineRules.js`: restored the three rationale comments verbatim from `38723b1e^:eslint.config.js` beside `no-level-identity`, `no-level-identifier`, and `no-mission-state-literal`.

No guard implementation or verdict changed. The architecture fixtures still pass with the same 94 tests; the isolated cross-level fixture preserves the original ESLint behavior while the other files share the worker cache.

## Local measurements

Both runs used `tools/sim-lock.sh` and two Vitest workers. The before run used the original isolated architecture project; the after run used the shared worker cache and isolated cross-level fixture project. Wall time fell from 124.79 s to 104.45 s (16.3%). Peak RSS rose from 6,812,384 KiB to 7,508,736 KiB (10.2%). The larger retained program improves wall time while raising the two-worker memory peak; both measurements are for the complete Vitest process.

| Architecture file | Before (ms) | After (ms) |
| --- | ---: | ---: |
| `concern-hooks.test.ts` | 276 | 140 |
| `cross-level-references.test.ts` | 12,881 | 12,295 |
| `entity-fields.test.ts` | 5,384 | 342 |
| `json-import-attributes.test.ts` | 6,380 | 1,507 |
| `level-browser-tools.test.ts` | 3 | 0 |
| `level-no-self-id.test.ts` | 104,491 | 99,882 |
| `level-owned-reads.test.ts` | 27,396 | 27,092 |
| `level-rules-sentinels.test.ts` | 8,406 | 1,013 |
| `packages-and-cycles.test.ts` | 26,649 | 17,538 |
| `runtime-field-owners.test.ts` | 16,066 | 3,880 |
| `sim-seams.test.ts` | 9,947 | 2,466 |
| `tool-private-casts.test.ts` | 7,080 | 2,246 |
| `view-seams.test.ts` | 5,729 | 255 |

The before measurements showed the cost of the old per-file isolation: each file that requested the whole-repository program received a fresh module-global cache. After the change, the main architecture project builds that program at most once in each worker; the isolated cross-level fixture has its own program. The largest fixture-heavy file remains similar in cost, while the other shared-program consumers fall substantially.

The 90 s test and hook budget is over four times the longest local assertion measured in the full architecture run (20.9 s); it is lower than the previous 120 s allowance. The remote per-file timings remain pending for the orchestrator after merge.

## Validation

- `npx vitest run tests/shared/architecture --maxWorkers=2` under `sh tools/sim-lock.sh`: 13 files, 94 tests passed; the per-file cost ratchet passed. Vitest duration 103.51 s; shell wall time 104.45 s.
- Before-change run under the same lock and worker count: 13 files, 94 tests passed. Vitest duration 123.75 s; shell wall time 124.79 s.
- `npm run -s lint`: 1,992 files, 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts`: passed, warning counts unchanged (`max-lines` 1; `max-lines-per-function` 117). The prescribed `npx tsx` launcher could not open its IPC socket under the sandbox, so the script ran through Node's tsx loader.
- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json`: passed.
- Fingerprint halves, run sequentially with strict full comparison: L1–L5 and L6–L10 each reported `30/30 cases identical`, exit 0. Some retry samples reached their existing tick budgets; the final strict comparison passed without changing timeout or tick limits.
- Remote architecture and engine/shared measurements are pending for the orchestrator after merge, per the lane instruction. The remote runner pool was unavailable in this environment.

## Open items

- The orchestrator should run the architecture measurement remotely with `NODE_OPTIONS=--max-old-space-size=4096` and two workers, then run the remote engine/shared gate after merging this lane.

## Orchestrator rework (commit)

The lane's wall-time ratchet could not work. Absolute milliseconds against a Mac baseline fail on the 3-4x slower runners. A share-of-run variant was also unstable, because with one shared program per worker the ~10-20 s build lands on whichever file a worker runs first (remote: sim-seams 2.5 s locally, 26 s remotely). The reporter is gone. The ratchet is now deterministic: `tests/setup/architecture-cost.ts` builds the shared program before each file, then counts the TypeScript programs that file builds, using TypeScript's own `beforeProgram` performance counter, and fails above the file's budget in `cost-baseline.json`. Counts were identical across runs, and a budget of 3 for sim-seams (it builds 4) fails as intended. Wall times above stay as information.

Budgets: level-no-self-id 818, packages-and-cycles 42, tool-private-casts 10, level-owned-reads 9, json-import-attributes 5, sim-seams 4, cross-level-references 2, four files at 1, two at 0.

Open for round 27: `level-no-self-id.test.ts` builds 818 programs (one per probe, ~100 s, ~55% of the architecture run); a lane should reuse one program (oldProgram / a single multi-file fixture program) and lower its budget.
