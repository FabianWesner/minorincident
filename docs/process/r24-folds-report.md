# R24 folds lane report

## Findings addressed

- **R24-2:** Registry iteration uses one capture rule for callbacks and `for...of`. The rule resolves declared folds from `seams.ts` by symbol, with each declaration carrying a policy and reason; it has no hard-coded fold-name list. `resumableLevel` keeps its existing last-wins spelling and is declared as a fold. Reduce accumulators require a declared fold, including the existing transport-admission fold. A fixture with an otherwise unprotected member checks this. The fixtures reject last-wins `for...of` with outer assignment, `forEach` with `??=`, `map(...).filter(Boolean)[0]`, the current resumable-level spelling when undeclared, `.find`, and `.filter()[0]`.
- **m3, Campaign.ts:336 only:** `preset` resolves the package with `levelPackageOf`, so it handles a campaign ID through the shared registry boundary.
- **m4:** Campaign boundary classification and the `enterLevel`/`completeThrough` inverse operations live in `campaignBoundary.ts`. Level folders use these shared operations with one reader, `boundaryOf`, and the same `ownId` parameter.
- **m5:** Missing declared aftermath layout now throws a named error. The aftermath layout reader is declared once and its package reader is checked against that declaration.
- **m6:** `declaredSupplier` is restricted to declared seam members and requires a reader (or `readers: 'any'` with a reason). The scanner discovers campaign-member readers through the resolved symbol, and credits obtains its reader from the finale contribution seam.
- **m7:** `pickupTiming` uses one campaign package loop; the armed-entry rack is data in `src/data/armedEntryRack.ts`.
- **m9:** Removed the vacuous heap assertion; the test checks that the program and source are the same memoized objects.

The campaign folds and the declared package/member readers are intentional seams with named policies and reasons. Neutral shared behavior remains data-driven; no one-level boolean or positional policy was introduced. No protected position rules, `level.ts` order API, Save.ts m1, composition/scenario ID types, Game/UI/audio files, specs, or reference assets were changed.

## Validation

- `node node_modules/typescript/bin/tsc -p tsconfig.json` and `... -p tsconfig.sim.json` — pass.
- `npm run -s lint` — pass, 0 errors (118 warnings).
- `node tools/qa/lint-ratchet.ts` — pass, 1983 files, 0 errors, 118 warnings; ratchet reports `max-lines: 1`, `max-lines-per-function: 117`. The prescribed `npx tsx tools/qa/lint-ratchet.ts` also passed after the sandbox restriction was lifted.
- `node node_modules/vitest/vitest.mjs run tests/shared/architecture --maxWorkers=4` — pass, 13 files / 75 tests.
- `node node_modules/vitest/vitest.mjs run tests/engine tests/shared --maxWorkers=2` — pass, 89 files / 433 tests.
- Fingerprints ran sequentially against the unchanged baseline: L1–L5 30/30 identical; L6–L10 30/30 identical. No baseline was re-recorded.
- The prescribed remote engine/shared command ran on 91.98.42.75: 431/433 passed; the only failures were unchanged 30-second architecture timeouts in `sim-seams` and `runtime-field-owners`. Both files passed remotely when retried with `--maxWorkers=1` (9/9 tests). The final vehicle-surface check took 6 seconds after the reader audit was changed from repeated program walks to one pass. No timeout was increased.
- Final scanner changes passed all 75 local architecture tests. Additional full remote architecture runs on the slower 94.130.181.173 runner hit architecture timeouts; the full engine/shared run on 91.98.42.75 plus its successful retries covers every test, while local full architecture validates the final guard version.
- `origin/main` and `HEAD` were both `8ec2148e78e183706cfc40eb9d9678a0ee4ddc12`; the initial merge attempt was sandbox-blocked; the retry after the restriction was lifted succeeded with `Already up to date`. There was no origin/main delta to merge.

## Browser QA needed

Browser smoke was not run in this lane. Run `npm run test:smoke` in the browser-enabled environment. This lane changes no rendered scene or view construction.

## Repository state

Changes are on `lane/r24-folds`. All common-gate checks have passing evidence, including remote engine/shared with the mandated unchanged-budget retries. Browser smoke remains for the browser-enabled integration environment.
