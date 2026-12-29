# R8 architecture and L4 performance report

## Changes

- Architecture guards use one lazy, memoized TypeScript program and its parsed source files through `tests/helpers/architectureProgram.ts`. The two package-graph guards share their edge scan.
- The policy scanners preserve the original contract import scope for indexed literal and boolean types, including tested aliases, conditional filters, and nested objects. Planted fixtures cover policy violations, sentinel forwarding, package cycles, forbidden edges, and out-of-scope augmentations. On the current source, rule and view paths, literal values, hook ownership and identities, all import edges, and all 53 sentinel findings matched the original scanners. Equivalence for arbitrary TypeScript type expressions remains unproven.
- Sentinel tracing revisits arguments only when their symbol dependencies change, and avoids queuing expressions that the existing tracer cannot follow. TypeScript predicates are bound once in the hot tree walks. The L4 observer avoids a perimeter-array allocation and defers the player-cell lookup; it retains the original observation windows and full replay. No timeout or fingerprint baseline was changed.

## Gate

- Both TypeScript configurations passed; lint reported **0 errors, 118 warnings**; the ratchet passed at its existing baseline. The focused architecture and scanner files passed **24/24**.
- The two strict fingerprint halves ran sequentially and each matched **30/30** cases. The simulation source and `tests/fixtures/sim-fingerprint/base.json` were unchanged.
- The final full remote engine/shared suite passed **310/310** tests. The architecture file took **17.39 s** by the JSON reporter, below the 20 s file limit. Its slowest test, `one-level boolean LevelRules fields are eliminated`, took **11.55 s**, exceeding the 10 s per-test limit. `L4: outside-wire routing reaches an entrance from the perimeter` took **246.53 s**, exceeding the 120 s limit.

## Open items

- Reduce the slow architecture guard below 10 s in the full remote suite, without changing its detections; prove the scope reconstruction for any additional TypeScript shapes the guard must support.
- Reduce the L4 outside-wire test below 120 s without weakening its replay assertions. A full replay observed perimeter actors from tick 1,971 through 18,819 across war, collapse, and cellar; the first breach opened at tick 3,025 and the replay completed at tick 19,224. Fresh missions cannot reconstruct the intermediate `line-1`, `nests`, or `armor` checkpoints, and `saveResume()` clears the infected route queue, so neither provides a proven equivalent late start.
- Rerun the complete gate after those changes. The current gate is functionally green but does not satisfy the two timing limits.

## Merge with origin/main

- Merged `origin/main` at `b8182f54`, retaining the registry-search and four view-seam guards. All use the shared architecture program and source files; strict checking is enabled for the view guards' assignability checks. The test tree has one `ts.createProgram` call site.
- Typecheck passed for both configurations; lint had 0 errors and the ratchet remained at its baseline. The focused architecture/scanner tests passed 28/28. Both strict fingerprint halves passed 30/30 against the merged main baseline; the baseline has no diff from `origin/main`.
- The first remote run passed 313/314 tests: the merge left the sparse-checkout flamingo GLB absent, so its atlas test could not open the fixture. The exact blob was restored from the merged Git index and its hash verified. The full remote rerun then passed 314/314, including every merged view guard. The previously accepted architecture and L4 timing minors remain open.
