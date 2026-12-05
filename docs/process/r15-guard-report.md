# R15 Guard report

## R15-1 — level-owned type relations

`tests/helpers/architecture/levelOwnedReads.ts` now runs one contextual relation pass over expressions, plus explicit relations for `satisfies`, assertions, assignments and initialized class properties. It unwraps nested assertions to the original source expression. Structural flow checking visits properties, generic arguments and numeric array/tuple elements with a type-pair visited set and a depth cap of four. Augmented `MethodSignature` names join the existing receiver guard.

The review matrix moved from 4/21 caught and 17/21 missed to all 17 missed forms failing in fixtures. Those cover assertions (including `as unknown as` and indexed `Record` reads), assignments, class properties, concise arrow results, nested holders, arrays, tuples, generic arguments, `Map.set`, and an annotated lib callback. The existing assertion controls (`x as Actor`, `x as unknown as Actor`, `as const`) remain green. Existing copy/rest negatives remain green; the original R14 probe fixture is retained and still checks its prior false-positive cases.

The stronger pass initially found a live Scene Lab flow at `src/debug/scenelab/SceneLab.ts`: L2's `truck-ride-install` callback returned an L2-local shape with common vehicle telemetry fields. The existing `truck-ride-install` LevelTool is declared in `runtimeFieldSeams`. I moved the common `yaw`, `yawRateMaxDegS` and `overlaps` contract, plus its existing typed ride payload, into `LevelVehicleMotion` / `LevelVehicleRideMotion` in `levelTools.ts`; both LabState and L2 now consume those shared types. The three common telemetry fields are listed in the neutral runtime data catalog with reasons. Runtime behavior is unchanged; both fingerprint halves are identical.

## R15-m1 — LevelSceneViews registry dispatch

The view-seam test now finds every AST reference to `this.registry` in `LevelSceneViews.ts` outside `levelViewsFor`, independent of whether the method uses `for…of`, `.find`, `.some`, `Object.entries`, or a helper. Each owning method must have a `LevelViews.<method>` seam with `dispatch: 'entity'`. Current owner: `vehicleDamageModel`.

## Validation

- Architecture suite: 36/36 tests in 39.5 s; review baseline was 35/35 in 23 s (about +16.5 s).
- `npx tsc --noEmit -p tsconfig.json`: pass.
- `npx tsc --noEmit -p tsconfig.sim.json`: pass.
- `npm run -s lint`: 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts`: pass (max-lines 1; max-lines-per-function 117).
- Local engine/shared suite: 81/81 files, 369/369 tests in 295 s. The first run exposed the sparse checkout's omitted but tracked `assets/inf.flamingo/model.skin.glb`; materializing the exact `origin/main` file made its flamingo test pass, and the full rerun passed.
- Fingerprints, strict full compare: L1–L5 30/30 identical; L6–L10 30/30 identical.
- The prescribed remote command (`sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2`) could not be admitted: no healthy Hetzner runner is provisioned. The wrapper's local admission policy excludes `tests/engine` and `tests/shared`, so the 369-test local run above used direct Vitest. A later remote attempt ran on 91.98.42.75: 364/369 passed in 936.91 s; five tests timed out (L4 outside-wire, navigation maze, both live read checks, runtime-field ownership). No assertion failures were reported. The isolated read file rerun with one worker still timed out in its two live checks (66.0 s and 38.6 s); all six fixture tests passed. Guard performance and the remaining isolated reruns are outstanding.
- Browser QA needed: none for this guard and type-contract change; no rendered scene code changed.

## Status

R15-1 and R15-m1 are implemented, fixtures are green, and all locally available common checks pass. The report is committed with the lane. The remote common gate is not green: timeout failures require follow-up, including reducing repeated work in the live read guard without raising timeouts.

Continuation audit: strengthened the assertion controls to inspect their exact diagnostic line and use a valid literal `as const`. The focused fixture passes, and the complete local architecture rerun passes 36/36 in 49.08 s. `git merge origin/main` reported already up to date.

Performance follow-up: shared the level-type cache across source files, skipped structural comparisons of identical checker types, and stopped caching negatives from depth-limited nested searches. Local architecture: 36/36 in 31.96 s (down from 49.08 s in the preceding rerun); focused read file 8/8 in 19.73 s. Both TypeScript projects and changed-file ESLint pass. Isolated remote read file improved from 107.72 s to 59.92 s: seven tests pass; the first cold live scan still times out at 40.83 s, while the second live scan now passes at 16.39 s. No timeouts were raised. Local profiling: program creation 1.27 s, ownership discovery 3.14 s, read scan 7.75 s. Further scan optimization and remote reruns remain required.

Next performance audit: normalize source/target types before identity checks, skip structural descent into `any`/`unknown` targets (they have no named members), and skip type-syntax AST subtrees after the parent relation has resolved their types. Read fixtures remain 8/8; TypeScript projects and lint-ratchet pass. Local full architecture before the final type-subtree skip: 36/36 in 26.47 s; focused read file after it: 8/8 in 17.31 s. Reserving both remote slots with `bash tools/remote/timing-isolated.sh --whole-run` still left the cold read check at 42.67 s, so contention alone does not close that timeout. The same isolated wrapper proves navigation 4/4 (maze 25.51 s) and runtime-field ownership 1/1 (25.89 s) green at unchanged limits. L4 isolated rerun and cold-read optimization remain outstanding.

Call-scan follow-up: filter arguments with direct level-owned fields before resolving generic signatures, reuse that list across the two pre-existing generic checks, and cache direct type/property ownership. The generic checks previously ignored every other argument, so their ownership verdicts are preserved. Local architecture 36/36 in 26.24 s; both TypeScript projects and lint-ratchet pass (0 lint errors). Isolated L4 execution was queued behind another lane's live L4 process; its handle remains active while waiting for both slots. Remote evidence remains incomplete.

Remote follow-up on 416724a5: L4 isolated file passes 11/11 (outside-wire 284.89 s under its unchanged 300 s limit; file 299.64 s). Latest isolated read file still has one timeout: cold owner+read check 41.93 s; other live check 16.26 s and all fixtures pass. An isolated Node timing probe split the cold cost into program creation 3.67 s, ownership discovery 8.50 s, and read scan 22.01 s, with zero ownership violations. This establishes that cold aggregate checker cost, rather than a remaining assertion failure, is the unresolved gate. A trial type-pair result cache did not improve local focused runtime and was discarded. No checks remain running.
