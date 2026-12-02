# Level packages

`src/levels` holds the level packages (`L1` … `L10`), their registries and `grove/` (the D-GROVE morning town that L1 and L4 both
populate: `population.ts` places the morning pedestrians on the district's anchors, `outbreak.ts` installs the outbreak
layer with them; packages import it, it imports no package). The registries: `registry.ts` (every package by id),
`install.ts` (registers them with the mission engine; imported by the composition roots) and `views.ts` (every package's
views and district art; imported by Game.ts) and `audio.ts` (every package's audio part; imported by views.ts and the audio
build). A package never imports another package (ESLint `level/no-cross-package-import`, ratcheted); what two levels share
lives in shared code or is asked of every package through a hook (e.g. `heldByLaterSetPiece` in src/sim/district/continuity.ts). Shared infrastructure lives elsewhere: district content in
`src/content/districts` (with the crossing route geometry `crossing.ts`, the cure finale lanes `cureFinale.ts` and Fairhaven over
time in `fairhaven/`: the L4 camp `camp.ts`, the L5 aftermath facts `aftermath.ts` and its W5 layout `aftermathLayout.ts`, which L4, L5 and L7 read),
`src/content/compositions.ts` and its photo spots `src/content/photoSpots.ts` (content never imports a level), district mechanics (loader, continuity, lawn fire, barrier joints,
ground cover, placement clearance, destructible stock) in `src/sim/district`, the campaign graph helper in
`src/sim/missions/campaignMission.ts`. Campaign-wide data several levels share lives in `src/data`.

## Where does a level change X?

