# Level package design (wave 2 lanes E, F, I)

Status: design only. Nothing in the repo was edited or run, apart from read-only `grep`/`sed`/`git`.

**Line numbers.** All `file:line` references point to the working tree on 2026-11-30. That tree is HEAD `2ec5b109` plus the uncommitted wave-0 Prettier pass, which is why `Mission.ts` is 1,149 lines here against 626 in the audits. Two wave-1 lanes will shift these numbers before wave 2 starts: lane C splits `InfectedSystem.ts` and lane D splits `GameView.ts`/`Hud.ts`. Implementation lanes should find each site by the quoted expression, not by the number.

Sources: `docs/process/cleanup-program.md`, `docs/process/cleanup-lane-rules.md`, `docs/process/audit-2026-11-30/{missions,sim-core,render-qa}.md`, and the code.

---

## 0. Findings that constrain the design (verified in code)

1. **Only one level is active per world.**
 - `Mission` builds at most one of `l1…l6, l8, l9` (from the `def.lN` flags) plus `l10` (when `def.id === 'L10'`), at `Mission.ts:70-78`.
 - The L7 and L10 world services exist only when `composition.id` is L7 or L10 (`SimWorld.ts:594-612`).
 - So the cross-level order of today's calls (`l10?.update(); l1?.update(); …`) never matters. Only the order *inside* one level matters.
 - One exception: Scene Lab sets `world.scenario = 'L7'` and installs L7 services by hand on another composition (`src/debug/scenelab/missionFixtures.ts:197-215`).

2. **Event-subscription order is behaviour.** Listeners run in insertion order within a phase (`EventBus`).
 - L7 registers `reserveSlots` at `SimPhase.ai - 0.1` and `update` at `SimPhase.missions` during `loadComposition` (`SimWorld.ts:604-612`). That is before `Mission` subscribes at `SimPhase.missions` (`Mission.ts:112`).
 - L10 registers `l10Encounters.update` at `SimPhase.missions - 0.1` (`SimWorld.ts:601-602`).
 - Consequence: L7 and L10 need a world-install stage that runs at exactly that point of `loadComposition`, separate from the mission controller.

3. **Controllers are built before `MissionState` exists** (`Mission.ts:70-78` runs before the `this.state = …` at `:80`). Keep that order.

4. **`result()` order.** `l5.result()` is hoisted before `structuredClone(this.state.stats)` because it writes `state.stats.rescued` (`LevelFiveAftermath.result`).
 - A single hook call placed before the clone keeps L5 identical.
 - It moves L1, L6, L7-departure and L8 `result()` earlier. I read L1, L7Departure and L8 `result()`: none writes `state.stats`. I read L6 `result()` only partly; the lane must confirm it does not write `state.stats`.

5. **The fingerprint does not see some state.**
 - `stateHash` (`src/sim/world/stateHash.ts:15-31`) hashes `tick, seed, scenario, entities, mission, progression, rng, destruction, controls, combat, interactions, props`.
 - It does **not** hash `l7`, `l7Departure`, `l8`, `l9`, `megaPursuit` or `ai` from `getState()` (`SimWorld.ts:795-798`).
 - The two fingerprint inputs (empty input for 1,800 ticks, complete bot for 240 s) probably never die, retry or resume. I did not run it to check, but `Mission.restore`/`loadResume` (the riskiest rewiring) is likely unexercised. See commit E0.

6. **Gates are bound two different ways today.**
 - Some sites test the scenario (`world.scenario === 'L3'`); others test the mission (`world.missions?.def.l3`, `world.missions?.state.l5`).
 - These differ in tests and Scene Lab, where a scenario is loaded without its mission.
 - To keep extraction exact, rules are read through two helpers: `worldRules(world)` (by `world.scenario`, looked up on every call so Scene Lab overrides still work) and `missionRules(world)` (by `world.missions?.def.id`). Each site keeps the binding it has today.

7. **Some level data is used by other levels and by shared code.** It must become neutral before the import ban:
 - `l5Survivors`: used by L6, L9, `survivorName.ts`.
 - `l3.soldiers.gun/hp`: used by L7 and L8.
 - `l4.soldiers.hmg/rifle`: used by L3 and L10.
 - `l2.allies.firefighter`: used by `L1Story`.
 - `spawnSetPiece` (`L4Spectacle.ts:13`): used by L7, L8, L9 and Scene Lab.
 - `l1v2.*` is campaign-wide AI tuning under an L1 name (readers listed in E1).

8. **Restore hook names collide.** `LevelEightZoo`, `LevelNineCrash`, `LevelSeven*` and `LevelTenEncounters` already have `restore(snapshot)` as checkpoint *seams*, while L1–L6 have `restore(delta)`. The interface below uses distinct names.

---

## 1. Runtime shape and dependency direction

```
composition roots: src/main.ts, src/Game.ts, tests/setup/levels.ts, tools/sim-runner/*
      │ import 'src/levels/install'         (Game.ts also imports src/levels/views)
      ▼
src/levels/install.ts ──► src/levels/registry.ts ──► src/levels/LN/index.ts (LevelPackage)
      │                                                   │
      └─► src/sim/missions/levelRegistry.ts               ├─► src/levels/LN/*        ──► src/sim/**, src/core, src/data (neutral)
            (registerLevels / levelPackage)               └─► src/levels/LN/views/*  ──► src/render, src/ui, src/audio, src/sim (read-only)
shared (src/sim, src/render, src/ui, src/audio, src/assets, src/data, src/core, …)
      ──X──► src/levels/L*/**, src/levels/{registry,install,views}, src/data/l*
```

- `world.level: LevelRuntime | null` is set at `SimWorld.ts:532`, where `this.scenario = composition.id`. It holds `{ pkg, services, hooks, presentation }`.
- Hooks are thin delegators that keep today's null-guards (`world.missions?.controller`, `services?.x`). So whether a hook exists, and what it returns, is identical to today's optional chains.
- `Mission.controller: LevelController | null` is created in the `Mission` constructor through `levelPackage(def.id)?.createController(this)`.
- `levelPackage()` throws "level registry not installed" if nothing ran `src/levels/install`. A loud failure is safer than silently falling back to default rules.

---

## 2. TypeScript contract

`src/sim/missions/level.ts` is the only contract between the engine/shared systems and a level package. It has no runtime imports of level code.

```ts
import type { SimWorld } from '../world/SimWorld';
import type { Mission } from './Mission';
import type { EntitySnapshot } from '../world/types';
import type { Anchor, FailReason, MissionDef, MissionResult } from './types';
import type { DistrictId, DistrictLayout } from '../../levels/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { NavGrid } from '../ai/NavGrid';
import type { SnapshotSeam } from './checkpointSeams'; // was l1Seams.ts
import type { LevelRules } from './levelRules';
import type { L1Aftermath } from '../../levels/continuity';
import type { CampaignSave } from '../progression/Campaign';

export const levelIds = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const; // was missionIds (src/levels/missions.ts:15)
export type LevelId = (typeof levelIds)[number];
export interface CameraPose { position: [number, number, number]; target: [number, number, number] }

/** Inputs a level may need while the world assembles (today the loadComposition arguments, Game.ts:517-530). */
export interface LevelCarryIn {
aftermath: L1Aftermath | null;
carriedSurvivors?: readonly EntitySnapshot[];
carriedCompanion?: EntitySnapshot;
}

/** Everything the engine knows about one level. Registered once per process by src/levels/install.ts. */
export interface LevelPackage {
readonly id: LevelId;
/** Per-level tuning that shared systems read (section 4). Read via worldRules()/missionRules(), never per call site. */
readonly rules: LevelRules;
/** Build the mission graph. Replaces campaignMission/resolveCampaignMission dispatch (src/levels/missions.ts:20-28, 159-180).
 *  `districts` is set when called from resolveCampaignMission (L10 resolves D-CURE itself). */
mission(ctx: { resolve: (district: DistrictId, anchor: string) => Anchor; districts: DistrictWorld | null }): MissionDef;
/** Layout preparation before DistrictWorld (SimWorld.ts:507-524: levelNLayouts; L2 takes the aftermath). */
prepareLayouts?(layouts: DistrictLayout[], aftermath: L1Aftermath | null): DistrictLayout[];
/** World services that live without or before the Mission. Called where SimWorld.ts:594-612 runs today, and must
 *  register its own sim.tick listeners in today's order (L7: reserveSlots @ ai-0.1, encounters.update @ missions,
 *  departure.update @ missions; L10: motorbike, mega pursuit, mounted gun, l10Encounters.update @ missions-0.1). */
installWorld?(world: SimWorld, carry: LevelCarryIn): LevelWorldServices;
/** Mission-bound controller. Constructed in the Mission constructor BEFORE MissionState exists (Mission.ts:70-78). */
createController(mission: Mission): LevelController;
/** Hook points shared systems call (section 2.3). Built at SimWorld.ts:532; delegates lazily. */
hooks(world: SimWorld): LevelSimHooks;
/** Headless presentation queries (section 2.4). */
presentation?(world: SimWorld): LevelPresentation;
/** Campaign/composition-root policy (Game.ts, tools/sim-runner/levels.ts). */
readonly campaign: LevelCampaign;
}

/** Mission-bound lifecycle. Every member is optional; an adapter must expose ONLY hooks that Mission calls for this
 *  level today (e.g. LevelNineCrash is not wired to advance/completed; LevelTenFinale only to update). */
export interface LevelController {
readonly id: LevelId;
/** Right after MissionState is created (Mission.ts:104-106). Today: L10 crossing hand-over subtitle. */
init?(): void;
/** Mission.prepare (Mission.ts:162-170): L1–L6, L8, L9 controllers; L7 = services.encounters.prepare(). */
prepare?(): void;
/** Mission.begin after onStart/activate/flushCheckpoint (Mission.ts:182-183): L8, L9. */
begin?(): void;
/** Each tick while phase === 'playing', before step evaluation (Mission.ts:289-297): L10, L1–L6, L8, L9. */
update?(): void;
/** Before a step completes (Mission.ts:372): L8 advances on a cheat-completed 'sanctuary'. */
beforeComplete?(objectiveId: string, cheat: boolean): void;
/** After a step completes (Mission.ts:375-380): L1–L6 (only L5 reads `cheat`). */
completed?(objectiveId: string, cheat: boolean): void;
/** Cheat/test advance when no objective is active (Mission.ts:395-401): L1–L6, L8. Returns whether it advanced. */
advance?(): boolean;
/** loadCheckpoint graph walk: fast-forward a gap with no objective (Mission.ts:865): L1 only (= l1.advance()). */
fastForwardGap?(): boolean;
/** Subtitle duration for a radio line (Mission.ts:686): undefined = 300. L1 → 240; L10 'L10.research' → 840. */
radioTicks?(lineId: string): number | undefined;
/** Outbreak result counters (Mission.ts:119-122): L1 noteTurned/noteEscaped. Keep the call inside Mission's subscription. */
noteCivilian?(kind: 'turned' | 'escaped', id: number): void;
/** Extra result fields, called BEFORE stats are cloned (Mission.ts:456-464): L1, L5, L6, L7 (departure), L8. */
result?(): Partial<MissionResult> & Record<string, unknown>;
/** After the result is built, before 'level.completed' (Mission.ts:465): L9 end(). */
end?(): void;
/** Go straight to progression after the result (Mission.ts:468): L2, L3, L4, L5, L8 true. (The epilogue rule stays in Mission.) */
readonly autoContinue?: boolean;
/** Checkpoint to use on failure (Mission.ts:479): L8 'target-destroyed' → 'breach' if reached else 'sanctuary'. */
failCheckpoint?(reason: FailReason, reached: (id: string) => boolean): string | undefined;
/** Death keeps the live world instead of restoring (Mission.ts:493-494): L1 always; L4 while phase is war|collapse. */
keepsWorldOnDeath?(): boolean;
/** Extra work when the world is kept (Mission.ts:497): L4 respawn(). */
onKeptWorldRespawn?(): void;

// ---- Checkpoint contract (Mission.capture / restore / loadResume) ----
/** Filter entities captured into a checkpoint (Mission.ts:786-799): L10 at cure-complex / cure-disperse-ready. */
filterCaptured?(entities: EntitySnapshot[], checkpointId: string | null): EntitySnapshot[];
/** Read-only capture of what survives a death retry. Called once at the top of restore() when !resume.
 *  MUST be side-effect free. L7 encounter snapshot + alpha packs 700-714 (:877-885); L10 mega position, charge,
 *  overpass, finale radio, charging (:893-909); L8 arena wounds (:914-919). */
retainOnRetry?(checkpointId: string): unknown;
/** Replace the whole restore (Mission.ts:886-889): L10 with state.cureFront → cure.apply(); return true. */
interceptRetry?(): boolean;
/** After the checkpoint state is assigned (Mission.ts:935-954): L10 retained states/counters. */
patchRestoredState?(retained: unknown): void;
/** On the cloned checkpoint entities before EntityStore.restore (Mission.ts:967-975): L10 mega position, L8 wounds. */
patchRestoredEntities?(entities: EntitySnapshot[], retained: unknown): void;
/** Right after world.npcs.restore(delta) (Mission.ts:1082): L1 restore(delta). */
onEntitiesRestored?(delta: number): void;
/** Right after restoreSeams (Mission.ts:1106-1107): L7 restoreRetry(retained); L10 cure.apply(). */
afterSeams?(retained: unknown, resume: boolean): void;
/** After vehicles/gates/zones are rebuilt (Mission.ts:1123-1128): L2–L6 restore(delta); L9 rebuild(). */
onRestored?(delta: number): void;
/** Checkpoint seams, keys exactly as today ('l8', 'l9'). See the order note below. */
seams?(): Readonly<Record<string, SnapshotSeam>>;
/** Extra getState() keys (SimWorld.ts:795-796): { l9: clone(state) } / { l8: clone(state) }. */
stateSnapshot?(): Record<string, unknown>;
/** Mission.dispose (Mission.ts:1139-1141): L2, L3, L8. */
dispose?(): void;
}

/** World services created by installWorld (L7 encounters + departure, L10 encounters). */
export interface LevelWorldServices {
/** Seams keyed exactly as today: 'l7Encounters', 'l7Departure', 'l10Encounters'. */
seams?(): Readonly<Record<string, SnapshotSeam>>;
/** getState keys: L7 { l7, l7Departure } (SimWorld.ts:797-798). */
stateSnapshot?(): Record<string, unknown>;
/** SimWorld.reset (today the fields are nulled at :944-946). */
dispose?(): void;
}
```

