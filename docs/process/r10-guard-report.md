# R10 guard report

## Changes

- `LevelPackage` members are discovered against the complete TypeScript interface and the values supplied by each level package. The singleton inventory now declares exact owners for `aftermathLayout` (L5), `actorTicks` (L8), and `barricadeArchetypes` (L6). `prepareActorRestore` is supplied by L4, L8, and L10; its existing seam owner list now reflects all three.
- `LevelController` callbacks have per-member owner declarations, checked against concrete classes implementing the interface. `LevelCampaign` direct members and nested callable surfaces have owner declarations checked against package literals. The blanket `[1..10]` controller declarations are gone. `worldFlag()` is an explicit seam, with separate owner declarations for all eight `LevelFlag` values (L10 each).
- Vehicle policy member ownership is resolved from the object supplied by a controller, following local aliases and helper/factory return values. This covers `crossingVehiclePolicy()` and collection writes such as `cars.get(id).field = ...`; negative fixtures cover both factory ownership and `Map.get()` field writes. The discovered L9 `Car` fields are recorded in `levelSeams.fields` pending the R10-1b runtime conversion.
- The sentinel scanner follows `+`, `-`, `*`, `/`, simple aliases, and `Math.round/min/max`. A temporary TypeScript fixture covers `leaf - 0`, `Math.round(10 * leaf)`, and nested `Math.min/max` with arithmetic aliases. The zero-delay follower early return was removed; the L7 difference is limited to recording `stirAt`.
- Preparation-event scanner terminology now describes preparation events and claims. `intent.preparing` uses `ClaimPoint` to carry the claimed input frame to the shared combat step; L9 claims through the public combat API.

## Verification

- `npx vitest run tests/shared/architecture.test.ts tests/shared/level-policy-scanner.test.ts`: 33/33 passed.
- `npm run typecheck`: both TypeScript projects passed.
- `npm run -s lint`: 0 errors (118 existing warnings). `node --import tsx/esm tools/qa/lint-ratchet.ts`: passed.
- Fingerprints after the final `worldFlag()` rename: L1–L5 30/30 and L6–L10 30/30 identical to `tests/fixtures/sim-fingerprint/base.json` (60/60 total).
- The remote runner reported no healthy Hetzner runner (exit 69). Local `npx vitest run tests/engine tests/shared --maxWorkers=4` passed 66/66 files and 333/333 tests after restoring the tracked, skip-worktree `assets/inf.flamingo/model.skin.glb` for the run and removing it afterward.

## Pending

- R10-1b service-gate archetype data and L9 vehicle-control conversion remain with lane `r10-gates`; current main does not contain that lane yet. The guard exposes `barricadeArchetypes` and the L9 `Car` writes with their true owners so the conversion cannot disappear from review.
- Commit `2d097678` contains the implementation and this report.
- `origin/main` advanced by one documentation-only lesson commit during this lane. Its text was incorporated locally and included in the tested commit, but `git merge origin/main` could not update Git’s external worktree metadata (`.git/worktrees/r10-guard/ORIG_HEAD`) in this sandbox. The branch ancestry therefore still needs that merge when the worktree metadata is writable.
- The remote engine/shared gate remains outstanding: both attempts found no healthy Hetzner runner. The equivalent local engine/shared suite passed 333/333.

## Continuation audit

- Merged `origin/main` successfully in `ca167aff` after filesystem restrictions were lifted.
- Replaced the hard-coded L10 flag-owner assertion with discovery of explicit flag answers in classes implementing `LevelController`; focused architecture/scanner tests remain 33/33 and both TypeScript projects pass.
- The completion audit found that the current runtime write inventory explicitly adds `Car`, rather than discovering every shared record type. `sharedRuntimeOwners.ts` now provides a general declaration-symbol census: 263 shared fields have level writers and shared readers, including the three APC controls. This census still requires classification and enforcement; the surface-independent guard requirement is therefore not complete.
- Remote engine/shared run on 94.130.181.173 completed: 329/333 passed, 62/66 files passed. Failures: L4 outside-wire timeout at 300000 ms, navigation timeout at 30000 ms, save-progression timeout at 30000 ms, and missing sparse flamingo asset. Architecture 19/19 and scanner 14/14 passed remotely. Timed-out files still require isolated reruns without timeout increases. The tracked flamingo blob has been restored locally for the next remote sync.

