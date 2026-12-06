# Round 24 sandbox lane report

## Changes

- `SandboxMissionId` now has one definition in `src/core/ids.ts`, re-exported by mission types and aliased as `SandboxId`.
- `LevelComposition.id` and `SimWorld.scenario` are typed as `LevelId | SandboxMissionId`; debug scenario names are branded at `SimWorld.loadScenario` and generated sandbox composition ids at their string boundaries.
- Added `nextLevelOf` in the level registry as the shared untyped navigation boundary and routed Game, GameUI, and MissionUI navigation through it. Added boundary coverage for campaign, sandbox, malformed, and terminal ids in `tests/engine/level-order.test.ts`.
- Civilian routine, onboarding, and AudioService active-level configuration read `world.level` instead of re-resolving the scenario.

## Verification

- `npx tsc --noEmit -p tsconfig.json`: passed before the core brand relocation; rerun required.
- `npx tsc --noEmit -p tsconfig.sim.json`: passed before the core brand relocation; rerun required.
- `npm run -s lint`: failed with 37 errors, including pre-existing self-ID checks across level packages and two `qaSpots.ts` numeric-identity errors. No lint rules were changed.
- `npx tsx tools/qa/lint-ratchet.ts`: not reached because lint failed.
- `npx vitest run tests/shared/architecture`: first run failed on `content → sim/missions` introduced by the brand import. The definition was moved to `src/core/ids.ts`; architecture suite needs rerun.
- Focused engine tests, full remote engine/shared suite, sequential fingerprint halves, and merge from `origin/main`: not yet run.
- No fingerprint fixture changes.

## Browser QA needed

- Scene Lab: load `scene-lab` and verify the lab composition assembles with `world.level === null` and without campaign mission/effects.
- Smoke: `npm run test:smoke`.
- Scene Lab gate: `npm run scene:gate`.

## Remaining

- Add the requested `tests/engine` `assembleLevel` labFixture (`compositionId: 'scene-lab'`) sandbox case and verify the no-campaign-effects invariant.
- Rerun typechecks, fix/reconcile lint findings within lane scope, run the common gate including remote suite and fingerprint halves, and merge `origin/main` before final gate.
- Commit with explicit paths on `lane/r24-sandbox` after verification. A Git operation failed with `.git/worktrees/r24-sandbox/index.lock: Operation not permitted`; the workspace currently retains the edits but no commit was created.
