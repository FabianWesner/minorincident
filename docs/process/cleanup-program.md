# Cleanup program (PO 2026-11-30)

PO goal: stop feature work and get the core code right. Resolve every audit finding (all four phases), with
separation of concerns, no logical duplication, no level-specific logic outside the level's own package, and every
piece of code where an agent would expect it. Everything is tested and verified; Opus reviewers re-audit after changes
and the program does not end while major findings remain.

Audit sources (read before any lane): `docs/process/audit-2026-11-30/{sim-core,render-qa,missions}.md`.

## Target layout (package principles)

Dependencies point one way: `levels/* → sim/* → core`. Shared packages never import a level package.

```
src/core/            engine-agnostic: math, rng, event bus, timers (registered), ids, small helpers (dist, ticks)
src/sim/world/       SimWorld, EntityStore (restoreEpoch), SolidRegistry, NavSet (all grids, one blocker fan-out)
src/sim/ai/          infected: pool/spawn, human brain, archetype brain, perception, specials, bites, routing
src/sim/steering/    ONE move-to-target core (path cache, back-off, stuck detection, pocket escape), Unstick service
src/sim/followers/   ONE follower controller (slot provider, pace, catch-up, rejoin) used by survivors, squads, escorts, corgi
src/sim/population/  PopulationBudget (named reservations; the only cap arithmetic)
src/sim/vehicles/    vehicles + ONE boarding service (queue, cadence, stragglers, HUD status)
src/sim/missions/    mission engine: LevelController interface, registry, objectives, checkpoints, encounter kit
src/levels/L1..L10/  everything level-specific: controller, rules (LevelRules), data, set pieces/hooks, presentation, views
src/render/, src/ui/ shared views; read only LevelPresentation + registered level views; EntityCache for id-keyed state
tools/qa/gate/       `npm run gate` (single checked-in gate, JSON summary, real exit codes)
tools/qa/accept/     ONE observer + ONE evaluator, targets from `acceptance/targets.ts`, per-level receipt hashes
```

Lint guards (ratchet: may only go down): `scenario ===`/level literals and `data/lN`/`levels/*` imports are
forbidden in shared folders; `max-lines-per-function`; Prettier formatting.

## Verification rules (every lane)

- Behaviour-neutral steps (phases 1, 2): `npx tsx tools/sim-runner/fingerprint.ts --compare <baseline>` must report
  all cases identical (every level, both tiers, empty input + complete bot). Run it remotely:
  `sh tools/remote/run.sh $PWD -- npx tsx tools/sim-runner/fingerprint.ts --compare <baseline>`.
- Behaviour-changing steps (phase 3+, tier unification): planned re-baseline; acceptance re-measured for every level
  (`npm run qa:accept -- --level LN --skip-browser`, both tiers) and threat audit; no row may get worse without a
  written orchestrator decision.
- Typecheck, lint, focused unit tests; the orchestrator runs the full gate after each merge.
- No feature or tuning changes inside cleanup lanes. A bug found while refactoring is reported, not silently fixed
  inside a neutral step (it would break the fingerprint); it gets its own commit after the neutral step.

## Waves

| Wave | Kind                        | Lanes (parallel unless noted)                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | neutral, orchestrator alone | land the last game batches; fingerprint baseline; Prettier format of src/tests/tools in one commit; lint ratchet infra                                                                                                                                                                                                                                                                                                                                                    |
| 1    | neutral                     | A tooling (gate command, delete one-off tools, test budget = time only, split mega cases, scripts); B sim dead code + test fixtures out of SimWorld + shared helpers + comment history; C split InfectedSystem; D render dead code + GameView/Hud split + QA hooks from outside + EntityCache/restoreEpoch                                                                                                                                                                |
| 2    | neutral (except tiers)      | E LevelController interface + registry + move level code to `src/levels/LN` (first, alone); then F LevelRules (numbers) + lint ban; G acceptance targets single source + merge accept/threat + per-level receipts; H PopulationBudget + NavSet fan-out + derived world flags (storyLock, caps); I LevelPresentation + level-view registry + one objective tracker + one vehicle occupant store; J tiers: one gameplay simulation (LOW fingerprint must equal HIGH)        |
| 3    | one re-baseline             | K per-entity RNG, stable stagger keys, fair path queue, per-request A\* search state, platform-identical math (Mac = Linux fingerprint; one deterministic trig/hypot path, no `Math.cos` vs `deterministicCos` split); L one steering core (merge steerL1/seek/Npcs.move). Then re-measure all levels                                                                                                                                                                     |
| 4    | per level, measured         | M one follower controller; N one boarding service; O unstick service + findClear; P relative timers + factory reset; Q encounter kit; R level set pieces (group B/C) into level packages via hooks; S trim mission-graph engine, one cinematic + one marker mechanism                                                                                                                                                                                                     |
| 2b   | after F2 + I                | T contract consolidation (review M1–M5: controller methods instead of mission hooks, delete compat, ~12 hook concepts, one world.level binding, rules without level identity, district infra out of src/levels, lint selector); U infected context narrowing (M8: module-private scratch, narrow context types, no intra-package cycles); V progression + objective/marker policy through level packages (M6); W EntityCache gaps + AudioService/side maps (review minor) |
| 5    | review loop                 | Opus code reviews of the whole tree against this document; fix every major finding; repeat until clean                                                                                                                                                                                                                                                                                                                                                                    |

## Known pre-existing failures (exist on b2c3f1e9, before the cleanup; not caused by refactors)

- `tests/qa/invariants/contract.test.ts` nightly: "L6/low/32: no seat (npc-sit)" (LOW-only seated pose without support) → tier-unification lane J.
- Native vehicle motion `l4-tank` LOW: hull-ground foot slide 18.3 cm (actors 358/219) → wave 3/4 steering + foot contact.
- qa:threat: L4-07 first attack 10.33 s (LOW standing courier), L8 SLOW_FOLLOWER 356/392 → follower controller (wave 4 M) / tier unification.
- L7-05 reach (bounded path 83 %): `step/corridor` minimum bounded-path reachable share 83.3 % < 90 % (passive policy). Surfaced on 2026-12-01 when the threat view adopted the bounded-path measurement (orchestrator decision); not a refactor regression.
- `tests/qa/invariants/morning-high.test.ts` (L6/high/32 no seat, same cause as the contract test) and `vehicle-scenes.test.ts` ("L10/start-100: vehicle hull must be available") fail on b2c3f1e9 too → fix in the wave-3/4 re-baseline.
- `tests/engine/l4-contact.test.ts` "L4: outside-wire routing reaches an entrance from the perimeter" (LOW perimeter actor 277) fails since F3 (LOW now runs HIGH counts) → F4/P3 re-baseline.
- `tests/qa/invariants/waves.test.ts` nightly "authored wave census" high+low (L6 breach-1, L7 cohorts, L8 south/east gate, L10 dispersal) fails on b2c3f1e9 too → P3 acceptance re-baseline (re-derive census after the wave-3 flips).

## Wave 3 L (steering core): routing scratch aliasing (found by lane U, recorded by lane T2)

`src/sim/ai/infected/routing.ts` exports the scratch points `waypoint` and `ringPoint`; the brains also pass them as the
goal (`seek(…, waypoint)` for archetype pack slots, `steerHuman(…, ringPoint)` for human ring slots), and routing
overwrites the same object mid-call while it steers, so the goal can change under the call. Fixing it (a copy of the goal
or per-call scratch) changes behaviour: do it in the steering-core lane at the wave-3 re-baseline, not in a neutral lane.

## Wave-3 re-baseline: per-level bug-fix flags to make unconditional (review M4, lane T)

These `LevelRules` switches only gate fixes that would be right everywhere; at the wave-3 re-baseline make each
unconditional and delete the switch: `followers.corpseDetour`, `followers.corpsePathSearch`, `followers.sweptEscapeStep`,
`world.playerSupportWhenDisabled`, `contact.emergingSolid`, `contact.column`.

## Lane T outcome (contract consolidation, 2026-12-01)

- One decision home: `LevelSimHooks` (15 concepts, see src/levels/README.md); the controller keeps lifecycle, checkpoints,
  vehicles/interactions. One binding: `world.level` (`world.rules`, `world.hooks`; `DistrictWorld.level` while assembling).
  Compat layer deleted; typed accessors `lNOf(mission)`, `l7EncountersOf/l7DepartureOf/l10EncountersOf(world)`.
- District art contract (`src/render/districtArt.ts`): shared views read no level code (render/ui/audio count 0).
- Moved out of src/levels: districts + compositions + fairhavenCellar -> src/content; loader, continuity, lawnFire,
  barrierJoints, groundCoverRoads, placementClearance, layouts -> src/sim/district; missions.ts ->
  src/sim/missions/campaignMission.ts. Lint selector: shared folders may not import anything under src/levels.
- Lane T2 closed the M4/M5 leftovers (see "Lane T2 outcome").

## Lane T2 outcome (level-separation review leftovers, 2026-12-01)

- M4: rules carry no level identity: `weather.fogZones`, `props.clearExitAnchor`, `mega.arena` / `mega.reducedGap` hold
  anchor and state names as level data; `mega.profile` (`MegaProfile`/`megaProfiles` in src/data/megaAlpha.ts) replaces
  the Mega combat flags and `finalePursuit`; the mounted gun shield is a `GunPlacement` property; `world.npcTable`
  (`NpcTable` row) replaces `npcTableLevel`. M3: one `followers.speedClamp`; `routeFollowers: 'companion-and-squad'`
  replaces `squad.routesSquad`; one binding note for `refugeDoors`.
- M5: decor, barricade slots and the town aftermath live in the packages (`layout.decor/barricades/displacedBlocked`,
  L2/continuity.ts); `TownAftermath` is the shared record; highway ramp / metro ingress kit geometry moved to
  src/content/districts. no-restricted-syntax 3 -> 0.
- Progression: rack size, unlocks, presets, keepsUnarmed, resumable/liveSave, crossing hand-over validation and the
  transport record go through `LevelCampaign`; the survivor roster keeps identity only (hiding places in L5/data.ts).
- New lint rule `level/no-level-id-literal` (shared folders, own ratchet): 105 -> 28. Open (28): AudioEventMapper (11)
  and AudioService (10) level cue/event branches (need an audio presentation hook), CivilianCrowd subtitle ids (2),
  PracticalEffects searchlight id (2), DistrictView barn id (1), Lighting.cureRoadDust preset (1), DistrictBuild
  `l1-` placement prefix (1). Not in the rule yet: src/data (dialogue 162, audioCues ~85, timeOfDay preset keys,
  placedLights, checkpointNames) - data tables keyed by level still to move into the packages.

## Lane X outcome (last level knowledge in shared code, 2026-12-01)