### Broader census and isolated gate reruns

- Shared-record discovery now includes contextual object construction, `Object.assign`, destructured shared reads, anonymous nested records, indexed values and array elements. Field identifiers use their declaration source rather than whichever receiver reaches them first. The census discovers 1051 fields with shared readers and level suppliers/writers; 540 currently have one owner. These are findings to classify, not generated seam exemptions. Enforcement against the catalogue remains outstanding.
- The existing field-writer fixture now proves contextual creation, assignment, destructured reads, multiple owners and an anonymous nested field are discovered. Local architecture/scanner/field fixtures: 34/34 passed; both TypeScript projects passed.
- Each timed-out remote file passed alone at the existing timeouts: navigation 4/4, save-progression 12/12, L4 contact 11/11 (outside-wire 214715 ms). Remote render-contracts is being retried with the tracked sparse asset present.
- Remote render-contracts passed 45/45 with the tracked sparse asset present. Every file that failed in the full remote run has now passed its isolated rerun, with unchanged timeouts. This is aggregate rerun evidence, not a new all-green full-suite invocation.

### Ownership enforcement in progress

- The general shared-record census is now enforced from the architecture test. It rejects missing singleton declarations, false owner lists on declared members, and stale declarations.
- Existing entity declarations are reused by canonical checker symbol. Existing Car-field, package-member and campaign declarations are also checked against the new census. This avoids copying known seams into a second catalogue.
- Negative fixtures prove a missing singleton fails, a false `[1..10]` list fails, and the exact owner succeeds. Both TypeScript projects and lint on changed files pass.
- Current architecture result is intentionally incomplete: 447 shared fields remain undeclared or have owner differences under the broader census. The architecture suite has 18/19 passing; field-writer fixtures pass. The diagnostic is `/private/tmp/r10-guard-ownership-enforcement.log`. These findings require classification and exact declarations or neutral-data justification; no blanket exemptions were added. The goal and final green gate remain outstanding.

### Contract-member classification

- Classified ten specific contract fields with exact discovered owners: L5 infected senses; L6 follower regroup/straggler and pending service-gate trait; L8 carried companion; L10 pursuit-hook group, interaction step/trigger/ring, and checkpoint-set autosave. Each entry states the authored use rather than declaring a whole type owned by every level.
- Classified the required `Vec2.x` and `Vec2.z` regroup coordinates as neutral geometry consumed by shared route/distance arithmetic, in `sharedRuntimeData`.
- Typecheck and changed-file lint pass. The architecture ownership diagnostic decreased from 447 to 435 remaining fields; the architecture suite is still 18/19, and field-writer fixtures pass. The general guard is enforced but classification is incomplete, so the goal is not achieved.

### Neutral geometry and motion state

- Reviewed the shared ring-search, expanded-OBB clearance, and vehicle-body consumers. Classified twelve specific coordinate, hull-dimension, throttle, motion-state and overspeed-coefficient fields as neutral data, with per-field arithmetic-use justifications. VehicleBody fields have meaningful defaults on every body; clearance dimensions are required for every supplied hull.
- Fixed field-label collisions for anonymous records nested in distinct class properties: containing property declarations now participate in canonical labels. The fixture proves `Settings.left.flag` and `Settings.right.flag` remain distinct. Neutral-data entries are checked against the discovered declarations so deleted or renamed fields cannot leave stale exemptions.
- Remaining architecture diagnostics: 423 (down from 435). Architecture remains 18/19; field-writer fixtures, both TypeScript projects and changed-file lint pass. No runtime source changed in this step. Classification and the final green gate remain outstanding.

