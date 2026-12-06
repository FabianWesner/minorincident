# Round 21 layout lane report

## Changes

- R21-1: declared the aftermath layout hand-over in `src/sim/level/seams.ts`: package owner level 5 supplies the layout and reader level 7 uses it to retire temporary placements during the Fairhaven-to-Northgate campaign arrival. `prepareLevelLayouts` resolves all suppliers, errors with `No aftermath layout registered` when absent and `Multiple aftermath layouts registered` when duplicated, and passes the named `aftermathLayout` context only to declared readers. L7 handles the named missing-supplier error without a non-null assertion. The content invariant now uses shared preparation instead of a second lookup.
- Scanner: registry reductions whose accumulator is returned through `??`, `||`, or the equivalent conditional are rejected as first-match searches. The r20 reduce-shape fixture verifies detection. The scanner follows the resolved `levelPackages` symbol.
- m5: narrowed `foldLegacyHandover` from a string-or-array input to one `legacyKey: string`.
- m6: corrected the Mission arsenal error to say it needs campaign progression, matching the condition checked.
- m7: dropped `evacueeKeys` from L7 save validation. The codec does not strip it, and `missionStats` does not persist it, so rejecting it served no valid record invariant.
- m8: changed the player test double snapshot to copy the current pickups on each call.

## Validation

- `npx tsc --noEmit -p tsconfig.json`: passed.
- `npx tsc --noEmit -p tsconfig.sim.json`: passed.
- `npm run -s lint`: passed, 0 errors (118 existing warnings).
- `node --import tsx tools/qa/lint-ratchet.ts`: passed, ratchet unchanged.
- `npx vitest run tests/shared/architecture`: passed, 54 tests in 13 files.
- `npx vitest run tests/engine tests/shared --maxWorkers=2`: passed locally, 406 tests in 86 files. The prescribed remote wrapper could not run because no Hetzner runner is healthy; its Mac fallback was rejected by the isolated wrapper process.
- Fingerprints, run sequentially against `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 identical; L6–L10 30/30 identical; total 60/60. The fixture was not changed.
- `git diff --check`: passed.

## Browser QA needed

This sandbox has no browser listener, so Scene Lab level loads and smoke were not run. Run these headless checks:

- `npm run scene -- --inspect-level L5 --backend webgl2 --tier high`
- `npm run scene -- --inspect-level L5 --backend webgl2 --tier low`
- `npm run scene -- --inspect-level L7 --backend webgl2 --tier high`
- `npm run scene -- --inspect-level L7 --backend webgl2 --tier low`
- `npm run test:smoke`

## Git state

`origin/main` and the lane base both resolve to `48d7cf40832e625f34d89f84491ce45347adab12`, so no main changes were pending. The no-op `git merge origin/main` and commit cannot update Git metadata in this sandbox: Git was denied writing `.git/worktrees/r21-layout/ORIG_HEAD.lock`. Source and report changes remain uncommitted for the orchestrator to commit.