**Seam order.** `checkpointSeams.ts` keeps today's name order:

`bicycle, toys, outbreak, props, destruction, chunks, ‹services seams›, ‹controller seams›, megaPursuit, mountedGun`

Because one level is active, this reproduces the old list `… l7Encounters, l7Departure, l10Encounters, l8, l9 …` exactly. The `megaPursuit` restore flag `world.scenario !== 'L10'` becomes the rule `respawn.megaKillPersistsAcrossRetry`.

### 2.1 Campaign policy (composition roots)

```ts
export interface LevelCampaign {
/** When the root calls mission.begin(): 'briefing' (UI accepts), 'on-load' (L7: services prepare, then begin, Game.ts:560-563),
 *  'after-prepare' (L10: begin then cureResume, Game.ts:571-574), 'after-view' (L9, Game.ts:608). */
readonly beginPolicy: 'briefing' | 'on-load' | 'after-prepare' | 'after-view';
/** L7 calls encounters.prepare() directly before begin (Game.ts:561; tools/sim-runner/levels.ts:109). Keep the double prepare. */
onLoaded?(world: SimWorld): void;
/** Arguments for loadComposition (Game.ts:521-528): L2 aftermath = campaign.world.L1; L7 survivors = results.L6.escapedSurvivors;
 *  L8 survivors = results.L7.escapedSurvivors and companion = results.L7.companion. */
carryIn?(campaign: CampaignSave | null): LevelCarryIn;
/** Starts with an empty rack (Game.ts:438, 555; GameUI.ts:521): L1. */
readonly startsUnarmed?: boolean;
/** Hand-over / save points (Game.ts:754-824): L7 handover, L8 transferOrNull, L9 save(), L10 cure saves. */
onLevelCompleted?(world: SimWorld, campaign: CampaignSave): void;
}
```

`prefetchL8` (L7, Game.ts:585), the L4 alarm warm-up (Game.ts:583) and the L10 camera-zoom resume (Game.ts:614) stay in Game.ts until a browser-side `views` policy exists (lane I4). They count against the ratchet until then.

### 2.2 Rules access

`src/sim/missions/levelRules.ts` holds the type (section 4), `defaultLevelRules`, and two helpers:

- `worldRules(world)`: `levelPackage(world.scenario)?.rules ?? defaultLevelRules`, recomputed on each call.
- `missionRules(world)`: the same lookup keyed by `world.missions?.def.id`.

### 2.3 Hook points for shared systems (`LevelSimHooks`)

Every hook is optional and returns `undefined`/`false` when the level has no opinion. Each line gives today's call site(s). Groups A/B/C are the sim-core audit's categories.

```ts
export interface LevelSimHooks {
// Infected AI (group C)
/** Before the brain runs; true = the level drove this infected this tick (InfectedSystem.ts:885-886 L8 bosses.controlCarrier/control; :916 L10 hangarBoundary). */
preBrain?(e: EntitySnapshot): boolean;
/** A bite on a level follower (InfectedSystem.ts:3087 L7 woundFollower); true = the bite is absorbed. */
absorbBite?(target: EntitySnapshot, biter: EntitySnapshot): boolean;
/** Extra sight blocker (Perception.ts:226, 233, 245; Companion.ts:748: L10 corn). */
sightBlocked?(a: { x: number; z: number }, b: { x: number; z: number }): boolean;
/** Per-cell nav movement cost installed at InfectedSystem construction (:307-311 L10 corn 1/0.85). */
navMovementCost?(): ((x: number, z: number) => number) | undefined;
/** Spawn-time policy (InfectedSystem.ts:521 L3 human sprinter counter, :527 L10 alpha contract; SpawnDirector.ts:297 L10 cure-region alpha). */
spawnPolicy?(archetype: string, opts: Record<string, unknown>): Record<string, unknown> | undefined;
/** Mega phase-2 wave call (AlphaSupportMoves.ts:122 L10 callWave). */
alphaWave?(): void;

// Damage and combat
/** Rewrite or cancel a hit (Damage.ts:271-281 L7 rocket on followers → 0; :289-290, :322, :449 L10). The L1 melee values are a rule, not a hook. */
damageModifier?(hit: unknown, source: EntitySnapshot, target: EntitySnapshot): unknown | 0 | undefined;
/** Weapon swap blocked (Combat.ts:106 L8 bosses.swapBlocked). */
weaponSwapBlocked?(): boolean;
/** Player may use on-foot combat while in a vehicle / during scripted phases (Combat.ts:128-129, 440; SimWorld.ts:329, 347, 445, 473: L9 hatch + phases). */
playerCombatGate?(): { hatch: boolean; blockedPhase: boolean } | undefined;

// Civilians, followers, companion
/** Survivor tick: true = the level drove this follower (Survivors.ts:53-54 L8, L7, L6 follower). */
followerOverride?(e: EntitySnapshot): boolean;
/** L5 ingress goal (Survivors.ts:66). */
survivorIngress?(e: EntitySnapshot): unknown;
/** Armed follower defence (defence.ts:78-113: L5 escort, L6 subway, L7 roster). */
armedDefence?(e: EntitySnapshot): boolean | undefined;
/** Civilian tick: 'skip' this civilian (Outbreak.ts:337-400: L9 grabbed/claims, L7 knockdown, L3 waiting, L5 arming, L6 subway, L5/L6/L8 metro/breach, L5 station). */
civilianTick?(e: EntitySnapshot): 'skip' | undefined;
/** Turned-body rise slot policy (Outbreak.ts:607 L2; :1063-1144 L2/L1/L4). */
turnSlotPolicy?(victim: EntitySnapshot): 'own-slot' | 'yield' | undefined;
/** Ally run/regroup overrides (Allies.ts:114, 625 L6 run; :128 L8 arena wait; :393-405 L7/L9 bite rescue; L3/L4 squad clauses). */
allyOverride?(e: EntitySnapshot): unknown;
/** Companion override, true = handled (Companion.ts:362 L2 boardCompanion; :370 L8 companion; :44 L8 arena lookout). */
companionOverride?(e: EntitySnapshot): boolean;
/** Companion route grid / escort shoulder (Companion.ts:385 L8 followerNav; :579 L8 escortShoulder). */
companionRoute?(e: EntitySnapshot, distanceM: number): { nav?: NavGrid; shoulder?: { x: number; z: number } } | undefined;
/** Companion phase that changes pace/lead (Companion.ts:552, 568: L6 'exit'). */
companionPhase?(): 'exit' | undefined;
/** NPC navigation grid (Npcs.ts:40, 88, 280: L6 navigationFor). */
npcNavigation?(e: EntitySnapshot): NavGrid | undefined;
/** Level owns this actor's pose (AgentMotion.ts:121 L9 driving.ownsPose). */
ownsPose?(e: EntitySnapshot): boolean;
/** Story protection (storyProtection.ts:17-36 L8 actors, L9 protectsCrew, L10 hangar, L3 waitingIds; humans.ts:37-39). */
storyProtected?(e: EntitySnapshot): boolean;
/** Bodies exempt from separation / soft contact (CharacterSeparation.ts:338, 345 L9; SolidRegistry.ts:497 L6 followers). */
contactExempt?(e: EntitySnapshot): boolean;
/** Passenger hull and convoy clearance (SolidRegistry.ts:511, 580 L4). */
passengerHull?(e: EntitySnapshot): unknown;
clearOfMovingVehicles?(at: { x: number; z: number }, e: EntitySnapshot, radius: number): boolean | undefined;
/** Squad ids the trap rescue carries along (TrapRescue.ts:203 L3). */
rescueSquad?(): readonly number[];

// Vehicles and chunks
/** Vehicle policy (Vehicles.ts:187-1445: L9 bus/boost/holding/poseHatch/evacuation/carId; L8 departing/carId). */
vehicle?: { classOf?(carId: number): number | undefined; boosting?(id: number): boolean; holding?(id: number): boolean;
            poseHatch?(): void; missionCarId?(): number | undefined; departing?(): boolean; evacuation?(): unknown };
/** Chunk residency (ChunkResidency.ts:118 L9 busSupport; :234, :258 L10 roadblock members). */
residency?: { busSupport?(): unknown; holds?(id: number): boolean; spawned?(): Record<string, unknown> };

// Respawn
/** Per-infected respawn clear (Respawn.ts:61-69 L9: detach APC boarders). */
onRespawnClear?(e: EntitySnapshot): void;
/** Retry mercy keyed by checkpoint (Respawn.ts:151-155 L10). Value-only, but it reads the mission checkpoint id. */
retryMercy?(checkpoint: string | null): { clearM: number; pursueM: number; delayS: number } | undefined;
/** After the threat clear (Respawn.ts:157-161 L10 holdCarried). */
afterRespawnClear?(anchor: { x: number; z: number }, pursueM: number, delayTicks: number): void;
/** Replace the respawn placement (Respawn.ts:163-169 L9 driving: safeBridgeStart + poseHatch). Return true = handled. */
respawnOverride?(): boolean;

// Mission engine extras
/** Additional interact rings (interaction.ts:30-37 L10 cure console; :95 L6). */
interactions?(): readonly unknown[];
}
```

