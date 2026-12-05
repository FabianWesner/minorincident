# Round 16 tools lane report

## Scope and outcomes

Implemented the R16-1 lint/tooling changes, R16-2 lint and tools changes, and review minors m2, m8, m9, and m10.

- `source.value` now drives the TypeScript import-type lint selector. `level/no-cross-level-path` permits same-level package imports and rejects cross-level paths; `level/no-cross-level-id` checks foreign level ID literals in any `LN` QA folder and `src/debug/bot/levels`. Fixtures cover accepted own-level values and rejected foreign paths/IDs. The roots guard traverses import coverage for all ten levels.
- Generic release effects, production probe, look capture, and player animation capture now live under shared `tools/` paths and accept a level argument/environment setting. Package scripts and tool docs point to those paths. The moved CLIs were each loaded with `--help`.
- Scenario dispatch iterates the QA registry. `targets.ts` retains shared globals and registry lookups; L2 contributes its skilled bridge window. L1 look viewpoints are owned by its source package and supplied through the presentation and QA contributions.
- Crowd bake inputs and static bake districts now come from level packages. L10 audio synthesis is authored in `src/levels/L10/audio/`; duplicate synthesis categories throw, the special `music-L10-fx` builder branch is removed, and generated license rows name the source path. QA diagnostics remain QA-only, with reasons on their fields.
- The tools camera/frustum logic is shared. L3’s rescue/attack scale is one pure function used by its view and QA contribution. L2 passes its production simulation camera pose through the shared frustum module to preserve the established smoothed camera behavior and fingerprint. The L3-specific seed verdict is now the neutral seed-vote helper. L4 and L5 ledgers read only their own anchors.

The new level package bake members are explicit asset-build contributions: L1 owns `D-GROVE`, L3 owns `D-CORRIDOR`. Viewpoint, scale, synthesis, and QA target data likewise remain declared by the owning level. The shared build and camera tools consume these declared contributions rather than choosing a level-specific branch.

## Moved and deleted paths

- `tools/qa/acceptance/levels/L1/look-capture.ts` → `tools/look/capture.ts`
- `tools/qa/acceptance/levels/L1/playeranim/{game-capture,metrics,playback,record,shared}.ts` → `tools/playeranim/`
- `tools/qa/acceptance/levels/L1/prod-probe.mjs` → `tools/ops/prod-probe.mjs`
- `tools/qa/acceptance/levels/L4/release-ab-effects.mjs` → `tools/qa/release-ab-effects.mjs`
- `tools/qa/acceptance/levels/L10/audio/synthesis.ts` → `src/levels/L10/audio/synthesis.ts`
- `tools/qa/acceptance/levels/L3/seedVote.ts` removed in favor of `tools/qa/acceptance/targetPolicy.ts`
- `tools/qa/acceptance/levels/L7/alarms.ts` removed in favor of `tools/qa/acceptance/followerAlarms.ts`
- `src/data/lookViewpoints.ts` moved to `src/levels/L1/lookViewpoints.ts`
- `src/assets/staticBakeDistricts.ts` removed; bake district inputs are level package contributions.

## Validation

Passed:

- `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.sim.json`
- `npm run -s lint`: 0 errors, 118 existing warnings
- `node --import tsx tools/qa/lint-ratchet.ts`: 1962 files, 0 errors, 118 warnings; ratchet passed
- `npx vitest run tests/shared/architecture`: 12 files, 41 tests passed
- `npx vitest run tests/tools/gate-tools.test.ts tests/engine/level-audio.test.ts tests/engine/invariants.test.ts`: 2 files, 16 tests passed
- Strict simulation fingerprint comparisons against `tests/fixtures/sim-fingerprint/base.json`, run sequentially: L1–L5 30/30 identical; L6–L10 30/30 identical. No fixture was re-recorded.
- `node --import tsx tools/look/capture.ts --help`, `node --import tsx tools/ops/prod-probe.mjs --help`, `node --import tsx tools/qa/release-ab-effects.mjs --help`, and `node --import tsx tools/playeranim/game-capture.ts --help` all loaded successfully.

