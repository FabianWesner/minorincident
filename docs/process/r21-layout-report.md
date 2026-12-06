# Round 21 layout lane report

## Changes

The aftermath transfer is a declared campaign seam, not neutral data: the L5 layout contribution is read only by L7 for retirement of authored temporary placements. Level-specific behavior remains in its level package. No eslint rule or fingerprint baseline was changed.

- R21-1: declared the aftermath layout hand-over in `src/sim/level/seams.ts`: package owner level 5 supplies the layout and reader level 7 uses it to retire temporary placements during the Fairhaven-to-Northgate campaign arrival. `prepareLevelLayouts` resolves all suppliers, errors with `No aftermath layout registered` when absent and `Multiple aftermath layouts registered` when duplicated, and passes the named `aftermathLayout` context only to declared readers. L7 handles the named missing-supplier error without a non-null assertion. Preparation takes a single context containing carry and the declared hand-over. The sim seam test discovers readers through TypeScript property symbols, and l7Retire uses AftermathLayout directly. A runtime test verifies zero/multiple suppliers and delivery only to the declared reader. The content invariant now uses shared preparation instead of a second lookup.
- Scanner: registry reductions whose accumulator is returned through `??`, `||`, or the equivalent conditional are rejected as first-match searches. The r20 reduce-shape fixture exercises the complete registry scanner on a TypeScript program with no seam declaration; removing the new scanner condition makes the fixture fail (mutation exit 1). The fixture covers ??, ||, conditional and block callbacks. The scanner follows the resolved `levelPackages` symbol.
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
- `MI_RUNNER_IP=91.98.42.75 sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared`: passed on the final source state, 407 tests in 87 files (533.38 seconds). An earlier run on 94.130.181.173 timed out 14 tests across 11 files; the full retry on 91.98.42.75 passed with unchanged timeout limits. The earlier remote run before the final test addition also passed 406/406.
- Fingerprints, run sequentially against `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 identical; L6–L10 30/30 identical; total 60/60. The fixture was not changed.
- `git diff --check`: passed.

## Browser QA needed

Scene Lab level loads and smoke remain for orchestrator Browser QA. Run these headless checks:

- `npm run scene -- --inspect-level L5 --backend webgl2 --tier high`
- `npm run scene -- --inspect-level L5 --backend webgl2 --tier low`
- `npm run scene -- --inspect-level L7 --backend webgl2 --tier high`
- `npm run scene -- --inspect-level L7 --backend webgl2 --tier low`
- `npm run scene:gate`
- `npm run test:smoke`

## Git state

Main remains at the branch point `48d7cf40`; `git merge origin/main` confirmed it was already up to date. Source changes are committed on `lane/r21-layout` in `db2c68fb` and `3e9535b4`. The report is committed separately after the final gate.