The group C hooks (`preBrain`, `sightBlocked`, `damageModifier`, `turnSlotPolicy`, routing set pieces) are specified here so lane E can wire Mission and SimWorld once. Their bodies move in wave 4 lane R. Until then the shared call sites stay as they are and count against the ratchet.

### 2.4 Presentation (lane I)

`LevelPresentation` is headless: it reads only sim state, so unit tests can use it. `LevelViewConfig` and `LevelView` live with the browser views.

```ts
export interface StoryBubble { id: number; text: string; at: number; until: number }
export interface AlarmCue { key: string; id: number; x: number; z: number; text: string; until: number; kind: 'wait' | 'attack' | 'lost' }

export interface LevelPresentation {
/** Story bubble: Hud.ts:441, 1384 and render/npc/talkingNpc.ts (state.l1.say ?? l2.say ?? l6.say). */
say?(): StoryBubble | null;
/** HUD alarm: Hud.ts:1268 (l7Encounters.state.alarm ?? l5.alarm ?? l6.alarm). */
alarm?(): AlarmCue | null;
/** Ping cue with its range rule: Hud.ts:1281-1288, 1341 (l5.cue, l5.survivors.cueRangeM, l5.found). */
cue?(): { key: string; x: number; z: number; until: number; text: string; rangeM?: number } | null;
/** Courier seated in a scripted vehicle: GameView.ts:1363, 2182, 2185, 2311; VehicleView.ts:1027 (l2.seated, l4.seated). */
seated?(): { vehicleId: number | null } | null;
/** Shot that takes the camera: GameView.ts:1375 (l9 ?? l8 ?? l7Departure cameraPose). */
cameraPose?(): CameraPose | null;
/** Story beat framing focus: GameView.ts:1383 (l1.beat). */
storyFocus?(): { x: number; z: number } | null;
/** Level cinematic hides HUD/markers/bars: HealthBars.ts:246, ObjectiveMarker.ts:61, MissionUI.ts:244, GameUI.ts:676,
 *  AudioService.ts:674, GameView.ts:2141 (l7Departure.cinematic). */
cinematic?(): boolean;
/** Screen fade: Game.ts:261-266 (l5.fading with l5.emerge fade times; l7Departure.fading). */
fade?(): { active: boolean; outS?: number; inS?: number } | null;
/** Indoor/cellar grade: GameView.ts:1323-1327 (L4 descendAt; L5 phase 'cellar'). */
indoor?(): boolean;
/** Occlusion exceptions near the camera target: GameView.ts:2194-2222 (L10 gantry/tunnel, whole buildings; L5 metro entrance; L1/L2 fire station). */
keepWhole?(at: { x: number; z: number }): { keepWhole: string | null; keepRoof?: string | null; wholeBuildings?: boolean } | undefined;
/** Objective text decoration: objectiveText.ts:16-82 (L8 guide, L9 driving.text, L4 war/barred, L6 gateStatus, L5 metroStatus, L7 corridorGroup, L8 aboard). */
objectiveText?(base: string): string;
/** Extra HUD status lines/cards: Hud.ts:1155-1230 (L5 cards, L7 missing, L7 departure, L8 boarding, L10). */
hudLines?(): readonly string[];
/** Marker anchor override: markerAnchor.ts:24-77 (L4, L5, L9, L10); ObjectiveMarker.ts:46-55 (L3 crossedAt, L4, L5 shutterAt). */
markerAnchor?(marker: string | null): Anchor | null | undefined;
/** Music beat: data/musicBeats.ts:33-60 (l1/l2/l4 phase, L3, L5 found, L8, L10). */
musicBeat?(): string | null;
/** Result and failure wording: MissionUI.ts:192-202 (L8 vehicle destroyed, L6 and L1 result cards). */
resultView?(): { failure?: string; result?: unknown } | undefined;
/** Lighting inputs: GameView.ts:1960 (l5.gloom), :1042, :2466 (l6.flashlight), :2137, :2427 (l6 metro power). */
gloom?(): number;
flashlight?(): boolean;
metroPower?(): { main: boolean; emergency: boolean } | null;
/** Vehicle roles for views: VehicleView.ts:114-124, 188, 572, 626, 687, 947-953; EntityAssets.ts (l2 truck/crew, l8/l9 carId, l7 bus). */
vehicleRoles?(): { missionVehicleId?: number; truckId?: number; crewIds?: readonly number[]; busId?: number };
}
```

```ts
// src/render/levelView.ts (render-side shared types; views implement them inside src/levels/LN/views)
export interface LevelView {
readonly object: import('three/webgpu').Object3D;
load?(): Promise<void>;
/** One signature replaces today's update() / update(alpha) / update(world). */
update(frame: { alpha: number; seconds: number; world: SimWorld }): void;
dispose(): void;
}
export type LevelViewFactory = (ctx: { world: SimWorld; materials: Materials }) => LevelView[];
export interface LevelViews { config: LevelViewConfig; create?: LevelViewFactory; insert?: 'early' | 'actors' }
```

`LevelViewConfig` collects static render tuning now keyed on scenario in `GameView.ts`. Values by level:

| Field | Today | Site |
|---|---|---|
| `fullShaderWarmUp` | L1–L7, L10, and L9 (via `missions.l9`) | GameView.ts:657-668 |
| `groveInstancing` | L1–L7 | :750-758 |
| `cellarGrade` (PostFx flag + cellar bounds) | L4, L5 | :329, :372-382, :859 |
| `departureLighting` (Lighting arg) | L7 | :403, :728 |
| `departureDistrictKey` | L7 | :368 |
| `cooperativeLoad` | L8 | :386 |
| `framing` | L10 (`l10Framing`) | :389 |
| `courierVariantFromSurvivor` / `hidesCourierInMenu` | L1 | :801, :2554 |
| `headlamp` | L6 | :802, :953, :1042 |
| `routeLodPrepare` / `lodCap` | L6 / L7 = 16 | :829, :835 |
| `lod2Cap` | L7 = `lodPolicy.lod2From` | :1145 |
| `dof` | L1 | :861 |
| `labAccident` | L1 | :927 |
| `compileLanes` | L10: webgpu 24 / webgl 12 | :971 |
| `soloPreRender` | L3, L6, L8 | :992 |
| 7th `preRender` arg | L7 | :995 |
| `revealPrewarm` | L4 | :1000-1003 |
| `sharedCrowdRegistry` | L4 | :1050 |
| `crowdStreamAtLoad` | L10 | :573 |
| `prewarmMedkits` | L5, L10 | :623 |
| `prewarmServiceGates`, `metroPowerAtLoad` | L6 | :624, :629 |
| `pacedLoadHigh` | L3, L5 | :650 |
| `skipPlayWarmup` | L10 | :1340 |
| `revealRadiusM` | L10 = 18, else 3.2 | :2247 |
| `markerShot` | L3 = false | :2104-2105 |
| `groundFocus` | L7 | :2549 |

Per-level camera behaviour becomes a `LevelView` with an `update` hook on the camera rig: L3 attack scale and pull (:1474-1527), L2 rescue zoom floor (:1488), L8 no-pull (:1529), L2 truck ride focus (:1531-), L10 epilogue pull (:1498-1513), L10 mega reveal (:1397), L8 zoo exit (:1935-1942), L6 night cinematic offset (:1949).

---

## 3. Inventory: every per-level call from shared code → destination

Legend: **H** = hook (section 2.3) · **LC** = LevelController member · **R** = LevelRules field (section 4) · **P** = LevelPresentation · **VC** = LevelViewConfig · **V** = LevelView (file moves to `src/levels/LN/views`) · **M** = code moves into the level package · **N** = neutral shared data file · **B** = group-B flag, specified but migrated in wave 4 R.

### 3.1 `src/sim/missions/Mission.ts` (lane E2b)

