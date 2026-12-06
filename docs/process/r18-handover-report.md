# Round 18 hand-over lane report

## Changes

- **R18-3:** added the replay regression first. It fails on the original code because completing L6 after L7 changes the roster L8 receives. Forward completion now records `CampaignSave.arrivingGroup` once in `completeCampaignLevel`; replays do not replace it. L6/L7/L8 no longer write per-level survivor copies or provide copied hand-over hooks. L9 retains its crossing passenger contribution, and finale selection falls back to the arriving group.
- **Save migration:** each owning level codec folds its legacy survivor key/result into `arrivingGroup` when it matches the completed boundary, then removes its old key. The shared v3 migration removes the former `handedOverSurvivors` field. Fixture: `tests/fixtures/campaign-handover/round18-survivor-handover-v3.json`.
- **R18-2:** `suppliedValue` now traverses intersection members as it already did unions. The `LevelController.result()` contract is `Partial<MissionResult>` without `Record<string, unknown>`. A fixture proves an untyped delegated L8-style `result()` writer is attributed and rejected while undeclared. Removed L6's redundant result annotation; the scanner now attributes it through the contract.
- **m1/m2:** campaign-entry scanner verifies every catalogue entry is used from its declared destination, with the supplied source matching the catalogue. Source data is passed by L10's preset. Shared runtime no longer imports the seam catalogue.
- **m3/m7/m9:** L7 QA readers use `campaignHandedOverSurvivors`; the hand-over reason now describes L9's crossing contribution and the single forward-completion group; controller wrappers inherit the result type from the contract.
- Updated the `escapedSurvivors` owner declaration to [L6, L7, L8], now that the scanner observes L8's result writer.

The campaign hand-over is a shared continuity record: every forward level completion that supplies `escapedSurvivors` uses the same neutral group shape. L9 remains a declared campaign seam because it contributes the crossing's sheltered passenger roster.

## Verification

- Replay regression: passes; it was observed failing before the implementation (L8 roster changed from id 700 to id 600).
- v3 migration fixture, campaign credits, and campaign entry tests: pass.
- `npx tsc --noEmit -p tsconfig.json`: pass.
- `npx tsc --noEmit -p tsconfig.sim.json`: pass.
- `npm run -s lint`: 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts`: pass, 1,971 files; ratchet `{max-lines: 1, max-lines-per-function: 117}`. (`tsx` CLI socket creation is denied in this sandbox, so the equivalent Node loader form was used.)
- `npx vitest run tests/engine tests/shared --maxWorkers=2`: pass, 393 tests in 86 files. The prescribed remote wrapper had no healthy Hetzner runner; this local run used the same suite and the repository's two-worker cap.
- Fingerprints, strict full comparison against `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 identical; L6–L10 30/30 identical. No re-recording was needed.
- `git diff --check`: pass.

## Browser QA needed

None for this simulation and save-only change.

## Delivery state

The worktree is `lane/r18-handover`, based on `origin/main` at `3b0b59cc`. `git merge origin/main` was attempted and is a no-op by ancestry, but Git could not create `.git/worktrees/r18-handover/ORIG_HEAD.lock` (`Operation not permitted`). The sandbox grants write access to the worktree but read-only access to `.git`, so staging and committing are expected to be blocked. The orchestrator must commit the listed worktree changes and this report after the sandbox handoff.
