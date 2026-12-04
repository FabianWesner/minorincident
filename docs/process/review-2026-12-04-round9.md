# Review round 9 (Opus, read-only, main 9b19e0be, 2026-12-04)

Scope: src (sim and view), the guards themselves (tests/shared/architecture.test.ts, tests/helpers/levelSeamScanner.ts,
levelCapabilities.ts, ruleSentinels.ts, entityFieldWriters.ts, levelPolicyImplementations.ts), eslint.config.js. Lanes
since round 8: r8-archperf, r8-focus, r8-entitystate, r8-catalog, r8-l4flags, r8-guards, r8-retaliate. Not re-reported:
architecture guard wall time, L4 outside-wire test (~250 s), remote runner slowness.

Method: re-check of every R8 site by name and line; read of both catalogues and of `levelCapabilities.ts` entry by entry
with a sample of the implementation behind each class (operations, data fields, HUD members); per-level override count
for every `LevelRules` leaf (`grep -l "<leaf>:" src/levels/LN`); a read of every `LevelRules` consumer that compares a
leaf with 0/Infinity; a **probe of `ruleSentinels()` run in place with `npx tsx -e` (no file written)** on four shared
files; an implementer count over `LevelController`, `LevelCampaign` and `LevelVehiclePolicy` members; a read of the
`VehicleDurability` seam (L9/durability.ts, Vehicles.ts, ApcContacts.ts, PropSystem.ts); a census of the
emit-then-read-back veto idiom in shared sim; a grep for level vocabulary in shared identifiers. No browsers, no suites.

Verdict: **2 MAJOR findings** (R9-1, R9-2) and 11 minor. Round 8: R8-1, R8-2, R8-3 FIXED; R8-4 PARTLY (one L4 field
left, declared and documented as pending). Minors: 4 FIXED, 1 PARTLY, 3 OPEN.

## Status of round-8 findings

| # | Status | Evidence on 9b19e0be |
|---|---|---|
| R8-1 catalogue holds shared branches/noise; guard pads senses | FIXED | seams.ts has no `exceptions`; `hooks` (seams.ts:212-299) holds level-owned implementations only. The six switches: `concealedSightM`/`brakeResponse` explicit in all 10 levels; sprinter roster → `hooks.infected.spawnArchetype` (L3); courier melee → `hooks.damage.base` (L1); L5 contact yield → five `hooks.followers.*` (L5); L10 trail → `hooks.mega.introduction`/`respawnPolicy`. Scanner false positives are test-local and keyed by file+leaf (architecture.test.ts:220-235). Senses padding gone; the guard now fails if any non-L5 hooks.ts re-supplies `standardSenses` (:791-796). Residue → R9-m3 (one exemption is a behaviour key), R9-m9 (doc drift) |
| R8-2 guards bypassed by spelling | FIXED | Receivers resolved by checker symbol through aliases, `this.w`, destructuring and parameters; commands by void return type, no verb list; vetoes by "field read after shared emission"; non-literal event names fail; HUD host and registry first-wins loops covered, each with a negative fixture (r8-guards-report table; tests/shared/level-policy-scanner.test.ts). The nine R8 sites are resolved or classified (`holdSpecial` no longer called from L8; `setFloorPolicy` removed; `farBrainEveryTicks` via the declared setter; `levelTool`/`districtDecor` fold all contributors). Two shapes still pass → **R9-1** (a whole level-policy interface outside the scan), **R9-2** (relational sentinels) |
| R8-3 focus retention three mechanisms | FIXED | One owner `InfectedSystem.retainsFocus` (InfectedSystem.ts:160-175); `sightingFocus`, `human.perceiving`, `focus.released` and the four listeners are gone (grep 0); per-level policy is data (`focusRetention`, pinned for L1-L10 at architecture.test.ts:652-655) plus the declared `hooks.infected.focusDecision` (L6/L7/L8) and `restoreFocus` (L6) |
| R8-4 one-level state on shared components | PARTLY | L8 arena state → src/levels/L8/actorState.ts; L10 burn/armour → src/levels/L10/actorState.ts; L4 `clearingStreet`/`armyApproach`/`breachApproach` → `levelActor.l4Retreat`, L8 gate leg → `levelActor.l8Gate`; shared render no longer names arenas (grep `arenaBoss`/`'elephant'` in render: animal species only); pace/radius only on `AuthoredOrder`. Left: `InfectedState.flankTarget` (sim/ai/types.ts:84) is written and read only by L4 (retreat.ts:77-108, perimeter.ts:136-198, approachOrders.ts:14-16), declared in seams.ts:98 as "pending the separate authored-order migration" → R9-m5 |
| R8-m1 second view allowlist + numeric cap | FIXED | `singleViewAllowlist` is now derived from levelViewSeams.ts `presentation.*` entries (architecture.test.ts:237-242); no `toBeLessThanOrEqual` cap remains |
| R8-m2 generic one-caller capabilities listed as seams | PARTLY | Sim side moved to `sharedLevelCapabilities` (`combat.clearLoadout`, `npcs.holdFacing`, `player.resetPose`). View side unchanged: `MissionUI.announce`, `Lighting.setGloom`, `HealthBars.setAlliedEntities`, `CharacterView.showHeadAccessory`, `ActionView.prewarmActions` are still "seams" (levelViewSeams.ts:51-66) while the equivalent HUD members are "reviewed generic" → R9-m1 |
| R8-m3 `uses` pins source text | FIXED | no `uses` field in seams.ts; exemptions keyed by file+leaf |
| R8-m4 level packages test their own identity | OPEN | L10/CureFront.ts:24, LevelTenEpilogue.ts:206, 217, presentation.ts:98, 136, views/bossWidget.ts:40, 72, views/BossOverlay.ts:21, 24, views/index.ts:73; L1/views/index.ts:23, 29; L1/views/onboardingWidget.ts:10, 19, 21 |
| R8-m5 Scene Lab builds level roles by named tools | OPEN | src/debug/scenelab/LabActors.ts:516-553 (`rescue-data`, `convoy-data`, `collapse-data`), LabControls.ts:33 (`metro-shutter-pose`) |
| R8-m6 dead `4.8 : 3.4` branch | FIXED | gone with R8-4a (grep 0) |
| R8-m7 sandbox weather keyed by scenario | OPEN | sim/weather/WeatherSystem.ts:83 `weatherTimelines[world.scenario ?? '']` |
| R8-m8 `heldByLaterSetPiece` any-package fold | FIXED (accepted) | continuity.ts:32-34 is a fold-all `some`, which the new registry rule explicitly permits (architecture.test.ts:213) |

