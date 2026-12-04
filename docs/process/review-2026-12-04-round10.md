# Review round 10 (Opus, read-only, main 0309d63d, 2026-12-04)

Scope: src (sim and view, plus src/debug), the guards (tests/shared/architecture.test.ts, tests/helpers/levelSeamScanner.ts,
ruleSentinels.ts, levelCapabilities.ts, controllerSurfaces.ts, entityFieldWriters.ts), eslint.config.js. Lanes since round 9:
r9-vehicles, r9-sentinels, r9-state, r9-claims, r9-names, r9-view. Not re-reported: architecture guard size/time and the
file split (R9-m11, queued), L4 outside-wire test (~250 s), remote runner slowness.

Method: re-check of every R9 site by name and line; read of seams.ts, levelViewSeams.ts, levelCapabilities.ts and the
controller/vehicle-port guard (architecture.test.ts:313-373); per-level implementer count for every `LevelController`
member (`grep` for member definitions in src/levels/LN); per-level override count for every `LevelRules` leaf; read of
each shared consumer of a single-level leaf; **two throwaway probes in /tmp** (not in the repo): (1) `ruleSentinels()` on a
fixture root `/tmp/r10probe` (symlinked `src`) with a direct, a `leaf - 0` and a `Math.round(10 * leaf)` comparison, plus
goal.ts and SpawnDirector.ts; (2) `typedLevelFieldWriters()` + `entityFieldWriters()` filtered for vehicle fields;
a census of `world.level?.<member>` reads in shared code and of test references to `LevelPackage` members; a vocabulary
grep for level words in shared identifiers. `npx vitest run tests/shared/architecture.test.ts`: 18/18 green on 0309d63d.

Verdict: **2 MAJOR findings** (R10-1, R10-2) and 10 minor. Round 9: R9-1 FIXED (residue → R10-1b, R10-2, R10-m3),
R9-2 FIXED (residue → R10-m1). Minors: 6 FIXED, 4 PARTLY, 1 OPEN (queued).

## Status of round-9 findings

| # | Status | Evidence on 0309d63d |
|---|---|---|
| R9-1 vehicle policy second unguarded surface; two APC owners; speed cap ×3 | FIXED (residue) | One port `LevelController.vehicles: LevelVehiclePolicy` (level.ts:455-494, 25 members); `VehicleDurability`/`Vehicles.durability` gone; every port member has a seam entry with verified owners (seams.ts:208-234, architecture.test.ts:339-373); speed share composed once in `Vehicles.speedShare` (Vehicles.ts:106-110); hull/prop shove + obstacle side-push shared in vehicles/heavyHull.ts; L9 tuning `crossingVehicleTuning` in L9/durability.ts:11; `departingZoo`→`transportLocked` (Vehicles.ts:145). Residue: `staged`/`exitOffsets` became undeclared one-level fields on `Car` → **R10-1b**; controller members catalogued as a blanket → **R10-2**; port duplication → R10-m3 |
| R9-2 relational sentinels | FIXED (residue) | ruleSentinels.ts detects all comparison operators against 0/1/null/undefined/Infinity in both orders plus `!leaf`, with per-shape fixtures; `survivorPickupM` is plain distance (Pickups.ts:40), `idleTurnRadS` mode → declared `hooks.followers.idleGlances` (L7), `fallbackFrameScale` and `swayM` exemptions gone. Residue: comparisons on a value *derived* from a leaf are invisible → R10-m1 |
| R9-m1 two trackers / two classifications | FIXED | `.mission-tracker` gone (grep 0); one presenter `LevelHudHost.presentCompletedObjective`; view generics in levelCapabilities.ts:5-17; levelViewSeams.ts has 49 presentation seams only |
| R9-m2 hand-rolled claim idiom | FIXED | `ClaimPoint<K,V>` (sim/core/ClaimPoint.ts, one write site); 15 points; `steppedActors` gone; `handRolledClaimSlots` asserted empty (architecture.test.ts:302-304) with a negative fixture |
| R9-m3 file+leaf exemptions; `props.serviceGate` behaviour key | PARTLY | Exemptions now bind file+leaf+expression+count (architecture.test.ts:220-241) FIXED. The service gate left LevelRules but became a level-supplied trait on `LevelPackage`, which no guard walks → **R10-1a**; `props.wire` (same shape) remains → R10-m2 |
| R9-m4 level vocabulary in shared identifiers | PARTLY | `EngineSound`, `transportLocked`, `animalMoves`, `EnclosureSpecies`, routine `enclosure`, `undergroundDarkness/Fill`, boarder eligibility on archetype data: FIXED. Residue → R10-m6 |
| R9-m5 `flankTarget` on shared type | FIXED | sim/ai/types.ts has no `flankTarget`; `levelActor.l4Retreat.flankTarget`; seams.ts pending entry removed |
| R9-m6 save migration split | PARTLY | l4ArmyApproach/l4FlankTarget/L8 gate regex gone from Save.ts; packages migrate their actor state. Left: shared `migrateResumeSeams` still rewrites level seam payloads by field name — L10 `pressureTick`, L8 door tuples, boarding record (progression/Save.ts:198-222) → R10-m4 |
| R9-m7 refuge exit by id prefix | FIXED | `refuge.exit` (outbreak/Outbreak.ts:117) |
| R9-m8 L9 tuning in shared data | FIXED | data/vehicles.ts `armouredContacts` (shared) vs L9/durability.ts:11 `crossingVehicleTuning` |
| R9-m9 levelRules doc drift | FIXED | the four docs corrected (r9-sentinels) |
| R9-m10 R8-m4 / m5 / m7 | PARTLY | R8-m7 FIXED (WeatherSystem.ts:81-84 takes the scenario timeline as an argument). R8-m4 PARTLY: L1/L10 self checks gone, L3/L4 remain → R10-m5. R8-m5 PARTLY: LabActors/LabControls via `levelTool`; L10 sampling logic left in Scene Lab → R10-m5 |
| R9-m11 guard size/time | OPEN (queued) | architecture.test.ts now 891 lines; 18 tests, 6.4 s file wall time on this run |

