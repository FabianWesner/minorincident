# R7-3 registry audit

The audit attributes every remaining fingerprint delta to the required neutral routine-label rename. The unintended L1 toy regression has been fixed. The baseline is re-recorded only after the exhaustive captured-state comparison below.

## Corrected unintended regression

The original move accidentally removed `levelOne.installToys` from `src/levels/L1/index.ts` along with the population fields. This disabled the bicycle and toy installation and removed 11 entities from the initial L1 world (707 on main versus 696 in the lane). This was not an intended R7-3 change. The field has been restored.

A fresh origin/main worktree at 8b896df5 produced 6/6 strict L1 matches against main's baseline. The broken lane completed L1 in 65 samples and retried in 60; after restoring toy installation the lane again completes in 57 samples and retries in 65, on both tiers, matching main. Hashes still differ because serialized schedule anchor strings changed from `l1/*` to `civ/*`; the exhaustive diagnostic below proves these are the only remaining L1 differences.

Evidence: `/private/tmp/r7-audit-main-L1.json`, `/private/tmp/r7-audit-fixed-L1.json` and corresponding `.log` files. Both runs use seed 1 and the full 240 second bot budget.

## Integration

Reverted timeout-increase commit 6aaa7a0b in 0efaac4c. Restored main's fingerprint baseline in a9617285. Merged origin/main (r7-seams and r7-minors) without conflicts. Subsequently merged origin/main 14847ad5, including r7-sentinels, without conflicts; the shared seam catalogue remains authoritative.

## Per-case fingerprint evidence after restoring toys

Compared against origin/main's restored baseline after merging 14847ad5, with seed 1, high and low tiers, 1800 empty ticks, and 240 seconds for each complete/retry bot. Halves ran sequentially. There are 36 hash deltas and 24 exact matches. All 40 complete/retry outcomes and all 60 sample counts are unchanged. The table retains all outcomes; the temporary JSON report is not committed.

| Level | Tier | Input    | First changed tick | Samples old → new | Outcome old → new         |
| ----- | ---- | -------- | ------------------ | ----------------- | ------------------------- |
| L1    | high | empty    | 1                  | 16 → 16           | — → —                     |
| L1    | high | complete | 120                | 57 → 57           | complete → complete       |
| L1    | high | retry    | 120                | 65 → 65           | complete → complete       |
| L1    | low  | empty    | 1                  | 16 → 16           | — → —                     |
| L1    | low  | complete | 120                | 57 → 57           | complete → complete       |
| L1    | low  | retry    | 120                | 65 → 65           | complete → complete       |
| L2    | high | empty    | 1440               | 16 → 16           | — → —                     |
| L2    | high | complete | 1440               | 85 → 85           | complete → complete       |
| L2    | high | retry    | 1440               | 92 → 92           | complete → complete       |
| L2    | low  | empty    | 1440               | 16 → 16           | — → —                     |
| L2    | low  | complete | 1440               | 85 → 85           | complete → complete       |
| L2    | low  | retry    | 1440               | 92 → 92           | complete → complete       |
| L3    | high | empty    | identical          | 16 → 16           | — → —                     |
| L3    | high | complete | identical          | 109 → 109         | complete → complete       |
| L3    | high | retry    | identical          | 120 → 120         | tick-budget → tick-budget |
| L3    | low  | empty    | identical          | 16 → 16           | — → —                     |
| L3    | low  | complete | identical          | 109 → 109         | complete → complete       |
| L3    | low  | retry    | identical          | 120 → 120         | tick-budget → tick-budget |
| L4    | high | empty    | 1                  | 16 → 16           | — → —                     |
| L4    | high | complete | 120                | 120 → 120         | tick-budget → tick-budget |
| L4    | high | retry    | 120                | 120 → 120         | tick-budget → tick-budget |
| L4    | low  | empty    | 1                  | 16 → 16           | — → —                     |
| L4    | low  | complete | 120                | 120 → 120         | tick-budget → tick-budget |
| L4    | low  | retry    | 120                | 120 → 120         | tick-budget → tick-budget |
| L5    | high | empty    | identical          | 16 → 16           | — → —                     |
| L5    | high | complete | identical          | 106 → 106         | complete → complete       |
| L5    | high | retry    | identical          | 113 → 113         | complete → complete       |
| L5    | low  | empty    | identical          | 16 → 16           | — → —                     |
| L5    | low  | complete | identical          | 106 → 106         | complete → complete       |
| L5    | low  | retry    | identical          | 113 → 113         | complete → complete       |
| L6    | high | empty    | identical          | 16 → 16           | — → —                     |
| L6    | high | complete | identical          | 98 → 98           | complete → complete       |
| L6    | high | retry    | identical          | 120 → 120         | tick-budget → tick-budget |
| L6    | low  | empty    | identical          | 16 → 16           | — → —                     |
| L6    | low  | complete | identical          | 98 → 98           | complete → complete       |
| L6    | low  | retry    | identical          | 120 → 120         | tick-budget → tick-budget |
| L7    | high | empty    | 1                  | 16 → 16           | — → —                     |
| L7    | high | complete | 120                | 89 → 89           | complete → complete       |
| L7    | high | retry    | 120                | 81 → 81           | complete → complete       |
| L7    | low  | empty    | 1                  | 16 → 16           | — → —                     |
| L7    | low  | complete | 120                | 89 → 89           | complete → complete       |
| L7    | low  | retry    | 120                | 81 → 81           | complete → complete       |
| L8    | high | empty    | 1                  | 16 → 16           | — → —                     |
| L8    | high | complete | 120                | 120 → 120         | tick-budget → tick-budget |
| L8    | high | retry    | 120                | 120 → 120         | tick-budget → tick-budget |
| L8    | low  | empty    | 1                  | 16 → 16           | — → —                     |
| L8    | low  | complete | 120                | 120 → 120         | tick-budget → tick-budget |
| L8    | low  | retry    | 120                | 120 → 120         | tick-budget → tick-budget |
| L9    | high | empty    | 1                  | 16 → 16           | — → —                     |
| L9    | high | complete | 120                | 88 → 88           | complete → complete       |
| L9    | high | retry    | 120                | 120 → 120         | tick-budget → tick-budget |
| L9    | low  | empty    | 1                  | 16 → 16           | — → —                     |
| L9    | low  | complete | 120                | 88 → 88           | complete → complete       |
| L9    | low  | retry    | 120                | 120 → 120         | tick-budget → tick-budget |
| L10   | high | empty    | identical          | 16 → 16           | — → —                     |
| L10   | high | complete | identical          | 120 → 120         | tick-budget → tick-budget |
| L10   | high | retry    | identical          | 120 → 120         | tick-budget → tick-budget |
| L10   | low  | empty    | identical          | 16 → 16           | — → —                     |
| L10   | low  | complete | identical          | 120 → 120         | tick-budget → tick-budget |
| L10   | low  | retry    | identical          | 120 → 120         | tick-budget → tick-budget |

