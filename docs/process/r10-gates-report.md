# R10 gates runtime report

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