## Orchestrator watch points

**a) Sentinels behind derived locals — a real scanner blind spot, but no live behavioural switch hides behind one today.**
`untraceable()` (ruleSentinels.ts:38-63) stops tracing at every binary expression except `??`, so any arithmetic on a leaf
ends the path. Probe: `world.rules.followers.startDelayScale <= 0` is reported; `const extra = leaf - 0; if (extra <= 0)`
and `const d = Math.round(10 * leaf); if (d <= 0)` are **not**; neither are goal.ts:127 nor SpawnDirector.ts:50/111.
Judgement of the two live sites:
- goal.ts:124-127 `delay = startDelayTicks(e, startDelayScale); if (delay <= 0) return false;` — `base >= 5`
  (groupNature.ts:81), so the branch is taken only for L7 (scale 0). Without it the function still returns `false` on every
  path (`tick - stirAt >= 0`); the only difference is the `stirAt` write (read only here, deleted in AgentMotion.ts:245).
  It is a fingerprint-preservation branch for one level, not a behaviour mode. Minor.
- SpawnDirector.ts:46-53, 108-113 `dilation = frameScale - 1; if (dilation > 0)` — taken only in L10 (the only level with
  `frameRadiusM`/`fallbackFrameScale`), but the guarded expression is the identity at scale 1 (bit-exactness only). Genuine
  arithmetic. Not a finding.
→ R10-m1 (close the blind spot; drop the goal.ts branch with an L7 `stirAt`-only re-record).

**b) ClaimPoint — one clean primitive; the seven "mutating observers" are a different, declared concept.** ClaimPoint.ts is
23 lines with one write site; all 15 former slots use it and the hand-rolled shape is rejected. The seven read-back events
(`brains.ready`, `outbreak.bite`, `sim.tick`, `survivor.wait`, `*.preparing`, `actor.perceiving`, `ally.travel.ready`) are
phase-preparation points where a level writes actor/attack state before the shared step continues (e.g. L9/hatchCombat.ts:19-27
aims the attack in place; L8/shotResponse.ts:19 sets brain fields). They are catalogued (seams.ts:113-150) and owner-checked.
Not a second claim mechanism. Cosmetic: the scanner still calls them "veto events"; one, `intent.preparing`, is a claim in
practice (L9 runs `combat.intent` itself, Combat.ts:53-56 skips it while a vehicle is active) — folding it into a ClaimPoint
would remove the duplicated condition. Minor, inside R10-m9.

**c) barricadeTraits.ts — wrong home and wrong shape → R10-1a.** `isServiceGate` reads
`world.level?.barricadeArchetypes?.[archetype]?.serviceGate`, a map only L6 supplies (L6/index.ts:57). It is not archetype
data (src/data holds every other archetype trait: `infectedTraits`, `assetView`), and it is not neutral: the trait is named
after one L6 device and selects a bundle of unrelated behaviours. sim/level/ is the contract package; a predicate over one
level's package field there makes the contract look like it owns a device.

