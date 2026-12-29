# R10 guard report

R10-2, the guard half of R10-1, R10-m1 and R10-m9 are implemented. Main and origin/main at `8f718125` are merged, including the gate, enclosure-boss and Scene Lab naming changes. No fingerprint baseline was changed.

## Ownership guard

`tests/helpers/sharedRuntimeOwners.ts` discovers shared record members by TypeScript declaration and receiver type. The census includes nested and indexed records, arrays, contextual object literals, structural class instances, callable members, implemented-interface return records, module augmentations and generic indexed reads. Assignments through `cars.get(id)`, aliases, object construction and `Object.assign` contribute owners; shared accesses and destructuring contribute readers. Canonical names include the defining declaration and containing member, preventing collisions between anonymous records.

The completed corpus contains 1,664 fields with package writers/suppliers and shared readers, including 938 singleton fields. The architecture assertion has zero unresolved ownership findings. Existing hook, entity, vehicle, package and view declarations are reused by symbol. Additional fields have explicit declarations in the simulation or view catalogue, or an individually named neutral-data justification. The 472 neutral-data entries describe existing geometry, numeric tuning, serialized/common state and measurements; they grant no automatic exemption to future fields or entire types, and stale names fail.

`levelSeams.runtimeFields` imports its 179 field declarations from `src/sim/level/runtimeFieldSeams.ts` to keep the catalogue within the source-size limit. The view catalogue has 122 canonical field declarations alongside its existing named seams. Declared owners must equal discovered owners; missing singleton declarations, false owner lists and stale declarations fail. Nested state-record declarations check each child's owners independently. Boolean values are also tracked separately, so a singleton value still requires review when other packages supply another value; a shared class's literal initializer supplies an explicit default that is excluded from effective ownership. No majority-value heuristic is used.

## Contracts and runtime changes

- All 37 direct `LevelController` members, its nested vehicle policy and supplied campaign members have checked owner sets. Campaign discovery follows method syntax, aliases, factory returns and spreads. The blanket controller ownership entry is removed; the controller's individual `id` member correctly has ten verified suppliers.
- `flag()` became the declared `worldFlag()` seam. Each of the eight flags has its independently discovered L10 owner. Shared callers retain the same flag concept and answers.
- Vehicle policy discovery follows helper/factory returns and attributes members to the package whose controller calls the helper. The fixture puts the factory in shared code and rejects a padded owner list.
- Sentinel tracing follows arithmetic aliases (`+`, `-`, `*`, `/`) and `Math.round/min/max`. The L7 zero-delay early return in `followers/goal.ts` is removed; the common reaction calculation handles zero. Existing arithmetic-identity exceptions bind file, leaf, expression and occurrence count.
- Scanner terminology now describes preparation events and claims. `Combat.prepareIntent` uses `ClaimPoint` to obtain the input frame; L9 claims it through `combat.overrideIntent`. This is a declared L9 seam, with the shared combat step retained.

Regression fixtures cover undeclared package members, shared factories, `cars.get()` writes, false owners, repeated boolean defaults, returned records, structural snapshots, augmented callable registries, contextual records, `Object.assign`, destructured readers, distinct anonymous members and nested owner mismatches. Checks were added within existing test cases.

## Verification

- `npm run typecheck`: both TypeScript projects pass.
- `npm run -s lint`: 0 errors, 118 warnings; lint ratchet passes at the unchanged baseline (117 function-length warnings, one file-length warning).
- Focused architecture, policy-scanner and field-writer suites: 34/34 pass locally and remotely.
- Sequential strict-full fingerprint halves: L1–L5 30/30 and L6–L10 30/30 identical (60/60). Logs: `/private/tmp/r10-guard-final-fp-first.log` and `/private/tmp/r10-guard-final-fp-second.log`. Subsequent changes affect guards, catalogue metadata and a comment only.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2`: 335/335 tests, 66/66 files passed; exit 0 on runner `91.98.42.75` (624 seconds). Final guard fixtures were also rerun remotely after the fixture/refactoring changes: 34/34 passed, exit 0 on `94.130.181.173`. Full log: `/private/tmp/r10-guard-verified-remote.log`; focused log: `/private/tmp/r10-guard-final-focused-remote.log`.

The earlier remote attempt passed 334/335 and failed only because the sparse worktree omitted the tracked flamingo skin asset. The blob was restored from Git for the final run; no asset or timeout change is committed. Fingerprint-baseline diff and commit history are empty.

## Parallel lane boundary

R10-gates is not yet on main. Its service-gate, wire and vehicle runtime conversions remain outside this lane. The current guard explicitly exposes `LevelPackage.barricadeArchetypes` and its L6 trait, L4 wire policy and the L9 Car control fields with their actual owners. These entries are marked pending that conversion, rather than concealed as neutral data. The factory fixture covers the forthcoming `crossingVehiclePolicy()` integration; its concrete merged owner assertion will run when that lane lands.
