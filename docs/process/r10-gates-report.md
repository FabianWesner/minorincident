# R10 gates runtime report

The final gate and disposition are recorded at the end of this report; earlier pending items describe intermediate states.

## Scope and design decisions

- **R10-1 / R10-m2 — barricades:** removed `LevelPackage.barricadeArchetypes` and its level-presence query. Shared behavior reads registered `BarricadeTraits`: the ordinary barricade definition supplies neutral brace, lunge, cooldown, vault, and render values; L6 registers its service-gate values and L4 registers its wire-group values. L4 retains the existing serialized `device.barricade` archetype and `l4-wall` group identity; changing the archetype changed fingerprints. The hunter query filters by target archetype traits before touching its mutable decision cache, then retains the per-obstacle trait check.
- **R10-1 — L9 vehicle fields:** chose declared `LevelVehiclePolicy` seams for staged tilt cap, engine cue cadence, and passenger exit search depth. The tilt and cue behavior applies only to the L9 crash APC, and exit depth changes with L9 evacuation state; supplying neutral values on every shared vehicle would change ordinary vehicles or require a sentinel. These callbacks are catalogued as L9 `vehiclePort` seams. Removed the transient optional fields from `Car`.
- **R10-m3:** merged the vehicle port's speed members into `speedCap(car)`. `crossingVehiclePolicy()` owns the single durability forwarding table used by both `L9Controller` and the Scene Lab tool policy.
- **R10-m7 / m8:** deleted the unused `Damage.cure`; moved Alpha close awareness and follower idle-turn constants from `LevelRules` to `campaignTuning`.

## Checks completed so far

- `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: pass.
- `npm run -s lint`: 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts`: pass, 1883 files, baseline 118 warnings.
- `npx vitest run tests/engine/vehicles.test.ts`: 22/22 pass.
- Focused L6 gate prompt test in `tests/engine/missions.test.ts`: 1/1 pass.
- Strict-full fingerprint halves: L1–L5 30/30 and L6–L10 30/30 identical before the final L6 group alias registration. After the last runtime edits, focused L4, L6, and L9 checks each passed 6/6 identical.

## Remaining gate work

- Re-run the final fingerprint halves after merging the parallel R10 guard lane and `origin/main`.
- The current architecture gate reports a vehicle owner mismatch because its existing scanner does not discover callbacks supplied by the new `crossingVehiclePolicy()` factory. The parallel guard lane is extending owner discovery; this lane must retain the shared forwarding factory.
- The requested L6 gate capture could not start: Scene Lab's private Vite server could not bind port 3341 in this sandbox. Port 3300 had no running server, so no server was started there.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` exited 69: no healthy Hetzner runner is provisioned, and the wrapper disallows this suite in its local fallback. No runner was provisioned.
- `git merge origin/main` failed because this sandbox mounts `.git` read-only (`ORIG_HEAD.lock: Operation not permitted`); the requested commit is blocked by the same restriction.

## Continuation

`origin/main` was merged as a fast-forward to b86b4853 after filesystem access was restored. The remote engine/shared suite completed: 64/66 files and 330/332 tests passed. The two failures were the vehicle-policy owner scanner missing the factory spread and a missing `assets/inf.flamingo/model.skin.glb` in the remote checkout. L4 outside-wire, L6 mission and all 22 vehicle tests passed. Scene Lab now starts, but the L6 capture fails loading a district GLB (server returned HTML); no capture was produced. Fixed the gate placement calculation to multiply its existing entity height by the archetype's Y scale, preserving the original gate height and ordinary barricade ground placement. TypeScript passes after that correction. The final gate and commit remain outstanding.

## Merged gate (main 8f718125)

Merged main as 1682bf8a; the requested `braceGate`, `closeGate`, and `prewarmGates` names are present and the former names have no remaining source references. Both TypeScript projects passed, lint had 0 errors (118 warnings), the ratchet passed, and the architecture test passed 19/19. The remote engine/shared suite passed 66 files and 335 tests on runner 94.130.181.173. The initial merged run missed the tracked skip-worktree flamingo asset after the merge (334/335); restoring it from HEAD and rerunning produced the green result. Sequential strict-full fingerprints passed 30/30 in each half, without changing the baseline.

A headless WebGL2 Scene Lab capture of a closed L6 service gate on a synthetic flat scene passed with no console errors: `/private/tmp/r10-l6-gate-flat/shot-0020.png`. The district-backed capture failed because a district GLB request returned HTML; the synthetic capture shows the gate and courier but does not validate placement in the actual tunnel.

Remaining design audit: the current group registration uses `l4-wall` as a lookup key and several trait fields (`hunterTarget`, `vault`, `render.skip`, and zero recovery) select behaviors for one archetype. The brief requires every barricade definition to carry meaningful neutral data consumed arithmetically, or a declared level seam. The present design has not yet established that invariant; green fingerprints and tests do not prove it. Rework this before treating the lane as complete.

## Follow-up audit

