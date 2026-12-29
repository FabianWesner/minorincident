# R16 crossguard report

## Final status — complete

R16-2 read/write ownership, the hand-over catalogue, R16-m7, and source-folder cross-level lint are implemented and verified. Local `main` (`5e91e0c0`) is merged. The tested implementation is `242ac64f`; the final report commit changes documentation only.

- Live cross-level reference scan: **0 violations**. Source folders enforce `level/no-cross-level`; the architecture check invokes that same rule, with no duplicate scanner/catalogue.
- Field ownership: augmented members resolve to their declaring level; undeclared foreign reads/writes fail. All 21 genuine hand-over entries record field, declaring level, reader/writer levels and reason in `levelSeams.crossLevelFields`. The catalogue includes the L6→L7 exit observation transform. Source-owner fixes and per-transition reasons are detailed below.
- Fixtures: direct, typed-initializer and `Object.assign` foreign writes; foreign destructured reads; declared hand-over acceptance; source imports/exports/type imports/dynamic imports, IDs/templates and own-level controls. R16-m7 additionally covers renamed, quoted, computed and assignment bindings of `this.registry`.
- Architecture: **13 files / 46 tests pass**. Both TypeScript projects pass. Full lint and ratchet: **0 errors, 118 warnings** (unchanged warning counts: 1 max-lines, 117 max-lines-per-function).
- Strict full fingerprints, halves run sequentially: **30/30 + 30/30 = 60/60 identical**. `tests/fixtures/sim-fingerprint/base.json` is unchanged. No simulation source changed during this run; subsequent changes were test-only.
- Final remote engine/shared gate: **86 files / 386 tests pass**, exit **0**, runner `91.98.42.75`, 724.35 s. L4 outside-wire passes in 260.9 s under its unchanged 300 s timeout. Command: `MI_RUNNER_IP=91.98.42.75 sh tools/remote/run.sh "$PWD" --with assets/inf.flamingo/model.skin.glb -- npx vitest run tests/engine tests/shared --maxWorkers=2`.
- Final logs: `/private/tmp/r16-crossguard-final-retry.log`, `/private/tmp/r16-crossguard-dd5-fp-first.log`, `/private/tmp/r16-crossguard-dd5-fp-second.log`, `/private/tmp/r16-crossguard-split-architecture.log`, `/private/tmp/r16-crossguard-split-ratchet.log`. The exact tracked sparse flamingo asset was restored before the successful remote snapshot; no asset bytes were changed.

The prescribed common gate is green. No check remains running. Browser QA stays with the orchestrator: there is no listener on port 3300 in this lane, and no second server was started. Commands: `npm run test:smoke`, `npm run look:capture`, `npm run qa:threat`; load touched level views in Scene Lab as required by the common lane instructions. These browser checks are outside the prescribed CPU common gate.

## Implementation and validation history

The chronological notes below retain failures and intermediate findings for review. Their pending-status statements are superseded by the final evidence above.

## Changes

- `tests/helpers/architecture/entityFieldWriters.ts` resolves the declaring level for augmented entity fields through the TypeScript root symbol and gives augmented members stable interface paths. `tests/helpers/architecture/levelOwnedReads.ts` checks concrete level-package reads and writes, including property access, element access and destructuring. A cross-level access now fails unless its field path, declaring level and reader/writer levels are declared in `levelSeams.crossLevelFields`.
- The initial live scan reported 46 cross-level accesses that the previous shared-only scan did not cover. The final live scan reports 0 undeclared accesses. The catalogue has 15 entries for campaign hand-overs. Its keys use interface paths and its entries state the numeric declaring, reading and writing levels.
- The fixture covers an L4 write to an L5-declared field, an L5 destructured read of an L7-declared field, declaring-level resolution to L7, and a declared hand-over that permits the L5 read while the L4 write still fails.
- The view-seam detector now catches `const { registry } = this`, renamed destructuring, aliases of `this.registry`, and destructuring from the registry. A synthetic fixture covers all four forms (R16-m7).
- Removed L8 and L9 reads of L10’s `infected.pursuit` member. The L8 shot-response and L9 bridge-collapse paths cannot contain L10’s persistent Mega; the R16-sim fingerprints confirm those reads did not affect simulation outcomes.
- Declared the legacy `LevelResults.survivors` fields in L6 and L8, the levels that consume those records during their own save migrations.

## Hand-over catalogue

