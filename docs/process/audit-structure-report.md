# Audit structure lane report

Date: 2026-12-07

## Rows

1. **missions 1.6b — runtime anchors:** moved runtime anchors into checkpointed mission state and retained old-save fallback. L8 escape objective text now lives in zoo state; `zoo/escape.ts` owns its boarding line. Commits: `87870d0e`, `598ff9fc`. Runtime-state hashes may differ for L6, L8, and L10 where anchors are used; L8 also carries its dynamic escape objective text. Untouched levels leave the optional anchor map absent. The L2 delayed-board assertion in `tests/nightly/mission-interactions.test.ts` fails independently: after the 15-minute wait it receives phase `ride`, expected `alarm`.
2. **missions 1.7c — emergence:** L2/L3 distances moved to their data and L4 now shares `doorUsable` eligibility. Commit: `d853eb00`. L4 retains its distinct queue scheduling and promotion: it accounts for corridor progress, cellar distance, reserved roster, cap/reuse, and soldier pockets.
3. **missions 2e — ID ranges:** centralized blocker and gunfire bases with unchanged values and a range-overlap test. Commit: `34ae7cfa`. Architecture verification found the registry import created a `sim/ai ↔ sim/missions` package cycle and the shared L3/L4 key named L3 in L4. The follow-up moves the registry to `src/core/missionIdRanges.ts`, names the key `sharedSpectacle`, and updates consumers/tests. The orchestrator committed the follow-up.
4. **sim-core 3e — crow/cat systems:** removed unused crow/cat archetypes, crow-specific flock simulation/render/damage, perches, fixtures, tools, and asset entries; kept L8 flamingo herd-dive, L8 herd coordination, and `perched` state. Commit: `790707fe`.
5. **missions 4.1/4.2 — population values:** added one L3 population scale and routed runtime/acceptance counts through it; moved the named L7 thresholds/counts, L8 cap, and L9 caps/mega HP into level data. Commit: `a3f044a4`.
6. **missions 3.4 — comment history:** not merged, see below.

## Checks

- `npm run -s typecheck`: passed (both tsconfig projects).
- `npm run -s lint`: passed with 0 errors.
- `node --import tsx tools/qa/lint-ratchet.ts`: passed.
- Architecture projects (`architecture`, `architecture-fixtures`, `--maxWorkers=1`): passed, 109 tests.
- `tests/engine/mission-id-ranges.test.ts`: passed, 2 tests.
- `tests/engine/infected-ai.test.ts`: passed, 5 tests.
- Previously run touched-area tests: `tests/engine/l8-actor-state.test.ts` 5 passed; `tests/shared/render-contracts.test.ts` 45 passed.
- `tests/nightly/mission-interactions.test.ts`: one existing L2 delayed-rider assertion fails as described in row 1; left unrelated behavior unchanged.
- The 60/60 whole-lane fingerprint gate remains for the orchestrator; no local multi-level fingerprints were run.

## Orchestrator review

Row 2e: the lane's central table named every level in shared code and passed lint only through an exemption. Each level now owns its ids in `src/levels/LN/ids.ts`, the shared infected-only walls in `src/core/blockerIds.ts`, and one test checks overlaps. Numbers are unchanged.

Row 3e: the `loud` noise argument, used only by the crows, is gone too.

Row 3.4 is DECIDED the other way and the lane's 134-file edit was discarded. It removed tags by pattern, left broken sentences, and deleted the marks that say which values the PO asked for and which acceptance row needs them. Those marks prevent mistakes: on the same day one of them stopped the removal of the L7 Alpha health the PO had requested. Comments that name a PO request, an acceptance row or a measured reason stay. Lane and batch tags are dropped when a comment is edited anyway.

## Verification

- Same play as main in all 30 high cases (empty, complete, retry) when the removed crow fields, the marker storage and the unused `interaction` counter of the L8 escape step are ignored. All 60 fingerprints were re-recorded for the changed state shape: 50 differ, none in length or outcome, and HIGH equals LOW in all 30 pairs.
- Suite 520 passed; the L4 outside-wire test timed out on the runner and passes locally. Smoke 7/7.