Removed the redundant L6 group registration: real L6 gate entities already carry `l6.service-gate`, so their trait lookup does not need a group override. L4's climber list now reuses `l4InfectedArchetypes` rather than duplicating it. Both TypeScript projects and the 19 architecture checks pass after these edits. The earlier synthetic capture used the removed group alias and therefore does not prove the actual archetype render path; a replacement capture is still required. The L4 group lookup and one-archetype behavior switches remain to be redesigned under the brief's seam/data rule, and the final full gate must be rerun after that work.

## Production L6 gate capture

The existing `tests/scenes/catalog/qa-l6-po-gate.json` fixture ran headlessly on WebGL2 after the redundant L6 group registration was removed. It loads the production L6 mission and `l6.service-gate` archetype. The scene passed its console and frame checks; `/private/tmp/r10-l6-production/shot-0029.png` was inspected and shows the lit gate in the tunnel with its interaction prompt. The scene also reported 129 static pairs, 2 actor hits and 1 piercing in its clipping metrics; those counts are not gated by this fixture and were not compared with main.

## Explicit L4 barricade archetype

L4 now assigns `l4.wire-wall` to spawned perimeter barricades and migrates older `device.barricade` wall records in its restore hook. The shared trait lookup no longer reads group IDs. A strict L4 comparison diverged only in the four high/low complete and retry cases, first at tick 2040; both empty cases were identical, with unchanged sample counts and outcomes. A diagnostic translated only an `archetype` property equal to `l4.wire-wall` back to `device.barricade` in the captured state before hashing. It passed 6/6 L4 cases including core and full hashes (`/private/tmp/r10-l4-projection.log`); entity snapshots are cloned by `SimWorld.query`. No baseline was changed. Full cross-level projection, regression gate, and the remaining one-archetype behavior audit are still required.

L4 legacy migration is now covered in the existing actor-state test: a saved ordinary barricade in the wall group upgrades once, repeated restore is idempotent, and an ordinary line barricade remains unchanged. The focused file passes 2/2; TypeScript passes.

The shared `braceGate` operation now accepts any intact barricade; it no longer uses hunter-target eligibility to decide whether props may brace it. L6 calls it only for its own gate records. Both TypeScript projects and the architecture/legacy restore files passed (21 tests); strict L6 fingerprints passed 6/6. Hunter target selection, recovery and rendering still require the remaining design audit.

Hunter obstacle eligibility is now the declared `hooks.infected.pursuitObstacle` seam, owned and implemented by L6. The shared brain invokes the decision for each candidate and retains the common movement and attack step; the level supplies the service-gate identification. The unrelated `hunterTarget` trait was removed. Both TypeScript projects and the 19 architecture checks pass; strict L6 fingerprints remain 6/6 identical. The recovery and render traits still need the remaining data/seam audit and the final full gate.

## Cross-level projection evidence

At 08c46149, both strict-full halves passed against the unchanged baseline after a diagnostic translated only an `archetype` property equal to `l4.wire-wall` back to `device.barricade` in a `structuredClone` of each sampled state. L1–L5: 30/30; L6–L10: 30/30. The copied-state projection preserves other properties, array order and values and never mutates the live world. Logs are `/private/tmp/r10-projection-all-a.log` and `/private/tmp/r10-projection-all-b.log`; the temporary diagnostic was removed. The ordinary L4 comparison identified four changed complete/retry cases, starting at tick 2040; sample counts and outcomes remained the same. This proves the sampled core/full differences are explained by that serialized archetype rename. Re-recording and the final unprojected gate remain outstanding until the remaining design work is settled.

Missed-lunge recovery no longer uses a zero-duration trait as a one-archetype switch. All three barricade definitions now supply a 30-tick recovery value consumed by the shared attack calculation. The subway's exception is declared and implemented as `hooks.infected.lungeRecovery`, which decides whether the shared recovery step applies to its gate strike. Both TypeScript projects and the 19 architecture checks pass, lint has zero errors, and strict L6 fingerprints remain 6/6 identical. The render and vault choices still need their final audit and the full gate remains outstanding.

## Unprojected re-record evidence at 51c5229c

Only four L4 cases differ, starting at tick 2040; the cloned-state projection above matches all 60 cases. All sample counts and 40 complete/retry outcomes are unchanged. The ordinary and projected logs are in `/private/tmp/r10-record-{a,b}.log` and `/private/tmp/r10-projection-all-{a,b}.log`.

