# Round 24 sandbox lane report

## Changes

- `SandboxMissionId` now has one definition in `src/core/ids.ts`, re-exported by mission types and aliased as `SandboxId`.
- `LevelComposition.id` and `SimWorld.scenario` are typed as `LevelId | SandboxMissionId`; debug scenario names are branded at `SimWorld.loadScenario` and generated sandbox composition ids at their string boundaries.
- Added `nextLevelOf` in the level registry as the shared untyped navigation boundary and routed Game, GameUI, and MissionUI navigation through it. Added boundary coverage for campaign, sandbox, malformed, and terminal ids in `tests/engine/level-order.test.ts`.
- Civilian routine, onboarding, and AudioService active-level configuration read `world.level` instead of re-resolving the scenario.

## Verification

- Both TypeScript projects pass (`tsconfig.json`, `tsconfig.sim.json`).
- Full architecture directory: 13 files, 75 tests pass.
- Sandbox assembly and navigation: 2 files, 4 tests pass. Audio plus sandbox assembly: 2 files, 10 tests pass.
- Sandbox assembly uses the real Scene Lab builder and its default `scene-lab` composition, asserts `world.level === null`, no mission, and no campaign application even with a supplied campaign save. Scenario loading and typed package lookup have assertions in the same case.
- Full remote engine/shared run: 428 passed, 4 timeouts. All four files passed sequential remote reruns with one worker and unchanged timeouts: l4-contact (11 tests, 277 s file duration), navigation (4), level-owned-reads (11), runtime-field-owners (1). Both strict-full fingerprint halves pass 30/30, sequentially: 60/60 identical. No fixture changes.
- Lint and ratchet flag three debug-name `startsWith` calls after the scenario union gained LevelId. These are string prefix checks, not campaign positions. Reported to the orchestrator/positions lane; the excluded lint implementation must distinguish them. Final lint and ratchet both report exactly 3 errors and 118 warnings; the two unused audio variables from the refactor were removed and focused audio lint passes.
- `git merge origin/main`: already up to date. Implementation commit: `f5549edc`.

## Design

This changes identity types and reads through the existing world binding; it introduces no level-specific field, policy, seam or behaviour conversion. The one SandboxMissionId definition moved to core to preserve package dependency direction; mission types retain the existing export. The new navigation boundary accepts untyped inputs only at the registry. The campaign-only event path calls nextLevel directly after its existing guard. The playtest registry iterates typed campaign ids for predecessor navigation.

## Browser QA needed

- `npm run scene:gate` (all campaign production fixtures, high and low, since shared LevelSceneViews binding changed).
- `npm run test:smoke` (headless; at most 2 Playwright workers).
- Scene Lab sandbox: `npx tsx tools/scenelab/cli.ts specs/scenes/catalog/ped-newchars-idle-1.json`; crowd/onboarding/audio regression: `npm run scene:catalog -- --filter 'ped-*'`.

## Follow-up audit

The completion audit found that the audio load guard had become campaign-only. Restored the existing scenario lifecycle guard while deriving the scored campaign id through world.level. A new sandbox audio regression test proves default-score preparation runs with a null campaign binding. Audio tests: 10/10 pass; both TypeScript projects pass after the lifecycle correction. This audio-only correction does not change simulation fingerprints. The final typecheck also includes the new test.

Fresh lint check of qaSpots.ts and CrowdView.ts still reproduces all three guard errors. The positions lane has uncommitted guard work; no committed fix is available to merge. The lane remains incomplete until the excluded guard is corrected and the common gate can pass.

## Remaining gate issue

The three lint errors require the positions lane's guard fix (qaSpots.ts:53/59 and CrowdView.ts:109). The common gate is therefore NOT passing yet. No guard syntax workaround or excluded-file edit was made. Git access was restored and work is committed on lane/r24-sandbox.
