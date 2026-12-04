# R9 vehicles lane report

## Changes

- Extended the architecture guard to discover callable members from `LevelController` and `LevelCampaign` through the TypeScript checker. The controller lifecycle/campaign callback inventory and the full `LevelController.vehicles` surface are checked against the seam catalog. All 25 vehicle-port callables have owner assertions across every level package; a real TypeScript negative fixture proves discovery of a new nested policy without registering its interface name. The recursive walker includes optional, inherited and union-valued callable surfaces.
- Folded durability operations into `LevelVehiclePolicy`, the single `LevelController.vehicles` port. Removed the separate `VehicleDurability` interface and `Vehicles.durability` runtime channel. The standalone Scene Lab fixture uses a `LevelVehiclePolicy`-shaped tool port when no mission controller exists.
- Centralized speed-cap composition in `Vehicles`: level speed cap or owner speed share. The L9 owner no longer writes speed caps from install/damage callbacks; shared damage handling reapplies the same composition immediately after an L9 damage-stage update.
- Replaced the L9 `staged` and `exitOffsets` hooks with transient per-car numeric controls, reconstructed from L9 state. Evacuation start/completion updates exit search depth at the original tick. These controls are not serialized.
- Split shared `armouredContacts` data from L9 `crossingVehicleTuning` floor/stage/obstacle data. Moved infected vehicle-boarder eligibility onto archetype data.
- Extracted generic obstacle side-push and post-physics hull/prop separation from L9 into shared `heavyHull.ts` operations. L9 selects its floor car and calls those operations.
- Extracted generic obstacle side-push and post-physics hull/prop separation from L9 into shared `heavyHull.ts` operations. L9 selects its floor car and calls those operations.
- Renamed `ConvoySound` to `EngineSound`, `departingZoo` to `transportLocked`, and removed the bridge-run comment and APC boarder ID list.

## Verification

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors, 118 warnings; `node --import tsx/esm tools/qa/lint-ratchet.ts` — pass.
- `npx vitest run tests/shared/architecture.test.ts` — 17/17 pass.
- `npx vitest run tests/engine/vehicles.test.ts --maxWorkers=2` — 22/22 pass.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — remote runner 91.98.42.75, 66 files, 329/329 tests pass (605.87 s). Earlier local gate also passed after restoring the exact tracked skip-worktree flamingo asset.
- Recursive controller guard and negative TypeScript fixture — 18/18 pass locally, including callable union variants.
- Strict fingerprints against the unchanged `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 and L6–L10 30/30; **60/60 identical, no re-record**.
- `git fetch origin` followed by `git merge origin/main` — already up to date.

## Commit status

Implementation and report are committed together as `fix(vehicles): unify and guard level vehicle ownership`. No files under `specs/` or the read-only technology reference were changed.