### Main merge and existing numeric-rule data

- Merged `main` containing `8f718125` (R10-minors). Git resolved the gate-command renames to `braceGate`/`closeGate`/`prewarmGates` and incorporated the L10 Scene Lab tools and debug lint changes without conflicts. `git merge-base --is-ancestor 8f718125 HEAD` succeeds; typecheck passes after the merge.
- Added explicit neutral-data entries for the Scene Lab probe measurement schema: observed counts, sampled poses and states, extrema and report samples. These outputs flow from level-owned probes to shared diagnostic reporting.
- Added 36 explicit numeric LevelRules entries covering physical distances, numeric budgets, scales and coefficients. Effective rule values come from shared defaults plus authored overrides. Existing typed boolean/literal/sentinel checks remain active, including the derived-arithmetic regression fixtures; new fields are not automatically exempted by type.
- Current focused result after the merge/classification: architecture 18/19, scanner 14/14 and field-writer fixture passed (33/34 aggregate). Remaining ownership findings: 353. No new runtime source changes in this classification step; the final 60/60 fingerprint comparison must cover the completed merged state.

### Shared state and removal of the Car special case

- Removed the scanner's hard-coded `Car` inventory. Car controls now use canonical declarations in `runtimeFields`, and the `cars.get()` negative fixture exercises the general shared-record census directly. `Car.entity` was a legacy container-write attribution; the general scanner identifies actual entity member writes instead.
- Reused existing shared service data declarations by checker symbol. A declared state record supplies the owner declaration for nested data, while every nested member independently verifies its computed owners. A negative fixture proves an L8 record cannot conceal a nested L9-only flag.
- Reviewed the shared input frame, boarding service, serialized passenger transitions, mission results and steering interfaces. Added 58 explicit neutral-data entries for ordinary input values, shared-managed state, geometry, numeric budgets and event/result payloads. Declared `BoardingConfig.fallback` as L9's fallback-walk seam and `BoardingConfig.idleTicks` as L8's idle-recovery seam; these optional behavior selectors were not classified as neutral data.
- Remaining architecture findings decreased from 353 to 277. Typecheck and changed-file lint pass. Architecture remains 18/19; the scanner and field-writer fixtures pass. Classification is still incomplete, so the goal remains active and the final full gate/fingerprints remain outstanding.

### Layout, fixture switches, and controller data members

- Added eighteen exact-owner seams for one-level placement policies, Scene Lab crop choices, performance-fixture switches and pursuit construction options. Nullable introduction scheduling and optional scene flags are declared behavior selectors rather than neutral data. Existing declared state-record coverage independently checks nested protected-light metadata against its L3 owner.
- Added thirty-seven explicit neutral-data entries for common exported layout polygons, photo/spawn geometry, door coordinates, oriented hull geometry and barricade-slot dimensions/identities/health.
- Extended LevelController completeness from callbacks to every direct member. `id`, `autoContinue`, `stateTicks` and `vehicles` now have exact discovered owner lists; adding a boolean controller property fails the complete typed-member inventory unless explicitly declared. The all-level owner list for `id` is verified against real implementations and applies only to that member.
- Remaining architecture diagnostics: 218 (down from 277). Both TypeScript projects and changed-file lint pass. Focused architecture/scanner/field tests remain 33/34, with the single failure being unresolved runtime ownership classification. The final gate and merged-state 60/60 fingerprints remain outstanding.

### Follower plans, authored orders and spawn choices

- Added 26 exact-owner entries for follower plan modes, authored ingress/fallback/regroup behavior, companion threshold/shoulder goals, trail-heading and natural-slot choices, authored spawn flags/identities, held focus/next-leg orders, convoy downed-population exclusion, scripted damage flags and boarding admission/fallback choices.
- Added 24 explicit neutral-data entries for follower formation distances, phase lead/pace coefficients, route radii/budgets, target identities and hit-stop duration. These feed ordinary shared arithmetic; optional plan selectors remain seams.
- The general owner assertion now reports 168 unresolved fields (down from 218). Both TypeScript projects, changed-file lint and whitespace checks pass. Architecture remains 18/19, field-writer fixtures pass, and the final green gate/fingerprints remain outstanding.

