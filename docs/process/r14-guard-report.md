# R14 guard lane report

## Changes

- Recalibrated `tests/helpers/architecture/levelOwnedReads.ts`: named level-owned access and writes remain violations; type-preserving spreads, rest copies, `Object.assign` copies, and `structuredClone` are allowed. Added checks for structural shadow types and type-erasing paths, with negative fixtures for the R14 probe shapes.
- Added explicit `dispatch: 'level' | 'entity'` to each `levelViewSeams` row. `vehicleDamageModel` is entity-dispatched. The view-seams test rejects registry-wide view loops unless the corresponding slot is declared entity-dispatched; the all-levels slot test remains.
- Moved the 29 architecture guard helpers from `tests/helpers/` to `tests/helpers/architecture/` and updated imports. Level-specific fixtures remain in `tests/helpers/`.
- Reverted the guard-avoidance rewrites in `SceneLab`, `Save`, infected pool settling, and infected tick descriptors. The infected pool retains its original `dropPath` cleanup. No fingerprint fixture was re-recorded.

## Verification

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed (118 warnings against the existing 118-warning ceiling). The `npx tsx` launcher could not create its IPC socket under the sandbox, so the same script was run through Node's tsx loader.
- `npx vitest run tests/shared/architecture --reporter=dot` — 10 files, 32/32 tests passed.
- Strict fingerprints against `tests/fixtures/sim-fingerprint/base.json`, run sequentially — L1–L5: 30/30; L6–L10: 30/30; total 60/60 identical. The baseline file is unchanged.
- `npx vitest run tests/shared/render-contracts.test.ts --reporter=dot` — 45/45 passed after restoring the exact tracked `assets/inf.flamingo/model.skin.glb` blob that this worktree had marked skip-worktree and omitted locally.
- Full local `npx vitest run tests/engine tests/shared --maxWorkers=2` — 80 files, 363/363 tests passed after restoring that asset.

## Remote gate

`sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` could not start: the runner reports no healthy or provisioned Hetzner runner (exit 69). Its Mac fallback also excludes the `tests/engine` and `tests/shared` paths. The same test scope is being run directly on this Mac with two workers; remote execution remains dependent on runner availability.

## Merge status

The lane commit is `c72e239e`. Merging `origin/main` could not update `ORIG_HEAD` because this sandbox denies writes to the shared `.git/worktrees/r14-guard` metadata directory. The local gates above therefore precede the required main merge; rerun them after the merge when repository metadata is writable. The source worktree is clean.