**d) Remaining allowlists.** (1) `controllerContracts` declares all 33 `LevelController` members as `levels: [1..10]` without
owner verification → **R10-2**. (2) `scannerExemptions` (architecture.test.ts:220-230): 9 keys / 29 occurrences; eight are
nullable geometry/profile data (accepted shape); `props.wire` is a behaviour key → R10-m2. (3) eslint.config.js:790 ignores
all of `src/debug/**` for `no-mission-state-literal`, which lets Scene Lab hold L10 state names → R10-m5.
(4) levelCapabilities.ts is still a genuine inventory on sampling, apart from two names (`barricades.braceServiceGate`,
`closeServiceGate`) that are listed as "ordinary" but serve the R10-1a feature.

## Major findings

### R10-1 Round-9 conversions moved one-level switches onto surfaces no guard walks

Both conversions removed a switch from a guarded surface (a `LevelRules` leaf, a vehicle-port hook) and re-created it on a
surface that no scanner enumerates. The behaviour is unchanged, still one level, and now invisible to the guard.

**a) Service gate (L6) via `LevelPackage.barricadeArchetypes`.** Declared at sim/level/level.ts:94, supplied only by
L6/index.ts:57, read through sim/level/barricadeTraits.ts and directly at humanBrain.ts:244. No test references
`barricadeArchetypes` or enumerates `LevelPackage` data members (grep of tests/shared and tests/helpers: 0); the hook guard walks
`LevelSimHooks`, the contract guard walks `LevelController`/`LevelCampaign`, the sentinel guard walks `LevelRules`. Shared
behaviour selected by it, none catalogued in seams.ts or levelViewSeams.ts:
- humanBrain.ts:243-245 `attackServiceGate` runs only if the *level* has any service-gate archetype
  (`Object.values(level.barricadeArchetypes).some(t => t.serviceGate)`) — a level-presence switch; doc says "Metro gates";
- humanBrain.ts:205-219 lunge recovery skipped and a fixed 60-tick cooldown when the target is the gate;
- Barricades.ts:196 brace height factor `0.25 : 0.8`, :262 brace operation;
- InteractionView.ts:255-268, 305-316, 330-334, 490-494 hard-coded asset `'prop.service-gate'`, Y placement, leaf rotation.

**b) L9 crash APC via fields on the shared `Car` type.** `stagedTiltCapRadians`, `engineSoundCadence`,
`passengerExitSearchDepth` (vehicles/types.ts:88-91) are written only by L9 (LevelNineCrash.ts:76-78,
driving/evacuation.ts:26, :104); shared Vehicles branches on their presence: Vehicles.ts:632
`if (… && car.stagedTiltCapRadians) stabilizeTilt(…)` and :667 `car.engineSoundCadence && tick % cadence` (the R9-1 `staged`
flag, renamed). Probe (2): `typedLevelFieldWriters` reports only `systems.vehicles.active/autopilot`, `entityFieldWriters`
only `vehicle.*` components — writes through a `Car` taken from `systems.vehicles.cars.get()` are attributed to nobody, so
they need no declaration.

**Fix:** (1) Guard: inventory every `LevelPackage` member like the controller contract (lifecycle / neutral data consumed
unconditionally / seam with verified owners), and extend the field-writer scan to objects reached through a system's
public collection (`Map.get`/`find` results typed as a shared interface, e.g. `Car`), with one negative fixture each.
(2) Service gate: barricade archetype data next to the other archetype tables (a `barricadeTraits` table in src/data keyed by
archetype id, registered by L6 through the fold-all registry if the id must stay in L6) with neutral behaviour fields
(`braceHeightFactor`, `hingedLeaf`/asset id, `hunterTarget`, `lungeRecovery`, `attackCooldownTicks`) consumed without a
level-presence test; delete the `some()` at humanBrain.ts:244 (the per-obstacle test already exists at :251); move
barricadeTraits.ts out of sim/level/. (3) Car controls: either per-vehicle-def data (`tiltCapRad`, `engineCadence`) set on
the APC def and consumed unconditionally, or declared `vehicleFields` seams for L9 found by the extended scan.
Fingerprints 60/60 (L6/L9 must be identical). **Lanes:** R10-1a guard extension + fixtures (Terra; crisp: the scan must
list the 3 `Car` fields and `barricadeArchetypes` before any conversion); R10-1b service-gate archetype data + Car controls
(Terra or DeepSeek, after 1a; one L6 gate capture for the view part).