### Structural values supplied through typed records

- Fixed a discovered ownership blind spot: a class instance supplied to a contextual shared record now contributes its concrete data members to the shared contract inventory, including values reached through a string-indexed record. This extends type discovery beyond object-literal initializers.
- `SnapshotSeam.ticks` now correctly resolves L7, L8, L9 and L10; previously only the L10 object-literal supplier was visible. A negative fixture uses a class instance returned through a typed snapshot record and requires its `ticks` owner to be discovered.
- Corrected `TrailFormation.natural` owners from L7 to L7/L8 after discovery of L8's explicitly unloosened trail configuration. The reason records the two supplied configurations.
- Broader discovery leaves 186 unresolved ownership findings (the earlier count of 168 was incomplete). Typecheck, changed-file lint and field-writer fixture pass; focused tests are 33/34, with the remaining architecture failure listing unclassified fields. The goal remains active.

### Campaign continuity, combat state and spatial records

- Added eighteen exact-owner seams for campaign continuity records, standalone benchmark service installation, arena destruction/protection, courier pinning, cinematic/ending/load decisions, the shielded emplacement and strict emergence completion.
- Added sixty-eight explicit neutral-data entries for common brain clocks and identities, combat stats/reaction state, special-attack target geometry, scenario and doorway geometry, refuge timing/positions, device dimensions/hold durations, navigation bounds, weapon capacities, weather intensity and fade durations.
- Ownership diagnostics decreased from 186 to 92. Both TypeScript projects and changed-file lint pass. Architecture remains 18/19; field-writer fixtures pass. No simulation behavior changed in this classification step. Final green validation and the merged-state fingerprint comparison remain outstanding.

### Completed runtime classification and package-shape fixtures

- Completed the remaining explicit classification: nullable event/policy choices are exact-owner seams; geometry, report metadata, transform settings, solver values and common mission/state records are neutral data. No whole-type all-level ownership exemption was added.
- Canonical inferred-record names now use the defining function (`respond.omega`, `resolveDecay.lights`). Excluded third-party node_modules declarations from the repository-owned record census; removed the resulting obsolete Object3D data entries.
- Package member discovery now uses the contextual contract type, covering typed factory returns and `satisfies` as well as annotated package literals. A fixture proves a new L9 package member is discovered and rejected while undeclared, alongside an L8 typed-return supplier.
- Focused architecture/scanner/field fixtures pass 34/34. Both TypeScript projects pass. Full lint has 0 errors and 118 warnings; the lint ratchet passes at its unchanged baseline. `git merge main` is up to date with the requested R10-minors merge. Final remote suite and sequential fingerprint halves are the remaining verification steps.

### Final campaign completeness audit

- Campaign discovery now follows contextual campaign objects, method syntax, shorthand aliases and factory spreads. Corrected discovered codec owners: `saveRecord.valid` L1/L4/L8/L9, `saveRecord.migrate` L4/L8/L9, and newly inventoried `liveSave` L9/L10. Campaign declarations are compared to every supplied path, so additional callback members cannot remain silently unlisted.
- Added factory-spread/method/alias fixtures for campaign callbacks. Every controller declaration must have a real owner, and every `worldFlag` implementation must contribute discoverable flag answers; an unrecognized implementation cannot silently leave the per-flag census unchanged.
- Focused tests pass 34/34; both TypeScript projects pass; the full lint ratchet passes with 0 errors and the unchanged 118 warnings. These audit changes affect guards/catalogue metadata; production simulation behavior is unchanged while the final fingerprints and engine/shared suite run.
