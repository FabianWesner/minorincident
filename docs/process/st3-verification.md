# ST3 verification report

Pending searches in `src/sim/nav/NavGrid.ts` now survive revisions that leave their discovered cells unchanged. `src/sim/ai/infected/InfectedSystem.ts` reduces the crowd queue lane cap from 4 to 1.5 route budgets. `src/sim/outbreak/Allies.ts` reduces immediate run slices from 48,000 to 800 expansions. Human windups now use attack mode and restore their prior intent in the shared infected brain; routing and respawn consume the retained intent. No files moved.

## Measurements

A* complete HIGH, seed 1, 240 s: all 14,400 update calls included (zero-expansion ticks included). L4 mean 815, p95 3240; L8 mean 821, p95 3055. Active-A* ticks only: L4 mean 1248/p95 3672; L8 mean 2029/p95 3800. Both percentile definitions satisfy the requested bounds.

L3 complete: 219.52 s, 2 deaths. Isolated ablation disabling attack-mode assignment, keeping all other changes: tick-budget at 240 s, 2 deaths. Thus attack state bookkeeping changes the fight outcome; budget changes alone do not explain its recovery. The ablation does not establish a specific individual actor cause.

L2 native clauses pass on both tiers: ordinary route 32 escape-area infected, 4 groups, 10/56 chasing (17.86%), 6 singles; axe route 32 escape-area infected, 4 groups, 8/50 chasing (16%), 6 singles. Thresholds unchanged. Full row remains NOT CHECKED because its required review is stale and its review clause uses the old low-tier requirement. Acceptance reports were redirected to /private/tmp/st3-qa-both; tracked reports untouched.

## Fingerprints

Re-recorded both halves with tiers-equal: all cases equal across tiers. Both strict-full comparisons pass 30/30. Below, high and low have identical deltas; each row represents both cases. Unlisted empty inputs are unchanged. Sample end ticks are checkpointed at 120-tick intervals, not exact completion times.

| Level | Input    | First changed tick | Old last sample | New last sample | New outcome |
| ----- | -------- | -----------------: | --------------: | --------------: | ----------- |
| L1    | complete |                840 |            6840 |            6840 | complete    |
| L1    | retry    |                840 |            7680 |            7800 | complete    |
| L2    | complete |               4080 |            8880 |           10200 | complete    |
| L2    | retry    |               4200 |           11520 |           11040 | complete    |
| L3    | complete |               1560 |           14400 |           13080 | complete    |
| L3    | retry    |               1560 |           14400 |           14400 | tick-budget |
| L4    | complete |               2040 |           14400 |           14400 | tick-budget |
| L4    | retry    |               2040 |           14400 |           14400 | tick-budget |
| L5    | complete |               5760 |           12720 |           12720 | complete    |
| L5    | retry    |               8520 |           13560 |           13560 | complete    |
| L6    | complete |               3720 |           11760 |           11760 | complete    |
| L6    | retry    |               7080 |           14400 |           14400 | tick-budget |
| L7    | empty    |                480 |            1800 |            1800 | empty input |
| L7    | complete |                120 |           11040 |           11040 | complete    |
| L7    | retry    |                120 |            9480 |            9840 | complete    |
| L8    | empty    |               1320 |            1800 |            1800 | empty input |
| L8    | complete |               1320 |           14400 |           14400 | tick-budget |
| L8    | retry    |               1320 |           14400 |           14400 | tick-budget |
| L9    | complete |                240 |           10560 |           10560 | complete    |
| L9    | retry    |                240 |           14400 |           14400 | tick-budget |
| L10   | empty    |               1800 |            1800 |            1800 | empty input |
| L10   | complete |                720 |           14400 |           14400 | tick-budget |
| L10   | retry    |                720 |           14400 |           14400 | tick-budget |

## Checks

Both TypeScript projects clean. Lint: 0 errors, 151 warnings. Ratchet unchanged (6 catalog IDs, 28 file lengths, 117 function lengths). Architecture: 4 tests pass. Local engine/shared: 35 files, 224 tests pass after restoring the ignored flamingo build artifact from another checkout. Required remote engine/shared command: 35 files, 224 tests pass on 91.98.42.75, exit 0; no timeout reruns needed.

## Open items

Fresh L2-11 review/PO closure remains required. Ally run slice reduction still needs a specific long-retreat reachability outcome check; a low expansion percentile alone does not establish that long routes complete.

## Retreat comparison follow-up

A 240 s L8 trace of live ally run orders compared the committed 800-expansion slice with an isolated 48,000-slice ablation. Actor 37 never moved during multiple long orders with 800; it moved with 48,000. Actors 35 and 40 also made less progress at 800. This contradicts completion of the ally-routing requirement: replace the budget-only reduction with shorter reachable goals, then repeat measurements and fingerprints. The current commit is an intermediate result.

## Final retreat correction

`src/sim/steering/steer.ts` accepts a caller-selected pending-search lifetime; `src/sim/locomotion/walk.ts` gives authored ally run orders enough 800-node slices for the former 48,000-node total allowance. Ordinary movement retains its four-tick limit. `src/levels/L8/LevelEightZoo.ts` now floods from the same body-visible start cell used by movement and selects the nearest cell anywhere in that component when the local 8 m probe fails, instead of restoring an unreachable authored target.

A live actor trace confirms actor 37 moves again and all sampled run targets are reachable; actors 35 and 40 regain the longer-retreat progress lost with the budget-only reduction. L4 all-tick mean 913/p95 3480; L8 mean 908/p95 3800. L3 remains complete at 219.52 s with 2 deaths. Both TypeScript projects and lint/ratchet pass unchanged counts. Architecture 4/4 and the required remote suite 224/224 pass on the final source. Requested L2 HIGH acceptance exits 0 with both native clauses passing, 0 fresh failing rows; overall review status remains open.

Both halves were re-recorded again with tiers-equal: all cases equal. Relative to the earlier ST3 fixture, only L4 complete/retry (first difference tick 3120) and all L8 cases (1320) change, identically on both tiers. All 240 s outcomes remain as in the table above. Strict-full comparisons pass: 30/30 L1–L5 and 30/30 L6–L10 cases identical.

The earlier retreat comparison warning is resolved by these corrections. The remaining external item is fresh L2-11 review/PO closure against the current criterion; no acceptance threshold or report status was loosened.