### R10-2 `LevelController` is catalogued as one blanket entry with false owners; one-level decision callbacks pass unreviewed

seams.ts:241-245 declares all 33 `LevelController` members under one entry `levels: [1..10]`, reason "Mission lifecycle
callbacks are implemented by each level controller". The guard (architecture.test.ts:315-331) checks only that the member
*names* equal that list; unlike `hooks` and `vehiclePort` it never checks owners. Implementer count on 0309d63d:
15 members have exactly one implementing level and are decisions the shared Mission takes on the level's answer —
`fastForwardGap` (L1, Mission.ts:710), `noteCivilian` (L1, :106-109), `onEntitiesRestored` (L1), `onKeptWorldRespawn` (L4, :383),
`gateIsCurrent` (L6, missions/interaction.ts:48), `beforeComplete` and `failCheckpoint` (L8, :281, :365), `init`,
`continuesAfterResult`, `storyTicksAfterRoute`, `filterCaptured`, `interceptRetry`, `patchRestoredState`, `interactions`
and `flag` (all L10; :356, :348, :640, :727). `flag()` alone answers all eight `LevelFlag`s (L10/index.ts:109-130) that
shared code reads in 12 files (`hostilesCalmed` ×12, `bossVulnerable` ×4, `holdingPosition` ×2; Damage, Combat,
MountedGun, SpawnDirector, Civilians, SimWorld, gates.ts, bodies.ts, physical.ts, MegaPursuit, Blasts). The neutral flag
names are a fine design; the problem is that the catalogue says every level implements them and nothing would fail if an
agent added `skipsIntro?()` to `LevelController` and appended its name.

This is the R9-1 fix half-done: round 9 asked for "a catalogue entry for every one-implementer *decision* member
(lifecycle callbacks such as `prepare`/`begin`/`seams` listed once as a lifecycle class)".