The 15 entries cover L1 campaign world state into L2; L4’s shelter doorway into L5; L5’s survivor roster and metro occupants into L6 and the later L9 standalone transport; L6’s escaped group into L7; L7’s escaped group and companion into L8; and L9’s committed crash record, removed weapons, corgi and research companion into the L10 continuation. L8 also reads the committed L9 crash record so replay cannot replace the consumed transport.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed: 1 max-lines warning and 117 max-lines-per-function warnings, within the ratchet.
- `npx vitest run tests/shared/architecture` — passed: 12 files, 42 tests.
- Strict full fingerprints against `tests/fixtures/sim-fingerprint/base.json`, run sequentially — L1–L5 30/30 identical; L6–L10 30/30 identical. No fixture was re-recorded.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — unavailable, exit 69: no healthy Hetzner runner is provisioned. The wrapper also refused local fallback with `MI_LOCAL_FALLBACK=1`.
- Direct local fallback `npx vitest run tests/engine tests/shared --maxWorkers=2` — 83 of 84 files passed (378 of 379 tests). The remaining test, `tests/shared/render-contracts.test.ts`, fails because `assets/inf.flamingo/model.skin.glb` is missing. This unrelated asset was not generated or changed.

## Browser QA needed

- `npm run test:smoke` — not run because this environment has no browser listeners.

The required remote engine/shared gate is not green yet: the remote runner is unavailable and the local suite has the missing flamingo asset failure. The code, architecture fixtures, and fingerprints pass; completion still requires a green common gate.

## Completion audit follow-up

The earlier report overstated coverage: it did not include the brief's independent source import/identity-literal architecture guard. Added `crossLevelReferences.ts` and `cross-level-references.test.ts` to cover static imports, re-exports, dynamic imports, type imports, event IDs and embedded music IDs. Its synthetic regression passes; the live check intentionally fails on 14 remaining references. Several are already fixed on `lane/r16-tools`, which has not been merged into this lane. Source ownership resolution and integration remain required; this lane is not complete.

The field scanner now also checks typed object initializers and `Object.assign` writes. The negative fixture proves these two writes fail alongside direct assignment. This exposed six additional live writes: five L10 standalone crash-record fields are now explicit L9→L10 hand-over seams, and L7's own `survivors` result statistics are declared by L7. The field ownership suite passes all 9 tests. The catalogue now has 20 entries.

The flamingo failure was caused by sparse checkout: `git ls-files -v` marks the tracked asset `S`. Restored its exact HEAD blob locally, with no asset commit or content change. A new remote run with `--with assets/inf.flamingo/model.skin.glb` confirms all 45 render-contract tests pass. Both TypeScript projects pass after the follow-up.

The remote run completed on runner `91.98.42.75`: 83/85 files and 379/381 tests passed (709.30 s). All 11 L4 contact tests passed; outside-wire took 256.0 s. The two failures were architecture assertions: the 14 identity references and the six new object-initializer writes. The remote snapshot was taken before the six-write fixes above; the current local field ownership suite passes. The earlier progress interpretation of its 30-second test result as a timeout was incorrect: the final output shows an assertion failure. The common gate remains red, with no background check left running.

## Source-owner integration

Applied the relevant source, asset-metadata and test changes from tools-lane commits `d05c0520`, `ce30da83`, `f68221f7` and `96dfc0ae`, without modifying tools or ESLint configuration. These promote the facility bell and delivery confirmation to shared content, derive cloned station collider IDs from their authored placement, and let the aftermath layout own retirement of its temporary placements. The independent live identity guard now finds 8 references (down from 14): convoy provenance, subway exit photo anchor, two L9 preset/fixture calls, L10 preset construction, L4 radio fixture recording, and two L10 finale recording references. These remain unresolved.

The focused audio, street-panic, campaign-credits and field-ownership tests pass: 4 files, 23 tests. Both TypeScript projects pass after integration. These changes do not establish the final common gate or replace the required final fingerprint run.

## Campaign-history and radio ownership

Added the shared `precedingCampaignEntry(entry, steps, applyExit)` operation: campaign order resolves the giving package, while each caller identifies its own entry. L9's preset requests the preceding entry with its exit applied; its crash fixture requests that preceding entry before exit; L10's crash preset requests the entry two transitions earlier. A regression test compares complete save objects against each prior explicit selection (`handedOverFrom('L8')`, `startCampaign('L8')`, and `preset('L8-default')`) and passes. This is shared campaign traversal used by three callers, with no level-specific branch.

The production `BusRadio` now owns `recordingUrl(format)`, used by both its live playback and L4's offline audio fixture. This removes the fixture's duplicated recording selection without changing the URL. Both TypeScript projects and lint pass (0 errors, 118 warnings). The campaign-history regression and the identity scanner fixture pass. The live identity scan is down to four findings: `L3-bus` provenance, `photo-l6-exit-night`, and two `tension-L7` finale references. The common gate remains incomplete until these owners are resolved and final validation runs.

## Shared recording and convoy content

The shared content catalogue `src/content/scoreRecordings.ts` now owns the Jazz Brunch and Metalmania stream stems consumed by L1's morning score, bus radio, L7's tension score and L10's finale. Both recordings are used by multiple scenes; their shipped filenames and recording selection are unchanged. `convoyEvacueeSeed` in Fairhaven camp content owns the evacuees' authored arrival point, appearance tier and retained provenance label. L4 consumes that spawn data without any behavior branch; the historical `L3-bus` label remains serialized exactly as before.

