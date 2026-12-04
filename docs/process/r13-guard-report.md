# R13 guard lane report

## Changes

- **R13-1:** `sharedLevelReads()` resolves object binding elements from the binding-pattern type, including `for...of`, nested, and assignment destructuring. Assignment targets are resolved through the containing destructuring assignment's right-hand type. The existing negative fixture asserts each reported source line and covers object-rest and spread-copy reads; its catch count is 12 (7 prior shapes + 3 reported shapes + rest and spread copies). The shared simulation and single-owner checks remain clean.
- **R13-3:** `Campaign.creditsSurvivors()` has no L8 fallback. L8 supplies its ordinary roster through `LevelCampaign.creditsSurvivors`; L9's declared seam supplies the crossing roster when present. The registry checks later packages first so L9 can override L8 without shared code naming a level. The seam reason records that precedence. `no-level-identity` recognizes case-insensitive `.LN`, `['LN']`, and `results.LN` member names; fixtures cover identifier and computed access.
- **R13-m2:** the runtime-field-owners test now resolves every `src/levels/` runtime catalogue key to its level file, type declaration (including module augmentations), and member path. Catalogue entries remain checked even though shared-owner auditing excludes level-declared fields.
- **R13-m5:** moved `architectureSupport.ts` into `tests/helpers`; architecture tests import the helper from there. Tests and the support module now import concern scanners and catalogues directly, and the `levelSeamScanner` and `levelCapabilities` compatibility barrels were removed. The duplicate literal-value implementation and recursive source walkers are consolidated in `typescriptLiteralValues.ts` and `walkFiles.ts`.
- Extending the identity lint exposed two existing L7 reads in the shared threat observer. L7 and L10 now contribute their samples through the existing per-level threat-sample hooks.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors (118 warnings).
- `node --import=tsx tools/qa/lint-ratchet.ts` — passed: 1,944 files, 0 errors; ratchet within limits. The required `npx tsx` invocation could not open its IPC socket in this sandbox (`EPERM`), so the same script was run directly through the tsx loader.
- `npx vitest run tests/shared/architecture` — 9 files, 27/27 tests passed.
- Campaign credits and focused guard fixtures — 4 files, 9/9 tests passed.
- Fingerprints, sequential halves: L1–L5 30/30 identical; L6–L10 30/30 identical.
- Local `npx vitest run tests/engine tests/shared --maxWorkers=2` — 78/79 files passed, 357/358 tests passed. The one failure is `tests/shared/render-contracts.test.ts`: `assets/inf.flamingo/model.skin.glb` is absent from this worktree (`ENOENT`).
- Required remote suite, `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared`, could not start: no healthy Hetzner runner is available. The runner's Mac fallback rejects these test roots. Provisioning a cloud runner was not done in this lane.
- `git merge origin/main` was attempted. `HEAD` already contains `origin/main` (`merge-base` equals `origin/main`), but Git could not write `ORIG_HEAD.lock` under the read-only worktree metadata directory.

## Browser QA needed

- `npm run scene:gate`
- `npm run playtest -- --levels L7,L10`

The sandbox has no browser listener, so these browser checks were not run.

## Remaining

The remote suite was retried after a runner became available: 68/79 files and 346/358 tests passed. Eleven tests timed out under load, including L4 outside-wire, and the Flamingo test failed because `assets/inf.flamingo/model.skin.glb` is absent. Timed-out files still require isolated reruns. The report and initial changes were committed in `04c14a91` and `183ef545`.

Further audit found that direct spread/rest copies are not themselves checked: the fixture reads a property after copying it. The support module also remains a 684-line monolith despite its relocation. R13-1 and R13-m5 therefore remain incomplete and need implementation and negative fixtures before the final gate.