## Exact delta attribution

The diagnostic reruns the same simulation with the same inputs and hashes a copy of each sampled `getState()` result. Only properties named `anchor` with one of six values are translated: `civ/walk`, `civ/look`, `civ/chat`, `civ/seat`, `civ/flowers`, `civ/haven` back to `l1/walk`, `l1/look`, `l1/chat`, `l1/seat`, `l1/flowers`, `l2/haven`. It preserves arrays, undefined properties, and numbers. It does not modify the live world, RNG, inputs, durations, targets, state-hash implementation, or baseline. Therefore an exact core and full digest match proves that those label strings account for the entire sampled-state delta, rather than merely showing similar bot outcomes.

Both diagnostic halves match main 30/30 each: **60/60 cases**, including both digests at every sample, identical sample counts, and all 40 complete/retry outcomes. This proves the entire sampled-state delta for every level is the six routine-label strings. Evidence: `/private/tmp/r7-normalized-first.json`, `/private/tmp/r7-normalized-second.json` and their logs. The diagnostic script was removed after verification; the shipped hash function is unchanged.

| Level | Exact writer responsible for the changed serialized text                                                                                                            | Why the former data was wrong                                                                                                                                                                                                                                                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1    | `src/sim/district/GrovePopulation.ts`: `groveContext`, `groveCircle`, `groveSitter`, `groveGardener`; `PedestrianPopulation.spawnPedestrian` for ordinary schedules | The town is D-GROVE content shared with L4. Its activity labels were named after L1 and sourced through the first registered package. The required neutral rename changes stored text only. With `installToys` restored, the diagnostic proves all sampled L1 state is identical after translating that text back. L1's old placement, toys, timing, outcomes, and RNG are preserved. |
| L2    | `src/sim/outbreak/PedestrianPopulation.ts`, `spawnPedestrian`; `src/sim/outbreak/Outbreak.ts:fleeHaven`, haven schedule creation                                    | The default pedestrian schedule read L1's package labels even in L2, while haven activity used the hard-coded L2 label in shared outbreak code. Both are now neutral labels. First divergence is tick 1440, when those schedules enter sampled state. The diagnostic proves no other sampled L2 state changes.                                                                        |
| L4    | `PedestrianPopulation.spawnPedestrian` (called from L4's district population); D-GROVE planner helpers listed for L1 when invoked                                   | L4 shared the same D-GROVE landmarks and clearance anchors, but its shared schedules still carried L1 tags through registry fallback. Landmarks/clearance are now owned once by D-GROVE; values are unchanged. The diagnostic proves the remaining sampled deltas are only label text.                                                                                                |
| L7    | `PedestrianPopulation.spawnPedestrian`, via `LevelSevenEncounters` pedestrian/guard creation                                                                        | The running night level previously inherited L1's walk/look labels. It now receives the neutral default rather than data from an unrelated registered level.                                                                                                                                                                                                                          |
| L8    | `PedestrianPopulation.spawnPedestrian`, via `LevelEightZoo` staff and `zoo/prepare.ts` pedestrians                                                                  | Zoo staff/default pedestrian schedules inherited L1's walk/look tags. Neutral schedule labels remove that unrelated-level dependency.                                                                                                                                                                                                                                                 |
| L9    | `PedestrianPopulation.spawnPedestrian`, via `LevelNineDriving` passenger and guard creation                                                                         | Highway passengers/guards inherited L1's walk/look tags from the registry. Neutral defaults remove that unrelated-level dependency.                                                                                                                                                                                                                                                   |

L3, L5, L6 and L10 have no fingerprint deltas at all. The resume-codec fix in `src/sim/progression/Save.ts:resumeCodec` resolves `levelPackage(savedResume.level)` instead of the first resumable package. Its legacy level inference and neutral label migration are exercised by the existing save decode/round-trip tests. No fingerprint case changes because of the codec selection.

## Acceptance and gate evidence

After restoring toy installation, high-tier `qa:accept -- --level <L> --skip-browser --tier high` reran for L1, L4 and ambient level L8. Failing rows are L1-06/L1-08, L4-07 and L8-02, respectively; those exact rows were reproduced on origin/main e44d317e in the earlier isolated main comparison. All checkpoint controls pass (2/6/15 clauses). There are no additional failing row IDs. Earlier high-tier runs for L2, L7 and L9 had zero fresh failing rows. Generated acceptance files were restored and receipts removed.

Both TypeScript projects pass. Lint: 0 errors, 118 warnings; ratchet unchanged at max-lines=1 and max-lines-per-function=117. Standalone architecture: 10/10. Full remote engine/shared: 60 files, 297/297 tests (runner 91.98.42.75, 593.45 seconds). The first remote attempts exposed a sparse-checkout asset omission and a 30-second architecture timeout; supplying the existing tracked flamingo asset and retrying completed the unchanged gate. No timeout increases remain.

## Paths and guards

- `src/levels/L1/districtGameplay.ts` → `src/content/districts/D-GROVE.ts`; duplicate L1/L4 package landmark/clearance declarations removed.
- `src/sim/outbreak/GrovePopulation.ts` → `src/sim/district/GrovePopulation.ts`; gardening/seats helpers moved beside it. `sim/root/installGroveOutbreak.ts` retains composition wiring to avoid the NPC/outbreak package cycle; `sim/district/groveOutbreak.ts` owns district population activation.
- Call sites in level packages, rendering, debug tools, QA, scene-lab docs and Blender authoring were updated for the helper moves. No shared simulation logic was copied into a level package.
- Shared registry `.find` lookups: 5 → 0 (landmarks, routine labels, district gameplay, pedestrian schedules, resume codec). The architecture guard rejects new `levelPackages().find(` occurrences in shared source outside the registry/Campaign exceptions. The slash-prefix lint guard now matches any `l<digits>/` prefix. Lint warning counts remain 118 → 118.
- Save decode migrates the six legacy serialized schedule labels in both current/retry snapshots and dispatches resume decoding by the saved level, with the save round-trip assertions retained.

Only label text is intentionally re-recorded. No gameplay timing, placement, RNG, bot outcome, or sampled state other than those strings is accepted as changed.

## Final ordinary fingerprint gate

After the dedicated re-record commit `a584970e` (`fingerprint: re-record after R7-3 fix`), the unmodified fingerprint tool passed **30/30 cases identical** for L1–L5, then **30/30 cases identical** for L6–L10, sequentially, with `--strict-full --compare tests/fixtures/sim-fingerprint/base.json`. Evidence: `/private/tmp/r7-green-first.log` and `/private/tmp/r7-green-second.log`. All required gate steps are green. No timeout increases, diagnostic scripts, acceptance artifacts, or temporary delta JSON remain in the worktree. No open items.