| Lines | Today | Destination |
|---|---|---|
| 2, 5-7, 11-15 | imports of 9 controllers | removed; `levelPackage(def.id)` |
| 49-62, 70-78 | 9 fields, construction order l10, l9, l8, l1, l2, l3, l4, l6, l5 | `controller = levelPackage(def.id)?.createController(this) ?? null`, at the same point (before `state`) |
| 104-106 | `def.id === 'L10' && crossingHandover` subtitle | LC `init` |
| 119-122 | `l1?.noteTurned/noteEscaped` | LC `noteCivilian` (same subscription) |
| 162 | `def.id === 'L7'` → `world.l7Encounters.prepare()` | L7 adapter `prepare` → services |
| 163-170 | `lN?.prepare()` | LC `prepare` |
| 182-183 | `l8/l9.begin()` | LC `begin` |
| 289-297 | `lN?.update()` | LC `update` |
| 372 | cheat `l8.advance()` on 'sanctuary' | LC `beforeComplete` |
| 375-380 | `lN?.completed(id[, cheat])` | LC `completed` |
| 395-401 | `lN?.advance()` chain | LC `advance` |
| 456-464 | `l5.result()` hoisted; l1, l6, l7Departure (`def.id==='L7'`), l8 results | LC `result`, called once before the stats clone (finding 4) |
| 465 | `l9?.end()` | LC `end` |
| 468 | `def.l2‖l3‖l4‖l5‖l8 ‖ epilogue` | LC `autoContinue` (epilogue stays generic) |
| 479 | `def.l8 && 'target-destroyed'` checkpoint | LC `failCheckpoint` |
| 493-499 | `state.l4.phase` war/collapse, `this.l1`, `l4.respawn()` | LC `keepsWorldOnDeath`, `onKeptWorldRespawn` |
| 686 | radio ticks by `'L10.research'` / `def.id === 'L1'` | LC `radioTicks` |
| 788-799 | L10 capture filter | LC `filterCaptured` |
| 865 | L1 fast-forward in `loadCheckpoint` | LC `fastForwardGap` |
| 877-885, 893-919 | L7 retry snapshot, L10 retained values, L8 arena wounds | LC `retainOnRetry` (single call at top, `!resume`) |
| 886-889 | `cureFront` → `l10.cure.apply()`; return | LC `interceptRetry` |
| 935-954 | L10 retained state/counters | LC `patchRestoredState` |
| 967-975 | mega position, wounds | LC `patchRestoredEntities` |
| 987-988 | `state.cureFront` `deadAt` shift | stays (keyed on generic state; wave 4 R) |
| 1082 | `l1?.restore(delta)` | LC `onEntitiesRestored` |
| 1105 | `restoreSeams` | seam list from `world.level` (section 2) |
| 1106-1107 | `l7Encounters.restoreRetry`, `l10.cure.apply()` | LC `afterSeams` |
| 1123-1128 | `l2..l6.restore(delta)`, `l9.rebuild()` | LC `onRestored` |
| 1139-1141 | `l2/l3/l8.dispose()` | LC `dispose` |

Compatibility getters: `Mission.prototype.lN` are defined by `src/levels/LN/compat.ts` (module augmentation plus `Object.defineProperty`, getter `controller?.id === 'LN' ? controller : null`). That keeps the roughly 34 src / 11 tests / 129 tools readers compiling with no shared-to-level import. The lint ratchet counts every remaining `.lN` read; lanes F, I and R remove them, and the last compat file is deleted when its count reaches 0.

### 3.2 `SimWorld.ts`, `l1Seams.ts`, composition roots (lanes E2c, E2d)

| Site | Today | Destination |
|---|---|---|
| SimWorld.ts:5-7, 12-14, 18-24 | level imports (layouts, L10 district/farm, L7 dressing, L7/L10 services) | removed; package `prepareLayouts` / `installWorld` |
| :136-138, :944-946 | `l7Encounters / l10Encounters / l7Departure` fields and reset | `world.level.services`; compat accessors from `src/levels/L7/compat.ts` and `L10/compat.ts` |
| :507-524 | 9-way `composition.id` layout ternary | package `prepareLayouts` |
| :527 | carried-id reservation, L7/L8 | R `world.reservesCarriedIds` |
| :534 | aftermath only L2 | R `world.keepsAftermath` |
| :541 | `supportWhenDisabled`, L7 | R `world.playerSupportWhenDisabled` |
| :594-603 | L10: motorbike at `{2800, 45}`, mega pursuit, mounted gun, l10Encounters + tick @ missions-0.1 | L10 `installWorld` (same order) |
| :604-612 | L7: dressing, encounters (+ ticks @ ai-0.1 and missions), departure install + tick | L7 `installWorld` (same order) |
| :329, 347, 445, 473 | `missions.l9.driving.hatch`, l9 phases | H `playerCombatGate` |
| :795-798 | getState `l9, l8, l7, l7Departure` | LC / services `stateSnapshot` |
| l1Seams.ts:26-60, :80-90 | name list with level names; `scenario !== 'L10'` | rename to `checkpointSeams.ts`; level seams from runtime; R `respawn.megaKillPersistsAcrossRetry` |
| Game.ts:521-528 | carry-in | `campaign.carryIn` |
| Game.ts:560-563, 571-574, 608, 610 | begin policies | `campaign.beginPolicy` / `onLoaded` |
| Game.ts:438, 555; GameUI.ts:521 | L1 clears loadout | `campaign.startsUnarmed` |
| Game.ts:261-266, 272-279 | fade, L7 departure hand-over | P `fade`; `campaign.onLevelCompleted` |
| Game.ts:754-824, 805-806 | L9 save, L10 saves, L8 `transferOrNull`, L7 progression | `campaign.onLevelCompleted` |
| Game.ts:875, 910, 972 | L9 hatch / canRepair, `state.l4` | H `playerCombatGate`; P (lane I) |
| tools/sim-runner/levels.ts:78-112 | same loading branches | uses `campaign.*` (tools may stay level-aware; switch to the package API) |

### 3.3 L7/L10 world services: every member read from shared code

| Member | Readers | Destination |
|---|---|---|
| `l7Encounters.follower` | Survivors.ts:54, defence.ts:113 | H `followerOverride`, `armedDefence` |
| `l7Encounters.state.roster` | Damage.ts:277, defence.ts:82, Allies.ts:395, EntityAssets.ts | H `damageModifier`, `armedDefence`, `allyOverride`; P `vehicleRoles` |
| `l7Encounters.woundFollower` | InfectedSystem.ts:3087 | H `absorbBite` |
| `l7Encounters.corridorGroup` | objectiveText.ts:68-69, Hud.ts:1178-1179 | P `objectiveText` / `hudLines` |
| `l7Encounters.state.alarm` | Hud.ts:1268 | P `alarm` |
| `l7Encounters.prepare / snapshot / restoreRetry / reserveSlots / update` | Mission.ts, Game.ts, SimWorld.ts | LC / `installWorld` / `campaign.onLoaded` |
| `l7Departure.cinematic` | AudioService:674, GameView:2141, HealthBars:246, ObjectiveMarker:61, GameUI:676, MissionUI:244 | P `cinematic` |
| `l7Departure.cameraPose` | GameView.ts:1375 | P `cameraPose` |
| `l7Departure.fading` | Game.ts:263 | P `fade` |
| `l7Departure.followMs` | AgentMotion.ts:209 (`l7Departure` import from data/l7) | R `followers.speedClampMs` |
| `l7Departure.state.phase` | CharacterSeparation.ts | B (contact) |
| `l7Departure.state` / `.result` / `.install` / `.update` | EntityAssets.ts, Mission.ts, SimWorld.ts | P `vehicleRoles`; LC `result`; `installWorld` |
| `l10Encounters.holdCarried` | Respawn.ts:157 | H `afterRespawnClear` |
| `l10Encounters.callWave` | AlphaSupportMoves.ts:122 | H `alphaWave` |
| `l10Encounters.holdsRoadblockMember / state.spawned` | ChunkResidency.ts:234, 258 | H `residency` |
| `l10Encounters.state.billboardFallAt / hospitalOpenAt` | GameView.ts:2125-2130 | V (L10 view update) |
| `l10Encounters.state.convoyCrates` | InteractionView.ts:386 | P (lane I; crate archetype) |
| `l10Encounters.state.roadblockGates` | Hud.ts:1012, 1025 | P `hudLines` |

### 3.4 Mission controller members read from shared code (`missions.lN.*`)

| Member | Readers | Destination |
|---|---|---|
| `l2.boardCompanion` | Companion.ts:362 | H `companionOverride` |
| `l4.passengerHull`, `l4.clearOfMovingVehicles` | SolidRegistry.ts:511, 580 | H `passengerHull`, `clearOfMovingVehicles` |
| `l5.ingress` | Survivors.ts:66 | H `survivorIngress` |
| `l5.metroStatus` | objectiveText.ts:66, Hud.ts:1227 | P `objectiveText`, `hudLines` |
| `l5.fading` | Game.ts:261 | P `fade` |
| `l6.follower` | Survivors.ts:54, defence.ts, Allies.ts | H `followerOverride`, `armedDefence`, `allyOverride` |
| `l6.navigationFor` | Npcs.ts:40, 88, 280 | H `npcNavigation` |
| `l6.gateStatus` | objectiveText.ts:59, InteractionView.ts:966 | P `objectiveText`; L6 view |
| `l8.bosses.control / controlCarrier` | InfectedSystem.ts:885-886 | H `preBrain` |
| `l8.bosses.swapBlocked` | Combat.ts:106 | H `weaponSwapBlocked` |
| `l8.bosses.state` | Outbreak.ts:1257 | H `civilianTick` (flamingo) |
| `l8.follower` | Survivors.ts:53 | H `followerOverride` |
| `l8.companion`, `followerNav`, `escortShoulder` | Companion.ts:370, 385, 579 | H `companionOverride`, `companionRoute` |
| `l8.breached` | Npcs.ts:157, Outbreak.ts:390, 1013-1042 | B (breach flag) / H `civilianTick` |
| `l8.departing`, `l8.state.carId` | Vehicles.ts:218, 225, 249, 440, 608; VehicleView.ts:115; Hud.ts:537 | H `vehicle.*`; P `vehicleRoles` |
| `l8.state.arenas` | Allies.ts:128, Hud.ts:533, 603, L8Gates, L8FlamingoLandings | H `allyOverride`; P `hudLines`; V |
| `l8.state.perimeterGateBreaks / sealedAt` | GameView.ts:1937, L8Gates | V |
| `l8.state.guideDone`, `l8.boarding` | objectiveText.ts:19, Hud.ts:1202 | P |
| `l8.cameraPose` | GameView.ts:1375 | P `cameraPose` |
| `l8.transferOrNull` | Game.ts:806 | `campaign.onLevelCompleted` |
| `l9.driving.state` | CharacterSeparation.ts:338-345, Allies.ts:401, Outbreak.ts:337, 955, Vehicles.ts:1342, 1445, markerAnchor.ts:32, MissionUI.ts:22, Vfx.ts, talkingNpc.ts | H `contactExempt`, `allyOverride`, `civilianTick`, `vehicle.evacuation`; P |
| `l9.driving.claims` | Outbreak.ts:372 | H `civilianTick` |
| `l9.driving.ownsPose` | AgentMotion.ts:121 | H `ownsPose` |
| `l9.driving.protectsCrew` | storyProtection.ts:26, humans.ts:39 | H `storyProtected` |
| `l9.driving.boosting / holding / poseHatch` | Vehicles.ts:289, 318, 1220 | H `vehicle.*` |
| `l9.driving.safeBridgeStart + poseHatch` | Respawn.ts:163-167 | H `respawnOverride` |
| `l9.driving.busSupport` | ChunkResidency.ts:118 | H `residency.busSupport` |
| `l9.driving.hatch` | Combat.ts:128, 440; SimWorld.ts; Game.ts:875 | H `playerCombatGate` |
| `l9.driving.text / canRepair` | objectiveText.ts:33; Game.ts:910 | P / campaign |
| `l9.state.phase` | Combat.ts:129, Respawn.ts:163, markerAnchor.ts:31, SimWorld.ts, ActionView.ts, Hud.ts | H `playerCombatGate`; P |
| `l9.state.carId / driving` | Vehicles.ts:440, 1186, 1223; VehicleView.ts:188; Hud.ts:583; GameView.ts:1366 | H `vehicle.missionCarId`; P / V |
| `l9.cameraPose`, `l9.save` | GameView.ts:1375; Game.ts:758 | P `cameraPose`; campaign |
| `missions.l9` (presence) | Respawn.ts:61 | H `onRespawnClear` |
| `l10` (presence), `l10.cure.*`, `l10.epilogue.skip` | interaction.ts:30-37, GameView.ts:1498, CampaignUI.ts | H `interactions`; V (epilogue pull); campaign UI (I) |
| `l1/l2/l4/l5` phase and found | data/musicBeats.ts:49-60 | P `musicBeat` |