## Orchestrator watch points

**a) levelCapabilities.ts — genuine inventory, not an allowlist in disguise (with two caveats).** Sampled every class:
- *Operations (48):* each sampled body is unconditional over its arguments (Barricades.braceServiceGate:258,
  Toys.armAlarms:304 — also called from the shared `alarmsArmOn` subscription, PropThrows.positionProjectile:435 — ten shared
  callers, ApcContacts.apcHit:294 — three shared callers, Outbreak.completeInfection:848 — the decision stays in the
  declared `infection.started` listener). `npcs.holdFacing` is half of a veto (Npcs.ts:48-59) but both of its events
  (`ally.preparing`, `ally.aiming`) are declared, so nothing hides.
- *Data (29):* rosters and geometry consumed without a sentinel branch (Allies.ts:178 `fireExclusions`, :189
  `coveredRuns.find`, :226 `residentCoverage`; Outbreak.ts:708 `shelterWaitTicks`, :801 `selfRescueWindows`;
  ChunkResidency.ts:127, 242 `supportPoints`/`heldActors`). Four are written by a single level (L3, L6, L8, L9) and the
  consuming feature therefore runs in one level only; that is the accepted "neutral data consumed unconditionally" shape.
- *HUD (13):* present supplied text/geometry. Caveat 1: the same concept is classified two ways — L1's "✓ completed
  objective" goes through `LevelHudHost.presentCompletedObjective` ("generic", onboardingWidget.ts:20) **and**
  `MissionUI.showCompletedObjective` ("L1 seam", L1/views/index.ts:24, levelViewSeams.ts:67) → R9-m1. Caveat 2:
  Outbreak.ts:117 fills `exitRefuges` by `refuge.id.startsWith('edge')`, an id-name convention → R9-m7.

