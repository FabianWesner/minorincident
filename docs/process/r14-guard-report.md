# R14 guard lane report

## Changes

- Recalibrated `tests/helpers/architecture/levelOwnedReads.ts`: named level-owned access and writes remain violations; type-preserving spreads, rest copies, `Object.assign` copies, and `structuredClone` are allowed. Added checks for structural shadow types and type-erasing paths, with negative fixtures for the R14 probe shapes.
- Added explicit `dispatch: 'level' | 'entity'` to each `levelViewSeams` row. `vehicleDamageModel` is entity-dispatched. The view-seams test rejects registry-wide view loops unless the corresponding slot is declared entity-dispatched; the all-levels slot test remains.
- Moved the 28 architecture guard helpers from `tests/helpers/` to `tests/helpers/architecture/` and updated imports. `megaBuildingOverlap.ts` remains with the level-specific fixtures, which stay in `tests/helpers/`.
- Reverted the guard-avoidance rewrites in `SceneLab`, `Save`, infected pool settling, and infected tick descriptors. The infected pool retains its original `dropPath` cleanup. No fingerprint fixture was re-recorded.

## Verification

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed (118 warnings against the existing 118-warning ceiling). The `npx tsx` launcher could not create its IPC socket under the sandbox, so the same script was run through Node's tsx loader.
- `npx vitest run tests/shared/architecture --reporter=dot` — 10 files, 32/32 tests passed.
- Strict fingerprints against `tests/fixtures/sim-fingerprint/base.json`, run sequentially — L1–L5: 30/30; L6–L10: 30/30; total 60/60 identical. The baseline file is unchanged.
- `npx vitest run tests/shared/render-contracts.test.ts --reporter=dot` — 45/45 passed after restoring the exact tracked `assets/inf.flamingo/model.skin.glb` blob that this worktree had marked skip-worktree and omitted locally.
- Full local `npx vitest run tests/engine tests/shared --maxWorkers=2` — 80 files, 363/363 tests passed after restoring that asset.

## Post-merge continuation audit

- Merged `origin/main` successfully after the filesystem restriction was removed; the merge brought in the process lesson update.
- Restored the remaining plain code forms in Campaign, applyCampaign, GameUI, and Mission/events while keeping the useful narrow `Pick<CampaignSave, ...>` parameter types. Updated the event-field catalogue paths to match the restored MissionEvent type.
- Kept the level-specific `megaBuildingOverlap.ts` fixture under `tests/helpers/`.
- Added a 25-case probe matrix with an explicit positive or negative verdict for every reported probe shape, plus typed returns. The matrix passes.
- Post-merge TypeScript projects, lint (0 errors, 118 warnings), and the lint ratchet pass.
- The new return-flow check exposes `src/debug/testApi.ts:578 Object.assign(depot, probes) -> shadowed l1Bot`. That file belongs to r14-testapi; the owner was notified. Full architecture and remote gates must be green after that lane removes the shared declaration.
- The required remote engine/shared suite ran on mi-runner-2: 77/80 files and 360/364 tests passed. Failures: the two live l1Bot flow checks, the omitted flamingo blob, and a 30 s runtime-field-owners timeout. Restored the exact tracked flamingo blob again. The isolated remote runtime-field-owners rerun on mi-runner-1 also timed out at 30 s (35.9 s test duration); no timeout was increased. Raw logs: `/private/tmp/r14-guard-remote-final.log` and `/private/tmp/r14-guard-runtime-rerun.log`.
- The previously recorded 60/60 fingerprints precede the remaining mechanical reversions; repeat both halves sequentially before completion. No baseline changes are authorized or made.

No new runtime seam or one-level behavior was introduced. The existing vehicleDamageModel seam is explicitly entity-dispatched; its runtime dispatch is unchanged.

## Ownership discovery follow-up

Merged main's survivor-lane result (`73ef88c2`). Deduplicated recursive expected/actual type-pair traversal per level within each ownership inventory; repeated visits contribute the same declarations, literal values and owner to sets, so skipping them preserves discovery. The two local ownership regression files pass; both TypeScript projects and lint ratchet pass (0 errors, 118 warnings). The isolated remote rerun still timed out at the existing 30 s limit (39.40 s overall), so this is not a green remote gate. Log: `/private/tmp/r14-guard-runtime-cached.log`. Further profiling and the testApi dependency integration remain outstanding.
