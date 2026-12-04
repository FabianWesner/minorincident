# R9 state lane

## Changes

- **R9-m5:** `infected.flankTarget` now belongs to `levelActor.l4Retreat.flankTarget`. L4 reads, writes and upgrades the field through its actor-state owner; the pending `infected.flankTarget` declaration is removed from `seams.ts`.
- **R9-m6:** L4 and L8 own their legacy actor-state save migrations in their level packages. Shared `progression/Save.ts` no longer translates `l4ArmyApproach`/`l4FlankTarget` or recognizes L8 gate-name strings. L4 migration moves its old assignment fields to `levelActor.l4Retreat`; L8 migration moves recognized old gate legs to `levelActor.l8Gate`.
- **R9-m7:** Refuge data carries `exit: true` for actual map exits. `Outbreak` builds `exitRefuges` from this property, not the refuge id.
- **R8-m7:** Scenario definitions supply sandbox weather timelines to `WeatherSystem`; the shared system no longer selects timelines by `world.scenario`.
- Added an old-format save decode and encode/decode round-trip check for L4 actor state.

## Fingerprint projection evidence

The requested L4 state-path move changes raw fingerprints. The diagnostic projection maps only
`levelActor.l4Retreat.flankTarget` back to `infected.flankTarget`, deleting the now-empty `l4Retreat` and `levelActor` parents when applicable. It changes no values, actor IDs, ticks, or other state paths. For each changed case, sample ticks and outcome matched the base; raw hashes matched at 107/120 samples and projected core **and** full hashes matched at 120/120 samples. The first raw divergence is tick 12,960 in every case.

| Case | Base outcome | Candidate outcome | Samples / tick sequence | Raw hash pairs equal | Projected core + full equal |
|---|---|---|---:|---:|---:|
| L4 high complete | tick-budget | tick-budget | 120 / identical | 107/120 | 120/120 |
| L4 high retry | tick-budget | tick-budget | 120 / identical | 107/120 | 120/120 |
| L4 low complete | tick-budget | tick-budget | 120 / identical | 107/120 | 120/120 |
| L4 low retry | tick-budget | tick-budget | 120 / identical | 107/120 | 120/120 |

The other L1–L5 cases remain raw-identical (26/30 overall before re-record). L6–L10 remain raw-identical (30/30). Therefore the fixture update is limited to these four L4 cases and is committed separately.

## Verification

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` passed.
- `npm run -s lint`: 0 errors, 118 warnings; `node --import tsx tools/qa/lint-ratchet.ts` passed.
- `npx vitest run tests/engine tests/shared --maxWorkers=2`: **65 files / 328 tests passed** on the Mac after restoring the indexed but absent `assets/inf.flamingo/model.skin.glb` worktree copy.
- `tests/shared/architecture.test.ts`: 16/16 passed; focused save/refuge/L4 actor tests: 16/16 before the final legacy-false assertion, which passed separately (1/1). The final full suite includes these tests.
- Strict fingerprints against the updated fixture: L1–L5 **30/30**, then L6–L10 **30/30**. The four projected L4 cases were re-recorded in a separate fixture-only commit, `b45c04ed`; the other 56 cases were unchanged.
- Remote engine/shared suite: **65 files / 328 tests passed** on runner 91.98.42.75 with two workers (619.61 s).
- `git merge origin/main`: already up to date before the final remote gate.
