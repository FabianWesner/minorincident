# R25 registry lane report

## Findings fixed

- **R25-2 / m4:** The registry scanner now resolves `levelPackages`, `levelPackage` and `levelPackageOf` by symbol and recognizes iteration over package elements or level IDs passed to package lookup. It reports outer assignments and mutations, including property/compound writes, `push`, `splice`, `set`, `add` and `Object.assign`; it also follows held map/filter results to later indexing, `.at` or `.find` use. The six reviewer shapes are now must-fail fixtures; three additional mutation fixtures and three copied/passed/held collection fixtures cover compound assignment, `splice` and `Object.assign`. Existing caught probes remain caught. Fold permission applies to the single registry iteration in its declared function, not the whole function. `heldByLaterSetPiece` is now declared in `campaignFolds`; the filename exception for `continuity.ts` is gone. No shared behaviour was moved to a level package.
- **m5:** Reader metadata uses only `readingLevels`. It is present only on the two `declaredSupplier` members (`aftermathLayout`, `finaleContribution`); own-level dispatch members no longer declare it. `finaleContribution` keeps its declared L9 owner and finale reader value, and credits read the explicit `finaleReader` seam field instead of `readingLevels[0]`. The value comes from `lastLevel()` to comply with the shared level-identity rule.
- **m7:** `rewardedRunBefore` no longer accepts `armed`. `armedRunBefore` calls `rewardedRunBefore(entry, 'after')` and assigns the armed racks. A regression assertion covers the L6 pickup and rack contents.

No level-specific behaviour was generalized into shared data. The L9 finale contribution remains a declared campaign seam, read for the finale through its named reader value.

## Verification

- TypeScript: `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` passed.
- `npm run lint`: 0 errors, 118 warnings. `node --import tsx/esm tools/qa/lint-ratchet.ts` passed at the unchanged thresholds (`max-lines=1`, `max-lines-per-function=117`). After the sandbox restrictions were lifted, the exact requested `npx tsx tools/qa/lint-ratchet.ts` also passed.
- Full architecture suite: 13 files, 90/90 tests passed. Focused registry/seam/campaign tests: 4 files, 35/35 passed.
- Fingerprints ran sequentially against the unchanged baseline: L1–L5 30/30 identical; L6–L10 30/30 identical. No fingerprint fixture was re-recorded.
- Final remote engine/shared suite: **90 files passed, 453 tests passed, 1 skipped**, runner `91.98.42.75`, exit 0. Command: `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. Evidence: `/private/tmp/r25-registry-remote-final.log`. An earlier remote run synced an intermediate scanner revision and failed its scanner tests; the final full run supersedes it.
- `npm run -s verify:level-position-offset` passed: 40 campaign/save tests and both sequential strict fingerprint halves, **60/60 identical** under offset 1. Evidence: `/private/tmp/r25-registry-offset.log`.
- Final lint and ratchet receipts: `/private/tmp/r25-registry-lint-final.log` and `/private/tmp/r25-registry-ratchet-final.log`; architecture receipt: `/private/tmp/r25-registry-architecture-final.log`.
- **Browser QA needed:** `npm run test:smoke` (not run; no browser listener was available). This lane did not change rendering or view construction.

## Integration

`git merge origin/main` completed successfully (already up to date); `origin/main` at `d27928bd` is an ancestor of lane base `b17fe2e8`. The initial sandbox restrictions were lifted, allowing the final gate and commit work to proceed. No source body was extracted or moved. No timeout or baseline was increased.
