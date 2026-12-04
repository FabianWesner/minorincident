# R11 minors lane (R11-m1, m3, m5 except L6, m6, m9)

Base: `6b81d8da` (round-11 review). `origin/main` was fetched before the final gate and was already at the same
commit (`git merge --ff-only origin/main`: "Already up to date"). No fingerprint fixture was re-recorded, and no
timeout was raised.

Scope kept to this lane: L6, `src/render/InteractionView.ts`, `src/data/barricades.ts`, `src/sim/ai/MegaPursuit*.ts`
and `tests/helpers/sharedRuntimeOwners.ts` were not touched. The `LevelSimHooks.mega` catalogue entries stay where the
Mega lane owns them.

## R11-m1 — catalogue structure: one record, one section

- `src/sim/level/seams.ts` header now states the rule: hooks/events/commands name shared entry points, `runtimeFields`
  (imported from `runtimeFieldSeams.ts`) names non-contract records, and `controllerContracts` holds every
  `LevelController`/`LevelCampaign` member and sub-member, so a contract record is never split between files.
  `runtimeFieldSeams.ts` repeats the non-contract rule.
- `LevelCampaign.autosave.checkpointSet` moved from `runtimeFieldSeams.ts` into `LevelCampaign.memberOwners`, beside
  `autosave.checkpointRestored` and `autosave.signal`. The whole `autosave` record is now declared in one section.
- The hand-written `members: [...]` arrays for `LevelCampaign` and `LevelController` are deleted. The architecture test
  derives the expected member set from the TypeScript contract itself: direct properties, callable surfaces, and a
  nested boolean decision beside callables (`autosave.checkpointSet`). No second list can drift from `memberOwners`.
- The empty `fields: {}` section is deleted; the architecture test's single-writer allowlist is now only the reviewed
  `sharedLevelData` inventory.
- `src/levels/README.md` names all three catalogues in the seam row and in the "Shared behavior and level data"
  paragraph: `src/sim/level/seams.ts`, `src/sim/level/runtimeFieldSeams.ts`, `src/render/levelViewSeams.ts`. It also
  states that contract members/sub-members stay in `controllerContracts`.

## R11-m3 — real reasons, generated prose rejected

- All 26 generated `LevelCampaign` reasons ("supplies its authored X campaign data or decision") were replaced with
  what the member actually does, including the single-owner decision members named by the review:
  `keepsUnarmed`, `handedOver`, `reservedIds`, `lostWeapons`, `bottomlessRanged`, `normalizeSave`, `applyCarried`,
  `rackResetGrant`, `onLoaded` (and `rackSize`, `startRack`, `preset`, `validSave`, `resume`, ...).
- The 17 generated `LevelController` lifecycle reasons ("implement X as the level-owned mission lifecycle behavior")
  share one class-level sentence: the listed controllers implement this mission lifecycle callback for their own
  mission, and shared `Mission` invokes it by contract.
- The 10 `sharedRuntimeData` entries that used "value used for common timing, geometry or measurement arithmetic" now
  say what the value feeds (follower speed/flow field, HUD cue position/deadline, ending ticks, L1 door-route point
  and tangent).
- `tests/shared/architecture.test.ts` now has `templateReasons`, and fails when a contract member reason or a
  `sharedRuntimeData` justification matches any of the three generated templates. No catalogue entry matches it today.

## R11-m5 — packages stop testing their own level id

