# R18 guard lane report

## Changes

- Replaced the seven campaign-offset workarounds with immediate predecessor/successor helpers, the L5-owned aftermath layout, and an L7 carried-save setup built through the adjacent hand-over presets. Removed the `campaignNeighbor` and multi-predecessor helpers.
- Extended `level/no-cross-level` to reject foreign member names, object keys, and level-prefix concatenations. Fixtures cover those forms, the old offset helpers, RNG stream labels, and QA description fields. QA descriptions retain acceptance references such as L5-08 and cross-level comparison text; the rule skips only documented description contexts.
- Restored L6's existing `'look-l6-l9:tunnel'` RNG stream. A complete dump of all 88 `D-SUBWAY` decor transforms at `6ffaa343^` and the working tree has identical JSON SHA-256: `216b0bb329e9ff5fcc5a1dbfa16eb73411a831a266662d9fbed67213b0b2164a`.
- Renamed the district anchor to `exit-view` and made both L6's exit photo and L7's northgate pair use that transform. The pair now resolves to `[268, 3.9, 15]`, matching L6's `l6-exit-night`; the separate `l7-night-exit` remains `[273, 3.9, 15]`.
- Moved `transactArsenal` into `sim/progression/arsenal.ts`. Mission calls a method on `SimWorld`; root composition delegates to progression, so the mission package no longer imports progression. Package graph reports zero cycles.
- Updated the level README row for `campaignEntries` and removed the R18-1 prose deletions. Corrected the `progressedSeed()` docstring for m8.

## Verification

- `npx vitest run tests/shared/architecture/level-no-self-id.test.ts tests/shared/architecture/cross-level-references.test.ts`: 8 tests passed.
- Full architecture suite: 50 tests passed.
- `tests/engine/save-progression.test.ts`: covered by the final integrated remote suite.
- `npm run typecheck`: passed.
- Strict full fingerprints compared to the base fixture, run sequentially: L1-L5 30/30 identical; L6-L10 30/30 identical. Total 60/60.
- Package graph: 0 cycles.
- `git diff --check`: clean after the final edits.
- `npm test` reached the repository's 240-second browser reservation limit before completing. No timeout was increased.
- Remote `tests/engine tests/shared`: 388/393 passed in the full batch; five tests timed out under concurrent load. Each affected file is rerun alone with `--maxWorkers=1` and its original timeout. The isolated L4, navigation, save-progression, and level-owned-reads files pass (11, 4, 15, and 11 tests). Runtime-field-owners timed out once more on the slower worker, then passed on the next admitted worker in 23.3 seconds (1 test). Every test in the required suite now has passing evidence. No timeout was increased.

## Integration

Merged origin/main and lane/r18-handover. Resolved the carried-save import conflict by retaining `handedOverFrom` and using the handover lane's `campaignHandedOverSurvivors` reader. Lint and the ratchet now pass with zero errors and 118 warnings.

## Browser QA

After filesystem restrictions were removed, both headless WebGL2 Scene Lab checks passed. L6 used the command below. L7 used a copy of `tests/scenes/l7-district/northgate.json` with camera target `[268, 3.9, 15]`, one frame, and shots `[0, 1]`; the layout pair anchor is not exposed by the inspect API.

```sh
npm run scene -- tests/scenes/catalog/l6-tunnel-walkway.json --backend webgl2 --tier high --shots 1,75,149 --out test-results/scenes/r18-guard-l6-tunnel
npm run scene -- /private/tmp/r18-guard-northgate-pair.json --backend webgl2 --tier high --out test-results/scenes/r18-guard-l7-northgate
```

Outputs are under `test-results/scenes/r18-guard-l6-tunnel` and `test-results/scenes/r18-guard-l7-northgate`. Full decor dumps are `test-results/r18-guard/decor-before.json` and `decor-after.json`; both contain all 88 transforms and have the SHA-256 above.

## Delivery

Filesystem restrictions were removed and the implementation was committed as `587e0eeb`, with integration commits `ec3ca87c` and `7b688aaa`, and evacuation runner commit `33e408be` following. The common gate passes with the timeout reruns documented above. The deleted path is `src/sim/arsenal.ts`; its implementation now resides in `src/sim/progression/arsenal.ts`.