| What | Where (in `src/levels/LN/`) | Contract |
|---|---|---|
| A number or switch of a shared system | `rules.ts` | `LevelRules` (`src/sim/level/levelRules.ts`), read as `world.rules` |
| A decision inside a shared system | `hooks.ts` | `LevelSimHooks` (`src/sim/level/level.ts`), read as `world.hooks` |
| The level's own story events on the shared bus | `events.ts` | `LevelEventMap` augmentation (`src/sim/missions/events.ts`) |
| The mission lifecycle, checkpoints, its own vehicles and interactions | `index.ts` (`LNController`) | `LevelController` |
| Story shots: mission cinematics as data (`MissionDef.cinematics`, pause the sim) and the live scripted beat (input lock, hidden HUD, optional camera, closing score) as a function of level state | `mission.ts`, `index.ts` (`LNController.story`) | `StoryShot` / `storyShot(world)` (`src/sim/missions/story.ts`), the only read for input lock, HUD, story camera, caption and closing music; the input lock is applied by `deriveStoryLock` |
| The population policy (level cap, strict, downedExcluded) as a function of level state | `index.ts` (`LNController.worldFlags`) | `LevelWorldFlags` (`src/sim/level/worldFlags.ts`), applied by Mission after begin/restore/resume and by the level where its state changes them; slot reservations go through `world.infected.population` (`PopulationBudget`) |
| Level-neutral conditions shared sim/render/audio read every tick (`hostilesCalmed`, `bossVulnerable`, `finaleActive`, `holdingPosition`, `objectiveCarried`, `bossReveal`, `trapArmed`, `trapSpent`) | `index.ts` (`LNController.flag`) | `worldFlag(world, flag)` (`src/sim/level/worldFlags.ts`), answered from the level's state on every read; shared code never names a mission state or checkpoint (lint `level/no-mission-state-literal`) |
| Campaign policy (rack size, unlocks, preset, carry-in, reserved ids, save normalization, what a completion records, rack hand-over, the level's own save records and validation, resume codec and live resume record) | `index.ts` (`campaign`, `preset.ts`) | `LevelCampaign` (src/sim/progression never imports a level) |
| Saves while it plays (checkpoint reached/restored, story signals) and whether the mission begins during the load (no briefing) | `index.ts` (`campaign.autosave`, `campaign.autoBegin`) | `LevelCampaign` |
| Its name, what the composition root does around its load and play (screen fade of a scripted cut, hand-over to the next level, warm-up behind the loading card, heavy load prepared during the previous level, early prefetch of the next level, touch interact) and the assets the menus prefetch | `index.ts` (`title`, `shell`, `prefetch`) | `LevelPackage`, `LevelShell` / `LevelPrefetch` (`src/sim/missions/levelShell.ts`); src/Game.ts never names a level |
| What a shared view may ask (camera, courier, lighting, district poses, story, objective, HUD, story vehicle, effects, audio) and its static view switches (`config`: loading, district, lighting, camera, courier, HUD, actors, effects, crowd, audio) | `presentation.ts` | `LevelPresentation` / `LevelViewConfig` (`src/presentation/levelPresentation.ts`), resolved through `world.level` (`presentationOf(world)`, `viewConfigOf(world)`) |
| Level render pieces and per-frame view behaviour (set pieces posed on the district, the level's own power circuits, lighting written last in the frame, prewarms) | `views/` | `LevelViews` / `LevelView` hooks `scenery`, `lighting`, `power`, `prewarm` (`src/render/levelView.ts`) |
| District art: night accents, aprons, decals and their atlas, searchlights, decal shelters, baked-layout edits, stage dressing, backdrop holes, LOW scatter, the solid reveal cut | `views/` | `DistrictArt` (`src/render/districtArt.ts`), registered by district in `src/levels/views.ts` (several packages may dress one district; sandboxes of a single district keep its art) |
| Its own sound banks, the cue of each of its events, reactions to its events and lines, its score (recordings, layered stems and their tempo, story beats, gates) | `views/audio.ts` | `LevelAudio` / `LevelMusic` (`src/audio/levelAudio.ts`), installed by `src/levels/audio.ts` |
| Subtitle lines (`'LN.name'`) | `dialogue.ts` | `LevelPackage.dialogue`, copied into `src/data/dialogue.ts` by `registerLevels` |
| Retry checkpoint names | `presentation.ts` (`config.hud.checkpointNames`) | `LevelViewConfig` |

Shared code finds a level only through the world's one binding, `world.level` (`SimWorld`; it follows `world.scenario`,
and a sandbox world takes the package of the level mission loaded into it). While the world assembles, `DistrictWorld.level`
is the composition's package. Shared code never branches on a level id and never imports anything under `src/levels`
(ESLint `no-restricted-syntax`, and `level/no-level-id-literal` for level-prefixed string ids such as `'l6.service-gate'`;
both counted by the lint ratchet). A package reaches its own state through typed accessors:
`lNOf(world.missions)` (`LN/access.ts`, the story object its controller wraps) and the world services of L7/L10
(`l7EncountersOf(world)`, `l7DepartureOf(world)`, `l10EncountersOf(world)` in `LN/services.ts`).

## The decision concepts (`LevelSimHooks`)

| Concept | Members | Asked by |
|---|---|---|
| `layout` | `prepare` (geometry, destructible stock, carried-in aftermath), `district`, `replacedPlacements`, `contains`, `fireSurfaces`, `fireBreak`, `pickupBlocked`, `decor` (render-only district decor, asked of every package), `barricades`, `displacedBlocked` | SimWorld.loadComposition, DistrictWorld, sim/district/decor, npc/install, Hazards, PickupPlacement, PropSystem |
| `sight` | `concealedAt`, `blocked` | Perception, infected perception, InfectedSystem path cost, Companion, SimWorld noise |
| `admitSpawn(stage)` | `'request'` validate, `'queue'` defer, `'make'` validate an Alpha | SpawnDirector, infected pool |
| `drivesActor(point)` | `'infected'`, `'human-brain'`, `'companion-boarding'`, `'pose'`, `'respawn'` | InfectedSystem, humanBrain, Companion, AgentMotion, Respawn |
| `protects(how)` | `'untargeted'` (infected ignore the actor), `'stays-human'` (story protection) | Perception, outbreak/humans, npc/storyProtection |
| `infected` | `beforeTick`, `stagedStunt`, `scriptedLeg`, `scriptArrivalM`, `retreatLunge`, `swingsHeld`, `authoredSpecial`, `squadMember`, `woundsFollower`, `turnReserve`, `armyRetreating`, `pressAtChasePace`, `crowdSlotsSuspended`, `alphaWave` | src/sim/ai, Outbreak |
| `companion` | `step`, `goal(kind: lookout/threshold/shoulder)`, `lookoutNav`, `phase`, `flowCatchup` | followers/Followers, Companion, Npcs |
| `followers` | `plan` (FollowPlan data: slot or formation, pace, nav, reactions), `defence`, `ingress`, `navigation`, `crossesNavOnly` | followers/Followers + controller, npc/defence, followers/survivor, Npcs, SolidRegistry |
| `civilians` | `step(point)`, `strugglesFree`, `enclosuresOpen`, `turnsInPlace`, `shelterResident` | Outbreak, Allies |
| `allies` | `rescueFirst`, `officersHoldSteps`, `holdsFireAt`, `coversRetreat`, `stagger` | Allies |
| `contact` | `queueing`, `courierYields`, `separationExempt`, `singleSeparationPass`, `courierRingDetour`, `passengerHull`, `clearOfConvoy` | CharacterSeparation, AgentMotion, SolidRegistry, infected routing |
| `courierMode(mode)` | `'hatch'`, `'held'`, `'swap-locked'` | Combat, SimWorld input |
| `residency` | `support`, `holds`, `pinned` | ChunkResidency |
| `damage` | `immune`, `megaVulnerable` | Damage |
| `respawn` | `push`, `afterClear`, `rescueSquad` | Respawn, TrapRescue |

# Level 1 v2: Special Delivery

`resolveCampaignMission('L1', world.districts)` (`L1/mission.ts`, through the L1 package) builds the L1 v2 graph on the D-GROVE anchors:
`pickup` (depot counter, 1.0 s) → `deliver` (Medical Annex door) → _4 to 6 s calm and the accident, no objective_ →
`escape` (get 30 m from the facility) → `weapon` (bat in the Henderson garage) → `firestation` (bay trigger; the
shutter gate closes, caption "Delivery complete. Outbreak: not contained.", result). `compositions.L1` is D-GROVE alone;
the retired M1 map (diner, hardware store) stays reachable as `compositions['L1-M1']` for its geometry regression suites.

`src/levels/L1/LevelOneOutbreak.ts` is the story controller, scripted only up to the infected exit:

- the lab technician is a civilian-component entity driven by the script: he walks out, takes the box, walks back in
  (`delivered`, toast "Delivered ✓"); the calm length (4 to 6 s) and the exit delay (8 to 10 s) come from the seeded `l1-story` stream;
- accident events `l1.flicker`, `l1.blast`, `l1.ringing`, `l1.smoke`, `l1.screams`, `l1.infectedExit` are emitted at the
  `l1v2.accident.eventAtS` offsets (lane H renders and voices them); `mission.signal l1.corgi-warn` precedes the flicker;
- at the exit five infected leave through the front door (the technician turned in place by `outbreak.turnNow`, same id and look), the side door and the window on headings 125/55/350/180/235 degrees, sent out with `ai.rush`; the `accident` checkpoint is captured at that moment, `bat` at the pickup;
- from there the outbreak is systemic (lanes C and D); the controller only counts pedestrians turned and escaped for the result.

Checkpoints snapshot `state.l1`, all entities, the outbreak layer (`snapshot()`/`load()`) and the other checkpoint seams (`src/sim/missions/checkpointSeams.ts`) for `loadCheckpoint` (tests/debug); a death in L1 restores nothing (PO rule 2026-10-07): `LevelOneOutbreak.respawn` only places the courier at a safe point near the last checkpoint. After the lab exits the only unbitten infected are the ten residents of one house near the garage, who come out one by one when the courier leaves the garage with the bat; the bicycle is never moved by scripts.
Checkpoints snapshot `state.l1`, all entities, the outbreak layer (`snapshot()`/`load()`) and the world/level seams (`src/sim/missions/checkpointSeams.ts`) for `loadCheckpoint` (tests/debug); a death in L1 restores nothing (PO rule 2026-10-07): `LevelOneOutbreak.respawn` only places the courier at a safe point near the last checkpoint. After the lab exits the only unbitten infected are the ten residents of one house near the garage, who come out one by one when the courier leaves the garage with the bat; the bicycle is never moved by scripts.

Tests: `tests/levels/L1.test.ts` (graph, bots `complete`/`newbie`/`idle`/`evade-only` and the duel harness from
`tools/sim-runner/l1Bots.ts`, accident order, checkpoints), `tests/e2e/levels/L1.spec.ts` (real-input playthrough, photo spots),
`tests/perf/l1-transitions.spec.ts` (frame budget at each transition). Run a bot: `npm run sim -- --scenario l1-complete --seed 3`.