The live cross-level scan is down to one finding: L7 directly names the subway's `photo-l6-exit-night` anchor. An attempted shared physical-anchor module was rejected by the mission-ID lint rule and was reverted without suppression or lint-config changes. This remaining access still needs an owner contribution. Lint passes with 0 errors and 118 warnings; both TypeScript projects passed with the content changes. All 8 level-audio tests and the synthetic reference-guard fixture pass. The live reference test correctly remains red on that one unresolved anchor. No fingerprint or final common-gate claim is made for this intermediate tree.

## Final anchor hand-over

L6 now owns the subway observation transform in `layoutHandover.ts` and publishes it as an augmented `LevelPackage.subwayExitView` contribution. L7 consumes that contribution through the registry. The exact L6→L7 read is declared in `crossLevelFields`; L6's contribution is also inventoried by the package-member seam guard. This is a declared campaign layout hand-over, not a shared behavior switch or a pass-through import shim. The physical anchor name stays in L6; the cloned transform is unchanged. The catalogue now has 21 hand-over entries.

The R16-m7 fixture additionally covers quoted property bindings, computed string property bindings and destructuring assignments on `this`. All 13 architecture files pass (44 tests), including the live cross-level reference scan with zero findings. `origin/main` was fetched and merged (already up to date at `cb84dd6d`). Both TypeScript projects pass when run after architecture fixture cleanup; lint and lint ratchet pass with 0 errors and 118 warnings. A concurrent typecheck initially observed temporary private-cast fixture files while the architecture suite removed them; the subsequent serial typechecks pass. Final strict fingerprints and the remote common suite still need to run against this final tree before completion.

## Local-main merge and source lint activation

Merged local `main` (`5e91e0c0`) as `2444abd3` at the orchestrator's request. The only conflict was the already shared L1 recording import, which was retained. Enabled `level/no-cross-level` for all `src/levels/LN` files. Source matching covers plain level identities, event prefixes, embedded recording identifiers and template prefixes as well as package paths. Existing tool-folder prefix matching is retained; broadening its policy exposed additional tool references outside this source activation.

Removed the independent TypeScript identity scanner. `crossLevelReferences.ts` now invokes the configured ESLint rule, so architecture and lint share exactly the same owner resolution, path checks and identity classification. Source fixtures cover imports, exports, type imports, dynamic imports, event IDs, embedded recording IDs, template IDs, and own-level controls. Updated the tools-lane source-import fixture to expect `level/no-cross-level`.

Post-merge architecture passes 13 files / 45 tests. Both TypeScript projects pass. Full lint and ratchet pass: 1970 files, 0 errors, 118 warnings, with ratchet counts unchanged at 1 max-lines and 117 max-lines-per-function. The pre-merge fingerprint and remote runs were explicitly cancelled after the new merge request superseded their source snapshot (owned processes exited 143 and 130); they are not final validation evidence. Final sequential fingerprints and the remote common gate must run on the integrated revision.

## Final-run guard optimization

The integrated two-worker remote run exposed a 30-second ownership-test timeout and another absent sparse flamingo asset. The launch preflight's failed asset existence check was not acted on; the retry will restore the exact tracked blob immediately before launch. The guard now uses its cached ownership predicate to skip ordinary shared properties before constructing declaration metadata. No checks, fixtures or timeouts were weakened. All 45 architecture tests, both TypeScript projects and lint ratchet pass after this test-helper-only optimization (1970 linted files, 0 errors, 118 warnings). The sequential strict fingerprint run's first half is 30/30 identical; its second half is still running. Simulation source and the baseline fixture have not changed during that run.

## Final fingerprint evidence and timeout isolation

Both strict full fingerprint halves completed sequentially with exit 0: L1–L5 30/30 identical and L6–L10 30/30 identical. Baseline `base.json` is unchanged. No simulation source changed during this run; the later changes are confined to architecture tests and this report.

The second remote host (`94.130.181.173`) passed all 45 render-contract tests with the restored asset but timed out on L4 outside-wire at 302 s. Its process was cancelled once that result made the full gate red. The required isolated rerun, `npx vitest run tests/engine/l4-contact.test.ts --maxWorkers=1`, passes all 11 tests locally (80.81 s). No timeout was increased.

Separated the shared-system invocation scan from the cross-level hand-over scan into two tests with disjoint source sets whose union preserves the former scan scope. They enforce distinct ownership invariants; both retain the existing test timeout. All 46 architecture tests pass, both TypeScript projects pass, and lint ratchet remains green (0 errors, 118 warnings). The final remote retry will use the earlier faster host with the exact sparse asset explicitly restored.