The full local command `npx vitest run tests/engine tests/shared --maxWorkers=2` ended with 81 files and 374 tests passing, and one failure: `tests/shared/render-contracts.test.ts` could not open `assets/inf.flamingo/model.skin.glb` (ENOENT; asset absent from this checkout). The remote runner became available after restoring the exact tracked flamingo source asset. `sh tools/remote/run.sh "$PWD" --with assets/inf.flamingo/model.skin.glb -- npx vitest run tests/engine tests/shared --maxWorkers=2` passed 372/375 tests; three timed out. A one-worker rerun of the three files passed both architecture files (9 tests) but L4 outside-wire timed out again at its existing 300 s limit. The L4 file then passed locally in isolation (11/11, 79.86 s), and the complete local engine/shared suite passed after restoring the tracked asset: 82 files, 375 tests, 233.54 s. The prescribed remote full-suite run remains red because of its three timeouts.

Browser QA is delegated to the orchestrator. Run these exact commands:

- `npm run look:capture`
- `npm run test:smoke`
- `npm run qa:threat`

## Asset evidence

Before/after SHA-256 evidence is in `/private/tmp/r16-tools-assets-before.sha256` and `/private/tmp/r16-tools-assets-final-check.txt`. All 434 tracked crowd output assets were byte-identical before and after; regenerated crowd files that differed were discarded, and no crowd binaries were kept. The audio sprite binaries remain unchanged in the worktree. Regeneration did not prove byte-identical output: repeated WebM encodes differed, and the regenerated crowd bake set also differed, so generated binaries were discarded. License hashes were corrected to match the retained files. The retained sprite hashes are: `music-L10-fx.m4a` is `4e84fd4a70a49bae0c964c4ef1dde73202260c1753a81a764e9bca01e8ae99b4`, `music-L10-fx.webm` is `af49e7311fa9e08d2d4d7539a38941bad0a7bf067217d63da2961beed3a52f52`, and `weather.webm` is `8a915ea050bd363dd0e97bb50b16b177cabf460313c5689640855a307a9c8bbe`. The only expected audio asset tree changes are the two generated `LICENSES.md` files, now pointing to `src/levels/L10/audio/synthesis.ts`.

## Handoff

The original sandbox denied Git index writes; filesystem access was subsequently restored. The remote gate and reproducible regenerated asset output remain outstanding. Merge status was checked at lane start: `origin/main` matched the lane base commit `4a139c6d`.

## Integration follow-up: source level folders

A post-commit audit enabled the cross-level rules temporarily for `src/levels/LN`: ESLint reported 16 foreign literals across L2, L4, L5, L6, L7 and L10. These include the L2 cue bank and L5/L6 alarm events assigned to the parallel simulation lane, as well as continuity references in L4/L5/L7 and L10. The committed rule currently covers QA and bot level folders, not `src/levels/LN`; the source-folder portion of R16-1 remains outstanding. Integrate the simulation and save lanes, resolve the remaining source references with their owners, then enable both rules for source level folders and add source fixtures before declaring the lane complete. The temporary lint configuration was reverted, leaving the gate unchanged.

The release A/B weapon fixture retains its original `L4` lighting preset as data in `tools/qa/fixtures/release-ab-effects-lighting.json`; the rocket fixture retains `night`. This corrects the earlier `day` substitution and preserves the prior comparison setup. The moved CLI help and focused ESLint check pass; browser capture remains delegated.

A direct before/after PCM check compared the baseline synthesis function from `4a139c6d` (with only its import paths relocated) against the current function for all six registered `music-L10-fx` cues at 48 kHz. Each Float32 sample buffer had an identical SHA-256; the six hashes are recorded in `/private/tmp/r16-farm-pcm-compare.txt`. This verifies the synthesis input to encoding; the encoded WebM regeneration remains nondeterministic as noted above. The crowd bake refactor changes the validation source only: the manifest iteration and `skinCrowdBakes` implementation are unchanged from the baseline.