| Level | Tier | Input | First delta | Samples old → new | Outcome old → new |
|---|---|---|---|---|---|
| L1 | high | empty | identical | 16 → 16 | — → — |
| L1 | high | complete | identical | 57 → 57 | complete → complete |
| L1 | high | retry | identical | 65 → 65 | complete → complete |
| L1 | low | empty | identical | 16 → 16 | — → — |
| L1 | low | complete | identical | 57 → 57 | complete → complete |
| L1 | low | retry | identical | 65 → 65 | complete → complete |
| L2 | high | empty | identical | 16 → 16 | — → — |
| L2 | high | complete | identical | 85 → 85 | complete → complete |
| L2 | high | retry | identical | 92 → 92 | complete → complete |
| L2 | low | empty | identical | 16 → 16 | — → — |
| L2 | low | complete | identical | 85 → 85 | complete → complete |
| L2 | low | retry | identical | 92 → 92 | complete → complete |
| L3 | high | empty | identical | 16 → 16 | — → — |
| L3 | high | complete | identical | 109 → 109 | complete → complete |
| L3 | high | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L3 | low | empty | identical | 16 → 16 | — → — |
| L3 | low | complete | identical | 109 → 109 | complete → complete |
| L3 | low | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L4 | high | empty | identical | 16 → 16 | — → — |
| L4 | high | complete | 2040 | 120 → 120 | tick-budget → tick-budget |
| L4 | high | retry | 2040 | 120 → 120 | tick-budget → tick-budget |
| L4 | low | empty | identical | 16 → 16 | — → — |
| L4 | low | complete | 2040 | 120 → 120 | tick-budget → tick-budget |
| L4 | low | retry | 2040 | 120 → 120 | tick-budget → tick-budget |
| L5 | high | empty | identical | 16 → 16 | — → — |
| L5 | high | complete | identical | 106 → 106 | complete → complete |
| L5 | high | retry | identical | 113 → 113 | complete → complete |
| L5 | low | empty | identical | 16 → 16 | — → — |
| L5 | low | complete | identical | 106 → 106 | complete → complete |
| L5 | low | retry | identical | 113 → 113 | complete → complete |
| L6 | high | empty | identical | 16 → 16 | — → — |
| L6 | high | complete | identical | 98 → 98 | complete → complete |
| L6 | high | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L6 | low | empty | identical | 16 → 16 | — → — |
| L6 | low | complete | identical | 98 → 98 | complete → complete |
| L6 | low | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L7 | high | empty | identical | 16 → 16 | — → — |
| L7 | high | complete | identical | 89 → 89 | complete → complete |
| L7 | high | retry | identical | 81 → 81 | complete → complete |
| L7 | low | empty | identical | 16 → 16 | — → — |
| L7 | low | complete | identical | 89 → 89 | complete → complete |
| L7 | low | retry | identical | 81 → 81 | complete → complete |
| L8 | high | empty | identical | 16 → 16 | — → — |
| L8 | high | complete | identical | 120 → 120 | tick-budget → tick-budget |
| L8 | high | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L8 | low | empty | identical | 16 → 16 | — → — |
| L8 | low | complete | identical | 120 → 120 | tick-budget → tick-budget |
| L8 | low | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L9 | high | empty | identical | 16 → 16 | — → — |
| L9 | high | complete | identical | 88 → 88 | complete → complete |
| L9 | high | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L9 | low | empty | identical | 16 → 16 | — → — |
| L9 | low | complete | identical | 88 → 88 | complete → complete |
| L9 | low | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L10 | high | empty | identical | 16 → 16 | — → — |
| L10 | high | complete | identical | 120 → 120 | tick-budget → tick-budget |
| L10 | high | retry | identical | 120 → 120 | tick-budget → tick-budget |
| L10 | low | empty | identical | 16 → 16 | — → — |
| L10 | low | complete | identical | 120 → 120 | tick-budget → tick-budget |
| L10 | low | retry | identical | 120 → 120 | tick-budget → tick-budget |

The brace height factor is numeric coverage data for every definition. Minimum attack cooldown is consumed through `max` as a duration, and all definitions supply a positive missed-lunge duration; the L6 exception is a declared seam. The vault record describes physical height and eligible climbers; ordinary and gate barriers have no wire climb rule, while sandbag and leaper rules remain shared. The render record describes asset, vertical placement, hinged node and whether the archetype is drawn by its separately installed perimeter view. The wire render skip avoids drawing the same physical wall twice. L6 target selection and lunge exception are declared level seams; L9 driving controls are declared vehicle-port seams.

## Final gate and disposition

At 2a4b30fc, with `origin/main` (8f718125) already an ancestor, both TypeScript projects passed, lint reported 0 errors and 118 warnings, and the lint ratchet passed (1884 files). The architecture gate passed 19/19. The remote engine/shared suite passed 66 files and 335/335 tests on runner 94.130.181.173 (`/private/tmp/r10-final2-remote.log`). Strict-full unprojected fingerprints passed 30/30 for L1–L5 followed sequentially by 30/30 for L6–L10 against the separately committed re-record (`/private/tmp/r10-final2-a.log`, `/private/tmp/r10-final2-b.log`). The baseline change is limited to the four L4 complete/retry cases identified in the per-case table; the 60/60 lossless cloned-state projection proves their sampled differences are the serialized wall archetype rename.

The L6 gate was captured with the production mission fixture and inspected as documented above. The registered barricade definitions provide coverage, recovery, cooldown, physical traversal and presentation data; the L6 pursuit and recovery decisions and L9 vehicle controls are declared seams with owners checked by the architecture gate. L4 migrates old wall records to the new archetype; its restore test covers idempotence and non-wall barricades. The duplicate durability forwarding table, dead cure method, and unoverridden level rules have been removed. No remaining lane items.
