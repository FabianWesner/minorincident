# Level packages

Level-position APIs and `LevelNumber` values enforce campaign identity. `LevelId` stays the registry's literal union;
only registered IDs and validated registry boundaries produce branded positions. Raw numbers and arithmetic results
cannot be passed as positions. A package uses its own ID; foreign campaign data requires a declared entry in `seams.ts`.
Campaign boundary comparisons may use the owner's position and its adjacent boundaries. Shared code cannot compare
positions with numeric constants. Typed lint covers the residual string, comparison and collection operations that
TypeScript permits, and fails closed if type information is missing (including JavaScript tools).

`src/levels` holds the level packages (`L1` … `L10`), their registries. The D-GROVE morning town that L1 and L4 both populate lives with `src/sim/district/GrovePopulation.ts`; `src/sim/district/groveOutbreak.ts` attaches that population, and `src/sim/root/installGroveOutbreak.ts` assembles the world service. The registries: `registry.ts` (every package by id),
`install.ts` (registers them with the mission engine; imported by the composition roots) and `views.ts` (every package's
 views and district art; imported by Game.ts) and `audio.ts` (every package's audio part; imported by views.ts and the audio
build). A package never imports another package (ESLint `level/no-cross-level`); shared behavior
lives in shared code, and level differences use plain data or explicitly declared seams. Shared infrastructure lives elsewhere: district content in
`src/content/districts` (with the crossing route geometry `crossing.ts`, the cure finale lanes `cureFinale.ts` and Fairhaven over
time in `fairhaven/`: the L4 camp `camp.ts`, the L5 aftermath facts `aftermath.ts` and its W5 layout `src/levels/L5/aftermathLayout.ts`, supplied by L5 through `packageMembers.aftermathLayout` and read by L7),
`src/content/compositions.ts` and its photo spots `src/content/photoSpots.ts` (content never imports a level), district mechanics (loader, continuity, lawn fire, barrier joints,
ground cover, placement clearance, destructible stock) in `src/sim/district`, the campaign graph helper in
`src/sim/missions/campaignMission.ts`. Campaign-wide data several levels share lives in `src/data`.

## Where does a level change X?