A same-machine comparison ran the baseline `tools/audio/build.ts` with its former QA synthesis lookup replaced by the identical relocated synthesis function, then ran the current builder. The generated M4A hashes matched (`6b50a1c225ae64d52a9370539c51f196422c7d629d568677c671f827b5ef03a0`). The WebM files differed as containers, but FFmpeg's SHA-256 hash of their copied Opus packet streams matched (`b212ebd2b9cb8c9c23f60ef7e4006ed78503a58d4208ef7bb700e49ce7692e54`). This isolates the difference to container-level output; it does not prove byte-identical WebM regeneration. The shipped files and license documents were restored from HEAD after the comparison.

A same-machine crowd rebuild compared the baseline builder (with its original L6 cast validation data imported directly after the QA field was removed) with the current builder. Both produced 285 entries with identical content-addressed paths, and their complete manifest files had the same SHA-256 (`ad2514d38091aeb11dcc2ebd576c91985c52ec410effdc7c4fabb261a242503b`). The filenames contain truncated content hashes; this check does not independently compare full file hashes between the two runs. Newly generated files were discarded and the shipped manifest restored.

A subsequent same-machine rerun recorded full SHA-256 hashes of each baseline-generated crowd bake before running the current builder. All 285 of 285 full hashes matched. Evidence: `/private/tmp/r16-crowd-old-full-hashes.json` and `/private/tmp/r16-crowd-new-full-hashes.json`. The temporary baseline builder substituted the original L6 cast data directly for the removed QA diagnostics lookup; generated files were discarded and the shipped manifest restored.

The same-machine WebM pair differs at exactly 16 bytes: the eight-byte Matroska TrackUID and its matching tag target UID. After copying the old UID into those two fields of the new file, the entire files compare byte-for-byte equal (SHA-256 `5f1dacb6c1c61d99f3957755ad4736284dfe484fd20e76949a6b8007ac60d798`). This identifies the nondeterministic container identifier; it does not make the unmodified generated files byte-identical.

The synthesis license row retains the original `Minor Incident contributors` attribution alongside the contributed source path. Both checked-in license documents and the generator use the same wording; focused ESLint and the application TypeScript check pass.

A subsequent full remote run on a different host passed: `sh tools/remote/run.sh "$PWD" --with assets/inf.flamingo/model.skin.glb -- npx vitest run tests/engine tests/shared --maxWorkers=1` completed 82 files and 375 tests with exit 0. The previously timing-out L4 outside-wire test completed in 250.2 s, below its unchanged 300 s limit. This supersedes the earlier remote timeout result for this lane state.

The QA and bot level-folder checks now use the requested `level/no-cross-level` rule for both foreign package paths and foreign ID literals; shared tools retain `level/no-level-path`. Fixtures cover both violations in a bot level folder as well as own-level acceptance. The focused six-test architecture file, full lint (0 errors, 118 warnings), and lint ratchet pass. Source-folder activation remains an integration follow-up as described above.

After local `main` incorporated the simulation and save lanes, this branch merged it and resolved the tooling conflicts: the shared `follower.alarm` probe and trace event are retained, and L3 keeps the shared frustum import. Integrated lint, lint ratchet and both TypeScript projects pass. The architecture suite now reports three `Save.ts:456 result[k] -> type-dropping level flow` findings from the merged save validator; this is an unresolved integration failure. Source-folder lint activation now reports eight remaining cross-level references after the simulation changes; the guard remains disabled for source folders until their ownership is resolved.

The merged save validator now declares its six numeric keys as a finite literal tuple. The ownership guard checks each member of a finite string union against its real declaration, rather than treating the union as an unrestricted lookup. Negative and positive fixtures cover unions containing a level-owned key and only shared keys, respectively. Integrated architecture passes 41/41, both TypeScript projects pass, and lint and ratchet pass with 0 errors and 118 warnings. Source-level lint activation remains outstanding.

The cross-level guard also checks static prefixes in template-string IDs and dynamic import paths, including templates with interpolations. Fixtures cover both forms; the focused architecture test, full lint and lint ratchet pass. The eight source-folder references identified above still require ownership resolution before enabling the rule there.