### 3.5 `MissionState.lN` fields read from shared code

The `MissionState.lN` keys stay in the save format. Their types move into the packages: E2a adds `interface LevelStates {}` to `types.ts` with `MissionState extends LevelStates`, and each `src/levels/LN/state.ts` augments it (`l1?: L1State`, …).

| Field(s) | Shared readers | Destination |
|---|---|---|
| `l1.say`, `l2.say`, `l6.say` | Hud.ts:441, 1384; talkingNpc.ts | P `say` |
| `l1.beat` | GameView.ts:1383 | P `storyFocus` |
| `l1.house` | InfectedSystem.ts:2674, Outbreak.ts:1074 | M (L1 house set piece, wave 4 R) |
| `l2.seated`, `l4.seated` | GameView.ts:1363, 2182, 2185, 2311; VehicleView.ts:1027 | P `seated` |
| `l2.truckId`, `l2.crewIds`, `l2.phase` | VehicleView.ts:114, 124, 572, 687, 947, 953; GameView.ts:1531, 2290, 2324; talkingNpc.ts | P `vehicleRoles`; V (L2 camera rig) |
| `l3.finaleAt`, `l3.barrierClosedAt` | GameView.ts:1475-1477, 2319-2320; InfectedSystem.ts:1127 | V; M (R) |
| `l3.crossedAt` | ObjectiveMarker.ts:46 | P `markerAnchor` |
| `l3.squad`, `l3.squadIds`, `l3.segment` | InfectedSystem.ts:2941, 2990, 3014; HealthBars.ts:255; TrapRescue.ts:203; talkingNpc.ts | M (R) / H `rescueSquad` / P |
| `l3.waitingIds`, `l3.waves`, `l3.phase` | Outbreak.ts:359, humans.ts:37, Perception.ts, storyProtection.ts:36, Allies.ts:533, 673 | H `civilianTick`, `storyProtected`, `allyOverride` |
| `l4.phase`, `l4.director` | Mission.ts:493, InfectedSystem.ts:1157, 1163, 3135, 4435, Outbreak.ts:799, 946 | LC `keepsWorldOnDeath`; M (L4 army approach, R) |
| `l4.descendAt` | GameView.ts:1325 | P `indoor` |
| `l4.barredAt` | AudioEventMapper.ts, objectiveText.ts:48 | P `musicBeat` / `objectiveText` |
| `l4.qmId` | talkingNpc.ts | P |
| `l4` (presence) | GameView.ts:450 (MilitaryPerimeter), InfectedSystem.ts:2910, AudioService.ts:446 | V; M (R); P |
| `l5.metroAt`, `l5.stationIds` | AgentMotion.ts:275, CharacterSeparation.ts, Outbreak.ts:390, 400 | B / H `civilianTick` |
| `l5.alarm`, `l5.cue`, `l5.found`, `l5.survivors`, `l5.phase` | Hud.ts:1155, 1219, 1268-1341; GameView.ts:1420, 2201, 2511 | P `alarm`, `cue`, `hudLines`, `keepWhole` |
| `l5.gloom`, `l5.shutterAt` | GameView.ts:1960, 2329; ObjectiveMarker.ts:55 | P `gloom`, `markerAnchor`; V |
| `l5` (presence) | AgentMotion.ts:207, defence.ts:78 | R (mission-bound) |
| `l6.phase` | Companion.ts:552, 568; Outbreak.ts:377 | H `companionPhase`, `civilianTick` |
| `l6.survivors` | Outbreak.ts:383, SolidRegistry.ts:497 | H `civilianTick`, `contactExempt` |
| `l6.alarm`, `l6.flashlight`, `l6` (metro), `l6.gates`, `l6.entries` | Hud.ts:1268; GameView.ts:1042, 2137, 2427, 2466; InteractionView.ts:834-958 | P; L6 view |

### 3.6 `scenario` / `def.lN` / `def.id` branches in shared sim

Group A (numbers) is lane F and listed with values in section 4. Groups B and C are listed by line.

- **InfectedSystem.ts**
- A: 210, 212-215, 303, 306, 313, 596, 677, 800, 804, 813, 865, 1214, 1218, 1556; 307-311 → H `navMovementCost`.
- B: 1033-1034, 2438-2442, 2535, 2750-2751 (focus retention); 2511 (gunfire distraction); 4657 (L7 pocket escape); 2556, 4395, 4416 (L1 routing).
- C: 456, 780-783, 967, 973, 988, 1150, 1157, 1163, 2071, 2128, 2445, 2910, 2978, 3135, 4435, 4580, 4585, 4605, 4722 (L4 army/breach); 1001, 1147, 1186 (L8 gate); 885-886, 916 → H `preBrain`; 521, 527 → H `spawnPolicy`; 856-857, 1321, 1568, 1757-1761, 2431, 2446, 2462, 3701, 3737 (L10); 1126-1127, 2940-2941, 2990, 3014 (L3); 2602 (L6); 2643, 2674 (L1 forecourt/house); 3087 → H `absorbBite`.
- **Perception.ts**: A: 189, 192, 211, 263, 339. C → H `sightBlocked`: 226, 233, 245.
- **SpawnDirector.ts**: A: 73-77, 150, 158, 165. C: 297 → H `spawnPolicy`.
- **AgentMotion.ts**: A: 25-43 (`trackingFor`), 188, 207-209, 268, 427. B: 275, 298, 333, 348, 377, 385. C: 121 → H `ownsPose`.
- **groupNature.ts**: A: 90, 95.
- **Npcs.ts**: A: 109 (mission-bound), 115, 151-154 (route follower), 198, 275-276. B: 91, 101, 157, 170. C: 477 (L10).
- **Companion.ts**: A: 545-556 (lead), 566-570 (pace), 573 (budget). B: 287, 435, 484. C: 44-45, 362, 370, 385, 478, 579, 688, 748.
- **Damage.ts**: A: 283-287 (L1 melee values), 459, 470 (L10 stagger floor). C → H `damageModifier`: 142-146, 271-281, 289-290, 322, 449.
- **CharacterSeparation.ts**: B: 27, 129, 176, 193. C → H `contactExempt`: 338, 345.
- **Outbreak.ts**: B: 128, 200, 298, 449-456, 789, 799, 860, 945-946 (L4 refuge doors, L1 models). C → H `civilianTick`: 337-400. → H `turnSlotPolicy`: 607, 1063-1144. Other C: 1008-1042, 1257 (L8 monkeys).
- **Allies.ts**: B: 103, 144, 160, 181, 272, 290, 298, 369, 415, 459, 602, 673, 701, 716, 757, 770, 792, 820 (L3 squad / L4 refuge / L7 run). C → H `allyOverride`: 114, 128, 200-203, 393-405, 533-535, 625.
- **Respawn.ts**: A: 53, 109, 152. C: 61, 157, 163-167.
- **Others**
- `missionHelpers.ts:42` (L8): M (R).
- `Combat.ts:106, 128-129, 440`: H.
- `Vehicles.ts:187-1445`: H `vehicle.*`. `Vehicles.ts:191` (L9 floor): B.
- `SolidRegistry.ts:497, 511, 580`: H.
- `ChunkResidency.ts:118, 234, 258`: H.
- `TrapRescue.ts:203`: H.
- `PropSystem.ts:83, 565, 625`: B (`world.propsRestoreDisplaced` L2; `world.toysLevel` L1; L9 pushables).
- `Barricades.ts:142, 438`: B.
- `PickupPlacement.ts:57, 68`: M (L2/L4 placement exclusions → `rules.pickups.exclusions`).
- `Hazards.ts:117, 151`: C (L10).
- `MegaPursuit.ts:105, 219, 1003-1005, 1061`: R `mega.mode: 'l10' | 'default'`.
- `AlphaSupportMoves.ts:18`: R / B (L10 rage phase).
- `WeatherSystem.ts:114, 118`: C (L6 fog near night-exit).
- `npc/install.ts:24-35, 86, 113`: R `world.npcInstall` (L8/L9 roster, L10, L7 mask).
- `DistrictWorld.ts:73, 81`: M (district quirks); `DistrictWorld.ts:189`: R.
- `progression/apply.ts:40, 44`: campaign (L10 cure arsenal / corgi).
- `storyProtection.ts:17-36`: H.
- `schema.ts:132`: time-of-day keys; keep (data keys, not level ids). Suppress or rename keys later.

### 3.7 render / ui / audio / assets → lane I