**b) Two "considering" slots — the same primitive as ~15 others; minor, not a second mechanism.** The emit-then-read-back
claim idiom is hand-rolled in InfectedSystem.ts:112-128 (scalar), :151-158, :191-194, :466-468; Npcs.ts:48-69;
CivilianSteps.ts:15-32; Companion.ts:33, 248-263; Player.ts:18-28 and the Combat `*.preparing` points. All are guarded
by the veto scan and declared. The two new slots differ only by storing one actor id instead of a Set, and InfectedSystem
has two commands writing the same `steppedActors` set (`holdBrain`, `setCombatHold({ holdBrain })`, :82, :152). One
`ClaimPoint<K>` helper (`claim(k)`, `ask(k, emit): boolean`) would make the idiom one line per point → R9-m2.

**c) L9/durability.ts — the policy belongs to L9, but the seam is one of two vehicle-policy channels → part of R9-1.**

**d) levelRules.ts — neutral, except two "0 = off" leaves that dodge the sentinel guard → R9-2.** Every boolean leaf has
≥2 setting levels (`reservesCarriedIds` L7/L8, `ignoresDistantShots` L1/L3/L5, `arrivalsKeepDestination` L3/L4/L6,
`pressHoldsTarget` L3/L4/L6/L8, `playerBarricades` L2/L6, …). Ten numeric leaves are set by one level only with an
Infinity/0/1 default that makes the shared arithmetic a no-op (`shotHearingM` L7, `shotRushM` L5, `regroupBeyondMaxM` L3,
`civilianGuardM` L4, `pressInterruptM` L8, `outrunGapM` L10, `retirementDistanceM` L1, `courierRingMaxM` L4,
`concealedPathCost` L10, `idleTurnRadS` L7); their consumers compare distances arithmetically (e.g. reactions.ts:124-134,
archetypeBrain.ts:129, PopulationBudget.ts:238, humanBrain.ts:346), which is a real parameter, not a switch. The two that
are switches are `survivorPickupM` and `startDelayScale` (R9-2).

## Major findings

### R9-1 Mission vehicle policy is a second, unguarded level-hook surface; L9 owns its APC through two interfaces

`LevelController.vehicles: LevelVehiclePolicy` (sim/level/level.ts:437-438, 452-479) is consulted by shared vehicles code
(Vehicles.ts:97-107, 114-116, 140-143, 176, 195-206, 330, 471, 624, 657-660; VehiclePassengers.ts:103, 206). Its
section header says "Mission-owned policies (the shared decisions are LevelSimHooks)", yet these are shared decisions,
and the hook guard walks only `LevelSimHooks` (architecture.test.ts:773-777). Implementers: L8 (`owns`, `wideDoor`,
`locked`, `blocksDriver`, `parked`; L8/index.ts:39-45) and L9 (`owns`, `speedCap`, `boost`, `held`, `scriptedRam`,
`staged`, `afterDrive`, `exitOffsets`, `exitFinishes`; L9/index.ts:32-50). **13 of 14 members have one implementing
level and none is catalogued.** Concrete shapes the rest of the program has eliminated:
- a one-level flag selecting a shared branch: `staged` → Vehicles.ts:624 `stabilizeTilt(20°)` and :660 engine loop;
- a numeric rule re-encoded as a hook: `exitOffsets?.() ?? 4` (VehiclePassengers.ts:103);
- level vocabulary in the shared consumer: `departingZoo = !!policy?.locked?.(…)` (Vehicles.ts:140).

Beside it sits the declared owner service `systems.vehicles.durability: VehicleDurability` (vehicleDurability.ts, 13
methods, one implementer `CrossingDurability`). So L9's APC policy has two owners, and they overlap: the speed cap is
composed in three places — Vehicles.ts:100-104 (`policy.speedCap ?? durability.speedShare`), L9/durability.ts:24 and
:56 (the same expression, reading the mission controller from inside the durability service), and durability.ts:184
reads `controller.vehicles.scriptedRam` too. An agent changing APC speed or exit rules has to find both interfaces and
three compositions. Part of the durability service is generic hull physics written in L9 (`afterProps` hull-vs-prop
shove, durability.ts:206-240; `clearObstacle` side-push, :111-131), while its tuning stays shared
(`apcDurability`/`apcFloor` in src/data/vehicles.ts, also read by Vehicles.ts:819 and ApcContacts.ts:24-330).