**Fix:** split `controllerContracts.LevelController` into (a) lifecycle members implemented by ≥2 levels (`prepare`,
`update`, `dispose`, `completed`, `advance`, `result`, `worldFlags`, `story`, `onRestored`, `seams`, `stateSnapshot`, …)
with their real owner sets, and (b) one entry per decision member with its owner(s) and a one-line reason; verify owners
with the same discovery as `vehiclePort` but on class members of every `implements LevelController` class (checker-based, not
a property-name walk); same for `LevelCampaign`. Record the `flag` owner per `LevelFlag` (L10 for all eight today).
No behaviour change. **Lane:** one Terra lane (guard + catalogue), beside R10-1a (different helper files; both touch seams.ts —
merge 1a first).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R10-m1 | Sentinel scanner cannot see comparisons on values derived from a leaf (probe 1); one live state-only L7 branch hides there | ruleSentinels.ts:38-63 (`untraceable` on any binary expression); followers/goal.ts:124-127 | Trace `leaf ± c`, `leaf * c`, `leaf / c`, `Math.round/min/max(leaf, …)` as derived values with negative fixtures; drop the goal.ts early return and re-record the L7 cases (stirAt only) |
| R10-m2 | `props.wire` (L4) is a behaviour key in an exemption, the same shape R9-m3 removed for the service gate: wire-group vault rule and render skip | Barricades.ts:442-450; InteractionView.ts:255-256; architecture.test.ts:221, 227 | Barricade archetype trait (`vaultable`, `climbers`) with R10-1b; drop the two exemptions |
| R10-m3 | Vehicle port: `speedCap` (per id) and `speedShare` (per car) are two members for one concept; L9 keeps two copies of the 13-member durability forwarding table; owner discovery only sees a property named `vehicles` initialised with an object literal | level.ts:467, 492; L9/index.ts:50-58 vs L9/durability.ts:211-224; architecture.test.ts:355-366 | One `speedShare(car)`; Scene Lab builds its tool policy from the same factory L9Controller uses; checker-based owner discovery (with R10-2) |
| R10-m4 | Shared save still migrates level seam payloads by field name (L10 `pressureTick`, L8 door tuples, boarding record) | progression/Save.ts:198-222 | Move into the owning packages' `resume.migrate` (R9-m6 rest) |
| R10-m5 | Level identity in packages and in Scene Lab: L3/L4 still test their own id; Scene Lab holds L10 sampling logic with L10 mission-state literals and magic slot radii; eslint exempts src/debug from `no-mission-state-literal` | L3/views/index.ts:24, 44, 48, 53, 86; L3/navigation.ts:10; L4/presentation.ts:71; L4/views/index.ts:22, 29; debug/scenelab/LabSampling.ts:172-230 (`'charge-active'`, `'cure-released'`, `'charge-ticks'`, `steps.hold`); SceneLab.ts:67, 376-390 (`'dispersal-assault' ? 129 : 17`), :604; eslint.config.js:790 | Drop the self checks as r9-view did for L1/L10; move `sampleCure`/`withCureEncounter` behind `levelTool` contributions in L10; remove the src/debug ignore |
| R10-m6 | Level vocabulary residue in shared identifiers/comments | `zooBoss` render/crowd/shared.ts:131, CrowdBatches.ts:90, CrowdMaterials.ts:139-319; `updateArmyBoom` DistrictView.ts:153, DistrictMechanisms.ts:100 (generic `boom-gate` mechanism); `braceServiceGate`/`closeServiceGate`/`prewarmServiceGates`; MegaPursuit.ts:390 "D-CURE … R6/R7"; level.ts:110 "resolves D-CURE itself"; Bicycle.ts:73, 235-305 "depot"; SceneLab `cureEncounter` | Neutral names (`enclosureBoss`, `updateBoomGates`, gate names after R10-1b) |
| R10-m7 | Dead L10-named method | `Damage.cure` (combat/Damage.ts:191-200): 0 callers in src/tests/tools | Delete |
| R10-m8 | Rules that no level overrides are shared constants posing as level rules | `perception.alphaCloseAwarenessM` (Perception.ts:280), `followers.idleTurnRadS` (AgentMotion.ts:238, after r9-sentinels) | Move to `campaignTuning` (or keep and say so in README) |
| R10-m9 | Scanner terminology: seven phase-preparation events are reported as "veto events"; `intent.preparing` is a claim written as "listener runs the shared step, emitter re-checks its own condition" | levelSeamScanner.ts `typedVetoEvents`; Combat.ts:53-56; L9/hatchCombat.ts:10-12 | Name the class "preparation events"; `intent.preparing` through a ClaimPoint |
| R10-m10 | MegaPursuit (916 lines) is a one-level system in shared AI (installed only by L10/index.ts:28 and L10/labFixtures.ts:4); 16 of the 29 exempted occurrences are its `mega.arena` presence tests | sim/ai/MegaPursuit.ts:292-390, 625-640; architecture.test.ts:223-225 | Accepted in round 3 (data-driven); revisit with the guard split (R9-m11): either move it under src/levels/L10 or keep and declare it as a shared boss system in README |

## Summary

MAJOR: **2** — R10-1 the round-9 conversions re-created two one-level switches on surfaces no guard walks: the L6 service
gate became `LevelPackage.barricadeArchetypes` (a level-presence switch at humanBrain.ts:244 plus lunge/cooldown, brace and
render branches, none catalogued; `LevelPackage` members are not inventoried), and the L9 `staged` flag became undeclared
fields on the shared `Car` (`stagedTiltCapRadians`, `engineSoundCadence`, `passengerExitSearchDepth`) that the field-writer
scanners cannot attribute; R10-2 `LevelController` is catalogued as one blanket `levels: [1..10]` entry for 33 members,
owners unchecked, while 15 are single-level decision callbacks (incl. `flag()`, which alone answers all eight world flags
read in 12 shared files). Minor: 10.

Suggested order: R10-1a (guard: LevelPackage inventory + collection-reached writers) and R10-2 (controller/campaign owners)
as two Terra lanes in parallel (different helper files; merge 1a first for seams.ts) → R10-1b (service-gate archetype
data + Car controls + `props.wire`, Terra or DeepSeek; L6/L9 fingerprints identical, one L6 gate capture) → minors
R10-m1/m3/m4/m5 in one cleanup lane, then the queued guard split (R9-m11).

What holds: one vehicle port with owner-checked members and one speed composition; relational sentinels caught in every
operator/order with fixtures; one claim primitive with the hand-rolled shape rejected; L4/L8 actor state and its save
migration in the packages; refuge exits and sandbox weather by data; one objective tracker; no package cycle; the seam
catalogues hold only level-owned behaviour; architecture guard green (18/18).