| File | Lines (level-coupled) | Destination |
|---|---|---|
| GameView.ts | setup branches listed in the §2.4 table | VC |
| GameView.ts | 508-530, 450-453 (props construction), 1156-1217 (update), 1542-1550 (dispose; numbers from the render audit, re-locate), 2125-2130 | V registry |
| GameView.ts | 1323-1327, 1363, 1375, 1383, 1397-1535, 1935-1962, 2137-2141, 2162, 2182-2222, 2290-2330, 2427-2511 | P (§2.4 rows) or V (camera rig) |
| GameView.ts | 1274-1275, 2073, 2300 | P `keepWhole` / L1 view (fire shutter) |
| GameView.ts | 1624-1626 | fixture scenario names: leave (debug fixtures) |
| Hud.ts | 410-411, 441, 533-637, 684-737, 957, 1012-1025, 1130, 1155-1230, 1268-1341, 1384 | P (`hudLines`, `alarm`, `cue`, `say`, `markerAnchor`); L8 arena zone → L8 view |
| MissionUI.ts | 21-22, 181-264, 341 | P `objectiveText`, `resultView`, `cinematic`; VC `fullFrameCinematic` (L4) |
| ObjectiveMarker.ts | 46-61 | P `markerAnchor`, `cinematic` |
| HealthBars.ts | 229, 246, 255, 284, 294 | P (`cinematic`, squad ids, mega bar gate L10, evacuee L7) |
| InteractionView.ts | 61, 163, 386, 788, 834-966 | L6 and L10 views (service gates, hatches, arena switch, crates) |
| VehicleView.ts, EntityAssets.ts | 114-1027; 186-586 | P `vehicleRoles`; VC (L9 driverSeat 817) |
| CrowdView.ts | 274-2122 (≈48 lines: crowd kind grove/regular/crossing/zoo, extra L1 roles L5/L6, alpha levels, L8 zoo surfaces, L10 streaming, L4 crowd-pose LOD) | VC `crowd` block |
| CivilianCrowd.ts, NpcView.ts, talkingNpc.ts, ActionView.ts, Vfx.ts, Blasts.ts, CorpseLayout.ts, WeatherView.ts, DistrictBuild.ts, DistrictView.ts, Corn.ts, FairhavenDressing.ts, MountedGunView.ts, CourierPresenter.ts, carTransition.ts, DistrictOcclusion.ts, NightAccents.ts, Lighting.ts | line lists from `grep -nE` (e.g. CivilianCrowd 214…1594; talkingNpc 25…165; DistrictBuild 200…644) | lane I classifies each line as P / VC / V. **Not individually verified in this design.** Lighting `preset === 'L1'` compares lighting preset keys, not scenario; suppress or rename. |
| AudioService.ts, AudioEventMapper.ts, StreamedMusic.ts, MusicDirector.ts, AudioRegistry.ts, data/musicBeats.ts | AudioService 77-956 (scored level, banks, L5 score, L10 sanctuary, L6 hum) | VC `audio` block + P `musicBeat`; `audio/L1Arc.ts` → `src/levels/L1/views/` |
| assets/prefetchAssets.ts | 45-71 | VC `prefetch` (L2/L3/L4/L5 layout props) |
| ui/Onboarding.ts | 140, 164-165 | VC `onboardingSteps` (L1 0-7, L2 5-7, else 7-8) |
| ui/CampaignUI.ts:221, ui/LevelTransition.ts:28, telemetry/replayDriver.ts:69 | — | campaign / VC; replay may keep ids |

---

## 4. `LevelRules` (lane F): every group-A number, with today's value

`src/sim/missions/levelRules.ts` defines the type and `defaultLevelRules` (the current "else" branch). Each `src/levels/LN/rules.ts` supplies only the fields that differ from the default. Values reference the level's own data file, not copies (e.g. `l3.density.caps.low`), so there is still one source.

"Bound" says which helper the call site must use: **W** = `worldRules(world)` (today `world.scenario`), **M** = `missionRules(world)` (today `world.missions?.def.lN` / `state.lN`).

| Rule | Bound | Default | Per-level values | Site |
|---|---|---|---|---|
| `nav.infectedExclusionWalls` | W | `null` (not called) | L1, L2, L4: `[]`; L3: `l3BaseCollision` (levels/L3/collision) | InfectedSystem.ts:303, 306 |
| `nav.admissionClearanceM` | W | `null` (= `nav.clearance`) | L1, L2, L4: 0.35 | :210 (inside `excludeInfected`; Scene Lab also calls it) |
| `nav.wideClearanceM` | W | `null` (no wide grid) | L4: 0.7 | :212-215 |
| `director.strictAtStart` | W | false | L10: true | :313 |
| `ai.pathBudget` | W | 2000 | L9: 500 | :865 (`wideBudget` 12000 everywhere, unchanged) |
| `ai.alphaHpScale` | W | 1 | L7: 1.5 | :596 |
| `ai.autoAlphaTypes` | W | false | L3, L4, L5, L6, L7, L9, L10: true | :677 |
| `ai.deafToPlayerNoise` | W | false | L1, L3, L5: true (effective while `l1v2.infected.hearsPlayer` is `false`, `src/data/l1v2.ts:45`) | :800 |
| `ai.noiseRadiusCapM` | W | ∞ | L7: 35 | :804 |
| `ai.partyRushRadiusM` | W | ∞ | L5: 12 | :813 |
| `ai.alphaAuthoredSight` | W | false | L4, L5: true | :1214 |
| `ai.alphaNewHeardNeedsNoSight` | W | true | L5: false | :1218 |
| `ai.pounceRangeM` | W | 4 | L10: 8 | :1556 |
| `perception.closeAwarenessAll` | W | false | L5: true | Perception.ts:189 |
| `perception.hearingM` | W | 2 | L5: 6 | :192 |
| `perception.shotAwareness` | W | `{ rangeM: 12, los: true }` | L8: `{ rangeM: 30, los: false }` | :211 |
| `perception.closeSightLimitM` | W | 12 (squared 144) | L5: ∞ | :263 |
| `perception.playerPriorityM` | W | `null` (use `playerBiasM`) | L6: −6 | :339 |
| `director.lowTierCap` | W | `'half'` (`floor(levelCap/2)`) | L3: `l3.density.caps.low` = 100; L4: `l4.war.caps.infected.low` = 55 | SpawnDirector.ts:73-77 |
| `director.frameMarginM` | W | 0 | L4: 6 | :150, :158 |
| `director.widestScale` | W | `'none'` | L10: `'rocket-zoom'` | :165 |
| `followers.tracking` | W | `'temperament'` | L5: `'brisk-boost'` (companion or brisk → `l5FollowerTracking`, else none); L6: `'leader-moving'` (>0.2 m/s → `followerTracking`); L7: `'companion-only'`; L8: `'always'` | AgentMotion.ts:25-43 |
| `followers.brakeTracking` | W | true | L7: false | :188 |
| `followers.speedClampMs` | L5 **M**, L7 **W** | 0 | L5: `l5.follow.runMs` = 3.8; L7: `l7Departure.followMs` = 6.5 | :207-209 (keep the two gates: `missionRules` for L5, `worldRules` for L7) |
| `followers.idleSurvivors` | W | true | L7: false | :268 |
| `followers.companionYieldTicks` | W | 60 | L5: 30 | :427 |
| `followers.startDelayScale` | W | 1 | L5: 0.3 | groupNature.ts:90 |
| `followers.temperament` | W | true | L5: false (scale 1) | groupNature.ts:95 |
| `followers.swayM` / `briskSkipsSway` | W | 0.28 / false | L5: 0.18 / true | Npcs.ts:275-276 |
| `followers.groupStartBeat` | W | true | L7: false | Npcs.ts:115 |
| `followers.squadCatchUpCapM` | M | 0 | L3: 1.5 | Npcs.ts:109 |
| `followers.routeFollower` | L3 M; L5, L9, L7, L8 W | `[]` | L3: ally-follow + companion; L5, L9: companion; L7, L8: companion + follow-mode survivors | Npcs.ts:151-154 |
| `followers.companionFlowWaypoint` | L3 M, L8 W | false | L3, L8: true | Npcs.ts:198 |
| `companion.leadS` | W | `{ base: 0.25 }` | L3: `underThreat 0.6` (player > 2 m/s, infected < 4 m); L8: `moving 0.8` (player > 0.5 m/s); L6 exit phase: 0.65 (with H `companionPhase`) | Companion.ts:545-556 |
| `companion.minPaceMs` | W | 4.5 | L8: 4.8; L6 exit phase within 10 m: fixed 2.2 | :566-570 |
| `companion.pathBudget` | W | 1600 | L8: 16000 when distance > 6 m | :573 |
| `combat.playerMeleeOverride` | W | `null` | L1: `{ fists: unarmedDamage[0], bat: batDamage, batFinisher: batFinisherDamage, finisherFromBase: 30 }` (`l1v2.combat`) | Damage.ts:283-287 |
| `combat.alwaysStagger` / `megaStaggerFloorTicks` | W | false / 1 | L10: true / 30 | :459, :470 |
| `respawn.threatDelayS` | W | `mercy?.delayS ?? 4` | L3: `l3.mercy.respawnDelayS` = 20 | Respawn.ts:53 |
| `respawn.keepsFocus` | W | false | L6: true | :109 |
| `respawn.retryMercy` | W | `null` | L10: `{ checkpoints: ['l10-quarantine-gate', 'l10-convoy-7', 'cure-complex', 'cure-disperse-ready'], clearM: 150, pursueM: 160, delayS: 15 }` | :151-155 |
| `respawn.megaKillPersistsAcrossRetry` | W | true | L10: false | l1Seams.ts:87 |
| `world.reservesCarriedIds` | composition | false | L7, L8: true | SimWorld.ts:527 |
| `world.keepsAftermath` | composition | false | L2: true | :534 |
| `world.playerSupportWhenDisabled` | composition | false | L7: true | :541 |
| `world.districtWallThicknessM` | composition | 0.08 | L7: 0.35 | DistrictWorld.ts:189 |

`radioTicks` (Mission.ts:686) is an LC member, not a rule, because it is keyed on the line id.

Group B flags stay out of F's first pass (see §3.6). Each gets a `rules.behaviour.*` boolean in wave 4 R using the same pattern.

---

## 5. Target folder layout

Files that are not listed stay where they are.