| What                                                                                                                                                                                                                                                                                               | Where (in `src/levels/LN/`)                            | Contract                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared behavior; level differences are data                                                                                                                                                                                                                                                        | `rules.ts`                                             | `LevelRules` (`src/sim/level/levelRules.ts`), read as `world.rules`                                                                                                                                                           |
| Level-owned behavior invoked through a declared shared-system seam                                                                                                                                                                                                                                 | `index.ts` and owned modules                           | A seam in `src/sim/level/seams.ts` or its runtime-record section `src/sim/level/runtimeFieldSeams.ts` (view seams: `src/render/levelViewSeams.ts`), reached through its public command or event                                                                                                                                               |
| The level's own story events on the shared bus                                                                                                                                                                                                                                                     | `events.ts`                                            | `LevelEventMap` augmentation (`src/sim/missions/events.ts`)                                                                                                                                                                   |
| The mission lifecycle, checkpoints, its own vehicles and interactions                                                                                                                                                                                                                              | `index.ts` (`LNController`)                            | `LevelController`                                                                                                                                                                                                             |
| Story shots: mission cinematics as data (`MissionDef.cinematics`, pause the sim) and the live scripted beat (input lock, hidden HUD, optional camera, closing score) as a function of level state                                                                                                  | `mission.ts`, `index.ts` (`LNController.story`)        | `StoryShot` / `storyShot(world)` (`src/sim/missions/story.ts`), the only read for input lock, HUD, story camera, caption and closing music; the input lock is applied by `deriveStoryLock`                                    |
| The population policy (level cap, strict, downedExcluded) as a function of level state                                                                                                                                                                                                             | `index.ts` (`LNController.worldFlags`)                 | `LevelWorldFlags` (`src/sim/level/worldFlags.ts`), applied by Mission after begin/restore/resume and by the level where its state changes them; slot reservations go through `world.infected.population` (`PopulationBudget`) |
| Level-neutral conditions shared sim/render/audio read every tick (`hostilesCalmed`, `bossVulnerable`, `finaleActive`, `holdingPosition`, `objectiveCarried`, `bossReveal`, `trapArmed`, `trapSpent`)                                                                                               | `index.ts` (`LNController.flag`)                       | `worldFlag(world, flag)` (`src/sim/level/worldFlags.ts`), answered from the level's state on every read; shared code never names a mission state or checkpoint (lint `level/no-mission-state-literal`)                        |
| Campaign policy (rack size, unlocks, preset, carry-in, reserved ids, save normalization, what a completion records, rack hand-over, the level's own save records and validation, resume codec and live resume record)                                                                              | `index.ts` (`campaign`, `preset.ts`)                   | `LevelCampaign` (src/sim/progression never imports a level)                                                                                                                                                                   |
| Cross-level campaign hand-overs                                                                                                                                                                                                   | `seams.ts`                                              | `crossLevelFields` declares shared records; standalone entries from a non-adjacent level are declared in `campaignEntries`; never derive another level through campaign offsets                                                                                             |
| Saves while it plays (checkpoint reached/restored, story signals) and whether the mission begins during the load (no briefing)                                                                                                                                                                     | `index.ts` (`campaign.autosave`, `campaign.autoBegin`) | `LevelCampaign`                                                                                                                                                                                                               |
| Its name, what the composition root does around its load and play (screen fade of a scripted cut, hand-over to the next level, warm-up behind the loading card, heavy load prepared during the previous level, early prefetch of the next level, touch interact) and the assets the menus prefetch | `index.ts` (`title`, `shell`, `prefetch`)              | `LevelPackage`, `LevelShell` / `LevelPrefetch` (`src/sim/missions/levelShell.ts`); src/Game.ts never names a level                                                                                                            |
| What a shared view may ask (camera, courier, lighting, district poses, story, objective, HUD, story vehicle, effects, audio) and its static view switches (`config`: loading, district, lighting, camera, courier, HUD, actors, effects, crowd, audio)                                             | `presentation.ts`                                      | `LevelPresentation` / `LevelViewConfig` (`src/presentation/levelPresentation.ts`), resolved through `world.level` (`presentationOf(world)`, `viewConfigOf(world)`)                                                            |
| Level render pieces and per-frame view behaviour (set pieces posed on the district, the level's own power circuits, lighting written last in the frame, prewarms)                                                                                                                                  | `views/`                                               | `LevelViews` / `LevelView` hooks `scenery`, `lighting`, `power`, `prewarm` (`src/render/levelView.ts`)                                                                                                                        |
| District art: night accents, aprons, decals and their atlas, searchlights, decal shelters, baked-layout edits, stage dressing, backdrop holes, LOW scatter, the solid reveal cut                                                                                                                   | `views/`                                               | `DistrictArt` (`src/render/districtArt.ts`), registered by district in `src/levels/views.ts` (several packages may dress one district; sandboxes of a single district keep its art)                                           |
| Its own sound banks, the cue of each of its events, reactions to its events and lines, its score (recordings, layered stems and their tempo, story beats, gates)                                                                                                                                   | `views/audio.ts`                                       | `LevelAudio` / `LevelMusic` (`src/audio/levelAudio.ts`), installed by `src/levels/audio.ts`                                                                                                                                   |
| Subtitle lines (`'LN.name'`)                                                                                                                                                                                                                                                                       | `dialogue.ts`                                          | `LevelPackage.dialogue`, copied into `src/data/dialogue.ts` by `registerLevels`                                                                                                                                               |
| Retry checkpoint names                                                                                                                                                                                                                                                                             | `presentation.ts` (`config.hud.checkpointNames`)       | `LevelViewConfig`                                                                                                                                                                                                             |

Shared code finds a level only through the world's one binding, `world.level` (`SimWorld`; it follows `world.scenario`,
and a sandbox world takes the package of the level mission loaded into it). While the world assembles, `DistrictWorld.level`
is the composition's package. Shared code never branches on a level id and never imports anything under `src/levels`
(ESLint `no-restricted-syntax`, and `level/no-level-id-literal` for level-prefixed string ids such as `'l6.service-gate'`;
both counted by the lint ratchet). A package reaches its own state through typed accessors:
`lNOf(world.missions)` (`LN/access.ts`, the story object its controller wraps) and the world services of L7/L10
(`l7EncountersOf(world)`, `l7DepartureOf(world)`, `l10EncountersOf(world)` in `LN/services.ts`).

## Shared behavior and level data

Level-owned per-actor components extend `LevelActorState` in `src/sim/world/types.ts` by declaration merging.
Store them in `EntitySnapshot.levelActor` so they travel with the actor in entity snapshots; the owning level
declares and manages its component and shared systems consume only separately declared neutral data or seams.
The package supplies `actorTicks` for absolute tick fields and `prepareActorRestore` for legacy upgrades; the entity
restore path upgrades the actor before applying both the shared and level tick descriptors.

1. Shared systems implement **one behavior**. A difference between levels is allowed only as plain data with a neutral
   default. A sentinel number, `null`/`undefined`, enum value, hook argument, veto event or one-caller command that
   selects a branch for one level is a behavior flag, not data.
2. First adopt a behavior for all levels and measure it, or express the difference as plain data consumed by the same
   behavior. If neither is suitable, declare an explicit seam in `src/sim/level/seams.ts` (runtime records in its
   `src/sim/level/runtimeFieldSeams.ts` section, view seams in `src/render/levelViewSeams.ts`): name it, list its owning
   levels and give a one-line reason. The level-specific code lives in `src/levels/LN`; shared code invokes that seam
   by its catalogue name through its public API or events. An event is a veto seam when a listener can hold, complete,
   reject or override a shared step. Boolean `prepare*`/`begin*` methods, one-caller setters/commands on
   `world.systems.*` or `world.solids.*` (including aliases) that select level behavior, sentinel/nullable switches and
   one-level literal-union values are seams too. The architecture guard inventories shared members by TypeChecker
   symbol. Reviewed generic capabilities and plain data are classified in `tests/helpers/levelCapabilityCatalog.ts`,
   `tests/helpers/levelDataCatalog.ts`, and `tests/helpers/runtimeFieldCatalog.ts`, without
   level owners; that list must never exempt a shared branch selected for one level. Unknown one-caller members fail
   until reviewed. The guard rejects every undeclared behavior seam. There is no
   numeric cap on declared seams; do not disguise a real level difference to lower the count.
3. Strategy interfaces are only for concepts with at least two levels implementing distinct behavior. Count distinct
   function implementations, not levels that re-supply a shared default. Each interface covers one cohesive concept;
   when it declares multiple methods, every implementer supplies all of them.
   Grouping unrelated callbacks inside an interface does not satisfy this rule.

RNG stream labels identify deterministic streams; they are not level identity.

Mission vehicle policy and durability operations share `LevelController.vehicles`; L9 owns its APC implementation and
the architecture guard checks every callable surface and its level owner. Scene Lab installs the same implementation
through its registered tool capability.

`LevelRules` supplies neutral data defaults for worlds without a level. `rules.ts` overrides numbers and tables;
`hooks.ts` contains shared multi-level strategies and the level-owned implementations of explicitly catalogued seams. Do
not model a constant as a callback or rename a boolean as an enum to preserve a one-level behavior branch.

Use `world.hooks` for level decisions in shared systems, including encounter concerns. L10 owns the narrower
encounter lifetime and callback state in its service; shared Damage and InfectedSystem expose no hook installers.
Every concern remains independently declared in `src/sim/level/seams.ts`.

Examples of numeric and table data:

| Data                                          | Meaning                                                                 | Neutral default               |
| --------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------- |
| `followers.briskSwayM`                        | Lateral sway amplitude during brisk travel                              | `null` (use ordinary `swayM`) |
| `director.frameRadiusM`, `fallbackFrameScale` | Protected camera radius and frame scale before camera position is known | `0`, `1`                      |
| `Civilians.fireExclusions`                    | Actor IDs and rectangles in which their targets cannot be acquired      | Empty map                     |
| `Civilians.coveredRuns`                       | Leader/actor X bounds and arrival distance for a covered run order      | Empty list                    |
| `Outbreak.selfRescueWindows`                  | Actor IDs, earliest recovery tick and minimum hold duration             | Empty map                     |
| `vehicles.surfaceCaps`                        | Speed caps and exempt surfaces by district                              | `[]`                          |
| `respawn.mercy`                               | Retry clear radius, pursuit radius and delay by checkpoint              | `{}`                          |

L10 owns its persistent Mega pursuit, arena, combat profiles, introduction and respawn policy in `L10/mega`.
The shared world has no pursuit slot. L10 services supply its snapshot and checkpoint seam, while shared simulation
steps invoke the named observations and commands in `src/sim/level/seams.ts`. Numeric Alpha corpse measurements live
with every Alpha look in `src/data/alphaLooks.ts`; shared collision code consumes those physical radii as data.

Numeric data describes physical distances, times, budgets and scale factors. A numeric extreme does not
justify selecting a different shared algorithm. Guard engagement uses `allies.civilianGuardM`; infected retirement and
pursuit release use `infected.retirementDistanceM` and `outrunGapM`. L4 releases its completed fallback runs from the NPC
travel observation, while L7's target-order strategy owns close-threat priority.

Population installation is a pipeline stage: shared ambient setup runs first, followed by the package's
`installPopulation`, before destruction and other world services. L8 installs its carried companion, L9 leaves companion
restoration to its vehicle crew, and L10 authors its unarmed start in their own packages.

Finale assault entrance staging lives in `L10/encounters/assault.ts`. It issues ordinary `pursueTarget`/`press` commands
through the infected API and owns the immediate charging pose; the shared infected system has no level assault switch.

Checkpoint owners supply the complete restore command through a `SnapshotSeam`, including retry/resume context. L10
owns its pursuit restore policy in `installWorld`; the shared checkpoint engine restores the supplied seam after mission
state, with no level-specific retention query. `respawnRing` publishes the shared respawn's current protected radius and
deadline for admission owners to read. A trap-rescue owner supplies its carried actor roster through
`trapRescue.carriedActorIds` and rebinds it after restore. A level's follower plan includes its authored ingress point;
the shared follower controller walks the same plan data for every level.

Follower tracking, catch-up and travel are independent strategy questions with multiple implementing levels. Each
returns the steering limits, maximum pace, or routed travel request consumed by the ordinary follower controller.

Allied targeting asks for one pure `TargetOrder` (priority rank, then distance score). Authored finishing areas are numeric
bounds and reach in `allies.finishAreas`; shared combat applies the same recovering-Alpha checks everywhere.
Campaign carry-in supplies aftermath as actual data; composition assembly consumes that input directly. Prop rebuilds
use the existing `preserveDisplaced` command argument to distinguish saved gameplay poses from fresh assembly, without
a per-level road-placement switch.

Off-screen brain work uses `InfectedSystem.farBrainEveryTicks`: 1 means full rate. L3 applies six slots on installation
and restores that cadence from its state; its finale command switches back to full rate directly. The shared brain
never queries a level callback to decide its scheduling period.

Authored walkable rectangles and replaced static IDs are data in `world.walkableAreas` and `replacedPlacements`.
Concealing placement models and their world-space strips live in `perception.concealingAreas`; point, segment,
movement and navigation queries share that data.

Owners observe `InfectedSystem.events` (`brains.ready`, `actor.ready`, `human.ready`, `human.moved`, `alpha.roar`)
and issue their own preparation, contact or wave commands. Facts and lifecycle notifications are suitable events; a
listener that can hold, complete, reject or override a shared step is a veto seam and must be declared in
`src/sim/level/seams.ts`. The human movement observation carries the reached target and physical contact/lunge distance;
L3 and L4 own their extra contact opportunities by calling the shared contact steps. `Npcs.events` exposes fixed points of
civilian and allied movement. Levels use `Outbreak.steps` to advance a routine or a held passenger at those points.
`ChunkResidency.events` announces `preparing` before selection, saving and restoration; owners publish moving `supportPoints`,
`heldActors` and `pinnedActors` rosters there. The shared systems never query the level for these decisions.

`Companion.events` separates boarding, ordinary actor work, lookout waiting and follow-goal preparation. A listener that
can reject shared rejoining is a declared seam, just like a listener that holds preparation. L8 owns its
lookout and escorted shoulder, and L10 owns its threshold; they issue `waitAt` and `directFollow` commands. Actor owners
may supply a supported pose through the NPC grounding observation or complete a respawn placement through the player's
respawn observation. These commands apply only at that preparation point.

Combat input and attack preparation are local observations. L8 supplies filtered loadout input during swap locks; L9
supplies exposed hatch input and shot aim, and holds the player's motor during crash beats. Shared combat resolves the
same carried arsenal from the supplied input. Browser vehicle controls follow whether the driver is hidden in the cabin.

Regional spawn admission reads `director.spawnQuotas`: archetype/model rosters and separate total-stock and
living/recovering caps per region. Carried-displacement exclusions use
`props.displacedExclusions`, authored boxes and polyline margins shared with aftermath capture.

`Hazards.installFieldFire` accepts field and vegetation barrier geometry (layout surfaces and line points).
L10 builds its evacuation paving and crossing-road data in `L10/fire.ts`; shared fire propagation asks no level callback.
L10's `CureFront` owns infection conversion along the advancing cure front. The campaign's infection-cleared record
suppresses future spawns; explicit story replay clears that record. Shared brains have no competing auto-cure timer.
L4's population policy already excludes downed bodies from admission, so it needs no separate horde-retention flag.

L3 and L7 publish actor IDs and numeric contact-damage profiles through `InfectedSystem.configureContactDamage`
before brains run. Bite wounds share one HP/stagger implementation; a positive melee scale also permits ordinary
contact hits. L3 removes a lost member from that data at its loss command.

L8 releases enclosure climbing by setting the outbreak's physical `climbHeightM` to zero, and completes active-fight
animal transformations through `Outbreak.completeInfection` after infection observers. Its controller restores these
commands from mission state. L6 publishes resident coverage IDs and numeric companion lead/pace through the NPC APIs.

L3 owns continuous follow aim through the NPC facing observations; ordinary moving aim holds for 120 ticks before a travel-facing rest. Leader-oriented running
uses `allies.leaderRunFromMs`. The shared infected focus-retention rule carries L6's directed arrival
focus through respawn. Directed approaches use a numeric interruption radius and retained focus-bias value. Far companion lookouts
use the shared body grid, while `Companion.flowFromM` supplies the route-distance threshold for a scripted interval.

`SolidRegistry.clearance` holds moving hull dimensions, passenger IDs and numeric body envelopes. L4 publishes these
at boarding and restore, and releases passenger support at disembarkation; ordinary clearance and convoy movement
share one expanded-hull query. Companion braking uses numeric `companion.brakeResponse` limits, retaining its tracking
response when no override is authored.

Crowd separation reads per-actor ordinary/crowded pass budgets from `SolidRegistry.separationPasses` (three by default).
L9 publishes its evacuation limits after movement and restores them from its boarding state. Physical radius and
courier-group queries live in `sim/world/actorContact.ts`, with the existing solid-registry exports preserved.

Refuges use `Outbreak.refugeApproaches` (stop distance, arrival radius and optional entry wait), `exitRefuges` IDs and
`shelterWaitTicks`. L4 authors door approaches, outdoor camp shelters and retained edge
refuges explicitly; shared flight and entry never ask the level which behavior to run.

`Civilians.officerStepMs` sets the speed for completing unopposed firing-position steps. Zero hands movement back to
formation regrouping; L3 publishes the station speed or zero from its phase before actors run.

Historical correctness fixes apply everywhere: cleanup clears stale cower poses, knocked-down followers keep their
movement still, known streamed pushables retain their saved identities, squads track the courier's resolved step,
and escorts share one combat-state check. A following guard uses an available formation plan; without one, its
ordinary run order remains active. Resolved motion is published from the accepted movement without a second
post-contact reset of the movement filter.

Measure behavior changes with per-case fingerprint deltas and 240 s bot outcomes, then run high-tier acceptance for
all affected levels. No new failing acceptance row is allowed relative to main. Behavior-neutral moves must retain
identical full fingerprints.

`tests/shared/architecture/` counts effective boolean and finite literal-union rule values, including defaults,
and each hook or strategy method by distinct function implementation. Literal-union hook arguments are counted per
value. Sentinel comparisons on rule leaves are rejected, including aliases and values passed into helpers. The guard
checks declared event and command seams against their actual level subscribers and callers, and checks one-caller
setters through `world.systems.*` and `world.solids.*`, including aliases. The sim seam catalogue (`src/sim/level/seams.ts`,
with its runtime-record section in `src/sim/level/runtimeFieldSeams.ts`) has no numeric cap; each entry names its level
owners and gives a one-line reason. Contract members and their sub-members are declared with their owners in the
`controllerContracts` section, never split into the runtime-record section. View seams have their own catalogue in
`src/render/levelViewSeams.ts`.
The scanner resolves imported constants, aliases, object spreads and wrappers; every callable contract member must have
a discovered implementation. Strategy contracts live beside their consumer, carry `@levelStrategy`, and declare
cohesive behavior. They need at least two distinct implementing functions unless declared as a seam.

Independent strategy interfaces cover cohesive concepts: layout preparation, decoration, barricade slots, follower
formation, follower defence, target ordering, damage exemptions, pickup placement, follower tracking, catch-up, travel and
infected sensing. A sensory strategy supplies both hearing and ongoing tracking; every implementing level supplies both methods.

Exceptions are explicit in `tests/shared/architecture/`:

- `layout.finalizeDistrict`: L10 farm landscape and solid marking must run after decor joins and before decay/baking.
- `layout.decor.placements(districtId)`: district keys select authored placement data rather than runtime behavior.

Followers cross nav-only edges as a shared rule. Their controller derives a return grid from authored nav-only geometry,
using the courier floor when an artificial edge separates a follower from its leader and that floor contains the follower.
Ordinary formation routing retains its body-clearance grid; no level navigation hook is needed.

`SolidRegistry.contactGeometry` exposes named contact modes with their complete data. Owners publish these modes before
contact consumers run. L8 boards its companion from `Companion.events` through the public controller. L10 publishes
generic combat holds for reveal deadlines and committed attacks; the same command can hold a boss attack and advance its
normal special resolver.

L4 and L8 publish per-actor authored orders through `InfectedSystem`; the order owns its point, waypoint transition,
pace, arrival and goal distances, hit policy and focus hold. The perimeter owns its pursuit assignment metadata.
Held-fighter gun time and unassisted recovery use tick budgets; ambient infection clearance belongs to the finale's spatial
cure front. Squad pace, slot lead and regroup distance are numeric, while L3 owns its leader-threat target ordering.

Following fighters count only threats within their engagement range that their normal combat rules permit them to
engage. This adoption and the shared correctness fixes are measured in the R5 per-case fingerprint and acceptance
report.

Shared observations expose phases that an owner may complete through public commands. L3 owns continuous squad aim,
L5 owns its six-metre hearing floor and Alpha acquisition, L8 owns shot retargeting and gate-press arrival focus, and L10
rejects unseen corgi relocation across scene boundaries. These transient commands acknowledge work at the observed phase
rather than storing a level mode in shared rules. Neutral numeric values used directly in arithmetic remain data: a zero
lead cap yields zero lead, a unit path cost yields ordinary traversal cost, and an infinite distance cap leaves a finite
distance unchanged.

The architecture test also scans direct public mutable fields of `world.systems.*` and `world.solids.*` written by a
single level package. Level-specific behavior remains allowed only when declared in the sim or view seam catalogue;
there is no exception-count cap.
