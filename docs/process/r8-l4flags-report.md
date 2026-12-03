# R8-4a: retreat and gate actor state

## Change

L4 stores its street clearing marker, defender assignment and breach leg in `levelActor.l4Retreat`; L8 stores its gate leg in `levelActor.l8Gate`. The level packages migrate old infected records during actor restore and on access. The final tree merges `origin/main` at 8b6edf85 (R8-4b and R8-1). Pool reset removes level state with the rest of the actor. The shared infected component no longer declares those fields. L4 publishes pace and destination clearance through authored orders. L4 owns its hit, noise, sight and flow-field exceptions through declared seams; L4 and L8 receive order interruption/advancement events to update their legs. The shared walker consumes order data and does not read the level flags.

## Snapshot equivalence

Compared with the new `origin/main` baseline after merging R8-4b, the diagnostic maps `levelActor.l4Retreat.clearingStreet` to `infected.clearingStreet`, `l4Retreat.breachLeg` and `l8Gate.leg` to `infected.breachApproach`, and a true `l4Retreat.armyApproach` to `infected.armyApproach`. The former pool initialization wrote `armyApproach: false` on ordinary spawned infected; the new representation uses absence for false. The projection restores that false on actor records. It rejects unexpected route fields and overlapping old/new fields and removes empty level-actor parents. Other level components are retained. For inactive chunks it parses and reconstructs the JSON record strings, inserting the old default at its original key position (after `downedAt` if present, otherwise `pathGrid`), because the full digest includes those strings byte for byte.

Against `tests/fixtures/sim-fingerprint/base.json` from R8-4b, the first half matched **30/30** core and full digests. The second half matched **30/30** core digests and 24/30 full digests with the initial projection. The four L9 complete/retry full-digest differences were traced to inactive chunk JSON: first the projection missed strings, then it inserted the default before an existing `downedAt`. The corrected projection matched all **6/6 L9 cases** including full digests, yielding **60/60** case equivalence across the two runs. Sample counts and ticks were the same. The diagnostic is `/private/tmp/r8-l4-projection-merged.ts` and is not the gate.

## Checks

- Both TypeScript configurations passed after integration.
- Architecture test: 16/16 passed on the tree with R8-4b and R8-1 merged. L4 contact and actor-state tests: 13/13 passed before the merges; both are included in the final remote suite.
- Lint: 0 errors, 118 warnings; lint ratchet passed.
- Final remote engine/shared suite: **65 files / 326 tests passed** on runner 91.98.42.75 after merging R8-1 and R8-4b. An earlier run failed the flamingo render contract because a tracked sparse-worktree asset was missing; after restoring it on the merged tree, the passing run included that contract. An intermediate run had one L4 contact failure whose detailed output was truncated; the final run passed that file.
- L4 threat audit: both combined candidate and `origin/main` 8b6edf85 produced the same two flags, `FIRST_ATTACK_OVER_10_SECONDS` and `L4-07 first attack:FAIL`; measured first attack was 16.75 s high and 18.92 s low in both. The audit exits 1 on those existing flags. Candidate and baseline receipts are `/private/tmp/r8-l4-threat-final/README.md` and `/private/tmp/r8-l4-threat-main-final/README.md`.
- Raw fingerprint fixture re-recorded separately in `15e12387`; all 60 sample tick sequences and outcomes match the R8-4b baseline. Strict comparison on the combined tree: L1–L5 **30/30**, followed by L6–L10 **30/30**, both with full digests. The default `npm test` with the configured two workers hit its 240 s batch limit without a result; `npm test -- --maxWorkers=4` passed **71 files / 351 tests** in 146.3 s using the same budget. The remote `tests/tools` suite separately passed 6 files / 24 tests, with 1 skipped.

## Per-case recording comparison

Every case retains its sample ticks and outcome. “First raw difference” identifies the first differing core or full digest; the projected comparison above matches all samples.