```
src/sim/missions/
level.ts             NEW  LevelId, LevelPackage, LevelController, LevelWorldServices, LevelSimHooks, LevelPresentation, LevelCampaign
levelRules.ts        NEW  LevelRules, defaultLevelRules, worldRules(), missionRules()
levelRegistry.ts     NEW  registerLevels(), levelPackage()
checkpointSeams.ts   ← l1Seams.ts (git mv)
kit/setPiece.ts      ← spawnSetPiece from L4Spectacle.ts:13
Mission.ts, Respawn.ts, schema.ts, types.ts (LevelStates), events.ts, interaction.ts, controls.ts, missionHelpers.ts,
survivorName.ts, objectiveText.ts*, markerAnchor.ts*   (* emptied into presentation by lane I)
src/data/
survivorRoster.ts    ← l5Survivors (data/l5.ts)
allyRoster.ts        ← police/army/firefighter stat blocks (l3.soldiers, l4.soldiers, l2.allies.firefighter keep keys by reference)
campaignTuning.ts    ← l1v2 shared keys: civilians, infected, speedTiers, player, corgi, director, bicycle, toys
src/levels/
registry.ts          NEW  levelPackages: Record<LevelId, LevelPackage>
install.ts           NEW  registerLevels(levelPackages)   (side-effect module; composition roots only)
views.ts             NEW  levelViews: Record<LevelId, LevelViews>   (lane I; imported by Game.ts → GameView ctor)
missions.ts          L1 case → L1/mission.ts; dispatch → registry
compositions.ts, layouts.ts, loader.ts, districts/**, continuity.ts, decor.ts, … (unchanged in E)
L1/  index.ts rules.ts state.ts compat.ts mission.ts layout.ts data.ts(← l1v2 L1 keys: combat, house, forecourt, street, accident, sound)
     LevelOneOutbreak.ts L1Story.ts doorRoute.ts  presentation.ts  views/{L1Arc.ts (← audio/L1Arc.ts), index.ts}
L2/  … LevelTwoRescue.ts data.ts(← data/l2.ts) layout.ts mission.ts  views/{L2Props.ts, L2RescueProps.ts}
L3/  … LevelThreeCollapse.ts ArmyCheckpointBoom.ts data.ts(← l3.ts) collision.ts highway.ts navigation.ts layout.ts mission.ts views/L3Props.ts
L4/  … LevelFourWar.ts L4Collapse.ts L4ConvoyClearance.ts L4Spectacle.ts l4AlarmWarmup.ts data.ts(← l4.ts) perimeter.ts(← l4Perimeter.ts)
     layout.ts mission.ts views/MilitaryPerimeter.ts
L5/  … LevelFiveAftermath.ts data.ts(← l5.ts) metro.ts layout.ts mission.ts
L6/  … LevelSixSubway.ts data.ts(← l6.ts) mission.ts
L7/  … LevelSevenEncounters.ts LevelSevenDeparture.ts data.ts(← l7.ts) corridor.ts dressing.ts layout.ts mission.ts rocket.ts
     views/l7LakeWall.ts(← render/district/l7LakeWall.ts)
L8/  … LevelEightZoo.ts L8BossArenas.ts L8Gate.ts data/bosses.ts(← l8Bosses.ts) data/gate.ts(← l8Gate.ts) data/zooStaff.ts layout.ts mission.ts
     views/{L8Gates.ts, L8FlamingoLandings.ts}
L9/  … LevelNineCrash.ts LevelNineDriving.ts LevelNineEncounters.ts LevelNineSetPieces.ts data.ts(← l9.ts) district.ts mission.ts views/L9Props.ts
L10/ … LevelTenFinale.ts LevelTenStory.ts LevelTenEncounters.ts LevelTenEpilogue.ts CureFront.ts CuredPeople.ts FarmScares.ts
     data/finale.ts(← l10Finale.ts) data/story.ts(← l10Story.ts) + existing (alphaContracts, cameraFraming, crossingStories, district, encounters,
     farm, farmLayout, forecourts, layout, mission, roadsideBelt, vignettes)
     views/{L10Perimeter.ts, LevelTenEndingView.ts, l10Closing.ts, LevelTenOverview.ts}
```

Notes:

- `src/debug/bot/Level*Bot.ts` stay (debug is exempt). Moving them to `src/levels/LN/bot.ts` is optional and later.
- `src/data/l2Glass.ts` has no importer: report it as dead.
- Unread `l1v2` keys (`map`, `bots`, `checkpoints`, `perf`): report, per audit 3.2. Delete in wave 1 lane B if not already done.
- `src/content/districts/D-CURE.ts` importing `l10Finale` remains a transitive district → level edge. Districts are campaign content, not covered by the ban.
- Cross-level imports after E1: none. Today these are L8→l3, L7→l3, L3→l4, L10→l4, L1Story→l2, L6/L9→l5, and L7/L8/L9→L4Spectacle; all are resolved by E1.

### 5.1 ESLint (flat config, ESLint 10.12 / typescript-eslint 8.71)

Rule options do not merge across config objects. Each file group therefore gets one complete `no-restricted-imports` option set.

```js
import tseslint from 'typescript-eslint';

const LEVEL_IDS = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'];
const LEVEL_RE = '^L([1-9]|10)$';
const headless = { group: ['three/webgpu', 'three/tsl', '**/render/**', '**/ui/**', '**/debug/**', '*dom*'], message: 'Keep simulation dependencies headless.' };
const levelPkgGlobs = LEVEL_IDS.flatMap(id => [`**/levels/${id}`, `**/levels/${id}/**`]);
const noLevelImports = [
{ group: [...levelPkgGlobs, '**/levels/registry', '**/levels/install', '**/levels/views'],
  message: 'Shared code reaches a level only through LevelController / LevelSimHooks / LevelPresentation / LevelRules (src/sim/missions/level.ts).' },
{ regex: '(^|/)data/l\\d+[A-Za-z0-9]*$', message: 'Level data lives in src/levels/LN; shared code reads LevelRules.' },
];
const noLevelSyntax = [
{ selector: `BinaryExpression[operator=/^[!=]==?$/][left.type='MemberExpression'][left.property.name=/^(scenario|id)$/][right.type='Literal'][right.value=/${LEVEL_RE}/]`,
  message: 'No level-id comparison in shared code: use worldRules()/missionRules() or a level hook.' },
{ selector: `BinaryExpression[operator=/^[!=]==?$/][right.type='MemberExpression'][right.property.name=/^(scenario|id)$/][left.type='Literal'][left.value=/${LEVEL_RE}/]`,
  message: 'No level-id comparison in shared code.' },
{ selector: `Literal[value=/${LEVEL_RE}/]`, message: 'Level id literal in shared code (lists, switch cases, keys).' },
{ selector: `MemberExpression[property.name=/^l([1-9]|10)$/]:matches([object.property.name=/^(missions|mission|state|def)$/], [object.name=/^(mission|missions)$/])`,
  message: 'Per-level mission state/controller read: use LevelPresentation or a LevelSimHooks member.' },
{ selector: `MemberExpression[property.name=/^(l7Encounters|l7Departure|l10Encounters)$/]`, message: 'Level world service read: use world.level hooks/presentation.' },
{ selector: `TSImportType[argument.literal.value=/(levels\\/L\\d|data\\/l\\d)/]`, message: 'Type import of a level module.' },
];
const SHARED_SIM = ['src/sim/**/*.ts', 'src/physics/**/*.ts', 'src/core/**/*.ts'];
const SHARED_BROWSER = ['src/render/**/*.ts', 'src/ui/**/*.ts', 'src/audio/**/*.ts', 'src/assets/**/*.ts', 'src/input/**/*.ts', 'src/telemetry/**/*.ts', 'src/data/**/*.ts'];
const ROOTS = ['src/Game.ts', 'src/main.ts'];

export default tseslint.config(
{ ignores: ['dist/**', 'node_modules/**', 'folio-2025/**', 'preview/**', 'assets/**', 'experiment/**', 'references/**', 'initial-drafts/**', 'epics-pipeline/**'] },
...tseslint.configs.recommended,
{ files: [...SHARED_SIM, 'src/levels/**/*.ts'], ignores: ['src/core/Ticker.ts', 'src/levels/*/views/**'],
  rules: {
    'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'location', 'HTMLElement', 'HTMLCanvasElement', 'requestAnimationFrame', 'performance', 'Date'],
    'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use a seeded Rng stream.' }],
    'no-restricted-imports': ['error', { patterns: [headless] }],
  } },
{ files: SHARED_SIM, ignores: ['src/core/Ticker.ts'],
  rules: { 'no-restricted-imports': ['error', { patterns: [headless, ...noLevelImports] }], 'no-restricted-syntax': ['error', ...noLevelSyntax] } },
{ files: SHARED_BROWSER,
  rules: { 'no-restricted-imports': ['error', { patterns: noLevelImports }], 'no-restricted-syntax': ['error', ...noLevelSyntax] } },
{ files: ROOTS, // composition roots may import the three registry modules, nothing else of a level
  rules: { 'no-restricted-imports': ['error', { patterns: [{ ...noLevelImports[0], group: levelPkgGlobs }, noLevelImports[1]] }], 'no-restricted-syntax': ['error', ...noLevelSyntax] } },
// Level packages: never import another level; non-view files never import their own views.
...LEVEL_IDS.map(id => ({ files: [`src/levels/${id}/**/*.ts`], ignores: [`src/levels/${id}/views/**`],
  rules: { 'no-restricted-imports': ['error', { patterns: [headless,
    { group: [...LEVEL_IDS.filter(o => o !== id).flatMap(o => [`**/levels/${o}`, `**/levels/${o}/**`]), '**/views/**'],
      message: 'A level imports only shared code and itself; move shared pieces to src/sim/missions/kit or src/data.' }] }] } })),
