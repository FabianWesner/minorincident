# R25 upgrades lane report

## Changes

R25-3 moves the vehicle-family unlock policy to L3. `LevelCampaign.unlocksUpgradeFamilies` is declared in the campaign seam catalogue with L3 as its owner and a specific reason; L3 supplies `vehicle`. Shared upgrade eligibility asks `declaredSupplier` for the declared value and its owner, then checks the campaign boundary. The upgrade data uses the `upgrade-family.vehicle` prerequisite instead of encoding a level ID. The existing `level.*` prerequisite path parses a branded `LevelId` and rejects malformed values.

This is a declared campaign hand-over: the policy is intentionally specific to L3 and is supplied by its owning level package, rather than neutral data shared by every level. The shop continues to use the same eligibility path, so its unlock state follows this boundary.

m6 hardens `sandboxMissionId` to throw when passed a campaign `LevelId`; the sandbox assembly test covers `L3` and preserves the `scene-lab` path.

## Behaviour and tests

- Vehicle tier 1 is ineligible before L3 completion and eligible after it.
- Malformed level prerequisites are rejected. L10 is rejected before completion and accepted after completion; the existing replay-after-finale regression test passes.
- `sandboxMissionId('L3')` throws.
- Strict fingerprint comparisons: on the latest-main integrated worktree, L1–L5 and L6–L10 each passed 30/30 identical. Halves ran sequentially. The baseline fixture was not changed.
- `npm run -s verify:level-position-offset`: pending. On the latest-main integrated worktree, 41 campaign/save tests and shifted L1–L5 passed; shifted L6–L10 was stopped at the orchestrator's time-box request.
- Both TypeScript projects passed on the latest-main integrated worktree.
- `npm run -s lint` and the lint ratchet passed before the latest positions update (0 errors, 118 warnings; ratchet `{"max-lines":1,"max-lines-per-function":117}`). They are pending on the latest-main tree, which includes updated lint rules.
- `npx vitest run tests/shared/architecture` passed before the latest positions update (13 files, 91 tests) under the architecture project's declared budget; rerun is pending.
- Focused upgrade and sandbox tests passed (3 tests); finale replay test passed (1 test).
- Direct local engine/shared suite passed before the latest positions update (92 files: 456 passed, 1 skipped). The remote command could not run because no healthy Hetzner runner was available and the local Mac fallback rejects those suite paths; rerun is pending after main is merged.

## Integration

Local `main` advanced from `2fa8dcb6` to `71953e70`; those earlier changes are included in the lane commit, including the r25-registry updates and the architecture Vitest project with its declared 120-second budget. `main` later advanced to `999969d8` with r25-positions. `git merge main` could not update `ORIG_HEAD` because writes to that Git metadata path are denied. I applied the r25-positions diff to the worktree for inspection, but could not revert or stage it after Git reported an `index.lock` permission error. Per the orchestrator's time-box instruction, the merge and final gate are left for the orchestrator. R25-3/m6 are committed at `bd3d1497` on `lane/r25-upgrades`; the latest-main worktree changes are uncommitted.

### Uncommitted handoff file ownership

The following applied diffs are from main `999969d8` only: `src/levels/L6/saveRecord.ts`, `src/levels/L7/saveRecord.ts`, `src/levels/L8/saveRecord.ts`, `src/levels/L9/save.ts`, `src/sim/level/level.ts`, `src/sim/progression/Save.ts`, `src/sim/progression/apply.ts`, `src/sim/progression/campaignBoundary.ts`, `src/sim/progression/legacyHandover.ts`, `src/sim/world/stateHash.ts`, `tests/engine/level-position-offset.test.ts`, `tests/engine/save-progression.test.ts`, `tests/engine/tick-fields.test.ts`, `tests/helpers/architecture/architectureSupport.ts`, `tests/helpers/architecture/entityFieldWriters.ts`, `tests/helpers/architecture/levelOwnedReads.ts`, `tests/helpers/architecture/levelPolicyImplementations.ts`, `tests/helpers/architecture/sharedRuntimeOwners.ts`, `tests/qa/invariants/rendering/scene-lab.spec.ts`, `tests/shared/architecture/level-no-self-id.test.ts`, `tests/shared/campaign-boundary.test.ts`, `tests/shared/prepare-level-layouts.test.ts`, `tools/atmosphere/capture.ts`, `tools/lint/level/brandErasure.js`, `tools/lint/level/inlineRules.js`, `tools/lint/level/levelTypes.js`, `tools/lint/level/sharedNumericIdentity.js`, `tools/perf/campaign-handover-time.ts`, `tools/playtest/play.ts`, `tools/qa/ab.ts`, `tools/qa/accept/probe.ts`, `tools/qa/gate/run.ts`, `tools/sim-runner/fingerprint.ts`, `docs/process/r25-positions-report.md`, and `src/sim/progression/levelNumberCodec.ts`.

Two files contain both lanes' changes: `src/sim/level/levelRegistry.ts` has main's offset-aware reader/supplier owner checks plus R25-3's declared-supplier package return; `src/sim/progression/Campaign.ts` has main's level-number/offer changes plus R25-3's `meetsPrerequisite` logic. `tests/shared/architecture/sim-seams.test.ts` includes main's position-seam assertions and the R25-3 expected reader entry for `unlocksUpgradeFamilies`. `docs/process/r25-upgrades-report.md` is this lane's updated status report.

## Browser QA needed

The sandbox has no browser listener, so verify manually in the browser after launching the app:

1. `npm run dev -- --host 127.0.0.1 --port 3301`
2. Start a campaign and open the upgrade shop before completing L3; confirm vehicle tier 1 is locked.
3. Complete L3, reopen the upgrade shop, and confirm vehicle tier 1 is unlocked.
4. Complete the finale, replay L10, and confirm the replay does not advance campaign completion.