| Level | Tier | Input | Samples | Outcome | First raw difference | Projected |
|---|---|---|---:|---|---:|---|
| L1 | high | empty | 16 | — | — | identical |
| L1 | high | complete | 57 | complete | 4200 | identical |
| L1 | high | retry | 65 | complete | 4200 | identical |
| L1 | low | empty | 16 | — | — | identical |
| L1 | low | complete | 57 | complete | 4200 | identical |
| L1 | low | retry | 65 | complete | 4200 | identical |
| L2 | high | empty | 16 | — | — | identical |
| L2 | high | complete | 85 | complete | 3960 | identical |
| L2 | high | retry | 92 | complete | 3960 | identical |
| L2 | low | empty | 16 | — | — | identical |
| L2 | low | complete | 85 | complete | 3960 | identical |
| L2 | low | retry | 92 | complete | 3960 | identical |
| L3 | high | empty | 16 | — | — | identical |
| L3 | high | complete | 109 | complete | 600 | identical |
| L3 | high | retry | 120 | tick-budget | 600 | identical |
| L3 | low | empty | 16 | — | — | identical |
| L3 | low | complete | 109 | complete | 600 | identical |
| L3 | low | retry | 120 | tick-budget | 600 | identical |
| L4 | high | empty | 16 | — | — | identical |
| L4 | high | complete | 120 | tick-budget | 2040 | identical |
| L4 | high | retry | 120 | tick-budget | 2040 | identical |
| L4 | low | empty | 16 | — | — | identical |
| L4 | low | complete | 120 | tick-budget | 2040 | identical |
| L4 | low | retry | 120 | tick-budget | 2040 | identical |
| L5 | high | empty | 16 | — | 1 | identical |
| L5 | high | complete | 106 | complete | 120 | identical |
| L5 | high | retry | 113 | complete | 120 | identical |
| L5 | low | empty | 16 | — | 1 | identical |
| L5 | low | complete | 106 | complete | 120 | identical |
| L5 | low | retry | 113 | complete | 120 | identical |
| L6 | high | empty | 16 | — | — | identical |
| L6 | high | complete | 98 | complete | 2040 | identical |
| L6 | high | retry | 120 | tick-budget | 2040 | identical |
| L6 | low | empty | 16 | — | — | identical |
| L6 | low | complete | 98 | complete | 2040 | identical |
| L6 | low | retry | 120 | tick-budget | 2040 | identical |
| L7 | high | empty | 16 | — | 1 | identical |
| L7 | high | complete | 89 | complete | 120 | identical |
| L7 | high | retry | 81 | complete | 120 | identical |
| L7 | low | empty | 16 | — | 1 | identical |
| L7 | low | complete | 89 | complete | 120 | identical |
| L7 | low | retry | 81 | complete | 120 | identical |
| L8 | high | empty | 16 | — | 1320 | identical |
| L8 | high | complete | 120 | tick-budget | 1320 | identical |
| L8 | high | retry | 120 | tick-budget | 1320 | identical |
| L8 | low | empty | 16 | — | 1320 | identical |
| L8 | low | complete | 120 | tick-budget | 1320 | identical |
| L8 | low | retry | 120 | tick-budget | 1320 | identical |
| L9 | high | empty | 16 | — | 1 | identical |
| L9 | high | complete | 88 | complete | 120 | identical |
| L9 | high | retry | 120 | tick-budget | 120 | identical |
| L9 | low | empty | 16 | — | 1 | identical |
| L9 | low | complete | 88 | complete | 120 | identical |
| L9 | low | retry | 120 | tick-budget | 120 | identical |
| L10 | high | empty | 16 | — | 120 | identical |
| L10 | high | complete | 120 | tick-budget | 120 | identical |
| L10 | high | retry | 120 | tick-budget | 120 | identical |
| L10 | low | empty | 16 | — | 120 | identical |
| L10 | low | complete | 120 | tick-budget | 120 | identical |
| L10 | low | retry | 120 | tick-budget | 120 | identical |
