# Level packages

`src/levels` holds the level packages (`L1` … `L10`), their registries. The D-GROVE morning town that L1 and L4 both populate lives with the outbreak population gameplay in `src/sim/outbreak/GrovePopulation.ts`; the outbreak layer is installed with it by `src/sim/root/groveOutbreak.ts`. The registries: `registry.ts` (every package by id),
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

| What                                                                                                                                                                                                                                                                                               | Where (in `src/levels/LN/`)                            | Contract                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared behavior; level differences are data                                                                                                                                                                                                                                                        | `rules.ts`                                             | `LevelRules` (`src/sim/level/levelRules.ts`), read as `world.rules`                                                                                                                                                           |
| Level-owned behavior invoked through the shared system's public API or events                                                                                                                                                                                                                      | `index.ts` and owned modules                           | Public commands and local lifecycle events                                                                                                                                                                                    |
| The level's own story events on the shared bus                                                                                                                                                                                                                                                     | `events.ts`                                            | `LevelEventMap` augmentation (`src/sim/missions/events.ts`)                                                                                                                                                                   |
| The mission lifecycle, checkpoints, its own vehicles and interactions                                                                                                                                                                                                                              | `index.ts` (`LNController`)                            | `LevelController`                                                                                                                                                                                                             |
| Story shots: mission cinematics as data (`MissionDef.cinematics`, pause the sim) and the live scripted beat (input lock, hidden HUD, optional camera, closing score) as a function of level state                                                                                                  | `mission.ts`, `index.ts` (`LNController.story`)        | `StoryShot` / `storyShot(world)` (`src/sim/missions/story.ts`), the only read for input lock, HUD, story camera, caption and closing music; the input lock is applied by `deriveStoryLock`                                    |
| The population policy (level cap, strict, downedExcluded) as a function of level state                                                                                                                                                                                                             | `index.ts` (`LNController.worldFlags`)                 | `LevelWorldFlags` (`src/sim/level/worldFlags.ts`), applied by Mission after begin/restore/resume and by the level where its state changes them; slot reservations go through `world.infected.population` (`PopulationBudget`) |
| Level-neutral conditions shared sim/render/audio read every tick (`hostilesCalmed`, `bossVulnerable`, `finaleActive`, `holdingPosition`, `objectiveCarried`, `bossReveal`, `trapArmed`, `trapSpent`)                                                                                               | `index.ts` (`LNController.flag`)                       | `worldFlag(world, flag)` (`src/sim/level/worldFlags.ts`), answered from the level's state on every read; shared code never names a mission state or checkpoint (lint `level/no-mission-state-literal`)                        |
| Campaign policy (rack size, unlocks, preset, carry-in, reserved ids, save normalization, what a completion records, rack hand-over, the level's own save records and validation, resume codec and live resume record)                                                                              | `index.ts` (`campaign`, `preset.ts`)                   | `LevelCampaign` (src/sim/progression never imports a level)                                                                                                                                                                   |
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

1. Shared systems implement **one behavior**. A difference between levels is allowed only as data (numbers, tables,
   authored points, or rosters) with a neutral default.
2. A boolean that switches shared code for one level is forbidden. Adopt the behavior for all levels when it is a fix
   or harmless (measure it); express a numeric difference as data, where 0 or Infinity can mean off; or move the behavior
   into the level package and have it act through the shared system's public API or events. The shared system does not
   ask the level which behavior to run.
3. Strategy interfaces are only for concepts implemented by at least two levels. Each interface asks one question.
   Grouping unrelated callbacks inside an interface does not satisfy this rule.

`LevelRules` supplies neutral data defaults for worlds without a level. `rules.ts` overrides numbers and tables;
`hooks.ts` contains shared multi-level questions and the explicitly allowlisted extension points. Do not model a constant
as a callback or rename a boolean as an enum to preserve a one-level behavior branch.

Examples of numeric and table data:

| Data                                          | Meaning                                                                 | Neutral default                    |
| --------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------- |
| `perception.hearingFloorM`                    | Fixed hearing radius instead of per-target motion radii                 | `null`                             |
| `perception.closeAwarenessM`                  | Close-awareness query radius for ordinary infected                      | `0` (Alpha awareness only)         |
| `followers.briskSwayM`                        | Lateral sway amplitude during brisk travel                              | `null` (use ordinary `swayM`)      |
| `companion.rejoinPathBudget`                  | A\* expansion budget for catch-up destinations outside direct sight     | `16000`; `0` requires direct sight |
| `director.frameRadiusM`, `fallbackFrameScale` | Protected camera radius and frame scale before camera position is known | `0`, `1`                           |
| `Civilians.fireExclusions`                    | Actor IDs and rectangles in which their targets cannot be acquired      | Empty map                          |
| `Civilians.coveredRuns`                       | Leader/actor X bounds and arrival distance for a covered run order      | Empty list                         |
| `Outbreak.selfRescueWindows`                  | Actor IDs, earliest recovery tick and minimum hold duration             | Empty map                          |
| `vehicles.surfaceCaps`                        | Speed caps and exempt surfaces by district                              | `[]`                               |
| `respawn.mercy`                               | Retry clear radius, pursuit radius and delay by checkpoint              | `{}`                               |
| `mega.trailGaps`                              | Pursuit fairness distances by mission state                             | `[]`                               |

The same data rule applies inside imported profiles. `mega.profile` carries armour phase/multiplier/cone values,
a raw-damage stagger threshold, cruise speed multipliers and limits, an entry distance, and support move rosters by
combat phase. Numeric off values are `Infinity` for an unreachable damage threshold or retirement distance, `1` for an
unchanged speed scale, and `0` for an entry/pickup/panic radius. Civilian weapon pickup and panic spread use
`civilians.survivorPickupM` and `panicSpreadM`; guard engagement, run-post release and close-threat priority use
`allies.civilianGuardM`, `runReleaseM` and `closeThreatM`. Infected retirement and pursuit release use
`infected.retirementDistanceM` and `outrunGapM`.

Finale assault entrance staging lives in `L10/encounters/assault.ts`. It issues ordinary `pursueTarget`/`press` commands
through the infected API and owns the immediate charging pose; the shared infected system has no level assault switch.

Checkpoint owners supply the complete restore command through a `SnapshotSeam`, including retry/resume context. L10
owns its pursuit restore policy in `installWorld`; the shared checkpoint engine restores the supplied seam after mission
state, with no level-specific retention query. `respawnRing` publishes the shared respawn's current protected radius and
deadline for admission owners to read. A trap-rescue owner supplies its carried actor roster through
`trapRescue.carriedActorIds` and rebinds it after restore. A level's follower plan includes its authored ingress point;
the shared follower controller walks the same plan data for every level.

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

Owners observe `InfectedSystem.events` (`brains.ready`, `alpha.roar`) and issue their own preparation or wave commands.
`ChunkResidency.events` announces `preparing` before selection, saving and restoration; owners publish moving `supportPoints`,
`heldActors` and `pinnedActors` rosters there. The shared systems never query the level for these decisions.

Regional spawn admission reads `director.spawnQuotas`: archetype/model rosters and separate total-stock and
living/recovering caps per region. `Infinity` removes the respective cap. Carried-displacement exclusions use
`props.displacedExclusions`, authored boxes and polyline margins shared with aftermath capture.

`Hazards.installFieldFire` accepts field and vegetation barrier geometry (layout surfaces and line points).
L10 builds its evacuation paving and crossing-road data in `L10/fire.ts`; shared fire propagation asks no level callback.
L4's population policy already excludes downed bodies from admission, so it needs no separate horde-retention flag.

L3 and L7 publish actor IDs and numeric contact-damage profiles through `InfectedSystem.configureContactDamage`
before brains run. Bite wounds share one HP/stagger implementation; a positive melee scale also permits ordinary
contact hits. L3 removes a lost member from that data at its loss command.

L8 releases enclosure climbing by setting the outbreak's physical `climbHeightM` to zero, and completes active-fight
animal transformations through `Outbreak.completeInfection` after infection observers. Its controller restores these
commands from mission state. L6 publishes resident coverage IDs and numeric companion lead/pace through the NPC APIs.

Travelling aim uses `followers.followAimTicks` (120 normally, Infinity for continuous aim). Leader-oriented running
uses `allies.leaderRunFromMs` (Infinity disables it). Retry focus retention uses `respawn.retainFocusWithinM` (0 clears
all focus). Directed approaches use a numeric interruption radius and retained focus-bias value. Far companion lookouts
use the shared body grid, while `Companion.flowFromM` supplies the route-distance threshold for a scripted interval.

`SolidRegistry.clearance` holds moving hull dimensions, passenger IDs and numeric body envelopes. L4 publishes these
at boarding and restore, and releases passenger support at disembarkation; ordinary clearance and convoy movement
share one expanded-hull query. Companion braking uses numeric `companion.brakeResponse` limits, retaining its tracking
response when no override is authored.

Crowd separation reads per-actor ordinary/crowded pass budgets from `SolidRegistry.separationPasses` (three by default).
L9 publishes its evacuation limits after movement and restores them from its boarding state. Physical radius and
courier-group queries live in `sim/world/actorContact.ts`, with the existing solid-registry exports preserved.

Refuges use `Outbreak.refugeApproaches` (stop distance, arrival radius and optional entry wait), `exitRefuges` IDs and
`shelterWaitTicks` (Infinity leaves no timer). L4 authors door approaches, outdoor camp shelters and retained edge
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

`tests/shared/architecture.test.ts` counts boolean rule fields enabled or disabled by exactly one level and every hook or strategy
method by its implementing levels. Both counts must be zero except for a combined allowlist of at most five entries,
each with a one-line justification. The scanner resolves imported constants, aliases, object spreads and wrappers;
every callable contract member must have a discovered implementation. Strategy contracts live beside their consumer,
carry `@levelStrategy`, and contain exactly one method. The same per-method rule applies inside a strategy.

Independent strategy interfaces each declare one method: layout preparation, decoration, barricade slots, follower
formation, follower defence, target ordering, damage exemptions, pickup placement and companion goals. The architecture
test resolves imported implementations and counts individual methods, checks both boolean polarities, requires at
least two implementing levels per strategy, and caps the combined justified exception list at five.

The current four exceptions (one boolean and three methods) are explicit in `tests/shared/architecture.test.ts`:

- `infected.authoredApproach`: L4 breach wire/vault legs retain their handshake. Global adoption caused a new L8-06
  path-census failure and a 1,200-second native escape stall; restoring the policy completes in 374.033 seconds, matching
  main. The measured exception prevents that regression.
- `layout.finalizeDistrict`: L10 farm landscape and solid marking must run after decor joins and before decay/baking.
- `followers.navigation`: L6's nav-only crowd lanes overlay a wider courier floor; displaced followers need the live
  return grid, including during checkpoint restoration.
- `followers.crossesNavOnly`: L6's following roster may cross its artificial crowd-lane walls when returning from the
  walkable side floor.

`SolidRegistry.contactGeometry` carries contact radii, spine lengths, waiting-companion nudge/turn rates, courier yield
limits and detour radius. Owners publish this data before contact consumers run. L8 boards its companion from
`Companion.events` through the public controller and hold command. L10 similarly advances its stunt's normal special
resolver and holds its default brain from `InfectedSystem.events`; reveal deadlines and committed attack IDs are data.

Scripted actor orders use arrival distances, travel speeds and waypoint transition tables. The perimeter owns its
pursuit assignment metadata. Held-fighter gun time and unassisted recovery use tick budgets; ambient infection
clearance has a delay, with Infinity leaving conversion to the finale's spatial cure front. Squad pace, slot lead and
regroup distance are numeric, while L3 owns its leader-threat target ordering.

Following fighters count only threats within their engagement range that their normal combat rules permit them to
engage. This adoption and the shared correctness fixes are measured in the R5 per-case fingerprint and acceptance
report. The rejected universal authored-route policy is recorded there with its controlled L8 outcome.

`InfectedSystem.scriptGoalRadiusM` publishes actual goal-cell clearance by actor ID. L4 uses each assigned body's
radius, while an empty map retains the grid's normal goal clearance. This numeric tuning is independent of the shared
allowlisted route interruption and staging policy.
