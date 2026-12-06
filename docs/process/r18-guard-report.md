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
- Full architecture suite: 49 tests passed.
- `tests/engine/save-progression.test.ts`: 13 tests passed.
- `npm run typecheck`: passed.
- Strict full fingerprints compared to the base fixture, run sequentially: L1-L5 30/30 identical; L6-L10 30/30 identical. Total 60/60.
- Package graph: 0 cycles.
- `git diff --check`: clean after the final edits.
- `npm test` reached the repository's 240-second browser reservation limit before completing. No timeout was increased.
- Remote engine/shared suite could not start: the remote runner had no healthy worker, and the local fallback rejected this command shape.

## Outstanding integration gate

`npm run lint` and `tools/qa/lint-ratchet.ts` currently report one error: `tools/qa/acceptance/levels/L7/arrival.ts` reads `results.L6`. This is the R18-3/m3 QA hand-over change owned by r18-handover. I left that read untouched as required by lane ownership. Re-run lint and the ratchet after that lane's hand-over update is integrated; the common gate is not green yet.

## Browser QA needed

The sandbox has no browser listener, so Scene Lab could not be run here. Run these headless checks in the browser-enabled environment:

```sh
npm run scene -- tests/scenes/catalog/l6-tunnel-walkway.json --backend webgl2 --tier high --shots 1,75,149 --out test-results/scenes/r18-guard-l6-tunnel
npm run scene -- --inspect-level L7 --anchor pair-northgate-exit --backend webgl2 --out test-results/inspect/r18-guard-l7-northgate
```

The first captures the L6 tunnel decor. The second inspects the L7 northgate pair anchor after it was restored to the L6 exit view.

## Commit hand-off

The sandbox denied creation of `.git/worktrees/r18-guard/index.lock` (`Operation not permitted`) when committing. The changes remain uncommitted for the orchestrator. The deleted path is `src/sim/arsenal.ts`; the replacement is `src/sim/progression/arsenal.ts`. No file move is pending.