**Fix:** (1) One level vehicle port: fold `LevelVehiclePolicy` and `VehicleDurability` into one declared owner service
(or move `vehicles` under `LevelSimHooks` so the existing hook guard sees it); the guard walks `LevelController` and
`LevelCampaign` members too and requires a catalogue entry for every one-implementer *decision* member (lifecycle
callbacks such as `prepare`/`begin`/`seams` can be listed once as a lifecycle class). (2) Compose the speed share once in
`Vehicles.speedShare`; `CrossingDurability` returns only its floor share and calls back into Vehicles to apply it.
(3) Make `exitOffsets` data (vehicle def or a `rules.vehicles` leaf) and `staged` per-car state (`vehicle.staged`, written
by L9) or a declared hook; rename `departingZoo`. (4) The hull-vs-prop shove and obstacle side-push become shared
heavy-vehicle operations gated by per-car data, leaving L9 with the floor, stage cues and its ledger choice.
Fingerprints must stay 60/60. **Lanes:** R9-1a guard extension + catalogue entries (Terra; crisp: scanner lists the 13
members, then declares or converts them); R9-1b merge the two vehicle ports + single speed composition (Sol medium; L8/L9
fingerprints, one L9 crossing capture for tilt/engine).

### R9-2 Relational sentinels slip the rule-sentinel guard; two live one-level switches use them

ruleSentinels.ts:246-247 counts only `leaf > 0` and `0 < leaf`; `<=`, `>=`, `<` against 0 (and `!==`/`===` against a
non-zero neutral literal such as 1) are not sentinels to the scanner. Probe (run in place, no file written):
`ruleSentinels(['src/sim/combat/Pickups.ts','src/sim/followers/goal.ts', …])` reports only goal.ts:143 (exempted) and
humanBrain.ts:205 (exempted) and **misses**:
- `src/sim/combat/Pickups.ts:39-40` — `const reachM = rules.civilians.survivorPickupM; if (reachM <= 0) return false;`.
  Only L5 sets it (L5/rules.ts:14); its doc says "0 disables scavenging". A one-level feature switch in shared combat.
- `src/sim/followers/goal.ts:123` — `if (world.rules.followers.startDelayScale <= 0) return false;`. Only L7 sets 0
  (L7/rules.ts:13; L5 sets 0.3). The early return also skips the `stirAt` write at :127, so it is a mode, not arithmetic.