Same treatment as r10-minors for L3/L4: the redundant self checks are deleted, not rerouted. `world.scenario` checks
stay (a sandbox may run a package's mission on another scenario). No new field or one-level branch was introduced.

- L2 `views/index.ts`: the fire-truck crew/state and boarding transition read the mission state directly; the market
  overlay no longer gates on `world.level?.id !== 'L2'`.
- L5 `views/index.ts`: the shutter marker runs for the L5 package. `presentation.ts` uses `mission.state.l5` presence
  instead of `mission.def.id !== 'L5'`. `views/audio.ts` reads `state.l5?.found` directly (a missing L5 state is the
  same false result).
- L6 is untouched (gate-view lane owns it).
- L7 `views/index.ts`: departure lighting writes terrain height whenever districts exist. `LevelSevenDeparture.finish`
  signals when a mission is loaded; Scene Lab runs without a mission and keeps the direct completion event, as before.
- L8 `views/index.ts`, `presentation.ts`, `views/vehicleWidget.ts`, `views/sanctuaryResting.ts`: `world.level?.id` and
  `mission.def.id` tests are replaced by the package's own typed accessor (`l8Of`) or simply removed. `views/audio.ts`
  uses the mission state's presence. `hooks.ts` reads `l8Of(...).mission.state`; the L8 hooks only run for L8.
- L9 `views/index.ts`, `presentation.ts`: `l9Of(...)`/`l9Of(...).state.phase` already proves the mission identity.
- `eslint.config.js`: new `level/no-self-id` rule. It reads the file's own `LN` directory and rejects a comparison of
  `world.level?.id`/`mission.def.id` with the package's own literal; `world.scenario` comparisons are not matched.
  It is configured as an error for `src/levels/**` except `src/levels/L6/**`, which still carries its tests for the
  gate-view lane. A temporary `src/levels/L2` probe (`world.level?.id === 'L2'`) failed with the rule and the
  `world.scenario === 'L2'` probe passed; the probe file was removed.

## R11-m6 — vehicle port residue

- `speedCap` / `speedShare` are one name end to end: `LevelVehiclePolicy.speedScale`, `VehicleBody.speedScale`,
  `Vehicles.speedScale`, `CrossingDurability.speedScale`, `crossingVehicleTuning.speedScale`, the seam key and the
  L9 lambda. The comment says "top-speed multiplier; undefined = the ordinary unit scale". The catalogue reason now
  says the crossing returns the chase bus's 3x multiplier and the APC's damage-scaled multiplier, not that it "caps".
- Exit depth has one default: `VehiclePassengers` owns `?? 4`. L9's `passengerExitSearchDepth` returns `8` only for
  the mission APC during evacuation and `undefined` otherwise, so the old duplicate `: 4` is gone.
- Updated the L9 zerotrace reader and the architecture fixture strings with the rename; no fixture/baseline data was
  re-recorded.

## R11-m9 — LevelRules justifications and sentinel wording

- Cross-checked the named leaves with the scanner itself: a temporary `ruleSentinels` run over the 675 non-level
  source files found 15 (all already test-local exemptions) and **no finding** for `infected.courierRingMaxM`,
  `director.characterCaps`, `infected.outrunGapM`, `respawn.threatDelayS`, `allies.civilianGuardM`,
  `allies.regroupBeyondMaxM`, `infected.pressInterruptM`, `infected.retirementDistanceM` or
  `perception.courierPriorityM`. The built-in `assertSentinelRules` guard also passes in the 19/19 architecture run.
- The `LevelRules` docs no longer describe arithmetic values as switches: "0 disables the ring", "null = unbounded",
  "Infinity retains/allows/keeps" are replaced with the physical meaning and the shared arithmetic/default that
  consumes it. The same wording was fixed in the `sharedRuntimeData` justifications, and the weak "numeric coefficient
  for the common calculation" entries now name the shared consumer (formation lead, guard radius, cover bounds,
  surface cap, fog radius, finish reach, frame scale). `src/levels/README.md` likewise states the spawn caps, leader
  run threshold and shelter timer as data instead of "Infinity removes/disables/leaves no".
- Real justifications now state why the leaf is neutral: the shared code adds, clamps, compares or interpolates the
  value, and the fallback is a shared default rather than a level branch.

## Validation

Run from this worktree, final tree unless noted:

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` | pass (no output) |
| `npx tsc --noEmit -p tsconfig.sim.json` | pass (no output) |
| `npx eslint src tests tools functions *.config.ts eslint.config.js` | 1885 files, 0 errors, 118 warnings |
| `npx tsx tools/qa/lint-ratchet.ts` | ok: `{"max-lines":1,"max-lines-per-function":117}` |
| `npx vitest run tests/shared/architecture.test.ts` (local) | 19/19 passed |
| Strict fingerprint `L1..L5` (`--strict-full --compare`) | 30/30 cases identical |
| Strict fingerprint `L6..L10` (sequential, same command) | 30/30 cases identical |
| Remote `npx vitest run tests/engine` | 47 files, 230/230 tests passed (412 s) |
| Remote `npx vitest run tests/shared` | 19 files, 105/105 tests passed (45 s) |

The remote worktree is a sparse checkout. `assets/inf.flamingo/model.skin.glb` is tracked but skip-worktree/excluded
locally, so the first shared run failed that render contract with ENOENT. The file was restored from `HEAD` in the
working tree (same tracked blob, no commit) and the full shared rerun passed 105/105. No timeout or asset was changed.

Fingerprint halves were run sequentially, not through the parallel `sim:fingerprint` gate, and the baseline file was
not modified (`git diff -- tests/fixtures/sim-fingerprint/base.json` is empty).