- `level/no-level-id-literal` 28 -> 0 and the rule now covers src/data (0 there too). Audio: `LevelAudio`
  (src/audio/levelAudio.ts) per package in `LN/views/audio.ts`, installed by src/levels/audio.ts (own sprite banks, event
  cues of the level's own events, reactions to its events and lines); shared `eventCues` hold shared events only; pursuit
  heartbeat / scare cues are `AudioViewConfig` members; `SoundArc.beds`. Render: `DistrictArt.decalShelter` / `.searchlight`,
  `runtimeFrontageEdits` is an id prefix, `LevelPresentation.speakerHoldsStoryClip` / `speakerPointing`.
- Data tables: dialogue -> `LN/dialogue.ts` (`LevelPackage.dialogue`, copied in by `registerLevels`); checkpoint names ->
  `view.checkpointNames`; placed-light tweaks -> `Placement.lightAnchor` and `rules.world.anchorPowerGroups`; time-of-day
  presets renamed for their look (`subway`, `moonlit-crossing`, `night-run`, `zoo-night`; specs/scenes updated).
- tsconfig.sim.json excludes the level views (and src/levels/audio.ts); sim modules may not import `views` (lint).
- L1 aftermath asks every package's `layout.displacedBlocked` (`heldByLaterSetPiece`, src/sim/district/continuity.ts)
  instead of importing L2. New ratchet `level/no-cross-package-import`: the 5 open D-FAIR town-history imports (L5 -> L4,
  L7 -> L5) closed by S2: the W4 -> W5 chain lives in src/content/districts/fairhaven/ (`camp.ts`, `aftermath.ts`,
  `aftermathLayout.ts`), read by L4, L5 and L7; ratchet at 0.
- T2 note 5 documented, not changed: Toys (car-alarm arming event) and Outbreak (noise events) subscribe to the rule's
  events at construction, so a Scene Lab spec must set the scenario before the world builds them. A lazy read (subscribe to
  every package's events, check `world.rules` when one fires) is behaviour-neutral but adds bus listeners, which the
  full-state fingerprint counts (`listeners`); do it at the wave-3 re-baseline if a spec needs it.

## Wave 3 K0 outcome (platform-identical math, 2026-12-01)

- Cause: V8 hands Math.sin/cos/tan/atan/atan2/asin/acos/exp/log/pow and `**` with exponents other than 2 to the host
  libm; a probe over 4e5 arguments differed between macOS arm64 and Linux x64 (same Node v26.0.0) for every one of them,
  including `x ** 3` and `x ** 0.25`. Math.hypot, `x ** 2`, `x ** 0.5`, sqrt and fround were already identical.
- `src/core/deterministicMath.ts`: dSin, dCos, dTan, dAtan, dAtan2, dAsin, dAcos, dExp, dLog, dPow, dHypot, dHypot3,
  dAngleDelta (fdlibm/openlibm polynomials, only + - \* / sqrt and exact bit access; accuracy in the header, pinned
  output digest in tests/engine/deterministic-math.test.ts, green on both hosts). The deterministicSin/Cos/Atan2/
  AngleDelta names are gone (one name per function).
- Codemod `tools/codemod/deterministic-math.ts` (TypeScript AST, idempotent, `--check`) over src/sim, src/levels (not
  views), src/core, src/data, src/content, src/physics, src/debug/bot, tools/sim-runner: 1825 sites in 186 files, plus 5
  hand-rewritten Math.hypot calls with 1 or 4 arguments or spreads. Lint rule `determinism/no-host-math` (error) on the same folders bans the host functions and `**` other than `** 2`.
- Rapier (`@dimforge/rapier3d-compat`, WASM) is used by the sim (vehicles, props, kinematic controller, explosions); it
  needed no change: WASM arithmetic and its compiled-in libm are the same on both hosts.
- Proof: new Linux baseline tests/fixtures/sim-fingerprint/base.json; the same 60 cases on the Mac are identical (core
  and full digest, 60/60). Fingerprint compares can run locally from now on.
- Bot outcome shifts at the 240 s fingerprint budget: L3 high retry completes at 254 s (was 196 s), L5 high complete at
  242 s (was 236 s); L7 high complete no longer completes (bot dies 5x in 300 s around x 40..100; main: 1 death, done at
  149 s). Acceptance early warning: L4 rows unchanged; L8-06 high/complete bounded-path share 75 % (one blocked infected
  at tick 9000, was 100 %) → FAIL; L7 (extra run) L7-05 high/complete bounded-path share 88 % (main 94 %) → FAIL, L7-10
  high controlled-fixture NOT CHECKED (was PASS: the fixture recorded no door entries, not yet explained). L8-06 and L7-05
  are one-sample minimums of the bounded-path measure; the L7 high complete bot was already marginal on main.

## Lane I3 outcome (review round 2 N5 + N6 + N11 render, 2026-12-01)

- N5: level render code moved into the packages. `DistrictArt` (registered by district in src/levels/views.ts, several
  packages may dress one district, so single-district sandboxes keep their art) gained `bakedLayout` (L7 lake wall, D-ZOO
  gate leaves, Grove alley), `dressing` (Fairhaven cellar yard / metro stairwell, L5/views), `backdropHole` (L9 gully),
  `decalAtlas` (CureVignetteDecals -> generic DistrictDecals), `scatterIndex` (L10 farm), `solidReveal` (D-SUBWAY cut),
  `burningOnArrival` (Blasts). `LevelView` gained `scenery` / `lighting` / `power` / `prewarm`; DistrictView exposes generic
  `eachPlacement`, `hideAsset`, `powerCircuits`, `artParts`, `overviewModel`. Cure set pieces + cure lighting + release
  camera -> L10/views, metro power -> L6/views, metro shutter -> L5/views, zoo exit gate -> L8/views. CureDust -> generic
  `GroundTide`. QA fixture spots/lab scenes -> src/debug/qaSpots.ts (ViewQa).
- N6: `src/presentation/levelPresentation.ts` (moved from src/sim/missions with markerAnchor/objectiveText/objectiveView).
  LevelPresentation 90 members -> `config` + 10 concepts (camera 10, courier 8, lighting 4, district 3, story 12,
  objective 14, hud 17, vehicle 7, effects 3, audio 6); LevelViewConfig 70 flat fields (+ crowd 36, audio 15) -> 10 concepts
  (loading 18, district 10, lighting 4, camera 3, courier 3, hud 13, actors 9, effects 6, crowd 36, audio 15). Resolved
  through `world.level` (`presentationOf`, `viewConfigOf`); level-id keyed sites (audio level ids, onboarding, the
  time-of-day keyed waiting idles) use `levelConfig(levelPackage(id))`.
- N11 (render/audio): CrowdView.update 857 and loadBatch 574, buildDistrict 587, CivilianCrowd batch update 563,
  AudioEventMapper.event 489 split into named units <= 100 lines. Per-folder ratchet keys `max-lines-per-function@src/render`
  (58) and `@src/audio` (2).
- Open: D-PARK lodge sign branch in DistrictBuild.buildFacadeSigns (D-PARK belongs to no level); DistrictView
  `marketDoors` / `updateArmyBoom` / `northgate` (Scene Lab drives them directly; presentation members are
  `district.doors` / `barrierBoom` / `exitGateClosed`); Blasts cure mist reads `state.cureFront` / `epilogue` (mission
  state fields, not flags); render/vfx/labAccident.ts (L1 accident FX) is still shared render. Merge with main renamed the
  last feature-named config fields: `skylineBackdrop`, `sharedCorpseSolo`, `effects.accident`, `effects.bossLanding`,
  `prewarmGates`, crowd `dogVests`; music members left the presentation (LevelMusic, lane X2). Long functions outside the brief (buildFacadeSigns 393, CrowdView.init 129,
  CivilianCrowd.place 173, CivilianCrowd.init 113).

## Lane X2 outcome (review round 2 N7, N9, minors, 2026-12-01)

- N7 one music home: `LevelAudio.music` (`LevelMusic`: streams, finaleStreams, `beat(mission)`, `ready`, `released`,
  `pursuit` {heartbeat, sanctuary}, `cureHymn`) in each package's `views/audio.ts` (L8 and L9 got an audio part);
  `installLevelAudio` takes the parts keyed by level id; `levelMusic(level)` / `storyBeat(level, mission)` in
  src/audio/levelAudio.ts. Deleted: data/musicBeats.ts, StreamedMusic levelStreams/finaleStreams/scoredLevels, the
  AudioService L10 beat-name branches, presentation `musicReady`/`musicSanctuary` and view-config
  `storyGatedScore`/`pursuitScore`/`pursuitHeartbeat`/`cureHymn`. The L10 'cure-released' flag is read in
  src/levels/L10/views/audio.ts only (TODO for lane Z's flag rename).
- N9: MissionDef.l1…l9 deleted (controllers are built by `levelPackage(def.id)`); SimPhase slots `encounterSlots` /
  `encounterDirector`; `DistrictGameplay.companionSafe` / `morningTown` replace the D-GROVE/D-CORRIDOR branches;
  `DestructionPart.lintel` (baked) replaces 'farm-header-'; LevelRules `infected.alphaMix`, `weather.timeline`,
  `world.actorEpoch` replace data/alphaTypes levelMix, data/weather level rows and EntityStore level epochs; the dead
  L1Seams (bicycle/toys) are gone. New lint rule `level/no-level-identity` (district ids, `L\d+` object keys,
  `/^l\d+[A-Z_]?/` member names; shared folders incl. src/data), own ratchet 92: 62 civilian/human `l1` (N8, U2),
  12 src/render (I3), 6 data/audioCues stem tempos (`musicLevels`; the stem banks are asset names `music-LN`),
  6 data/timeOfDay preset keys L1–L6 (deferred: `mission.state.timeOfDay = 'L6'` is simulated state and saved by
  players, so the rename moves the fingerprint and needs a save migration), placedLights D-CURE flood tweak (the
  D-CURE layout's flood towers; needs the layout or an L10 layout hook), MissionUI `{ L6: result }` (see bug below).
- Minors: Vec2 in src/core/maths; `ticks` (round) + `ticksCeil(seconds, tolerance = 0)`, action schema
  `actionTicks = ticksCeil(s, 1e-9)`; isLiveInfected in Outbreak; DistrictWorld.rules (placedLights no longer imports
  sim); content/districts/staticCollision.ts -> placementColliders.ts.
- Bug found, not fixed (behaviour change): MissionUI.campaignSummary merges the current result as `L6` although the
  last level is L10, so the final summary counts the L10 result under L6's key.

## Lane U2 outcome (review round 2 N8, level-identity ratchet, 2026-12-01)

- N8: the civilian panic layer is `CivilianState.panic` (was `l1`; 118 sites, renamed with the TypeScript language
  service, locals holding it renamed too); data/npcs `pedestrianLooks` (was `l1Pedestrians`), data/infected
  `humanSpeedTier` / `humanTierSpeed` / `humanReactionS`, Search.ts `HumanMode`, sim/outbreak `installGroveOutbreak` /
  `GroveOutbreakSetup` (the D-GROVE morning populator). The L1 and L3 cast lists (`l1CivilianModels`,
  `l3CivilianModels`) moved out of data/npcs into their packages' presentation.ts. Save.migrate renames a saved
  `civilian.l1` to `civilian.panic` (`renamedCivilianKeys`, next to `renamedInfectedKeys`; asserted in the
  save-progression migration case). RNG stream labels unchanged (`infected-l1`).
- Fingerprint: all 60 cases identical against base.json with the renamed key mapped back (`panic` → `l1` in every
  `civilian` record before hashing, core and full digest). Entities are part of the core hash, so the plain compare
  diverges at tick 0 from the key name alone: base.json is re-recorded on the Mac after the rename (K0: Mac == Linux);
  every case keeps its sample ticks and bot outcome.
- `level/no-level-identity` ratchet 91 → 25. Left: 12 src/render district ids (I3), 6 data/audioCues `musicLevels`
  keys (stem bank asset names `music-LN`), 6 data/timeOfDay preset keys L1–L6 (simulated + saved state: needs a save
  migration and moves the fingerprint), data/placedLights D-CURE flood tweak (needs a layout or L10 hook).
- Not counted by the rule, left: activity anchor strings `'l1/look'`, `'l1/walk'`, `'l1/chat'`, `'l1/seat'`,
  `'l1/flowers'` (sim/outbreak; stored in civilian schedules, so a rename moves the digest), the `l1` test API
  (`l1Outbreak`, `l1Stats`, `l1Bot`) and Scene Lab `l1Placement` (debug), CrowdView local `l1Roles` and ViewQa
  `l10Camera` (render, I3), `mission.state.l1` (the L1 package's own state slot).

## Lane A2 outcome (review round 2 N12 + test hygiene, 2026-12-01)

- One sim observer: `SimObserver` (tools/qa/accept/observer.ts) produces the acceptance and the threat observation from
  one hook set (`finishAcceptance`, `finishThreat`; options `acceptance`, `threat`, `paths`, `followersOnly`). Level code
  lives in probes `tools/qa/acceptance/levels/LN.ts` (contract `probe.ts`, registry `registry.ts`, which also owns
  `followerPaceChecks`/`followerCoverageFlags`); generic census helpers in tools/qa/accept/census.ts. Not moved:
  `WaveObserver` (tools/qa/threat/waves.ts) still holds per-level wave sources.
- 81 unreferenced one-off scripts deleted (tools/qa, perf, playtest, scenelab, sim-runner). Kept because a doc names them as a
  procedure: release-ab-handover/mouse/effects and visual-p1-bounds/captures (acceptance-status NEXT steps), r6-l3-kite
  (L3-11 method), lod-pop-probe, lod-standins-negative, l10-q2-negative, probe-baseline, cold-load-time, l8-apc,
  trapped-glass, make-checkpoint/r28-\* (save fixtures README), fix55-l2-visibility (hashed by the fixtures).
- Tests call 49 former private members (20 src files) directly (private modifier dropped, no runtime change); 52 -> 16
  `as unknown as {` casts in tests (left: browser globals, data shapes, GameView view internals).
  Lane S4 restored `private` on all 49 (none is used by production code or tools); tests reach them through one
  test-only seam per module, `testInternals(x)` (the same object typed with the private members it lists), and the
  eslint rule `testSeams/no-test-internals` rejects importing it anywhere but tests/.
- Prettier now covers tools/qa/accept, tools/qa/threat and tools/sim-runner. Still over 100 lines after the expansion:
  checkpointProbe and runL3 (ratchet 333 -> 330 overall).

## Wave 3 F4 outcome (lane B, steering + Unstick, 2026-12-01)

- Bug fixed (own commit): routing scratch aliasing. `seek`/`steerHuman` copy the goal on entry, the scratch points are
  module-private, pack/ring slots are fresh points, `DistrictNavigation.target(position, goal, out)` writes into the
  caller's `out` (tools/qa/accept/observer.ts compares by value now).
- One pocket escape: `Unstick.tryEscape(world, e, nav, reason, policy)` (src/sim/steering/Unstick.ts) replaces every
  direct `escapeCell` walk-out (watchStuck, noRoute, archetype pocket, humanSearch wander walk-out, moveNpc escape cache
  and swept step, Mega Alpha escalation levels 1/2). Reasons pick the window: no-cell / no-route 8 m, no-progress 6 m at
  > = 1.5 m, no-goal 8 m at >= 2.5 m (the wander walk-out kept its window: routing it through no-progress took L7 retry
  > from 2 deaths / 169 s to 8 deaths / 506 s). The 14-entry descriptive strategy table is deleted.
- One failed-route back-off: `Unstick.retryAt(e, tick, strikes)` = 15 + phaseOf(agent, 15), doubled per strike, cap 60.
  Human routes (15 / 30 + 2·phase), archetype routes (every failed request backs off now, not only army approaches),
  moveNpc immediate solves start at the cap (a 15-tick start raised L4 A\* mean 2962 -> 3892, p95 10002 -> 24048).
- Flags read as true (fields stay for F8): `infected.pocketEscape`, `followers.sweptEscapeStep`,
  `followers.corpsePathSearch` (the quarter-circle arc detour is deleted; one bounded swept A\* search), and
  `infected.yieldsFailedRoutes` (now unread). Guards: L8 corgi/door rows and tests/engine/npcs.test.ts (swept step,
  trail walk), L7-05/L7-10 and L5 follower rows (corpse detour), tests/engine/l4-contact.test.ts outside-wire (cached
  route before the pocket escape).
- moveNpc route memory (escape cache, failed-route back-off, companion routeless run) is `EntitySnapshot.steering`
  (src/sim/steering/memory.ts, rebased by npcEntityTicks, hashed, checkpointed) instead of the Npcs id maps (design bug 3
  for Npcs). Pool reuse clears `wideStuck`, `wideFallbackUntil`, `steering` (design bug 2).
- `NavGrid.steer` facade deleted; playtest tooling calls `window.__SS__.steering.route` (testApi). MegaPursuit keepGap and
  Respawn threat push fall back to `goldenAngle(agent)` instead of `dCos(e.id)`.
- Not done (open for a follow-up): one RouteState / one `steer()` driver for steerHuman, seek, moveNpc and the Mega drive
  (they share steerRoute, Unstick and the back-off, but keep their own loops); one stall detector (watchStuck,
  watchWideStuck, MegaPursuit.monitor keep their windows); `navFor` by body radius; the level unjam/recover routines
  (L8 unjamBoarding/unjamEscort, L7 Departure recover, L8 arena recover, L5 teleport, VehicleBody) and the ring searches
  in level packages; Npcs.move facade (F5 removes its callers).
- Pre-existing on F3 too (checked on 2b7f1b34): tests/engine/l4-contact.test.ts "outside-wire routing" (a stalled
  perimeter Alpha, different actor), L1-06 and L1-08 (bounded-path share 80 %) FAIL in qa:accept.

## Wave 3 F4b outcome (lane B2, one steering driver, 2026-12-01)

- One route record: `RouteState` (src/sim/steering/route.ts) is the walking state of every actor component (InfectedState,
  Civilian, Companion, Escort extend it; the Mega keeps one per grid): path/goal/pathIndex/hold/grid, the one back-off
  `retry`, the one stall mark `stall`, the one walk-out `escape`, the straight-view cache `direct`; `routeTicks` rebases
  it on every restore path. Deleted: HumanBrain direct*/stuck*/escape\*/routeAt, InfectedState pathGrid/pathRetryAt/
  wideStuck, EntitySnapshot.steering + steering/memory.ts, the Npcs waypoint scratch.
- One driver: `steer(world, e, route, gx, gz, options)` (steering/steer.ts): escape walk → straight view (cached for
  crowds) → flow field (`only` crowds / `first` far followers) → queued (PathQueue) or immediate bounded route → one path
  follower (sampled look-ahead + bisection) → arrival brake (gain, melee stop, waypoint brake) → stall detector →
  Unstick. Callers keep goal, options and motor only: `steerHuman`/`seek` (ai/infected/routing.ts, courier ring
  detour and stair treads as goal transforms, `giveUp` on 'stuck'/'no-route'), `Npcs.move` (follower goal/pace
  adjustments in `followerGoal`, then steer), MegaPursuit `steerTo` (detailed chase, arena leash) and coarse travel
  (bounded grid, `grid.move` motor), L10 hangarBoundary.
- One stall detector `watchStall` (`moved` and `closing` windows): human 45 ticks / 0.35 m × 2, wide-body closing 240
  ticks / 0.5 m within 10 m (→ admission grid 10 s), Mega `megaAlpha.stuck` window (monitor + monitorCoarse), L8 boarding
  and escort jams 90 ticks / 0.25 m, L7 departure closing `stallTicks` / 0.5 m (mark in the departure snapshot).
- Unstick strategies: `tryEscape`, `clearSpot` (Mega inside a solid; walked as a `free` escape), `forwardCell` (Mega
  coarse look-ahead inside a solid), `nudge` (L8 unjamBoarding / unjamEscort), `retryAt`. `navFor(world, e, purpose)`
  replaces seekNav/followerNav.
- Behaviour notes: every route keeps its visible start cell and advances only to visible next cells
  (`infected.strictHumanRoutes` now unread, F8 deletes it); crowd humans reach a cell at 0.6 m, everyone else 0.12 m;
  archetypes also walk out of a small failed-search pocket; a courier-flow crowd stands instead of searching when the
  field gives no step; the L8 escort nudge retries once per 90-tick window (was every tick after the first window).
- Not moved (reasons): L8BossArenas.recover is the special-attack recovery phase (combat, not stuck handling);
  LevelFiveAftermath.teleport / TrapRescue.relocate are scripted player placements (design: relocation stays with the
  owner of the placement); L7 Encounters / Departure `approaches` (corpse-detour trigger after 30 still ticks) and the L7
  far-follower 8 m route probe + 7-cell flow goal are follower goal selection (F5/F6); L3 navigation and L4 cellar guide
  call `steerRoute` for HUD guide routes, the bot Walker for player input (not actor steering).
- Npcs.move stays as the follower front (`followerGoal` + steer) until F5 moves its ~60 callers onto the follower
  controller.
- Fix found while verifying (own commit): an escape that ended inside the arrival tolerance froze the body until its
  window ran out; the coarse Mega crawled at a third of its pace and L10's complete bot never met it (L10-03 FAIL).
- Measured (complete bot, HIGH, seed 1, long budget; main 9de3df7f → F4b): L1 complete 115 s, 0 deaths; L3 214 s / 1
  death → 294 s / 4; L4 318 s / 7 → 319 s / 6; L5 205 s / 0 → 244 s / 0; L7 146 s / 1 → 301 s / 3; L8 404 s / 1 → 385 s / 0;
  L10 1129 s / 1 → 1192 s / 2. At the 240 s fingerprint budget L3 (complete and retry), L5 complete and L7 complete now
  end at tick-budget (all were complete). Infected that route and walk out of pockets reach the bot more often in L3/L7
  (more deaths, no fresh acceptance failure in L7); L5 is slower at the survivor `look` beat (follower steering).
  Orchestrator decision needed before P3 (tuning is not part of this lane).
- qa:accept early warning (HIGH, `--skip-browser`; main measured the same way): L1 FAIL L1-06, L1-08 (same on main);
  L4 FAIL L4-07 on both, better on F4b (bounded-path share 52.6 % → 75 %, stationary first attack 18.3 s → 11.5 s);
  L7 and L8 0 fresh failures (as main); L10 0 fresh failures after the escape fix (as main; before it L10-02/L10-03
  failed), L10-02 close Mega sections 4, credits at 1293 s. qa:threat for L1/L4/L7/L8/L10 hit the 600 s test budget on one runner on both main and F4b (run
  it sharded in P3).
- A\* expansions (all searches, 240 s complete bot, HIGH): L4 40.4 M (70 k slices, p95 3000) → 17.1 M (43 k, p95 500);
  L8 20.7 M → 27.2 M (immediate NPC solves 12.8 M → 18.5 M: the ally/arena/follower solves in a different fight).

## Wave 3 F5 outcome (lane C, one follower walk, 2026-12-01)

- One follower walk: `world.followers.move(e, target, speed, route, stop, budget, nav)` (src/sim/followers/Followers.ts)
  replaces the `Npcs.move` facade for every follower caller (Allies, Companion, Escorts, defence, survivors, Pickups,
  L1/L2/L6/L7/L8/L9 followers). Goal selection runs in one place, `followerGoal` (src/sim/followers/goal.ts): corpse
  approach, companion contact yield, squad catch-up headroom, resting reaction delay, walking sway, field-fire detour;
  `followerRoute` picks the route policy (corner routing, far flow field, post clearance, companion trail). Civilians,
  morning routines, outbreak flight and the L8 arena animals walk through `walkNpc`/`npcStep` (src/sim/npc/walk.ts, the
  steering call and the body motor). Deleted from Npcs: move, followerGoal, planYield, reacting, sway, navigationFor,
  moveStep. Neutral step: fingerprint 60/60 identical.
- Tracking modes as data: `followers.tracking` is `{ companion, brisk, calm }` of `TrackingResponse`
  ('own' | 'shared' | 'brisk' | 'temperament' | 'leader-moving') instead of the policy enum (L5/L6/L7/L8 rules), 24/24
  identical. Deleted unread rules `followers.companionFlowWaypoint`, `corpsePathSearch`, `sweptEscapeStep`.
- Behaviour change: one corpse approach for every following survivor (was L5-only `followers.corpseDetour`, deleted, and
  the L7 Encounters `approaches` map with its 30-still-tick trigger, deleted). The detour route ends with the goal it was
  planned for and is replanned once the slot moved 1.5 m (without that, stale legs held the L6 column: L6 complete
  missed 240 s). `rules.followers.flowBeyondM` (30 m, was a literal) is the far-flow distance.
- Tried and reverted: folding the L7 far-follower 8 m probe / 7-cell flowNext walk / pocket walk onto
  `Followers.move` (flow field first + Unstick). It made L7 complete faster (160 s) but failed the guard
  tests/helpers/l7Uat.ts checkCorpseCatchup (a packed follower beyond a corpse-closed alley stays 22 m away after 15 s,
  < 18 m required). The L7 probe stays in LevelSevenEncounters (open, see below).
- Not done (open for F6): the level follower goal code still lives in level packages and computes its own slots/pace
  (L6 `follower` column + catch-up ramp, L7 `formationGoal` trail + yieldToCourier + stepAwayFromBiter + far probe,
  L8 `follower`), Companion's follow band/lead/shoulder, Allies regroup and the survivor formation in followers/survivor.ts;
  `FollowPlan`/`Formation` types are still unused; no LevelFollowerHooks.plan yet. Paired fields
  `followers.missionSpeedClamp` and `squad.routesSquad` no longer exist (merged earlier).
- Measured (complete bot, HIGH, seed 1, long budget; F4b → F5): L1 115 s / 0 (same); L2 155 s / 0; L3 294 s / 4 (same);
  L4 319 s / 6 (same); L5 244 s / 0 → 239 s / 0; L6 210 s / 0; L7 301 s / 3 → 222 s / 2; L8 385 s / 0 (same); L9 178 s / 0;
  L10 1192 s / 2 (same). 240 s fingerprint budget: L5 complete and L7 complete end `complete` again (F4b: tick-budget);
  L7 retry ends at tick-budget (F4b: complete); L3/L4/L8/L10 unchanged (tick-budget).
- Baseline re-recorded on the Mac (tiers equal on all cases; L7 cases from the final code, other levels unchanged by the
  L7 revert).

## Lane AD + AD2 outcome (N10, 2026-12-01)

Id-equality branches in src/sim 288 → 2 (behaviour in InfectedDef/ActionDef/vehicle/move data via infectedTraits/actionTraits/vehicleTraits); lint rule catalogIds/no-id-branch ratchet 2. Open: Interactables 'device.l10-roadblock' reach (→ block() option set by L10, F7 lane), route.ts 'infected.alpha' breach (closed by F4b: `infectedTraits(...)?.alpha`, ratchet 1), Damage substring/prefix id matches, Barricades.dps gorilla factor (latent, only runner calls it).

## Lane X3 outcome (review round 2 N7/N9 leftovers, 2026-12-01)

`level/no-level-identity` 13 → 0 and `catalogIds/no-id-branch` 1 → 0; both rules are errors now (baseline entries removed).

- Music: the stem tempos (`data/audioCues.musicLevels`) are `LevelMusic.stems.bpm` in each L1–L6 `views/audio.ts`;
  `installLevelAudio` registers the stem cues (`stemCues(level, bpm)`, bank `music-LN`); `stemBank` lives in
  src/audio/levelAudio.ts and MusicDirector reads the tempo from the level's score (default 120). `stemLevels` deleted.
- Lighting presets L1–L6 are named after their mood: morning, midday, smoky-afternoon, clear-afternoon, sunset,
  city-night (src/data/timeOfDay.ts). Former names resolve through `currentTimeOfDay` (Save.migrate for saved mission
  states in a resume record, Scene Lab spec `time`, `Lighting.set` for test probes). 531 Scene Lab specs under specs/,
  tests/ and tools/ rewritten; docs/reports specs keep the old names (they still resolve).
- D-CURE flood-tower retune: `DistrictGameplay.retuneLight` in src/content/districts/D-CURE.ts (Scene Lab sandboxes of the
  district keep it), read by src/data/placedLights.ts.
- L10 roadblock reach along its face: `Interactables.block(id, wall, { faceReach: true })`, set by the L10 package on spawn
  and on restore (checkpoint and cold resume; save-progression asserts the reach after a cold resume).
- Already gone before X3: duplicate level titles (GameUI and LevelTransition both read `LevelPackage.title`), the
  'defend.convoy' branch and Traffic.convoy.
- Fingerprint: the rename changes `mission.timeOfDay` in L6 complete (set at the subway exit), so base.json is re-recorded;
  compare with the name mapped back: 60/60 identical, strict full (4 local groups). Re-recorded on the Mac: 58/60 cases
  identical to the old base, only the last row (tick 12000) of L6 high/low complete differs.
- Left (not counted by the rule): AudioService loads the `'music-L6'` bank by name for a Mega-pursuit sandbox; `defaultScoreLevel = 'L1'`.

## Wave 3 F5b outcome (one follower controller, 2026-12-02)

- `LevelFollowerHooks.plan(world, e)` returns a `FollowPlan` (data); `followers.step` and `columnStep` are deleted. The
  controller (src/sim/followers/controller.ts, `Followers.follow`) computes slot, pace and target: formation slots on the
  courier's walked trail (`Followers.trail`, CourierTrail) or rows (natural/compressed, walked heading, forward shift,
  regroup slot beyond a distance, blocked fallback), authored slots, one `PaceRule` (`planPace`: base + catch-up ramp +
  cap, courier band), and the reactions a level enables: courier yield, biter flight, stepping round a stationary
  courier, far flow route + probe + pocket walk (followers/farRoute.ts), corpse-closed and body route grids
  (followers/navs.ts), stall nudge and the armed-follower hold. Allies `regroup`/`rampPullback` moved to
  followers/squad.ts. No level identity in src/sim/followers.
- Moved out of levels: L6 lane ramp (2.2 m/s + 0.4/m beyond 1 m, cap 5.2), around-courier step, track fallback (L6 keeps
  its lane geometry via `columnSlot` and the escalator lanes as authored slot data); L7 formationGoal trail,
  yieldToCourier, stepAwayFromBiter, followerNavigation, far 8 m probe / 7-cell flowNext / escapePocket / pocket walk
  (moved as is: tests/helpers/l7Uat.ts checkCorpseCatchup passes unchanged); L8 trail, compressed rows, 0.9 m forward,
  regroup slot, escort unjam, body nav and pace (4.8 + 0.6/m beyond 2 m, cap 6.4; near a moving courier 1.12x/1.2x).
  L8 keeps authored stops (plaza ring, cage wait spots) and the APC boarding (mode 'boarding', lane N).
- Behaviour: L1-L7, L9, L10 sim identical to main (56/60 fingerprint cases). L8 diverges from tick 4800: the separated
  catch-up no longer runs the boarding corpse detour (the shared corpse approach in `followerGoal` covers it), the
  plaza ring and wait spots carry their own blocked fallback. L8 complete bot seeds 1/2/3: 384/382/387 s, 0 deaths
  (main F5: 385 s / 0). qa:accept HIGH --skip-browser L8: 0 fresh failing rows.
- Found while verifying: with fewer than two trail points the rows heading must fall back to the courier's velocity
  (L7's rule); a facing fallback made L7 seed 1 112 s / 0 deaths but seed 3 584 s / 9 deaths (seed chaos, not a fix).
- F5 regressions checked: L7 retry tick-budget at 240 s is seed variance of an unchanged sim (L7 complete seeds 1/2/3:
  222/145/134 s; seed 1 is the slow one), not a follower defect. L2-13 is not a follower issue: in the controlled
  fixture runners 25/27 expose neighbours who react 11 and 23 ticks after first sight (the neighbour turns its head out
  of the cone between polls while the runner accelerates through 2 m/s on the walkNpc motion response); runners 26/28
  stall after 5.8/12.3 m and expose nobody. L5 G-13 unchanged (L5 sim identical to main).
- S6: followers/\*\*, Npcs.ts and LevelSevenEncounters.ts leave the max-lines exception list (updateSurvivor and
  Encounters.update split); lint ratchet 153 -> 151.
- Open: the companion follow band/lead/shoulder (npc/Companion.ts), Escorts and defence follow moves, and the shared
  survivor formation (survivor.ts for levels without a plan) are not yet plans; scripted level walks (L1/L2/L9 beats,
  L7 departure, L8 guards/keeper/boarding) stay with their owners.

## Wave 3 F6 outcome (one boarding service, 2026-12-02)

- `src/sim/vehicles/Boarding.ts` (next to Vehicles, whose passenger primitives it uses; an agent looking for "who puts
  the group into the bus/APC" looks in vehicles, the follower controller only sees the plan mode 'boarding'). One
  `Boarding` per boarding order (`{ vehicleId, handover: 'hide' | 'seat', door, queue, signals?, config? }`), owned by the
  level that starts it: `walk(e)` from the follower plan / companion takeover (queue spot, walk-in through
  `Followers.move`, admission), `advance()` (door step of `hide` members, visible walk-throughs), `watch(roster)` (the one
  stall detector: closing window `stallTicks` → re-route once → visible step-through or hidden move-in; authored `jam`
  window → `nudge` (Unstick); authored `idleTicks` guard), `admitAll` (a level's story fallback), `status(roster)` (HUD),
  `snapshot`/`restore` (ticks rebased). `defaultBoarding` = the L7 cadence (gap 15, door step 36, 6.5 m/s, 1.6 m admit,
  20 s stall). Queue spots: rows from `queue.at` along `queue.back`, `columns` across, the survivor roster slot as the
  stable spot (else the next free one), a spot off the grid falls back to the queue head. `seat` hand-over =
  `Vehicles.boardPassenger` (seat clip), with `approachBesideHull` for the last metres beside a parked transport.
  `seatHidden(world, e, vehicleId?)` is the one "park aboard hidden" primitive. No level identity in the module.
- L7: LevelSevenDeparture keeps the bus ring trigger, guard clearance, departure shot and result; claims/update/queue/
  recover/boardingStatus counting moved. The boarding corpse detour (`corpseDetour` every 15 ticks) is deleted: the
  follower walk's corpse approach covers following survivors. Mission signals stay `l7.survivor-*` (order `signals`).
  Tools read `departure.boarded` / `departure.boarding.state.entering`.
- L8: boardFollower (queue block), unjamBoarding, boardingTarget (corpse detour), approachBoardingSpot, the 5 s stall
  guard and its three clocks, the companion door approach and `l8BoardingPace` are deleted. The zoo supplies a four-abreast
  queue from 1.7 m outside the passenger door, the 90-tick jam window and the 5 s idle guard (authored), and keeps
  `boarding()` and the 10 s driver-seat `admitAll`. Admission at the L7 cadence (15 ticks, was 12 from 2.6 m round the
  door). Marker/anchor writers go through `Mission.setMarker`/`placeAnchor` (neutral, L8 high 3/3 identical).
- L2/L4/L9: their hand-overs (crew and corgi into the fire engine, L4 evacuees inside the convoy buses, L9 APC seating,
  APC→truck transfer, walkers sitting into a truck) use `seatHidden` (L2/L4/L9 high 9/9 identical).
- Not moved (open): the L2 crew walk-in (ally `run` to authored flank spots, sit-down stagger, rear-door lerp) and corgi
  boarding, and the L9 truck walk-in (`walkers`: per-truck spots with far-side fallbacks, the gate detour, spot skipping,
  the 10 s visible fallback walk, the 45-tick sit-down) still have their own walk-in code; L4 boards nobody on foot (the
  courier is seated at spawn, arrival is a scripted unload). Folding them needs per-member queue spots across several
  vehicles (`assign`) and an in-place `hide` step (sit-down clip at the spot, no door lerp); estimate one more lane.
- Measured (merged on main 2559fc61): fingerprint 60/60 cases core-identical to the ST base, tiers equal (L7 boarding
  runs inside the 240 s window and is identical; L8 boarding starts at ~362 s, after it); base.json re-recorded on the Mac
  (only the L7 full-state digests change: departure state shape). Complete bot HIGH, long budget, seed 1 (main → F6):
  L2 155 s / 0, L4 319 s / 6, L7 222 s / 2, L9 178 s / 0 (all same); L8 seeds 1/2/3 383.7/382.5/386.5 s → 381.5/383.4/
  387.2 s, 0 deaths; L8 boarding (first boarding tick → whole group seated) 12.9/12.1/11.8 s → 10.7/13.0/12.5 s.
  qa:accept HIGH --skip-browser (pre-ST tree): L7 0, L8 0, L9 0 fresh failing rows; L2 1 (L2-13, P3 list), L4 1 (L4-07,
  P3 list); L8 globals G-13 (followers 16/41 at 0.91/0.93 in step/escape) and G-22 (tunnel cohort before boarding) were
  FAIL before F6 too (acceptance-status.md).

## Wave 3 F6b outcome (boarding service completed, 2026-12-02)

- `Boarding` now takes what L2 and L9 needed as order data: `spots(e)` (authored spots per member in preference order,
  each with its vehicle; kept while open, else the next open one after the skipped ones), `via(e, spot)` (an authored
  waypoint), a `hide` hand-over without `door` (sit-down in place at the spot; pushed beyond its reach the member stands
  up and walks again) or with `door` + `liftM`/`doorYaw` (door step), `clip` (story clip from admission until hidden),
  `config.fallback` (`walk(e, { fallback: true })`: a visible walk to the open spot with the shortest route, admitted
  within `admitM`, sliding the rest while it sits down), `walk(e, { admit: false })` (walk and wait: the level opens
  admission), a `jam` window that takes the next open authored spot (a single spot is nudged as before), `onAboard`
  (the level's receipt), `attach(state)` / `emptyBoarding()` for levels that keep the
  boarding state inside their own snapshot. `status()` counts members already riding the vehicle.
- L2: the crew and the corgi board Engine 3 through one order held in `state.l2.boarding` (from the alarm): flank spots
  (crew by seat order, the corgi after them), 24-tick admission gap, 24-tick sit-down + rear-sill step (lift 0.65 m); the
  crew walk is the civilian `free` takeover (`boardCrew`), the corgi the companion takeover; admission opens when the
  courier is seated, the corgi's after the crew and 2.4 s. Deleted: the ally `run` to the flank, the stagger loop, the
  rear-door lerps, `companionBoard`/`companionEnter`/`crewBoardFrom` (crew exit height = ground at the exit point).
- L9: the truck walkers board through one order held in `driving.state.walk` (per-truck spots and far-side fallbacks,
  gate waypoint, next spot after 90 ticks jammed, 45-tick in-place sit-down into the nearest truck, fallback walk at
  7 m/s from `fallbackTicks`, admitted within 4 m). Deleted: `walkers` body, `fallbackWalk`, `truckEntering`,
  `fallbackBoarding`, `spotFail/spotSkip/truckApproach`. Dropped: the switch to the nearest open spot after
  `doorWaitTicks` (the kept spot + jam skip cover it). A grabbed walker now waits for its struggle instead of walking.
- L8 HUD "n/m aboard" reads `Boarding.status`. L7: `migrateDeparture` restores pre-F6 mid-boarding checkpoints (boarded,
  entering, door-step origins, walk-throughs, admission clock, stall marks; queue spots re-assigned from roster slots).
- Measured (merged on main 04546573): fingerprint L7, L8 and all other levels identical; L2 diverges from 1440 (alarm:
  crew walk-in) in all six cases, L9 complete from 8280 and retry from 12480 (truck walk-in), L9 empty full digest at 0
  (state shape); every 240 s outcome unchanged; tiers equal. base.json re-recorded on the Mac.
  Complete bot seed 1 long (main → F6b): L2 155 s / 0 → 172 s / 0 (departure tick 1652 → 1653, alarm/boarding
  identical; the delta is later escape chaos: seeds 2/3 173.5/194.3 s (1 death) → 147.6/151.5 s / 0); L9 178.1/178.2/
  178.3 s → same (the countdown ends the hold); L9 walkers evacuated at +706..972 ticks → +536..865 (seed 1). On the
  final merged tree: L2 152.7 s / 0, L9 178.1 s / 0.

## Wave 3 M6b merge (F6b onto F7/F5c, 2026-12-02)

- One rebase mechanism: `rebaseBoarding` and the L2/L9 hand rebases are deleted. The boarding state's ticks are
  `boardingTicks` only; L2 names `state.l2.boarding` in `l2Ticks`, L9 `driving.state.walk` in `l9DrivingTicks`
  (`{ obj: boardingTicks }`), so Mission.restore (L2), the l9 seam and the L9 crash resume rebase it; L7/L8 seams as
  on F7. `Boarding.restore(state)` takes the rebased record. `SnapshotSeam.migrate` (applied by `restoreSeams` before
  the rebase) lets L7 upgrade a pre-F6 departure checkpoint (`migrateDeparture` returns the plain boarding state).
- tests/engine/tick-fields.test.ts: L2 boarding round trip through a checkpoint restore (every stamp keeps its age),
  L9 walk via the l9 seam descriptor (both fail without the descriptor entry).
- Fingerprint (Mac, tiers equal) vs main 7b311469: 50/60 identical; L2 all six cases from 1440, L9 complete from 8280,
  retry from 12360, L9 empty full digest only (state shape). base.json re-recorded. 240 s outcomes: L2 complete 148 s →
  150 s, L2 retry 170 s → 156 s, L9 complete 176 s (same), L9 retry tick-budget (same).

## Wave 3 F5c outcome (follower controller finished, 2026-12-02)

- Every follow move is a FollowPlan run by `runPlan` (src/sim/followers/controller.ts): the shared survivor band is the
  default plan (`sharedPlan`, band.ts; `Followers.follow(e, true)`), the companion's follow is mode `companion` with
  `CompanionFollow` data (band, beside, threshold, shoulder, rider heading, lead, pace; followers/companion.ts), its
  lookout/hide/contact-yield moves, hero escorts (`escort`, cover `hold`) and the defence flight (`scripted`) go through
  `Followers.run`. One PaceRule (`courierK`, `rampFrom`), defence paces as data (`defencePace`), `FollowerDefence.travel`
  → `planned: 'keep' | 'disengage'`. One courier trail: `Followers.observeCourier` (Npcs.update, before any follower)
  records it per `LevelRules.followers.trail` (default 0.5/6/800; L7 0.4 m, L8 reset 4 m); `Companion.trailPoint` and
  the per-plan trail recording are deleted (`CourierTrail.ahead`, 2 m look-ahead).
- Fingerprint (merged on main 04546573, Mac, tiers equal): 52/60 identical to main; L1-L6, L9, L10 identical (companion,
  escort, defence and band moves are sim-neutral). L7 complete/retry diverge from tick 120, L8 from 5640/5760: the one
  continuous trail (L7's formation trail was recorded only while its plan ran, the companion's separately at 0.5 m; L8
  only while its plan ran). 240 s: L7 complete 108 s → tick-budget, L7 retry 102 s → 122 s; L8 tick-budget (same).
- Long complete bot (HIGH, merged tree): L8 seeds 1/2/3 383.7/383.9/386.3 s / 0 deaths → 388.4/377.4/376.4 s, deaths
  1/0/0. L7 seeds 1/2/3/4 109/145/133/145 s, deaths 0/1/1/1 → 279/147/167/145 s, deaths 4/1/2/1: seed 1 and 3 slower.
  A 0.5 m L7 trail gave 159/crash/312/120 s and broke the L7 pharmacy no-pop check (6.7 m/s step), so L7 keeps 0.4 m.
  Open: L7 seed-1 regression (candidate: L7 trail slots read only points recorded since its formation became active).
- qa:accept HIGH --skip-browser (pre-F6 tree, same F5c code): L7 0, L8 0 fresh failing rows; L1 2, L3 3, L5 2 (those
  sims are identical to main, so the rows are main's); L10 run cut (sim identical to main).
- Found: `PropThrows.positionSpecial` (src/sim/ai/PropThrows.ts ~516) writes `spatial.set(f.objectId)` for a thrown
  object entity that was already deleted; `HitQuery.melee` then reads an undefined entity (TypeError, L7 seed 2 with a
  0.5 m trail). Not fixed here.
- Still outside the controller: scripted level walks (L1/L2/L9 beats, L7 departure, boarding), ally tactics (Allies.ts
  `a.run`/`a.follow`), the companion's fetch.

## P3 re-measure list (collected 2026-12-02)

- Complete bot: L3 4 deaths / tick-budget (since F4b), L7 retry tick-budget at 240 s (since F5).
- L5 G-13 follower pace (survivor 12 seeds 2/3: 0.94/0.905; survivor 28 already failed) and L5-05 bounded reach 1/3 seeds.
- L2-13 panic propagation (controlled fixture: runners 26 and 28 have no reacting neighbours) — fresh FAIL on F5 (outbreak flight/activity now walkNpc).
- L1-06/L1-08 bounded-path share 80 % (since wave 1/2), L4-07 first attack (11.5 s after F4b).
- L4 outside-wire: real stall of a crawler between a solid large corpse and the convoy bus (lane VR diagnosis) → lane ST.
- vehicle-contact ram fixture: fixed by VR (drive start frame 40; jitter fix 450611eb changed runner speeds).

## Lane ST outcome (solid-pinned stalls, 2026-12-02)

- Bug (lane VR diagnosis): an L4 crawler on an army route stood 15 s wedged between a solid Alpha corpse (actor radius 1)
  and the parked convoy bus. Its grid route does not know the corpse, the solid registry rolled every step back, and
  archetype `seek` had a stall window only on the wide grid.
- Fix in the one steering core: `SolidRegistry.pinned(id)` (the last commit rolled the step back against a solid large
  corpse) and `steer` samples a pinned stall window (`pinnedStall`: 2 × 30 ticks under 0.2 m) for every caller without
  its own window while it walks a grid route (a body pressing toward a goal in straight view is at a fight's front, not
  lost). On a fire Unstick walks it out; `tryEscape` now also asks the solid registry (`SolidRegistry.clearLeg`: statics,
  hulls and solid corpses; a body touching a corpse may walk along or away from it, never deeper) and prefers an exit from
  which the route waypoint lies past the corpse. The Mega passes `stall: null` (its own monitor). Wide bodies switch to
  the admission grid only on their own wide window, not on a pinned stall.
- Not done: solid corpses as NavSet blockers. A walk-out is enough to stop the stand-still, but a route through a wedge
  stays a route through a wedge: the body can walk back into it and stall again (unit fixture: wall end + corpse). Real
  corpse-aware routing would need blockers set when a large body dies, re-announced after checkpoint restores and chunk
  rebuilds, and a clearance-inflated 2 × 2 m box that also closes gaps the round body leaves open (breach mouths). Open
  for a routing lane if the PO sees loops.
- Tried and dropped: the pinned window for every steering caller (also straight-view goals, also static rejections).
  509 pinned stalls in one L4 run, crowds churned round the corpses at the line and jammed the god-mode complete bot at
  the collapse (timeout at 520 s); counting statics also turned pressing on closed barriers into walk-outs.
- Measured: fingerprint re-recorded on the Mac (tiers equal on all cases). Diverging cases (first tick): L1 retry 5640;
  L2 complete 5520 / retry 4680; L3 complete and retry 2280; L4 complete 4440 / retry 4200; L6 retry 13440; L7 empty
  1440, complete and retry 1920; L9 complete 7080 / retry 11400. L5, L8, L10 identical. 240 s outcomes: L3 retry and L7
  retry tick-budget → complete; every other case unchanged.
- qa:accept `--skip-browser --tier high`: L4 1 fresh failing row, L4-07 (known since F4b: bounded-path share 51.2 %, committed
  main report 50 %; stationary first attack 11.48 s, P3 list 11.5 s), 17 incomplete; L8 0 fresh failing rows, 11
  incomplete; checkpoints control identical (L4 6, L8 15 clauses). tests/engine + tests/shared 187/187 (l4-contact green).

## Wave 3 F7 outcome (one tick rebase rule + factory reset, 2026-12-02)

- One rule (src/core/ticks.ts): a field declared `tick` moves by the restore delta iff `0 < v < MAX_SAFE_INTEGER`;
  `notTick` marks a tick-named field that is not a sim tick (search probe indices, chunk sleep bookkeeping, the L10
  assault clock `nextAssaultAt`/`lastAssaultAdmission`, Mega `tick`). The guard zoo (always/truthy/defined/gt0/gte0/
  belowMax/manual/skip) is gone. The sim clock starts at tick 1 (`SimWorld.tick`), so a stamp is never 0 (the L8 "breach
  at tick 0" special case and the active-step-only `started` shift are gone).
- Declared once: `entityTicks` (src/sim/world/types.ts, every component; human brain `humanBrainTicks`), applied by
  `rebaseEntity` (src/sim/world/rebase.ts) on every path: Mission.restore (once, on the checkpoint clones), chunk
  wake-up and chunk load, transport handover, L9 crash resume. Mission state: `missionStateTicks` + the controller's
  `stateTicks` (L1-L6 level states), rebased when the state is assigned. Seams: `SnapshotSeam.ticks`, rebased by
  `restoreSeams(delta)` (outbreak, Mega pursuit, chunks, L7 departure/encounters, L8 zoo + arenas + open doors +
  boarding, L9 crash/driving/set pieces, L10 encounters; `Boarding.snapshot` is the state, `boardingTicks`).
- Bugs fixed (leaked / omitted / double): previously unshifted on a retry: combat reaction + shield break, vehicle
  explode/recover/impact stall on rebuild, slot `lastFuelUse`, ashDeath, noiseTarget, speedBuff, hearing lure, barricade
  hit, bicycle lock/bump, hazard fuse/active/spread, burning, toy until/rearm, locomotion, player survivor vitals timers,
  traffic yield, the whole human brain (seen, pause, cue, ignore, search) except L6's two hand shifts, civilian survivor
  found/brisk/pace, story start, zoo animal activity, ally follow spacing, companion contact/let-pass/warn, infected
  chargeStep/vault/spearhead/provoked/downedAt, mission subtitle + run-out, outbreak `started` (shifted, then overwritten
  unshifted by the seam load), L1 rushAt/firefighterNext/labExit.next, L2 keep-back/run-kid/companion enter/say, L3
  lost/alpha, L4 breach announce/open, L6 say/stray/wait flips/spawn log, L8 arena dive/zone + lastJoinCue + driverAt,
  L10 pacedPress/farm scare due/roadblock foot fights/finale entry next. Double shifts: L9 crash resume (retry list +
  Npcs.restore again; it now rebases only the saved record's entities once), L10 encounters (live retained values were
  merged before the rebase). Discarded-timeline transients dropped: L4 `breakRadioAt`, L8 arena strays; L7 arrivals keep
  the restored (rebased) record.
- Factory reset: `resetInfectedState` turns a pooled record into exactly a fresh `pooledInfected()` (no transient key
  lists; a reused human brain is rebuilt). Dead revive fields (directTick/stuckTick/stuckCount/routeAt/escapeUntil) deleted.
- Tests: tests/engine/tick-fields.test.ts covers entities, mission/level states and every seam snapshot (fails on an
  undeclared tick-named field), plus a per-level round trip (checkpoint at 600, restore 301 ticks later: every set tick
  field of the restored entities, mission state and seams keeps its age; 10/10).
- Measured: base.json re-recorded on the Mac, `--tiers-equal` all equal; every case moves from its first sample (clock
  phase). 240 s outcomes (high; low identical): L3 retry complete -> tick-budget; L7 retry complete at 202 s (was 102 s);
  L1 retry 142 s (116 s); other cases keep their outcome (times move with the clock shift: L2 complete 148 s (172 s),
  L5 complete 226 s (238 s)).
- qa:accept `--level L3 --skip-browser --tier high` (L3 retry outcome changed): 3 fresh failing rows L3-02 (wave 2
  admissions 34/35), L3-07 (segment-1 officers fixture: player damage/deaths now > 0), L3-11 (attack rate 47-53/min on
  seeds 1-3, target 3-40), plus G-13; 13 incomplete; checkpoints control identical (6 clauses PASS). The committed
  comparison report is LOW, so the rows need a main HIGH run to attribute (open, orchestrator).
- Open: tests/engine/l4-contact.test.ts "outside-wire routing" fails again: 3 bodies (ids 351/356/369) stand still 5 s
  inside the west breach mouth (x ≈ -36.3, z 3.8-6.8). It passes with the old hand reset lists; keeping only the keys
  initRecord re-sets (heardTargetId, hitByPlayer, pathGrid, armyApproach, downedAt) also passes, i.e. the trajectory
  is sensitive to the record's key order, not to a leaked value (a fragile row, see "Known pre-existing failures").
  save-progression "L1-L10 starts clamp" timed out remotely (31.7 s > 30 s); green locally.

## Wave 3 F7b outcome (F7 follow-ups, 2026-12-02)

- l4-contact "outside-wire": not a key-order effect (traces of the F7 reset and the "keep initRecord keys" variant were
  state-identical and both failed). Root cause: `spawn` built the human brain (`initHumanBrain`: speed-tier phase from
  `ordinalOf(e)`, wander speed/pause from `agentRng(e)`) before `agentKeys.assign` gave the pooled record its new identity.
  Pre-F7 the brain read the previous life's agent; after the F7 factory reset every brain read `unkeyed(0)`, so all
  runners shared one speed. The identity is assigned first now (src/sim/ai/infected/pool.ts). That exposed a real stall:
  an Alpha in the outer west breach mouth had no wide-grid route (mouth narrower than the wide clearance; the wide stall
  window only fires within 10 m of the goal); a wide `no-route` now uses the existing `wideFallbackUntil` admission grid
  (routing.ts). Tests: tests/engine/infected-pool-reset.test.ts (a pool-reuse fight is identical with every pooled record's
  keys inserted in reverse order; brains keyed by their own ordinal, no previous-life leak — fails on F7).
- Live-save resume continues the saved clock (`continueClock`, src/sim/world/rebase.ts; Mission.loadResume and the L9
  crash resume). Test: tick-fields "live-save resume round trip" L1-L10 + L9 crash.
- Controller state outside the snapshot from one factory: L3 `freshRetry`, L4 `freshPending`, L8 arenas `freshRuntime`,
  L9 `freshEvacLedger`, L10 `freshDeath`; L7 sets built from the record. Remaining restore-hook assignments are snapshot
  restores/migrations (L8 zoo `openDoors`, `lionUntil`/`outlets`), a physics handle (L7 blocker) and a service cache (L8
  `boardingService`).
- Campaign save v3: `migrateResumeSeams` (L10 `pressureTick` dropped, boarding `{state,tick}` unwrapped, L8 door tuples →
  records) on the v2→v3 step and for QA fixture resume records; test decodes the real pre-F7 L10 fixture and resumes it.
- base.json re-recorded on the merged tree (Mac, tiers equal). 240 s outcomes vs main: L3 complete and retry now
  `complete` (main tick-budget); all other cases keep their outcome (times move: L2 complete 216 s, L7 complete 144 s /
  retry 214 s, L1 114/116 s).
- The L10 coarse Mega pursuit fixture (infected-ai) runs god mode: a runner now killed the parked courier and the death
  retry replaced the Mega record the test held.
- L3 HIGH acceptance attribution: main before F7 (04546573) HIGH `--skip-browser` also reports 3 fresh FAIL rows and 13
  incomplete (row ids not pulled from the runner) → the rows are not caused by F7; P3 list. F7b HIGH: L3 2 fresh FAIL / 14 incomplete (F7: 3); L4 complete bot `complete`, fixtures 11 clauses 0 errors (summary pending at hand-in).

## Wave 3 F5d outcome (followers finished, 2026-12-02)

- L7 "regression from F5c" (one continuous courier trail): not a follower defect. A per-formation trail window (a trail
  formation reads the trail from where the courier stood when it began, restarting after a `resetM` jump; checkpoint
  kept the window) reproduced the pre-F5c formation trail almost exactly (L7 complete identical to the F7 base up to a
  1e-5 m slot difference at tick 190, from the finer trail spacing while no formation ran). The L7 complete bot is
  chaotic: a 1e-5 m change moves a seed between ~110 s and 300-900 s, and every slow run is a death cascade on the
  corridor run (each death restarts at x≈270 with 100-190 infected chasing; the run is a damage race).
  Long complete bot, L7 seeds 1-16 (sum time / deaths): pre-F5c 04546573 seeds 1-10: no cascades (seed 5 crashed, the
  PropThrows bug below); F7 base 1fa3723d (F7, no F5c) 3112 s / 30 deaths (seed 3: 909 s, 13 deaths); main bc85b466
  2841 s / 26; window 2693 s / 22. After merging F7b (main 6535d188), seeds 1-24: main 3823 s / 31 deaths; window
  4418 s / 48 and one collision-invariant failure (seed 16, `l7.bus-clearance` 0.64 m penetration, actors 584/583).
  The window was reverted (commits 70678e96, 15e5a86a): the slow seeds since F5c come from F7's retry timing (correctly
  rebased timers make a restarted corridor run harder; F7 base without F5c already cascades) plus seed chaos.
- PropThrows: a thrown object whose entity is removed in flight (a living missile released by the pool when it died, a
  body unloaded with its chunk) now ends its flight, and positioning never re-adds a missing entity to the spatial index
  (`removedInFlight`, `placeThrown`). Reproduced on 04546573 L7 seed 5 (runner 276 thrown by Alpha 249, released at
  tick 2264, HitQuery.ray TypeError). tests/engine/thrown-object-lifecycle.test.ts fails without the fix.
- Follow moves outside the controller: the ally squad follow (`squadRegroup`, every `a.follow` regroup in Allies.ts) is
  the controller's `squad` plan (`FollowPlan.squad`), the companion's fetch a `companion` slot plan. Run orders
  (`a.run`), firing-position steps, combat moves and scripted level walks stay `Followers.move` walks; the rule is in
  src/sim/followers/README.md.
- Measured on the merged tree (main 6535d188): fingerprint compare against the committed base.json 60/60 identical,
  tiers equal (the squad/fetch plans and the PropThrows lifecycle are sim-neutral on every case; base.json unchanged),
  so L7/L8 bot numbers, 240 s outcomes and qa:accept equal main's. L8 seeds 1-3 (window variant, pre-F7b tree):
  417.9/381.2/377.0 s, deaths 2/0/0 vs main 412.4/393.8/367.4 s, 2/0/0. tests/engine + tests/shared remote: 29/32 files;
  l4-contact (known, 300 s timeout), navigation and save-progression timed out at 30 s on a loaded runner and pass
  locally (with checkL7Navigation/checkCorpseCatchup and the L7 pharmacy no-pop check).
- Open: the `l7.bus-clearance` penetration (seed 16 above, a collision-invariant failure); the L7 corridor death cascade
  on retries (P3: bot fragility vs F7 retry timing; is a restarted corridor run fair?).

### P3 additions (2026-12-02)
- L7 complete bot is chaotic after F7 (seeds 1–24: 3823 s / 31 deaths on 6535d188): courier dies on the corridor run, restarts at x≈270 with 100–190 infected chasing, dies again → judge fairness of the corridor restart after death.
- `l7.bus-clearance` writer: 0.64 m penetration (actors 584/583) seen on seed 16 (window variant) — check on main.
- L3 HIGH: 2 fresh FAIL rows remain after F7b (pre-F7 main also failed) — name and fix.
## Wave 3 F8 outcome (bug-fix flags, story mechanism, quality/sim split, 2026-12-02)

- Deleted bug-fix flags: `infected.pocketEscape`, `infected.yieldsFailedRoutes`, `infected.strictHumanRoutes`,
  `contact.emergingSolid`, `contact.column` (the whole `contact` group; all unread since F2/F4/F4b),
  `world.playerSupportWhenDisabled` (the courier's ground support now holds while her locomotion is disabled in every
  level; `KinematicController.supportWhenDisabled` deleted). `followers.rejectedMomentumStep` (the L7 `'departure'` step
  id) became the contact hook `keepsResolvedMomentum` (L7).
- Mission state: `deadlineTicks`, `killedBosses` and `StepState.kills` deleted (the L10 cure resume migration drops them
  from older saves); `step.events` counts only the `type:actor` keys the graph's event triggers name.
- Quality change (orchestrator decision 2026-12-01): `Game.applyQuality` / `GameUI.applySettings` no longer call
  `chunks.update()` / `npcs.resetAmbient()`; the sim-runner quality hook, the invariants world, l6Bots, the performance
  fixture and the player test dropped the same calls. `Npcs.resetAmbient` and `world.noAmbientCast` (its only reader)
  deleted. Before, an auto-quality change mid-level re-raised the ambient target to the table density after a level had
  set it to 0 (e.g. L9 without an outbreak).
- One story mechanism (src/sim/missions/story.ts): `storyShot(world)` returns the running mission cinematic
  (`MissionDef.cinematics`, pauses the sim; `followsCourier` is cinematic data now) or the controller's live `story()`
  shot (L1 beat, L2/L4 ride, L7 departure with camera and closing score, L8 departure, L9 crash with camera, L10
  epilogue). Input lock (`deriveStoryLock`), HUD hiding (`storyHidesHud`), the story camera (GameView, one path), the
  caption (MissionUI) and the closing music (AudioService) read it. Deleted: `LevelWorldFlags.storyLock`, presentation
  `camera.shot` / `camera.cinematic` / `cinematicFollowsCourier`, `ShotPose`, `LevelEightZoo.cameraPose`.
- M4 leftovers: `respawn.megaKillPersistsAcrossRetry` -> `MegaProfile.killSurvivesRetry`; timeOfDay shadow filter value
  `'crossing'` -> `'soft-open-ground'`. The other M4 items were already closed by T2 (npcTable, fogZones,
  clearExitAnchor, mega.profile/arena, GunPlacement shield, FollowerTracking values).
- Open (item 6, single-level LevelRules fields): LevelRules has 108 fields; 88 are set by exactly one level
  (L1 6, L2 3, L3 10, L4 17, L5 13, L6 7, L7 8, L8 7, L9 3, L10 14), `followers.flowBeyondM` by none (a follower
  constant). Not moved in F8: many readers sit in steering/followers/allies files owned by the concurrent ST2/F5d lanes,
  and each move needs a hook or package-owned behaviour per field. Follow-up lane per level group after ST2/F5d merge.
  L4 (17): director.characterCaps/frameMarginM, props.wireGroup/wireClimbers, infected.wideClearanceM/authoredApproach/
  pressMarksArmyApproach/contactBiteOnMove/courierRingSlots/nativeContactArchetypes, outbreak.nativeInfectedModels/
  clearsStaleCower/refugeDoors/keepsDownedHorde, allies.perimeter/civiliansGuardHaven/releasesRunAtPost. L10 (14):
  director.rocketZoomFrame, companion.rejoinNeedsSight, mega.profile/arena/reducedGap/keptAtCheckpoint,
  infected.concealedPathCost/concealedSightM/strictDirector/clearedInfectionCures/authoredAssaultCharges/pounceRangeM/
  releasesOutrunChasers, respawn.retryMercy. L5 (13): perception.closeAwarenessAll/hearingM/hearingFloor,
  followers.startDelayScale/temperament/swayM/briskSkipsSway/escortCombat, companion.contactYield/yieldTicks,
  infected.shotRushM/alphaRetargetsByHearing, outbreak.armsSurvivors. L3 (10): squad.catchUpCapMs/aimsWhileFollowing,
  companion.leadUnderThreatS, infected.sprinterEvery/farCrowdSlots, allies.escortSquad/tracksCourierStep/restingDeck/
  compound, respawn.threatDelayS. L7 (8): world.districtWallThicknessM, followers.brakeTracking/groupNature,
  infected.alphaHpScale/shotHearingM, outbreak.knockedFollowersWait, allies.runsWithLeader/closeThreatPriority. L6 (7):
  world.anchorPowerGroups, perception.playerPriorityM, weather.fogZones, props.serviceGate/raisedSlots, allies.column,
  respawn.keepsFocus. L8 (7): perception.shotAwareness, companion.leadMovingS/minPaceMs/farRouteBudget,
  infected.gatePress/answersCourierShots, outbreak.animalActivities. L1 (6): props.clearExitAnchor/alarmsArmOn,
  combat.playerMelee, outbreak.infectedCrowdModels/noiseEvents/retiresFarInfected. L2 (3): world.keepsAftermath,
  props.rejectsDisplacedOnRoads, outbreak.contagiousPanic. L9 (3): props.keepsUnknownPushables, infected.routeBudget,
  vehicles.offRoad.
- Fingerprint (Mac, 60 cases, vs base.json of 6535d188): the flag + quality commits (e25c61ad) moved 22 cases (L1–L5 22/30,
  L6–L10 16/30 identical). Attribution: the flags-only commit (b3912ea3) already moves L6/L8/L9 retry and L8 complete
  (first tick after the scripted retry death at 3000 or a stun: a dead, stunned or pinned courier now keeps the ground
  hover in every level; L2/L3/L4 complete move the same way); L9/L10 empty from tick 1 and L9 complete at 360 come from
  dropping the extra load-time `chunks.update()` (D-CROSSING/D-CURE are the streamed districts). Mission state shape,
  story mechanism and M4 commits are neutral: with deadlineTicks/killedBosses/step kills+events projected out of the hash
  on both sides, e25c61ad and c4b14760 are 60/60 identical (core and full digest). base.json re-recorded on the Mac
  (--tiers-equal: all cases equal); every case keeps its 240 s outcome.
## Lane ST2 outcome (pending immediate route searches, 2026-12-02)
- Bug (lane PN): `steer`'s immediate solve treated a budget-exhausted A* search as a failed route (strike, 60-tick
  back-off), and NavGrid.search resumes only from the same start cell while the body kept moving, so long routes were
  found only when the body got pinned. PN's `fleeRouteBudget = 12000` workaround (Outbreak flee/fleeHaven) is deleted.
- Fix in the one core (steering/steer.ts, route.ts): `RouteState.pending {from, to, since}` (descriptor in `routeTicks`,
  cleared by `dropPath`). A partial search is pending (result `waiting`, no strike), resumed from its anchor start cell
  wherever the body walked, toward its goal cell while the goal stays within 2 m; the old cached route stays walkable
  meanwhile (searches write into a scratch). Failure = exhausted search, a resumed search that started over (grid
  revision changed under its frontier), or 4 pending calls; a failed pending search backs off once per call it spent,
  so a hopeless search costs no more budgets over time than one failed call per back-off. A found route keeps serving a
  goal cell that moved within 2 m. `steerRoute` (bots, L4 cellar guide, far routes) is unchanged in behaviour.
- Bugs found while verifying (own commits): a recovering infected stood up inside a living body (L4 collision invariant,
  writer cleanup.separation) → get-up relocates to the nearest clear spot within 1.5 m or waits (bodies.ts); a brainless
  archetype answering a noise stood `attracted` forever (only the Alpha consumed `investigate`) → it walks to the heard
  point and idles after `until` (archetypeBrain.ts; l4-contact outside-wire stall, riot 335). L8: Hale's retreat, the
  door staging, the arena gate wait and escort posts aim at the reachable cell nearest the authored point.
- Tests: steering-pending (moving start, budget 200, found on the 4th call, no strike), steering-solids (get-up gap),
  infected-investigate. tests/engine + tests/shared: 214/217 on a loaded runner (3 timeouts); the 3 pass locally.
- A* expansions per tick (complete bot HIGH 240 s, vs main 6535d188): L4 mean 1066 → 1480, p95 3713 → 6000 (the crowd
  PathQueue 500-lane: 7.1 M → 11.1 M, archetypes that now answer noises route); L8 1516 → 2180, p95 4115 → 6315 (L8
  ally runs, Allies.ts runBudget 48 k: frontier lost to grid revision churn every few ticks; bounded by the scaled
  back-off).
- Fingerprint re-recorded (runners, tiers equal). Divergence (first tick, high = low): L1 600, L2 4200/4080, L3 1560,
  L4 240, L5 120, L6 4080/7800, L7 120 (also empty), L8 1320 (also empty), L9 6000/10200, L10 2880. 240 s outcomes: L1
  retry 116 → 128 s; L2 216/210 → 194/188 s; **L3 complete/retry complete 214/238 s → tick-budget** (completes at 420 s
  budget, 5 deaths vs main's 2); L5 218/234 → 212/226 s; L6 208 → 196 s; L7 144/214 → 184/164 s; L4 complete stays
  tick-budget (was mission-failed before the get-up fix); others unchanged.
- qa:accept HIGH `--skip-browser`: L2-13 PASS; L2 fresh FAIL L2-11 (chasing 11/53 = 20.8 % > 20 %; main 10/54 = 18.5 %)
  while main's fresh FAIL L2-12 (attack rate 31.3 > 30) passes; L4 only L4-07 (as main).

## Wave 3 LR1 outcome (L1–L5 single-level LevelRules fields, 2026-12-02)

- Rule: `LevelRules` holds a shared concept's number or switch that every level has (the default is the world without a
  level); a behaviour or value only one level has is a `LevelSimHooks` member in that level's `hooks.ts`, which the
  shared reader asks (absent = the old default). `src/levels/README.md` lists the members per concept.
- Moved to hooks (42 fields): L1 `layout.clearExitAnchor`, `props.alarmsArmOn`, `damage.courierMelee` (was
  `combat.playerMelee`), `civilians.infectedCrowdModels`/`noiseEvents`, `infected.retiresFarInfected`; L2
  `layout.keepsAftermath`/`rejectsDisplacedOnRoads`, `civilians.contagiousPanic`; L3 `followers.squadCatchUpCapMs`/
  `squadAimsWhileFollowing` (the `squad` group), `companion.leadUnderThreatS`, `infected.sprinterEvery`,
  `infected.farCrowdSlots` (absorbs the old `crowdSlotsSuspended` hook), `allies.escortSquad`/`tracksCourierStep`/
  `restingDeck`/`compound`; L4 `props.wire` (was `wireGroup` + `wireClimbers`), `infected.wideClearanceM`/
  `pressMarksArmyApproach`/`contactBiteOnMove`/`courierRingSlots`/`nativeContactArchetypes`/`keepsDownedHorde`,
  `civilians.nativeInfectedModels`/`clearsStaleCower`/`refugeDoors`, `allies.perimeter`/`civiliansGuardHaven`/
  `releasesRunAtPost`; L5 `perception.closeAwarenessAll`/`hearingFloor`, `followers.sameTemperament` (inverse of
  `temperament`)/`briskSkipsSway`/`escortCombat`, `companion.contactYieldTicks` (was `contactYield` + `yieldTicks`),
  `infected.shotRushM`/`alphaKeepsTargetOnHearing` (inverse of `alphaRetargetsByHearing`), `civilians.armsSurvivors`.
- `followers.flowBeyondM` -> `FLOW_BEYOND_M` in src/sim/followers/goal.ts.
- Kept as shared concepts (every level's system reads them, L3/L4/L5 only tune them): `perception.hearingM`,
  `followers.startDelayScale`, `followers.swayM`, `director.characterCaps`, `director.frameMarginM`,
  `respawn.threatDelayS`.
- Left: `infected.authoredApproach` (L4) — read in src/sim/ai/infected/routing.ts (lane ST2); move it to a hook after ST2.

## Wave 3 LR2 outcome (L6–L10 single-level LevelRules fields, 2026-12-02)

- Same rule as LR1. Moved to hooks (32 fields): L6 `layout.anchorPowered` (was `world.anchorPowerGroups`),
  `props.raisedSlotY` (was `raisedSlots`)/`serviceGate`, `perception.courierPriorityM` (was `playerPriorityM`),
  `weather.fogZones`, `allies.columnRetreat` (was `allies.column`), `respawn.keepsFocus`; L7
  `followers.brakesUntracked` (inverse of `brakeTracking`)/`hurried` (inverse of `groupNature`),
  `civilians.knockedFollowersWait`, `allies.runsWithLeader`/`closeThreatFirst` (was `closeThreatPriority`),
  `infected.shotHearingM`; L8 `companion.leadMovingS`/`farRouteBudget`, `infected.gatePress`/`answersCourierShots`,
  `civilians.enclosureActivity` (was `outbreak.animalActivities`); L9 `props.keepsUnknownPushables`,
  `vehicles.floorSpeedCapMs` (was `vehicles.offRoad`; the district/asphalt test lives in L9); L10
  `infected.rocketZoomFrame` (was `director.rocketZoomFrame`)/`strictDirector`/`outliveClearedInfection` (inverse of
  `clearedInfectionCures`)/`assaultCharges` (was `authoredAssaultCharges`)/`releasesOutrunChasers`,
  `sight.concealedPathCost`/`concealedSightM`, `companion.rejoinNeedsSight`, `mega.arena`/`trailGapM` (was
  `reducedGap`)/`keptOnRestore` (was `keptAtCheckpoint`), `respawn.mercy` (was `retryMercy`). New hook groups: `props`
  members, `weather`, `vehicles`, `mega`. The LevelRules groups `vehicles`, `outbreak` and `allies` are gone.
- Kept as shared concepts (the shared system applies them in every level; L7/L8/L10 only tune them):
  `world.districtWallThicknessM`, `perception.shotAwareness`, `companion.minPaceMs`, `infected.routeBudget`,
  `infected.alphaHpScale`, `infected.pounceRangeM`, `mega.profile`.
- Nightly tests/nightly/campaign.test.ts fails on main (authored pursuit links clear static colliders: cure-route-25→26 decor-cure-vignette-r4-road-8, cure-route-40→43 l10-setpiece-sinkhole) — L10 authoring/collider P3 item.

## Lane V3 outcome (review round 3 R5/R6/R7/R9 + m4, 2026-12-02, WIP handed to Codex)

Done (behaviour-neutral; fingerprint 60/60 identical before the main merge; qa:accept --skip-browser HIGH L2 and L8
before/after JSON identical apart from hash/revision fields):
- R5: one headless loader `tools/sim-runner/load.ts` (`loadLevel`, `loadMission`, `compositionLayouts`, `readPublicJson`)
  on `loadLayouts` + the package `carryIn`/`reservedIds`/`onLoaded`; loadL1..loadL6 deleted; tests/qa/invariants/world.ts
  uses it (no hand-coded carry-in); player.test and roof-audit read layouts through it.
- R6: per-level rows `tools/qa/acceptance/levels/LN/rows.ts` registered in `levelRows` (registry.ts); evaluate.ts keeps
  the shared rows (`RowContext`). The level-named accept modules live in the level folders (l1-spread → L1/spread.ts,
  l3-* → L3/, l4-fixtures → L4/fixtures.ts, l5-* → L5/, l6-* → L6/, l7-* → L7/, l8-* → L8/).
- R9: threat l3*/l4-hold, r6-l3-kite, fix55-l2-visibility, l4-boundary-refuge → level folders; observer hash walks the
  level folders recursively (rows.ts excluded). Deleted l1Route.ts, l10-q2-negative.ts, zoo-s3-capture.ts, NpcPatrol.ts
  and the 5 dead test helpers (m4).

Open (next lane):
- R6 rest: tools/qa/accept/fixtures.ts `runFixtures` still branches per level (keep the per-level check order: a
  per-level fixture plan table); tools/qa/threat/waves.ts WaveObserver L4/L6/L8/L10 branches → per-level wave hooks on
  the probes (verify with qa:threat). evaluateSeed is still 274 lines (shared rows; split it).
- R7 not started. Note: the page observers are serialized with `fn.toString()` but import level internals (l9Of,
  l7EncountersOf, l6Of); those references cannot resolve in the page. Pass the threat windows (threatSteps/threatPhases)
  as a JSON argument; the browser fight predicate today differs from the native windows (L10 charge-active vs step/hold,
  L9 always), so changing it changes browser fight-frame selection: needs one browser run to confirm.
- R9 rest: bots in one place (src/debug/bot vs tools/sim-runner/lNBots wrappers); tools/diag l*-files, tools/l5|l6|l9,
  tools/q249, tools/scenelab level scripts; one input-recording format (m6).
- Pre-existing failures (same with the old loader): contract.test "3 scripted actors" (L6/low seated pose bench) and
  "6 objectives" (L4 ride/quartermaster/hide/bar marker suppressed at activation).
## Lane V2b outcome (R10/R2 view leftovers + CT renames, 2026-12-02)

- `catalogIds/no-id-branch` 115 → 0 in src/render, src/ui, src/audio, plus the 33 in src/render/assets after SC's move (its
  temporary `ignores` is gone); the rule is an error for src/sim and all view code now.
  New rule `catalogIds/no-id-match` (warn, ratchet 9) catches the same branch written as a match: `startsWith`/`endsWith`/
  `includes`/`indexOf`/`test`/`match` with a specific catalog id (`'bld.gym:'`, `['weapon.bat', …].includes(id)`) and regex
  literals naming ids (`/^infected\.(lion|zebra)$/`). Kind and namespace tests (`'veh.'`, `/^bld\./`, `'upgrade.perk.'`) are
  not flagged. View matches 25 → 0; sim matches 16 → 6 (ratchet 6).
- View traits live in data: `InfectedDef.view` (crawls, deathClip, attackStyle, lurchGait, corpse reach/radius, aerial),
  `ActionDef.view` (muzzleNode, torch, meleePrototype, endingHolster, heldScale, pickupAsset, longZoom) and `ActionDef.sound`
  (pumpAfterS, noRoomTail, tailPriority, swingRate, flameLoop, surfaceImpacts), `VehicleDef.view` (placeholderPaint, seat fits),
  and src/assets/viewTraits.ts for individual models (LOD policy, foliage height, coach roster, nightFill, K9 vest, prone death,
  child height ratios, canes, split doors, solid shutter leaf, neon sign, hydrant palette, gable placeholders, …; prop
  placeholder shapes are a table keyed by asset id). Existing sim traits are reused where they mean the same thing (`alpha`, `flock`, `regular`,
  `dogLook`, `riotShield`, `armoured`, `rocket`, `bareHands`/`kick`). render/heldActionScale.ts deleted.
- Facade signs are all data (src/data/facadeSigns.ts): `z` faces (supermarket, pharmacy, gym), the diner's Food Court board
  (`onlyLabel`), the reptile-house board with brackets (`centre-x` + `fromBase` + `brackets`), own-board assets (`face: 'own'`)
  and the hospital `lod2Board`. DistrictBuild has no asset id left.
- Cure mist: Blasts exposes a puff-pool API (`puff`, `sourceVisible`, `focus`, `addPuffSource`, `softGroundMist`); the mist
  is src/levels/L10/views/CureMist.ts (same RNG stream, same 4 Hz cadence before the fires). Presentation hooks
  `effects.tideReached`/`pullOut` deleted (only Blasts read them).
- Sim: Damage emits `calmingHitSource` (data/actions/catalog.ts, the silentHitSources entry); `infectionCleared.level` is any
  valid level number (L10 declares 10). New action traits `bombSlot` (molotov/pipe-bomb share a slot), `aimsAtPoint`
  (rocket, flamethrower skip aim assist with an aim point) and infected `solidCorpse` replace id lists in Loadout, Combat and
  SolidRegistry; Save's required courier moves come from `bareHands`/`kick`. CT renames: `CivilianState.zooAnimal` →
  `enclosureAnimal`, `InfectedState.cureRegion`/`InfectedSpawn.cureRegion` → `encounterRegion`; saved bodies migrate through
  `renamedCivilianKeys`/`renamedInfectedKeys` (test in save-progression).
- Open (`no-id-match` 6, all sim): VegetationFire (burnable vegetation) and destruction (car wrecks) need sim-side asset traits
  (manifest `world` data); WeatherSystem paw prints
  (`infected.(dog|cat)`); Campaign/arsenal fire-axe presets. Vfx still matches action ids by substring (`explos`, `rocket`,
  `shotgun`, heavy-blade regex) and AudioEventMapper derives impact cues from the id suffix; neither is caught by the rule.
- Fingerprint (V2b, NOT re-recorded): `--compare base.json` on the pre-merge tree gives 0/60 cases identical on the core
  hash from tick 1 (tiers equal on all 60). Cause: `stateHash` serializes keys whose value is `undefined`
  (`canonicalJson` → `"zooAnimal":undefined`), and `Civilians.ts` always writes `enclosureAnimal: options.enclosureAnimal`, so
  the key rename alone moves the core hash of every level with civilians, not only the full digest. Sample counts and
  outcomes match base in every case. Proof run in flight at hand-over: an untracked copy
  `tools/sim-runner/tmp-fingerprint-legacy-keys.ts` renames the two keys back before hashing and compares with base.json
  (expected 60/60 identical); if it passes, re-record base.json on the final tree (`--out`, two halves, `--tiers-equal`) and
  delete the temp script. Not yet done: that proof, the re-record, engine+shared remote suite on the merged tree (the
  pre-merge run hit an rsync race), scene checks after the src/render/assets commit beyond the six below.
- Scenes (1 GPU browser, SCENE_PORT 4883): animal-zoo-healthy, inf-dog-lineup, night-boss-zoo-lineup, veh-apc-damage-drive,
  veh-bus-hero (wheels hinged), qa-l10-epilogue (mist 199 puffs, feathered) pass; bld-main-joes-diner (neon sign on every
  frame), bld-grove-fire-station, l4-finale-metro, cure-res-tent-generator pass. Failing identically on main 79c0680e:
  car-traffic (wheelFloatMaxCm 28.8) and l10-cure-mist (infected actors never spawn: health NaN, 0 corpses; the mist
  itself emits 228 puffs). area-grove-depot fails clipping 1 (static pair bld.house-e × prop.broken-chair, authored
  placement; not checked on main). Smoke 6 + 1 passed (pre-merge tree).
- Legacy-key proof (merged tree e9e3c9be): 60/60 cases identical (L1–L5 30/30, L6–L10 30/30), core and full digest, with the
  two keys named back: the renames and every V2b sim change are neutral. base.json still needs the re-record.

- 2026-12-03 (orchestrator, cleanup design): level-specific behaviour is allowed only as an explicitly declared SEAM (one seams catalogue in src/sim/level and one on the view side; code in src/levels/LN; guard detects every shape and fails on undeclared seams; no numeric cap). Reason: rounds 5–7 showed lanes re-encoding real level differences (sentinels, enum values, hook arguments, veto events, one-caller setters) to meet a "≤5 exceptions" cap; the disguise is the defect, not the difference. Copies of shared logic in level packages stay forbidden.