These are exactly the R7-2/R8-2 shape, and the r8-guards fixture table claims "finite checks, loose null comparison,
truthiness" but has no relational case. **Fix:** treat every relational/equality operator whose other operand is the
leaf's neutral default literal (0, Infinity, 1, null) as a sentinel, through the same alias tracing; add negative
fixtures for `<= 0`, `>= 0`, `< 1`, `=== 1`. Convert the two sites: survivor scavenging becomes a declared L5 hook or
plain distance arithmetic without the early return (measure: the loop with reach 0 finds no candidate, so behaviour is
equal; fingerprint 60/60); the start delay drops the guard so a zero scale yields a zero delay through `startDelayTicks`,
or L7 supplies its no-reaction policy through a declared hook (the `stirAt` write changes state → record the delta if
adopted). **Lane:** one Terra lane (guard + fixtures + two conversions), after or beside R9-1a (both touch the guard
helpers, different files).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R9-m1 | Same shape, two classifications; L1 writes one cue to two trackers. View-side generic capabilities remain "seams" (R8-m2 rest) while HUD equivalents are "reviewed generic"; the L1 completed-objective cue is a seam on `MissionUI` and generic on `LevelHudHost`, and is presented twice because two objective trackers exist (`.mission-tracker` MissionUI.ts:34, `.hud-tracker` Hud.ts:71, one hidden per UI mode, ui.css:39) | levelViewSeams.ts:51-67; levelCapabilities.ts:67; L1/views/index.ts:21-25; L1/views/onboardingWidget.ts:19-20 | One presentation port that fans out to the active tracker; move view capabilities into the same generic inventory |
| R9-m2 | Veto/claim idiom hand-rolled ~15× (Set and scalar variants); `steppedActors` written by two commands | InfectedSystem.ts:82, 109-158, 191-194, 466-468; Npcs.ts:48-69; CivilianSteps.ts:7-32; Companion.ts:24-50, 248-263; Player.ts:18-28 | `ClaimPoint<K>` helper; the guard can then key on it |
| R9-m3 | Test-local `scannerExemptions` keyed by file+leaf exempt every future branch on that leaf in that file. `props.serviceGate` is a behaviour key, not data: L6-only service-gate branches in humanBrain.ts:204-209 (lunge recovery), Barricades.ts:195 (0.25 vs 0.8 height factor), :261, InteractionView.ts:267-332, 460 | architecture.test.ts:220-235 | Archetype trait (`serviceGate` on the barricade def) instead of a level rule; exemptions keyed by line-stable code hash or by expression kind |
| R9-m4 | Level vocabulary in shared identifiers | `ConvoySound` (vehicles/ConvoySound.ts, used by Bicycle.ts:13, Vehicles.ts:19); `departingZoo` Vehicles.ts:140; trait `zooMoves` specials.ts:352; routine `'zoo'` Civilians.ts:139; `ZooSpecies` npc/types.ts:4; `subwayDarkness`/`subwayFill` PaletteMaterial.ts:161-511; ApcContacts.ts:332 "bridge run" comment; `boarderTypes` id list incl. `'infected.lion'` ApcContacts.ts:37 | Neutral names (`EngineSound`, `enclosure`, `undergroundDarkness`); boarder eligibility as an `infectedTraits` field |
| R9-m5 | R8-4 rest: `InfectedState.flankTarget` is L4-only state in the shared type | sim/ai/types.ts:84; seams.ts:98-101 | Move to `levelActor.l4Retreat` with the save rename |
| R9-m6 | Save migration for level state split across shared Save.ts and the packages: shared renames `l4ArmyApproach`→`armyApproach` (a field no shared type has any more), then L4 migrates it to `levelActor`; shared holds an L8 gate-name regex | progression/Save.ts:149-175 | Packages own the whole legacy chain via `prepareActorRestore`/`saveRecord.migrate` |
| R9-m7 | Refuge exits chosen by id prefix | outbreak/Outbreak.ts:117 `refuge.id.startsWith('edge')` | An `exit: true` field on the refuge data |
| R9-m8 | L9 durability tuning lives in shared data while only L9 owns the floor (`apcFloor`), and `apcDurability` mixes ordinary APC contact costs with L9-specific stage tuning | data/vehicles.ts; durability.ts:10; Vehicles.ts:819 | Split ordinary armoured-contact tuning (shared) from floor/stage tuning (L9) with R9-1b |
| R9-m9 | Doc drift in levelRules.ts after the R8 moves | :183 orphan "Every nth regular spawn is a sprinter; null = …" above `pressInterruptM`; :58-59 `concealedSightM` doc says "null = no limit" on a `number`; :102-103 `leadMovingS` doc mentions "contact yield delay" (moved to L5 hooks); :212-213 `focusRetention` doc lists three variants, the type has two | Fix with the next lane touching the file |
| R9-m10 | R8-m4/m5/m7 still open | see status table | as in round 8 |
| R9-m11 | Guard size and timing: ~2.5k lines of guard code (architecture.test.ts 819, levelSeamScanner.ts 692, ruleSentinels.ts 392, levelPolicyImplementations.ts 302, …); file 17.7 s, slowest test 11.6 s. Acceptable (below the 20 s file limit, detections grew), but one 819-line test file serializes every scan | r8-guards-report; r8-archperf-report | Split per concern (sim seams, view seams, rules, entity fields) so Vitest runs them on separate workers; no detection change |

## Summary

MAJOR: **2** — R9-1 `LevelController.vehicles` (`LevelVehiclePolicy`) is a level-hook surface the guard never walks:
13 of 14 members have one implementing level (L8 or L9), including a one-level flag that selects a shared branch (`staged`
→ 20° tilt cap and engine loop) and a numeric rule as a hook (`exitOffsets ?? 4`); L9's APC is governed through both that
policy and the declared `VehicleDurability` service, with the speed-cap composition written three times; R9-2 the
rule-sentinel scanner counts only `> 0`, so `survivorPickupM <= 0` (L5-only scavenging) and `startDelayScale <= 0`
(L7-only no-reaction mode) are live one-level switches that pass. Minor: 11.

Suggested order: R9-2 (small, Terra) and R9-1a (guard + catalogue, Terra) in parallel on different helper files →
R9-1b (one vehicle port, single speed composition; Sol medium, L8/L9 fingerprints and one capture).

What holds: R8-1/R8-2/R8-3 are done with checker-based discovery and negative fixtures; level actor state lives in
src/levels/LN with declared descriptors; the seam catalogue now holds only level-owned behaviour; `levelCapabilities.ts`
is a genuine neutral inventory; every boolean rule has ≥2 levels; shared render no longer names L8 arenas.