The shared facility alarm bell is registered independently of level audio at its existing `l1arc` offset 17.93; L1 and L2 now consume `facility.alarm-bell`. The recipe and license segment were renamed with the cue while retaining the same source, timing and shipped sprite bytes. Audio tests (10/10), application typecheck, lint and lint ratchet pass. This removes one of the eight source-level cross-identity findings.

Fixed positional argument parsing in the moved production probe and player animation capture: when no `--level` flag is present, the first positional URL or output directory is now retained. Both help paths, focused ESLint, and application typecheck pass.

L5 station collider selection now derives the source prefix from the authored subway station placement and the destination prefix from the cloned placement, removing two foreign ID literals. On the checked-in D-FAIR layout, complete old and new L5 layout JSON SHA-256 values match (`5e847f661807f4b8d79b1200502c5dddec1349ecf65bfc64d3a4454fce7212ea`). Focused ESLint and application typecheck pass.

L7 no longer names L5 station or cue IDs. The declared aftermath layout contribution now owns the predicate for retiring its temporary placements; L7 applies that predicate during district retirement. The complete old and new L7 D-FAIR layout outputs hash identically (`8e24c3038c5730617535a92a203aa994377e36cb261d23a3d4715684d13db9f1`). Both TypeScript projects, focused ESLint and architecture tests (41/41) pass.

Source level folders now enforce `level/no-level-path` for all ten levels, with fixtures for same-level imports and cross-level imports. The focused architecture test, full lint and lint ratchet pass. Source ID-literal enforcement remains outstanding for the historical delivery line, campaign preset and convoy provenance references; these cannot be removed solely by moving constants without preserving their actual ownership and behavior.

The delivery confirmation is now shared dialogue data, consumed by the opening audio and final delivery. Its historical `L1.delivered` event ID is retained with a documented shared-data lint exception to preserve existing event consumers; the L1 dialogue package no longer owns the reusable line. The dialogue/credits fixture, level audio tests, full architecture (54 total in the combined run), application typecheck, lint and ratchet pass. The L10 preset and L4 provenance IDs remain to resolve before source ID-literal enforcement can be enabled.

After integrating the simulation and save lanes and the shared dialogue/layout changes, both strict fingerprint halves were rerun sequentially against the unchanged baseline: L1–L5 30/30 identical and L6–L10 30/30 identical.

## Time-boxed handoff

The integrated remote run at `7ce4e042` used `sh tools/remote/run.sh "$PWD" --with assets/inf.flamingo/model.skin.glb -- npx vitest run tests/engine tests/shared --maxWorkers=1` and ended 82/84 files, 378/380 tests passing. L4 outside-wire timed out at its existing 300 s limit on that host. The flamingo render contract failed with ENOENT because the sparse worktree no longer contained `assets/inf.flamingo/model.skin.glb` when the run started, so `--with` had no local file to send. Restore the exact tracked blob (`git show HEAD:assets/inf.flamingo/model.skin.glb` to that path), rerun the timed-out file alone and the remote suite on a suitable runner; do not increase timeouts. The earlier full remote pass was on the pre-integration lane and does not establish a green gate for this merged state.

Follow-up work: (1) resolve the L10 preset's `L8-default` and L4 convoy's serialized `L3-bus` provenance without changing saved behavior, then enable `level/no-cross-level` for source level folders and add source ID fixtures; source cross-level import checks are already active; (2) merge current `origin/main` (`cb84dd6d`, which includes an independent save validation resolution) and reconcile its overlap with this branch's ownership-guard fix; coordinate with the parallel r16-crossguard lane; (3) rerun the full common gate, including both sequential fingerprint halves after any code changes; (4) orchestrator browser QA remains `npm run look:capture`, `npm run test:smoke`, `npm run qa:threat`; (5) preserve shipped asset hashes and investigate deterministic WebM container output if byte-identical regeneration is required. The same-machine crowd rebuilds match all 285 full hashes; audio M4A and Opus packets match, while the WebM TrackUID changes between builds. Do not claim byte-identical unmodified WebM regeneration.

All lane changes and this report are committed. The requested goal remains incomplete and the leftovers belong to the follow-up lane.
