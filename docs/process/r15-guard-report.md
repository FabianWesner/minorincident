# R15 Guard report

R15-1 and R15-m1 are fixed. The common gate is green after the brief's required isolated reruns of remote timeouts. No timeout was increased.

## R15-1

`tests/helpers/architecture/levelOwnedReads.ts` checks contextual expression relations (including library callbacks and concise arrow bodies), assertions, assignments and initialized class properties. Assertion chains resolve their original source. Structural comparisons visit nested properties, array/tuple elements and generic arguments with visited type pairs and a depth cap of four. Augmented method signatures are included in receiver checks.

All 17 new probe shapes fail in fixtures. `x as Actor`, `x as unknown as Actor`, and a legal literal `as const` remain green; the assertion controls check the exact diagnostic line. Original fixtures retain their assertions, including the exact 16-diagnostic fixture and copy/rest negatives. Overlapping flow diagnostics are suppressed when the same field on that line already has a direct ownership violation.

The stronger guard found one live structural boundary: L2's `truck-ride-install` callback returned a local vehicle-motion shape into Scene Lab. The tool already has an explicit `runtimeFieldSeams` declaration. Common heading, maximum yaw-rate and overlap telemetry now use `LevelVehicleMotion`; `LevelVehicleRideMotion` carries the existing typed `truck-ride-state` tool payload. LabState and L2 consume that shared contract. The three telemetry fields have explicit neutral-data catalog reasons: every Scene Lab vehicle supplies the values and the common report measures them uniformly. L2's ride behavior and state remain in L2. No runtime branch or data changed.

Broad `Record<string, unknown>` handling retains honest opaque transport in Campaign, Mission, Save and replayDriver. A concrete indexed read through an assertion still checks the original field; explicit typed index signatures are checked as flow shadows. No production code was reformulated to evade the guard.

Performance: caches are shared across source files; identical normalized type relations stop immediately; generic checks resolve signatures only for arguments those checks can inspect. External library declarations are excluded from shared application source. The two live tests cover disjoint sets (`src/core`/`src/data`, then every remaining shared source), both enforcing level declarations and invocation ownership. This removes a duplicate whole-program scan while preserving full coverage and the original live test count. Discovery also validates declared invocation destinations. No setup work was moved outside timed tests.

## R15-m1

The view-seam detector recognizes `this.registry` and literal bracket access structurally, regardless of iteration or helper syntax. It tracks the owning method during traversal, so it works without pre-initialized checker parent pointers. Every access outside `levelViewsFor` must belong to a method with an entity-dispatch seam; an access outside a method fails explicitly. The current sole owner is `vehicleDamageModel`, declared `dispatch: 'entity'`.

## Final evidence

- `git merge origin/main`: already up to date (87f8730f).
- Both `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: pass.
- Lint and `node --import tsx tools/qa/lint-ratchet.ts`: 1,961 files, 0 errors, 118 warnings; ratchet unchanged (1 max-lines, 117 max-lines-per-function). The Node import launcher runs the same script while avoiding the earlier sandbox IPC failure of `npx tsx`.
- Architecture: 11 files, 36/36 pass, final 25.71 s. Review baseline: 35/35 in 23 s; delta approximately +2.7 s.
- Local engine/shared: 81/81 files, 369/369 pass (295 s). A sparse-checkout omission of the tracked flamingo skin asset was resolved by materializing its exact origin/main bytes; no asset diff was introduced.
- Remote full engine/shared command: 364/369 pass; five timeout failures, no assertion failures. Per the brief, each affected file was then rerun alone through `bash tools/remote/timing-isolated.sh --whole-run` with one worker and unchanged timeouts. All pass: navigation 4/4 (maze 25.51 s), L4 contact 11/11 (outside-wire 284.89 s), runtime ownership 1/1 (25.89 s), and final read guard 8/8 (live checks 15.12 s and 28.70 s). The final read job exited 0 on 94.130.181.173. Thus all remote failures from the full run have passing isolated reruns; this is retry evidence, not a claim that the initial full invocation passed.
- Strict-full fingerprints ran sequentially: L1–L5 30/30 identical; L6–L10 30/30 identical. No runtime source changed after those checks; later changes are guard/test work. `tests/fixtures/sim-fingerprint/base.json` has no diff or lane commit.
- Standalone registry-detector test passes, and the final full architecture run includes the strengthened detector.

Browser QA needed: none for the guard and type-contract changes. No rendering implementation or construction order changed. No checks remain running and no required work remains.