...LEVEL_IDS.map(id => ({ files: [`src/levels/${id}/views/**/*.ts`],
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group: LEVEL_IDS.filter(o => o !== id).flatMap(o => [`**/levels/${o}`, `**/levels/${o}/**`]), message: 'A level view imports only shared code and its own level.' }] }] } })),
);
```

Assumptions the lint lane must check, since nothing here was run:

- **Selectors.** The `:matches` selector and the `TSImportType[argument.literal.value=…]` path (typescript-eslint 8 AST) need one fixture test each.
- **Ratchet.** Use ESLint bulk suppressions (`eslint --suppress-rule no-restricted-syntax --suppress-rule no-restricted-imports`, which writes `eslint-suppressions.json`, then `--prune-suppressions` after each cleanup commit) unless wave 0 already built its own ratchet. Either way, the count may only go down.
- **Known false positives** from the catch-all literal rule, to be suppressed and then renamed:
- lighting preset keys (`Lighting.ts` `preset === 'L1'`);
- time-of-day keys (`schema.ts:132`, `compositions.ts`);
- audio bank names (`AudioService.ts` `'L7'`, `MusicDirector('L1')`);
- `GameView.ts:1624-1626` fixture scenario names.
- **Infected brain fields.** `infected.l1` / `civilian.l1` / `c.l1` are not matched by the member selector, because its object is not `missions|state|def`. Their rename (sim-core: `L1Brain` is the campaign brain) is a separate wave-1 B / wave-3 item.

---

## 6. Commit plan

Every commit is behaviour-neutral and goes through:

1. `npx tsc --noEmit -p .` and `npm run lint`;
2. focused vitest, run remotely;
3. `sh tools/remote/run.sh $PWD -- npx tsx tools/sim-runner/fingerprint.ts --compare tests/fixtures/sim-fingerprint/base.json`, in two halves (`--levels L1,L2,L3,L4,L5` and `--levels L6,L7,L8,L9,L10`).

Views commits (I3/I4) also need Scene Lab captures (`npm run scene:gate`), because render is not in the fingerprint.

| # | Commit | Touches | Import churn (files; upper bounds from grep) | Lane / parallel |
|---|---|---|---|---|
| E0 | **Fingerprint coverage** (orchestrator, tools only): hash the `getState()` keys `l7, l7Departure, l8, l9, megaPursuit, ai` in a second digest; add `retry` (kill the courier at tick N, then respawn) and `resume` (`saveResume` → fresh load → `loadResume`) cases per level; re-record `base.json` on the unchanged tree | tools/sim-runner/fingerprint.ts, tests/fixtures/sim-fingerprint/base.json | 0 src | orchestrator, before E |
| E1a | `spawnSetPiece` → `src/sim/missions/kit/setPiece.ts` | L4Spectacle, LevelFourWar, LevelSevenDeparture, LevelEightZoo, LevelNineDriving, SceneLab | 6 | E (serial) |
| E1b | `l1Seams.ts` → `checkpointSeams.ts` (git mv, same names) | Mission.ts + importers | ~3 | E |
| E1c | `l5Survivors` → `src/data/survivorRoster.ts`; police/army/firefighter blocks → `src/data/allyRoster.ts` (l2/l3/l4 keep keys by reference) | data/l2, l3, l4, l5; LevelSixSubway, LevelNineDriving, survivorName, markerAnchor, L1Story, LevelSevenEncounters, LevelEightZoo, LevelThreeCollapse, LevelTenStory | ~14 | E |
| E1d | Split `l1v2` → `src/data/campaignTuning.ts` (shared keys) + L1 remainder (still `src/data/l1v2.ts` until E3) | 14 src readers + tests/engine/infected-ai.test.ts | ~16 | E |
| E1e | `missionIds/MissionId` → `level.ts` `levelIds/LevelId` | src/levels/missions.ts, Game.ts, importers | ~10 | E |
| E2a | Add `level.ts`, `levelRules.ts` (type, `defaultLevelRules`), `levelRegistry.ts`; `src/levels/LN/{index,compat,state}.ts` ×10 as adapters around classes at their **old** paths; move L1–L6 state types out of `types.ts` into the packages (augmentation); `src/levels/registry.ts`, `install.ts`; import `install` in `src/main.ts`, new `tests/setup/levels.ts` (vitest `setupFiles`), `tools/sim-runner/{levels,index}.ts`, and every tools/tests file that does `new SimWorld(` without reaching sim-runner | new files; types.ts; main.ts; vitest.config.ts | up to 46 tools + few tests (sed: add one import line) | E (serial) |
| E2b | Mission.ts → single `controller` (all §3.1 rows); compat getters `Mission.prototype.lN` | Mission.ts, LN adapters | 1 + 10 | E |
| E2c | SimWorld.ts → `world.level` runtime, `installWorld` (L7, L10, same listener order), `prepareLayouts`, world rules (527/534/541), getState via `stateSnapshot`, reset; checkpointSeams level seams; compat accessors `world.l7Encounters/l7Departure/l10Encounters`; Scene Lab `setupL7Group` uses `L7.installServices` | SimWorld.ts, checkpointSeams.ts, missionFixtures.ts | ~3 | E |
| E2d | Composition roots: Game.ts and tools/sim-runner/levels.ts use `campaign.*`; `campaignMission`/`resolveCampaignMission` dispatch through `pkg.mission` (L1 def → L1/mission.ts) | Game.ts, src/levels/missions.ts, tools/sim-runner/levels.ts | ~4 | E |
| E3–E12 | **One commit per level: git mv** controller files and data files into `src/levels/LN/` (§5 list, without views); fix relative imports; update importers (shared files still importing level data now import `src/levels/LN/data*` and are counted by the ratchet) | per level | L1 17 src / 4 tests / 4 tools · L2 17/7/8 · L3 22/7/33 · L4 36/8/25 · L5 21/4/23 · L6 12/3/13 · L7 12/4/17 · L8 18/5/19 · L9 14/2/35 · L10 43/7/50 | **Parallel**: three lanes, e.g. {L1, L2, L3, L6}, {L4, L5, L7}, {L8, L9, L10}, merged through a queue with rebase. Conflicts are limited to import blocks of hot files: InfectedSystem.ts, Companion.ts, Allies.ts, Outbreak.ts, GameView.ts, Hud.ts, SceneLab.ts, missionFixtures.ts |
| F1 | `LevelRules` full type, `defaultLevelRules`, `src/levels/LN/rules.ts` (section 4 values), `worldRules`/`missionRules` | new files | 0 callers | F (after E) |
| F2 | InfectedSystem nav/director/budget/alpha/hearing/pounce rows | InfectedSystem.ts (or lane C's split files) | 1–4 | F, parallel by file |
| F3 | Perception rows | Perception.ts | 1 | parallel |
| F4 | SpawnDirector rows | SpawnDirector.ts | 1 | parallel |
| F5 | Followers: AgentMotion, groupNature, Npcs rows | 3 | 3 | parallel |
| F6 | Companion rows (+ H `companionPhase` stub that returns the L6 phase) | Companion.ts, L6 package | 2 | parallel |
| F7 | Damage L1 melee, L10 stagger | Damage.ts | 1 | parallel |
| F8 | Respawn, checkpointSeams, mega-kill rule | 2 | 2 | parallel |
| F9 | SimWorld/DistrictWorld/npc install world rules | 3 | 3 | parallel (after E2c) |
| F10 | Lint rules + suppression baseline (§5.1); gate fails on new violations | eslint.config.js, eslint-suppressions.json | — | F, last |
| I1 | `LevelPresentation`, `LevelViewConfig`, `LevelView` types; per-level `presentation.ts`/`viewConfig.ts`; `world.level.presentation`; `src/levels/views.ts`; Game.ts passes it to the GameView constructor | new files, Game.ts | ~2 | I (after E; independent of F) |
| I2a–f | Consumers by concept: (a) say/alarm/cue: Hud, talkingNpc; (b) cinematic/cameraPose/fade: GameView camera block, HealthBars, ObjectiveMarker, MissionUI, GameUI, AudioService, Game.ts; (c) seated/vehicleRoles: GameView, VehicleView, EntityAssets; (d) indoor/keepWhole/gloom/flashlight/metroPower: GameView; (e) objectiveText/markerAnchor/hudLines: objectiveText.ts, markerAnchor.ts, Hud, MissionUI, ObjectiveMarker (coordinate with the "one objective tracker" item); (f) musicBeat: musicBeats.ts, AudioService | ≤ 15 | 1–5 each | parallel **by file**: everything in GameView.ts is one lane (b, c, d); Hud/MissionUI/ObjectiveMarker another; audio a third |
| I3 | Views: git mv L2Props, L2RescueProps, L3Props, L8Gates, L8FlamingoLandings, L9Props, L10Perimeter, MilitaryPerimeter, LevelTenEndingView, l10Closing, LevelTenOverview, l7LakeWall, audio/L1Arc into `src/levels/LN/views/`; GameView gets one create/update/dispose loop (keep each level's internal add order; MilitaryPerimeter uses `insert: 'early'` to keep its scene position at GameView.ts:450) | GameView.ts, DistrictView.ts, DistrictBuild.ts, AudioService.ts, moved files | ~6 | after the I2 GameView lane (same file) |
| I4 | `LevelViewConfig` consumers: GameView setup flags, CrowdView block, prefetchAssets, Onboarding, AudioService banks | 5–6 | 5–6 | parallel by file |

Removing the compat getters (`Mission.prototype.lN`, `world.l7Encounters`, …): each `src/levels/LN/compat.ts` is deleted in the commit that brings its suppression count and its tools/tests readers to zero. Tools and tests switch to `l8Of(world)`-style accessors exported by each package; the codemod is a regex replace. That happens mostly in wave 4 R, after the B/C hooks get bodies.

Interaction with other wave-2 lanes:

- **H** (PopulationBudget, NavSet fan-out) edits SpawnDirector and InfectedSystem nav. Land it after F2/F4, or have the H lane own those F commits.
- **G** (acceptance) touches only tools/qa and is independent.
- **J** (one gameplay sim for both tiers) changes the tier branches in levels. Run it after F1 so tier-dependent rules exist in one place.

---

## 7. Risks and open items

1. **Listener order** (finding 2) is the most likely silent divergence. `installWorld` must run exactly where SimWorld.ts:594-612 runs today, and add listeners in the same order.
2. **Module evaluation order.** `src/levels/install` now loads every level module early (from main.ts, the vitest setup and sim-runner). Any module with top-level side effects (shared maps, module-scope Rng) could change behaviour. Grep for top-level statements in level files during E2a; the fingerprint is the check.
3. **`retainOnRetry` must be pure.** Its L10 and L8 parts move ahead of `controls.reset()` and the checkpoint lookup. `ControlIntent.reset` only clears `blockedMove`/`keyboardFacing` (`ControlIntent.ts:17-20`), so this is safe as long as retain only reads.
4. **Restore and resume coverage.** Without E0 the fingerprint probably does not exercise `Mission.restore`, `loadResume` or the L7/L8/L10 retry branches. I did not verify whether the complete bot dies within 240 s. Add E0 before E2b.
5. **L7 double prepare.** Game.ts:561 and tools/sim-runner/levels.ts:109 call `l7Encounters.prepare()` and then `begin()`, and `begin()` calls `Mission.prepare()` again. Keep both calls in E. I did not verify that `prepare` is idempotent, which is the reason to keep it unchanged.
6. **L6 `result()`** must be confirmed not to write `state.stats` (finding 4).
7. **`missions.lN` in tools/tests** (129 tools / 11 tests files): the compat getters keep them compiling through waves 2–4. Wave 1 A's deletions shrink that number before the codemod.
8. **The audits' line numbers are stale.** They refer to `ac914c85`, before the formatting pass; this document uses the working tree. Wave 1 C/D splits will move InfectedSystem/GameView/Hud lines again.

### Critical files for implementation

- /Users/wesner/Workspace/minorincident/src/sim/missions/Mission.ts
- /Users/wesner/Workspace/minorincident/src/sim/world/SimWorld.ts
- /Users/wesner/Workspace/minorincident/src/sim/missions/l1Seams.ts
- /Users/wesner/Workspace/minorincident/src/sim/missions/types.ts
- /Users/wesner/Workspace/minorincident/src/render/GameView.ts

Also central: /Users/wesner/Workspace/minorincident/src/Game.ts, /Users/wesner/Workspace/minorincident/tools/sim-runner/levels.ts, /Users/wesner/Workspace/minorincident/tools/sim-runner/fingerprint.ts, /Users/wesner/Workspace/minorincident/src/sim/world/stateHash.ts, /Users/wesner/Workspace/minorincident/eslint.config.js, /Users/wesner/Workspace/minorincident/src/levels/missions.ts.