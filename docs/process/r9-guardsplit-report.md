# R9-m11 architecture guard split

## Result

Split the architecture guard into six concern files under `tests/shared/architecture/`. The `architectureProgram` and shared inventories remain memoized in `tests/helpers`; seam scanning now has a shared symbol/inventory core and separate surface, claim, contract-owner, and view-service scanners. Neutral capability, authored-data, and runtime-field catalogs now live in separate data modules. The previous helper entry points remain re-exported for callers such as `level-policy-scanner.test.ts` and `controller-surfaces.test.ts`.

No assertion, scanner function body, or catalogue value changed. An AST comparison found all 20 test names before and after, identical test callback bodies, all 34 scanner function bodies unchanged, and all four catalogue objects unchanged. No allowlist entry was added. The negative fixtures therefore retain their original cases and expected failures, and passed both before and after the split.

## Tests retained

| Test name | New file |
| --- | --- |
| architecture guards share one memoized TypeScript program and parsed source files | `packages-and-cycles.test.ts` |
| the sim import graph never reaches renderer, UI, debug or DOM code (Three math, synchronous save codecs and Rapier) | `packages-and-cycles.test.ts` |
| lint rejects unseeded randomness, DOM and renderer imports in the sim | `packages-and-cycles.test.ts` |
| no value-import cycle between packages | `packages-and-cycles.test.ts` |
| no forbidden package edge (sim to views, data to sim, src to tests) | `packages-and-cycles.test.ts` |
| single-level entity component fields are declared | `entity-fields.test.ts` |
| runtime owner value defaults and unattributable write shapes have negative fixtures | `sim-seams.test.ts` |
| declared level seams are discovered on their real events and public commands | `sim-seams.test.ts` |
| shared preparation events and claims go through ClaimPoint | `sim-seams.test.ts` |
| LevelController vehicle surfaces are discovered by type and completely declared | `sim-seams.test.ts` |
| LevelPackage singleton members are inventoried with exact type-discovered owners | `sim-seams.test.ts` |
| one-level LevelSimHooks and strategy methods are eliminated (short justified allowlist only) | `sim-seams.test.ts` |
| single-level writers of public world systems fields stay on the shared allowlist | `runtime-field-owners.test.ts` |
| one-level boolean LevelRules fields are eliminated (short justified allowlist only) | `level-rules-sentinels.test.ts` |
| one-level LevelViewConfig booleans are ratcheted (short justified allowlist only) | `view-seams.test.ts` |
| one-implementer LevelPresentation methods are ratcheted (short justified allowlist only) | `view-seams.test.ts` |
| one-caller LevelViewHost commands are declared view seams | `view-seams.test.ts` |
| one-caller commands exposed by LevelViewHost services are declared view seams | `view-seams.test.ts` |
| one-implementer LevelView class slots are declared view seams | `view-seams.test.ts` |
| one-implementer LevelViews registry slots are declared view seams | `view-seams.test.ts` |

Negative fixture cases retained include the five forbidden sim snippets; shared-field null/number/string ownership and unattributable factory, alias, `Reflect.set`, and `Reflect.deleteProperty` writes; Map accessor writes and non-padding owner declarations; policy factory ownership and false-owner rejection; and arithmetic-derived rule sentinel detection. These test declarations and fixture helpers are unchanged from the source file.

## Size and timing

| Measurement | Before | After |
| --- | ---: | ---: |
| Guard test files | 1 | 6 |
| Guard tests | 20 | 20 |
| Whole guard suite wall time | 10.96 s | 14.41 s (`--maxWorkers=4`) |
| Slowest file | `architecture.test.ts`, 10.96 s | `runtime-field-owners.test.ts`, 11.28 s |
| Largest mixed scanner helper | `levelSeamScanner.ts`, 1,107 lines | shared core 204 lines; concern scanners 62–337 lines each |
| Mixed catalogue helper | `levelCapabilities.ts`, 844 lines | capability 81; authored data 34; runtime fields 727 lines |

The split makes the six guard files independently schedulable, but this local run did not reduce whole-suite wall time: each worker loads the memoized TypeScript program and scanner inventories for its file, and the host was busy. The wall-time figures are measurements from this Mac, not an isolated benchmark.

## References and gates

Updated the level architecture guide, `packageGraph` comment, and all repository references to the retired test-file path to the new `tests/shared/architecture/` directory. No package script or tool command referenced the old path. Historical result counts remain historical.

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx/esm tools/qa/lint-ratchet.ts` — pass (1 `max-lines`, 117 `max-lines-per-function`). The `tsx` CLI itself cannot create its IPC pipe in this sandbox, so the Node ESM loader was used.
- `npx vitest run tests/shared/architecture --maxWorkers=4` — 6 files, 20/20 tests passed.
- Architecture plus `level-policy-scanner.test.ts` and `controller-surfaces.test.ts` — 8 files, 35/35 tests passed.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — 73 files, 339/339 tests passed in 256.76 s. The first run exposed the sparse-worktree omission of tracked `assets/inf.flamingo/model.skin.glb`; restoring its exact `HEAD` blob made the focused test and full rerun pass, with no tracked asset change.
- Fingerprints, run sequentially with `--strict-full --compare tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30; L6–L10 30/30; total 60/60.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — 73 files, 339/339 tests passed; 708.21 s. An earlier attempt could not dispatch while no healthy runner was available.

The worktree began at `d793e7c7`. After the remote gate, `origin/main` advanced to `e24c08b8`; it was merged with only `docs/process/review-2026-12-04-round12.md` added. Typechecks, lint, ratchet and the 20 guard tests passed again after that merge. Fingerprints and the remote suite above ran before the documentation-only merge.

Post-merge verification: sequential fingerprints matched 30/30 in each half. The remote full suite first had 338/339 pass with the sparse flamingo GLB absent; after restoring the exact tracked blob, a second run passed 337/339 and timed out in L4 outside-wire and runtime-field owners on a slower runner. A single-worker remote rerun of those two files passed 12/12 (L4 outside-wire 255.8 s, runtime owner audit 27.4 s), with no timeout changes. The earlier full remote run passed 339/339 before the documentation-only merge.

A further post-merge full remote run with one worker passed 338/339 in 1402.56 s; the runtime-field audit timed out at 30 s under runner load (it passed separately in 27.4 s). A single green post-merge full run remains outstanding.

A whole-run isolated remote retry on runner 94.130.181.173 finished 337/339 in 841.82 s: L4 outside-wire hit its 300 s timeout and runtime-field owners hit 30 s. Both had passed in the isolated single-worker rerun on runner 91.98.42.75. No timeout was increased; a green full post-merge run remains outstanding.

Final merged verification at `2fd2abc6`: merged round-12 minors and carried EventBus `observe` emission discovery into the split claim scanner. Both TypeScript projects passed; lint had 0 errors and 118 warnings, and the ratchet passed. Architecture, policy and controller fixtures passed 36/36. Sequential fingerprint halves matched 30/30 each. The complete remote engine/shared suite passed 74 files and 342/342 tests in 661.04 s with two workers. No timeout or baseline changed.

Before/after fixture execution: the pre-split `d793e7c7` architecture, level-policy-scanner, controller-surfaces and entity-field-writers suites passed 36/36 in a separate worktree. The corresponding merged suites passed as part of the 342/342 remote run (and architecture, policy and controller passed 36/36 locally, including the new round-12 test).
