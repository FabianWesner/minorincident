# Core-systems design: waves 3–4 behaviour-changing work (A–F)

Status: read-only design on main `b7416780` (the tree was at `7bf15fb6`, a lint-baseline-only commit on top). Line numbers are from that tree. Anything marked **(unverified)** comes from reading code only and was not run. I wrote no files. The text below is ready to save as `docs/process/core-systems-design.md`.

---

## 0. Summary and the decisions that shape the plan

1. **Execution model: neutral scaffolds, then ordered flips, then one acceptance re-baseline.**

- **P1 (neutral, in parallel).** Lanes move and reshape code with no behaviour change. Each lane is gated by `fingerprint --compare`.
- **P2 (flips, in sequence).** Lanes switch behaviour, one flip at a time, on an integration branch `wave34`.
- **P3 (one re-baseline).** Acceptance is re-measured once (`qa:accept` both tiers, `qa:threat`, `gate`).
- The **fingerprint** baseline is cheap (about 20 min remote), so the orchestrator re-records it after every flip. This is a bisect aid, not a gate. The **acceptance** re-baseline (the expensive one) happens once.

2. **Platform-identical math (K0) goes first, alone, as a scripted codemod.**

- It touches almost every sim file, so it must land before any lane branches.
- Once Mac == Linux, every later lane can check neutrality locally. The cleanup lane rules list L4 low, L5 high and L8 high as Mac-divergent today.
- Lessons-learned (2026-11-21) records the first divergence at "weather track yaw". That is `Math.atan2` in `src/sim/weather/WeatherSystem.ts:254`, which feeds `deterministicSin`. So host `Math.atan2` really differs between the platforms.

3. **D0, product decision needed before F3 (tier flip): which tier's gameplay numbers win.** Recommendation: HIGH everywhere; LOW only renders less. This doubles LOW sim cost on phones (needs a perf check). It also collapses tier-split acceptance targets: G-05 200/100, L10-11 22/14, the L6 `concurrentCap` 33/66, and the L3-08 low fixture. The PO must pick one target per row.
4. **File ownership is assigned per lane and per phase** (section 2). The three hot spots are handled by order:

- `NavGrid.ts`: B moves `steer` out first; after that K owns the file.
- `LevelEightZoo.ts` and `LevelSevenDeparture.ts`: C, then N, then F, in sequence.
- `levelRules.ts`: C owns it in P2; flag deletions are batched by the orchestrator.

---

## 1. Phase plan and ordering

```
P0  orchestrator alone
  P0.1 tooling (tools/ only): fingerprint records process.version/arch; --tiers-equal mode; qa:accept --seed (if absent)
  P0.2 K0 math codemod  -> fingerprint baseline B1 (Linux) ; acceptance: Mac compare B1 = N/N identical
P1  parallel, each lane fingerprint == B1 (neutral)
  K-s  determinism scaffolding          B-s  steering/unstick extraction + findClear merge
  C-s  follower dispatcher + code moves  D-s  one tier accessor
  E-s  tick descriptors + generic rebase F    mission-engine trim, kit leftovers, cinematic/marker (all neutral)
P2  integration branch wave34, strict order (lanes prepare flips on their own branches from the P1 tip, rebase in order)
  F1 K  agent identity, per-entity RNG, stable stagger keys, delete actorSequenceEpochs
  F2 K  fair path queue, per-request search state, no pocket cache, no >20 thresholds, contact flags unconditional
  F3 D  LOW == HIGH gameplay
  F4 B  one steering core + Unstick service (+ scratch-aliasing fix, corpsePathSearch/sweptEscapeStep unconditional)
  F5 C  one follower controller (+ corpseDetour unconditional)
  F6 N  one boarding service (L2/L4/L7/L8/L9, L7 cadence)
  F7 E  uniform rebase rule + factory reset (fixes leaked pooled fields)
  F8 orchestrator: delete the six bug-fix flags in levelRules + rules files; fingerprint B2; P3 acceptance
P3  qa:accept --level all --skip-browser (both tiers) + qa:threat + gate; row diff vs pre-wave receipts
```

Why this order:

- **K before B.** K changes the substrate B consumes: agent keys, RNG and the path queue.
- **D before B and C.** Steering and follower tuning are then measured on one tier only.
- **B before C.** The follower controller calls the steering core.
- **C before N.** Boarding uses the follower controller's `boarding` mode for the approach.
- **E last.** E has to cover the new route, follower and boarding state. Every new tick field from B, C and N must ship its descriptor (section 7), and E's coverage test enforces it.

---

## 2. Lane and file ownership

P1 and P2 use the same owners unless noted. "Callers" means call-site edits a lane may make outside its files when its API forces it.

| Lane                  | Owns (create/edit)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Must not touch                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **K0** (orchestrator) | every `Math.{sin,cos,tan,atan2,asin,acos,hypot,exp,log,pow}` and fractional `**` in `src/sim/**`, `src/levels/**` (not `views/`), `src/core/**`, `src/data/**`, `src/debug/bot/**`; `src/core/deterministicMath.ts`, `src/core/maths.ts`; `eslint.config.js` (rule)                                                                                                                                                                                                                                                                                                                                                                                                                                                              | anything else                                                  |
| **K**                 | `src/core/Rng.ts`, new `src/core/agent.ts`, new `src/sim/world/AgentKeys.ts`, `src/sim/world/EntityStore.ts`, `src/sim/ai/NavGrid.ts` (after B-s removes `steer`), new `src/sim/steering/PathQueue.ts`, `src/sim/ai/Search.ts`, `src/sim/ai/infected/{InfectedSystem,gates,specials,bodies,awareness,humanSearch,archetypeBrain,pool(init only),humanBrain(RNG + :153, :352)}.ts`, `src/sim/ai/CharacterSeparation.ts`, `src/sim/outbreak/{Outbreak,Population}.ts`, `src/sim/npc/Civilians.ts`, `src/sim/combat/{Combat,Damage,ActionEffects}.ts`, `src/sim/world/SolidRegistry.ts` (stagger lines only), `src/sim/vehicles/Vehicles.ts` (id-parity side lines only, F1), level stagger/id sites not owned by C/N (section 3.3) | `routing.ts`, follower and boarding files                      |
| **B**                 | new `src/sim/steering/{steer.ts,route.ts,grids.ts,Unstick.ts,findClear.ts,corpseDetour.ts}`, `src/sim/ai/infected/routing.ts`, `src/sim/ai/NavGrid.ts` (P1 first commit only: move `steer` out), `src/sim/ai/DistrictNavigation.ts`, `src/sim/ai/MegaPursuit.ts`, `src/sim/npc/Npcs.ts`, `src/sim/missions/missionHelpers.ts` (findClearPoint/snapToClear/corpseDetour/relocatePlayer), `src/sim/world/TrapRescue.ts`, `src/sim/missions/Respawn.ts` (ring search only), `src/sim/vehicles/VehicleBody.ts` (clearStuck), ring searches in `src/levels/{L1,L3,L4,L5,L6,L10}`                                                                                                                                                      | Companion, Survivors, Allies, AgentMotion, L7/L8 follower code |
| **C**                 | new `src/sim/followers/**`, `src/sim/outbreak/{Survivors(delete),Allies,groupNature}.ts`, `src/sim/npc/{Companion,defence,Escorts}.ts`, `src/sim/locomotion/AgentMotion.ts`, `src/sim/missions/levelRules.ts` (P2), `src/sim/missions/level.ts` (follower/companion hook types), `src/levels/{L3,L5,L6}/**` follower parts, `src/levels/L7/LevelSevenEncounters.ts`, `src/levels/L8/LevelEightZoo.ts` follower and companion parts, `hooks.ts`/`rules.ts` of L3/L5/L6/L7/L8                                                                                                                                                                                                                                                      | Vehicles, Boarding                                             |
| **N**                 | new `src/sim/vehicles/Boarding.ts`, `src/sim/vehicles/Vehicles.ts` (passenger section `:1271-1480`), `src/levels/L7/LevelSevenDeparture.ts`, L8 boarding parts of `LevelEightZoo.ts` (after C merges), `src/levels/L9/LevelNineDriving.ts`, L2 boarding (`LevelTwoRescue.ts:439-560`), L4 `board()/arrive()`                                                                                                                                                                                                                                                                                                                                                                                                                     | follower internals                                             |
| **D**                 | `src/sim/ai/SpawnDirector.ts`, `src/sim/world/{ChunkResidency,TerrainChunks}.ts`, `src/sim/outbreak/install.ts`, `src/sim/npc/install.ts`, tier lines in `Npcs.ts`, `Outbreak.ts:47,105`, `humanBrain.ts:282,328`, `reactions.ts:111`, `pool.ts:182`, `MegaPursuit.ts:629-632`, `src/Game.ts`, `src/ui/GameUI.ts:494`, the tier reads in `src/levels/**` (section 6), `SimWorld.ts:482`                                                                                                                                                                                                                                                                                                                                          | anything else in those files                                   |
| **E**                 | new `src/core/ticks.ts`, descriptor exports beside each state type (`src/sim/{world,ai,npc,outbreak,missions}/types.ts`, `src/levels/*/state.ts`), `src/sim/ai/infected/restore.ts`, `Npcs.restore`, `Mission.restore`, `Vehicles.rebuild` (delta part), `ChunkResidency` restore, `src/sim/missions/checkpointSeams.ts`, level `restore`/`onRestored` methods (after C/N merge for L7/L8/L9), `pool.ts` reset                                                                                                                                                                                                                                                                                                                   | behaviour code                                                 |
| **F**                 | `src/sim/missions/{Mission,schema,types,events,markerAnchor,levelPresentation,objectiveView}.ts`, `kit/**`, `tests/engine/**`, the `mission-sandbox` scenario, gunfire/corpse/medkit copies in L2/L6/L7/L8, `state.marker=` and runtime `def.anchors` writers, `storyLock` writers, HUD predicates (`src/ui/{HealthBars,ObjectiveMarker,MissionUI,GameUI}.ts`)                                                                                                                                                                                                                                                                                                                                                                   | L7 Departure and L8 Zoo until N has merged                     |

Shared-file conflicts that remain, and how they are resolved:

- `Npcs.ts`: B owns it, D edits only `configure`/`setQuality`.
- `Outbreak.ts`: K does RNG and stagger, D edits `:47,105`.
- `humanBrain.ts`: K does RNG at `:48-110,232-236`, `:153` and `:352`; D edits `:282,328`.
- `MegaPursuit.ts`: B, plus D at `:629-632`.
- These are disjoint hunks. The orchestrator merges in the listed order.

---

## 3. A — Determinism (wave 3 K)

### 3.1 K0: one deterministic math path (Mac fingerprint == Linux)

**Target API** (`src/core/deterministicMath.ts`; the existing `deterministicSin/Cos/Atan2/AngleDelta` are kept):

```ts
export function dHypot(x: number, z: number): number; // Math.sqrt(x*x + z*z): +,*,sqrt are IEEE correctly rounded
export function dHypot3(x: number, y: number, z: number): number;
export function dAcos(v: number): number; // via deterministicAtan2(sqrt(1-v*v), v)
export function dAsin(v: number): number;
export function dTan(a: number): number; // sin/cos
export function dExp(v: number): number; // openlibm e_exp port (or remove the 6 sites)
export function dLog(v: number): number;
export const sin = deterministicSin,
  cos = deterministicCos,
  atan2 = deterministicAtan2; // short aliases for the codemod
```

- `src/core/maths.ts`: `dist` uses `dHypot`; `ringSearch` (`:24-38`, today `Math.cos`) moves to `findClear` (section 4) and uses the deterministic trig.

**Sites (current grep, excluding `views/`):** `Math.hypot` 813, `Math.cos` 323, `Math.sin` 320, `Math.atan2` 113, `Math.exp` 6, `Math.acos` 2, `Math.asin` 1, `Math.tan` 1, `Math.log` 1, `Math.pow` 1 (`WeatherSystem.ts:163`, a constant, so precompute it), fractional `**` 3.

- Scope also includes `src/data/{lights,placedLights,buildingDoors}.ts`: data evaluated at load feeds the sim.
- Scope also includes `src/debug/bot/{helpers,Driver,NpcPatrol,LevelOneBot,LevelSixBot,LevelSevenBot,LevelEightBot}.ts`: the bot's input drives the complete-bot fingerprint.
- `Math.min/max/abs/floor/round/sqrt/sign` are exact and stay.

**Lint:** `no-restricted-properties` on the functions above, and `no-restricted-syntax` on `BinaryExpression[operator='**']` with a non-integer right literal. Applies to `src/sim`, `src/levels` (not `views/`, not `presentation.ts`), `src/core` (not `Quality.ts`), `src/data`, `src/debug/bot`. It closes the "`Math.cos` vs `deterministicCos` split" for good.

**Acceptance:**

- `npx tsx tools/sim-runner/fingerprint.ts --compare B1` on the Mac reports N/N identical, and the remote Linux run is identical too.
- P0.1 tooling writes `process.version` and `process.arch` into the baseline JSON, so a Node-version mismatch shows up as metadata, not a mystery.
- If cases still diverge after K0, the next suspects are, in order:
- (a) a different Node/V8 on the runners: pin it with `.nvmrc` plus `engines` **(unverified which Node the runners use; the Mac has v26.0.0)**.
- (b) Rapier: `@dimforge/rapier3d-compat@0.21.0` is the non-"deterministic" build **(unverified that it diverges)**.
- (c) host `Float32Array`/`Math.fround` paths.
- Diagnose with `fingerprint --every 1 --levels L4 --tiers low --inputs complete` on both hosts and diff the first diverging `getState()` key.

### 3.2 K1: per-entity RNG streams and agent identity

**Target API:**

```ts
// src/core/Rng.ts (keep class Rng for one-shot keyed streams)
export function seedOf(seed: number, key: string): number; // fnv1a(`${seed}:${key}`)
export function draw(holder: { rng: number }): number; // mulberry32 step on a serializable uint32 field
// src/core/agent.ts
export interface AgentIdentity {
  readonly key: number;
  rng: number;
} // key = per-system spawn ordinal mixed with a system salt
export function phaseOf(a: AgentIdentity, period: number): number; // mix32(key) % period
export function onBeat(a: AgentIdentity, tick: number, period: number, offset?: number): boolean; // (tick + phase) % period === offset
export function sideOf(a: AgentIdentity): 1 | -1;
export function personal(a: AgentIdentity, salt: number): number; // replaces groupNature.personal(e.id, salt)
export function goldenAngle(a: AgentIdentity): number; // replaces e.id * 2.399963
// src/sim/world/AgentKeys.ts
export type AgentSystem = 'infected' | 'civilian' | 'ally' | 'companion' | 'escort' | 'animal' | 'vehicle';
export class AgentKeys {
  next(system: AgentSystem): number; // per-system ordinal
  assign(e: EntitySnapshot, system: AgentSystem, seed: number): AgentIdentity; // sets e.agent = { key, rng: seedOf(seed, `${system}:${n}`) }
  snapshot(): Record<AgentSystem, number>;
  restore(s: Record<AgentSystem, number>): void;
}
// EntitySnapshot gains: agent?: AgentIdentity  (serialized; covered by stateHash; checkpoints carry it)
```

Rules:

- The **owning system** assigns the key at spawn:
- `InfectedSystem.spawn` (also on `turnNow`: an infected key, so a turned civilian re-keys in the infected system), Outbreak `spawnPedestrian`, `Civilians.spawn`, `Companion.spawn`, `Escorts.spawn`, ally creation, zoo animals.
- Pool reuse gets a fresh key per spawn.
- Adding a prop, light or pedestrian elsewhere no longer re-phases any infected.
- `EntityStore.actorSequenceEpochs` (`EntityStore.ts:6-18`) and `beginActorSequence` are deleted in F1.

**RNG draw sites to convert** (shared global stream to `draw(e.agent)`):

| Stream                                          | File:line                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'infected'` (`InfectedSystem.ts:99`)           | `archetypeBrain.ts:404`                                                                                                                                                                                                                                                                                                                                                                                                                |
| `'infected-l1'` `humanRng` (`humanBrain.ts:48`) | `humanBrain.ts:49` (speed-tier start: becomes a per-entity draw at `initHumanBrain`), `:104`, `:110`, `:233`, `:236`; `humanSearch.ts:47-48` (extendSearch), `:70`, `:112-113`, `:124-125`, `:153`, `:160`, `:164`, `:181`, `:198-199`, `:211`, `:232-233`, `:351`; `awareness.ts:191`; `routing.ts:373` (giveUp → planSearch); `Search.ts:141,143,146,158-159,166,182-183,206-207,216` (takes the agent's holder instead of an `Rng`) |
| `'outbreak'` (`Outbreak.ts:101`)                | `Outbreak.ts:187,195,212,219,232,240,245,265,1204,1339`; `Population.ts:83,84,140,165,266,298` (population authoring at load can keep a keyed one-shot `Rng(seed,'population:<district>')`, see below)                                                                                                                                                                                                                                 |
| `'npc'` (`Civilians.ts:26`)                     | `Civilians.ts:47,221`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `'combat'` (`Combat.ts:54`)                     | `Combat.ts:251` → keyed per shot: `new Rng(seed, \`spread:${attacker.agent.key}:${attackId}\`)`                                                                                                                                                                                                                                                                                                                                        |
| `'mounted-gun'` (`MountedGun.ts:40`)            | `MountedGun.ts:198` → keyed per round id                                                                                                                                                                                                                                                                                                                                                                                               |
| fine as is (one-shot keyed, world-level)        | `WeatherSystem.ts:82` (world system, one stream is correct), `bodies.ts:51`, `Allies.ts:504`, `Campaign.ts:162`, every `src/levels/**` `new Rng(seed, '<level>-…')` (one-shot per beat/wave)                                                                                                                                                                                                                                           |

`Population.ts` and `Outbreak.ts` spawn-time draws (role, yaw, tier, model) become one keyed `Rng(seed, \`civilian:${key}\`)` at creation. Load-time population then no longer depends on how many draws the earlier ambient tick made.

### 3.3 K1: stable stagger keys (all id-modulo, id-parity and id-hash sites)

The audit's 46 have moved since. Current grep (code only, excluding `views/`), with the owning lane per site:

**Tick-phase staggers** (become `onBeat(e.agent, tick, N[, k])`):

- K:
- `infected/InfectedSystem.ts:326` (%3 depenetrate), `infected/gates.ts:110` (%6 farCrowdSlot), `infected/humanBrain.ts:153` (%targetReeval)
- `infected/archetypeBrain.ts:193` (%240)
- `outbreak/Outbreak.ts:395`, `:396`, `:405`, `:1038`, `:1242`
- `npc/Civilians.ts:448`, `world/SolidRegistry.ts:949` (%30), `:1164` (%10)
- `src/levels/L4/LevelFourWar.ts:1492`, `:1530`, `:1568`, `:1632`, `src/levels/L8/L8BossArenas.ts:1162`
- B: `infected/routing.ts:157` (%6 direct visibility), `:223` (%15 stale route), `:257` (%3 shortcut), `:342` (`routeAt + id%15` → one back-off rule, section 4).
- C: `outbreak/Allies.ts:224`, `:356`, `:939`, `npc/Companion.ts:520`, `src/levels/L7/LevelSevenEncounters.ts:638`, `:670`.
- N: `src/levels/L7/LevelSevenDeparture.ts:258`.

**Side, slot and geometry from id** (become `sideOf`/`goldenAngle`/`personal`, or the follower slot index):

- K:
- `infected/specials.ts:295`, `infected/humanBrain.ts:352`, `infected/bodies.ts:25`
- `combat/ActionEffects.ts:221`, `combat/Damage.ts:556`, `:621`
- `world/SolidRegistry.ts:1256-1257`, `ai/CharacterSeparation.ts:300`
- `npc/Civilians.ts:412`, `outbreak/Outbreak.ts:805`, `:1014`, `:1027`
- `vehicles/Vehicles.ts:359`, `:662`, `:793`, `:964` (the N flip replaces these with the boarding slot)
- `src/levels/L10/CuredPeople.ts:23,73,75,78`, `L10/hangarBoundary.ts:25`, `L4/L4Collapse.ts:625`, `L4/LevelFourWar.ts:2029,2278`, `L2/L2TruckDrive.ts:133,251`, `L8/hooks.ts:112`, `L1/forecourt.ts:102`, `L2/LevelTwoRescue.ts:772,1221-1241` (`hash(id*k)`)
- B: `infected/routing.ts:294`.
- C: `outbreak/Survivors.ts:82`, `outbreak/Allies.ts:264`, `locomotion/AgentMotion.ts:318` (`motion.distance: e.id*0.137`), `outbreak/groupNature.ts:80-81,88,96,138-140,159` (`personal(e.id,…)`, used by `swayOffset`/`startDelayTicks`/`responseScale`/`idleLookYaw`).

**Keep (id allocation, not gameplay timing):** `missions/kit/props.ts:54`, `L2/LevelTwoRescue.ts:187`, `L9/LevelNineSetPieces.ts:304`, `L9/LevelNineCrash.ts:428` (attack-id construction), `MountedGun.ts:226` (`id` is the round counter).

### 3.4 K2: fair path-request queue and per-request A\* state

**Target API:**

```ts
// src/sim/steering/PathQueue.ts (K)
export type PathLane = 'crowd' | 'wide';
export interface PathRequest {
readonly owner: number;            // agent key (not entity id)
readonly lane: PathLane;
from: number; to: number;
readonly queuedAt: number;         // tick first requested (aging key)
status: 'queued' | 'searching' | 'found' | 'failed';
readonly path: number[];
readonly search: PathSearch;       // owned by this request
}
export class PathQueue {
constructor(grids: { crowd: NavGrid; wide: NavGrid | null }, budget: { crowd: number; wide: number; slice: number });
request(route: { request?: PathRequest }, owner: number, lane: PathLane, from: number, to: number, tick: number): PathRequest; // idempotent for the same (from,to)
cancel(route: { request?: PathRequest }): void;
serve(tick: number): void;          // once per tick at TickSlot.paths (new: SimPhase.ai - 0.15), before the brains
}
// src/sim/ai/NavGrid.ts (K)
export class PathSearch { from = -1; to = -1; revision = -1; size = 0; heap: number[] = []; cells: number[] = []; parents: number[] = []; costs: number[] = []; states: number[] = []; }
NavGrid.search(s: PathSearch, from: number, to: number, budget: number, out: number[]): 'found' | 'failed' | 'partial'; // rehydrate → expand → park
NavGrid.solve(from: number, to: number, out: number[], cap: number): boolean;   // immediate, own fresh PathSearch (followers, Mega, tools)
NavGrid.escapeCell(position, radius, range, explored: PathSearch | null, minRange?): number; // explored set passed explicitly
```

**Serving rule:**

- Requests are ordered by `(queuedAt, owner)`, then served round-robin in `slice`-cell slices until the lane budget is spent.
- A request only delays requests that arrived after it. Adding or removing an infected elsewhere no longer reorders routes.
- Budgets: `rules.infected.routeBudget` (2000, L9 500) becomes `crowd`; the hard-coded `wideCells 12000` (`routing.ts:41`) becomes `wide`.
- Brains read the result one tick later. This 1-tick latency is an intended behaviour change and must be called out in the re-baseline.

**Delete:**

- In `NavGrid.ts`: `interruptedPaths`, `interruptedPathPool`, `searchResult`, `searching`, `searchFrom/To`, `pending()` (`:1181`), `rememberPocket` and `fail*` (`:1274-1286` plus the shortcut in `path` `:1355-1374`). `escapeCell` stops reading leftover `pathSeen`/`pathStamp` (`:1252`).
- `RouteBudget` (`routing.ts:36-45`), `InfectedSystem.routeBudget` (`:79`, `:288`), `routes < 4` (`routing.ts:224`), and `searchOnStall` (`routing.ts:533-553`, private 4000-cell search). Aging replaces the starvation workaround.
- `path(from,to,result,budget)` remains as a wrapper over `solve` for tools and tests.

### 3.5 K2: removal of global-count thresholds (possible; recommended)

| Site                                                  | Today                                         | Replacement                                                                                        |
| ----------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `InfectedSystem.ts:299`                               | flow field built only if `active.length > 20` | `navigation.ensureFlow(courier, 1500)` built lazily on the first flow-eligible request of the tick |
| `routing.ts:168` (`steerHuman`, ring slot `survivor`) | flow only if > 20 active                      | flow whenever the ring-slot goal is not visible (local criterion)                                  |
| `routing.ts:489` (`seekUsesFlow`)                     | `sys.active.length > 20`                      | drop the clause; other eligibility terms stay                                                      |
| `CharacterSeparation.ts:342-343`                      | extra passes skipped if `bodies.length > 20`  | per body: skip passes 2–3 when its own neighbour query (`:350`) returns > 6 bodies (local density) |

Risk: levels with fewer than 20 infected (early L1, L5, L6 streets) change from A\* to flow for courier chases. CPU cost when few chasers exist is one flow build per tick (≤1500 cells), already paid in crowded levels. Measure with the perf budget (section 9).

### 3.6 K2: contact flags made unconditional (review M4)

`contact.emergingSolid`: `CharacterSeparation.ts:27,177,194` and `infected/bodies.ts:67`. `contact.column`: `CharacterSeparation.ts:131`. Readers treat them as true. Field deletion happens in F8.

---

## 4. B — One steering core and one Unstick service (wave 3 L, wave 4 O)

### 4.1 What merges

| Today                                                                                                                                                                                                      | Location                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `steerHuman` + `walkOutOfPocket`, `routeHuman`, `followHumanPath`, `courierDetour`, `watchStuck`, `noRoute`, `giveUp`                                                                                      | `src/sim/ai/infected/routing.ts:136-384`                                                                                                     |
| `seek` + `watchWideStuck`, `seekUsesFlow`, `seekWaypoint`, `seekRoute`, `searchOnStall`, `seekMove`, `reachableWideGoal`                                                                                   | `routing.ts:385-645`                                                                                                                         |
| `NavGrid.steer` (string-pulled route, look-ahead bisection, `nearest`/player mask)                                                                                                                         | `src/sim/ai/NavGrid.ts:839-950`                                                                                                              |
| `Npcs.move` + `planYield`, the `escapes`/`unreachable`/`routeless` maps, swept escape step, trail walk                                                                                                     | `src/sim/npc/Npcs.ts:20-258`                                                                                                                 |
| MegaPursuit local drive: `drive` `:348`, `coarseNavigate` `:762`, `coarseForwardCell` `:811`, `coarseLeg` `:842`, `steer` `:850`, `walkTo` `:878`, `monitor` `:896`, `escalate` `:919`, `clearNear` `:985` | `src/sim/ai/MegaPursuit.ts` (the coarse 80×80 grid and node graph stay MegaPursuit's planning; only local steering and stuck handling merge) |

**Target API:**

```ts
// src/sim/steering/route.ts — serializable per-actor route state (replaces InfectedState.path/pathIndex/goal/pathGrid/pathRetryAt/
// seekStall/wideStuck/wideFallbackUntil, HumanBrain.direct*/escape*/stuck*/routeAt, CivilianState.path/goal/pathIndex(+hold), Npcs maps)
export interface RouteState {
  path: number[];
  pathIndex: number;
  goal: number;
  grid: number;
  hold: number;
  retryAt: number; // ONE back-off
  direct: { tick: number; x: number; z: number; visible: boolean };
  stall: { x: number; z: number; at: number; strikes: number };
  escape: { x: number; z: number; until: number } | null;
  request?: PathRequest; // K's queue (not serialized; re-requested after restore)
}
export function freshRoute(): RouteState;

// src/sim/steering/grids.ts — body radius chooses the grid
export function navFor(world: SimWorld, e: EntitySnapshot, purpose: 'crowd' | 'follower' | 'companion-far'): NavGrid;
// wide body (radius > wideBodyRadius) → wideNav; infected → infectedNav/admission; follower → hooks.followers.navigation ?? infected nav;
// companion far → hooks.companion.lookoutNav. MegaPursuit passes its own grid via SteerOptions.nav.

// src/sim/steering/steer.ts
export type ArriveRule = 'brake' | 'melee' | 'exact'; // brake: v ≤ remaining*k; melee: stop radius+0.36 short of a direct target; exact: no clearance
export interface SteerOptions {
  speed: number;
  stop?: number;
  arrive?: ArriveRule;
  brakeGain?: number;
  solve: 'queued' | { cap: number }; // crowd uses PathQueue; followers/companion/Mega an immediate bounded solve
  flow?: boolean; // may take the shared courier flow field
  nearest?: boolean; // unreachable goal → nearest reachable cell (bots, vehicles)
  nav?: NavGrid;
  impulse?: boolean;
  tracking?: Tracking;
  heightGoal?: boolean;
  unstick?: UnstickPolicy; // what Unstick may do for this actor
}
export type SteerResult = 'moving' | 'arrived' | 'waiting' | 'escaping' | 'no-route';
export function steer(world: SimWorld, e: EntitySnapshot, route: RouteState, gx: number, gz: number, o: SteerOptions): SteerResult;
```

- `steer` takes the goal **by value** (`gx, gz`) and keeps its scratch module-private.
- The brain-specific parts stay in their brains and react to `SteerResult`:
- `giveUp`'s chase-to-search switch moves to `humanBrain`/`humanSearch`.
- `courierDetour` becomes a goal transform the human brain applies before `steer`.
- `heightRouteWaypoint` becomes a goal transform in archetypeBrain.
- `world.npcs.move(e, target, speed, path, stop, budget, nav)` remains as a one-line facade over `steer` (P1). This keeps the 70+ follower, ally and civilian callers untouched by B. C removes the facade's callers in F5.

### 4.2 The routing scratch-aliasing bug (lane U, "aliasing kept as is", `db387a52`)

- `routing.ts:28-29` exports module scratch `waypoint` and `ringPoint`. `archetypeBrain.ts:271-273` writes the pounce pack slot into `waypoint` and calls `seek(sys, e, waypoint)`.
- In the same district `DistrictNavigation.target` (`DistrictNavigation.ts:42`) returns `goal` itself, so `target === waypoint`.
- `seekWaypoint` (`routing.ts:474-476`) and the `seekRoute` look-ahead (`:518-522`) then overwrite `waypoint` with path cells. `seekMove`'s `x === target.x && z === target.z` test (`:574`) compares against a path cell, not the pack slot. Two effects:
- A pack alpha routing to its slot applies attack clearance (`radius + 0.36`) to an intermediate path cell and stops short of it.
- The slot itself is lost for the rest of that call.
- `ringPoint` (`humanBrain.ts:355-362` into `steerHuman(…, survivor=true)`) is only safe because `courierDetour` is skipped when `survivor` is true.
- Cross-district goals alias `DistrictNavigation.waypoint` (`:60-62`), which is shared by every caller.

**Fix (F4):** goals by value, scratch private to `steer.ts`. `DistrictNavigation.target(position, gx, gz, out)` writes into a caller-supplied `out`. Report it as a bug (its own commit in F4), not as a silent part of the merge.

### 4.3 One back-off, one stuck detector, one pocket escape

| Concern               | Today (all deleted)                                                                                                                                                                                                                                                          | One rule (F4)                                                                                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| failed-route back-off | `routing.ts:231` (15 ticks), `:342` (30 + id%15), `:518` (`pathRetryAt` 15), `Npcs.ts:241` (`unreachable` 60), `L7 Encounters:638` (wait %30)                                                                                                                                | `route.retryAt = tick + 15 + phaseOf(agent, 15)`; doubles to 60 on repeated failure for the same goal cell                                                                                                 |
| stuck detection       | `watchStuck` `:328` (45/90 windows, 0.35 m, 2 strikes), `searchOnStall` (0.3 m / 120), `watchWideStuck` (4 s / 10 m), `Npcs` `routeless` (120), `MegaPursuit.monitor/escalate`, L8 `unjamBoarding`/`unjamEscort` (90 ticks / 0.25 m), L7 Departure `progress` (`stallTicks`) | `stall` window: 45 ticks, < 0.35 m net progress toward the goal, `strikes`; on 2 strikes, `Unstick.tryEscape(reason:'no-progress')`                                                                        |
| pocket escape         | `walkOutOfPocket`, `noRoute`/`escapeCell` (radius×0.6, range 6/8), `seekWaypoint` pocket (`rules.pocketEscape`), `Npcs` escape cache + swept step (`followers.sweptEscapeStep`), `NavGrid.startCell`, `steer`'s 7×7 visible-start scan                                       | `navFor` + `startCell`; no visible cell → `Unstick.tryEscape(reason:'no-cell')` walks out (escapeCell with `explored`, then a swept step); `rules.pocketEscape` and `sweptEscapeStep` become unconditional |

### 4.4 Unstick service and findClear (wave 4 O)

```ts
// src/sim/steering/findClear.ts — the ONE ring order (radii from→to by step, `rays` evenly from +x, deterministic trig)
export interface Ring {
  from: number;
  to: number;
  step: number;
  rays?: number;
  startAngle?: number;
}
export function findClear(at: Point, ring: Ring, accept: (p: Point) => boolean): Point | undefined;
export const clearOnNav = (nav: NavGrid, r: number) => (p: Point) => nav.clear(p.x, p.z, r);
// missionHelpers.snapToClear / requireClearPoint become 1-line wrappers; core/maths.ringSearch and missionHelpers.findClearPoint are deleted.

// src/sim/steering/Unstick.ts
export type StuckReason = 'no-cell' | 'no-route' | 'no-progress' | 'wide-pocket' | 'contact-held' | 'corpse';
export interface UnstickPolicy {
  walkOut?: boolean; // escapeCell walk (never teleports)
  sweptStep?: boolean;
  corpseDetour?: boolean; // swept local path round a large corpse (missionHelpers.corpseDetour → steering/corpseDetour.ts)
  trail?: (e: EntitySnapshot) => Point | null; // companion: courier trail
  relocate?: { maxM: number; offscreenOnly: boolean; writer: string }; // last resort, SolidRegistry.relocate
}
export function tryEscape(world: SimWorld, e: EntitySnapshot, route: RouteState, reason: StuckReason, p: UnstickPolicy): Point | null;
export function relocateClear(
  world: SimWorld,
  e: EntitySnapshot,
  near: Point,
  o: { radius: number; maxM: number; writer: string; offscreenOnly?: boolean },
): boolean;
```

The **14 routines** move onto this service:

- `watchStuck`, `noRoute`, `giveUp` (the stuck part), `wideStuck` fallback, the pocket escape in `seek`, `NavGrid.escapeCell` (stays as the primitive).
- The `Npcs.move` escape cache, swept step and trail walk; `Npcs.planYield`/`letPass` (becomes reason `'contact-held'`).
- `Companion.rejoin` `:572`, `Companion.respawnNear` `:80`, `Companion.clearRestingSpot` `:214` (relocation via `relocateClear`).
- `TrapRescue.relocate`, `missionHelpers.relocatePlayer`/`snapToClear`/`findClearPoint`.
- The level ones (`LevelEightZoo.unjamBoarding` `:1477` and `unjamEscort` `:1830`, `LevelSevenDeparture.recover` `:373`, `L8BossArenas.recover` `:1721`, `LevelFiveAftermath.teleport`) and `VehicleBody.clearStuck`/`recoverFlip` become callers of `tryEscape`/`relocateClear` with a policy. Level packages keep only _when_ to recover.

**The 22 hand-rolled ring searches.** Current grep for `PI/8` rings and 8/16/24-ray loops:

- `missionHelpers.ts:157`, `core/maths.ts:33`, `Respawn.ts:66`
- `MegaPursuit.ts:222`, `:993`
- `infected/bodies.ts:24-25`, `Allies.ts:739` (C), `Companion.ts:231` (C)
- `district/placementClearance.ts:289-290`
- `L5/LevelFiveAftermath.ts:477`, `L3/LevelThreeCollapse.ts:1195`, `L1/LevelOneOutbreak.ts:564`, `L8/L8BossArenas.ts:1263-1264`, `L6/LevelSixSubway.ts:55` (`Math.cos`)
- Plus the remaining sites in `L8/LevelEightZoo.ts`, `L2/LevelTwoRescue.ts`, `L4/L4ConvoyClearance.ts`, `TrapRescue.ts`, `VehicleBody.ts` found by the relocate/unjam grep.
- Each becomes `findClear(at, ring, accept)`. **(unverified: the exact 22 count; the grep finds about 20 ring loops plus helper calls.)**
- `placementClearance.ts` is authoring-time (layout), not runtime. Convert it for one ring order, but it does not affect sim behaviour unless placements move.

### 4.5 Per-level bug-fix flags handled in F4

`followers.corpsePathSearch` (`missionHelpers.ts:42`) and `followers.sweptEscapeStep` (`Npcs.ts:173`) become unconditional.

---

## 5. C — One follower controller (wave 4 M) and N — one boarding service (wave 4 N)

### 5.1 What it replaces

- `Survivors.updateSurvivor` (`outbreak/Survivors.ts:44-218`), `courierPace`, `l5CatchUp`, `followerInCombat`.
- `Allies.regroup` (`Allies.ts:689-815`) and the follow paths inside `updateAlly` (`:91-678`, the `a.follow` branches); `rampPullback`.
- `npc/defence.ts:35-153` dispatch: the level `record.travel` cascade and runSpeed literals 2.2/1.4/3.8.
- `npc/Escorts.ts:51-…` follow/wait movement (downed and revive lifecycle stays).
- The follow parts of `Companion.update` (`:271-571`: lookout, contact yield, follow band, threshold, shoulder, pace, lead) plus `rejoin`/`trailPoint`/`recordTrail`.
- Level followers: `LevelSixSubway.follower` `:848-960` and `navigationFor` `:827`; `LevelSevenEncounters.follower` `:582-690`, `formationGoal` `:799`, `followerNavigation`, `yieldToCourier`, `stepAwayFromBiter`, `followerSpeedMs`; `LevelEightZoo.follower` `:1605-1830`, `followerNav` `:1903`, `companion` `:1454`; `LevelFiveAftermath.ingress` (becomes a slot).
- `AgentMotion.trackingFor` (`:24-44`), the follow-speed clamp phase (`:197-251`, `TickSlot.followerClamp`), the L5 contact-rejection bookkeeping and the momentum-step rule (`:253-404`, the `rejectedCompanions`/`contactFrom`/`letPass`/`heldBySpacing`/`rejectedMomentumStep` parts). `moveAgent`'s `following` heuristic (`:66`) goes too.
- Rules removed or merged: `followers.{tracking,brakeTracking,missionSpeedClamp,speedClamp,rejectedMomentumStep,startDelayScale,temperament,swayM,briskSkipsSway,routeFollowers,companionFlowWaypoint,escortCombat}`, `squad.{routesSquad,catchUpCapMs,aimsWhileFollowing}`, `companion.{leadUnderThreatS,leadMovingS,minPaceMs,farRouteBudget,yieldTicks}`. The `FollowerTracking` enum (named per level, review M4) is deleted.

### 5.2 Target API

```ts
// src/sim/followers/types.ts
export type FollowMode = 'formation' | 'column' | 'squad' | 'shoulder' | 'lookout' | 'hold' | 'boarding' | 'scripted';
export type Formation = 'rows' | 'trail' | 'column' | 'squad'; // rows = L5 3-wide; trail = L7/L8 walked trail; column = L6 lanes; squad = L3 band
export interface Slot {
  x: number;
  z: number;
  reachM: number;
  heading?: Point;
}
export interface PaceRule {
  walkMs: number;
  runMs: number;
  combatMs: number;
  catchUp: { withinBandK: number; beyondBandK: number; bandM: [number, number]; capMs?: number }; // one catch-up rule (1.05× / 1.2×)
  ease: number; // perceived-pace easing (courierPace)
}
export interface FollowPlan {
  mode: FollowMode;
  leader: number;
  slot?: Slot;
  pace?: Partial<PaceRule>;
  nav?: NavGrid;
  speedMs?: number;
}

// src/sim/followers/Followers.ts — the ONE owner, ticked from Npcs.update (SimPhase.ai) in agent-key order
export class Followers {
  constructor(world: SimWorld);
  update(): void; // every survivor/ally-follow/escort/companion, one pass
  postSeparation(): void; // the single follow-speed clamp (TickSlot.followerClamp), replaces AgentMotion's
  tracking(e: EntitySnapshot): Tracking | undefined; // replaces trackingFor
  slotIndex(e: EntitySnapshot): number; // stable roster slot (also the boarding queue slot)
  inCombat(e: EntitySnapshot): boolean; // one cached-per-tick escort combat state (replaces followerInCombat O(n·m) ×3)
}
// src/sim/followers/formations.ts
export function formationSlot(f: Formation, leader: LeaderState, index: number, nav: NavGrid): Slot | null; // moves missionHelpers.formationSlot/formationBack here
```

**Level contract.** The level supplies slot, target and mode only, through the existing hook concepts:

```ts
// src/sim/missions/level.ts
export interface LevelFollowerHooks {
  plan?(world: SimWorld, e: EntitySnapshot): Partial<FollowPlan> | undefined; // replaces drivesActor(…,'follower'), ingress, columnStep
  formation?(world: SimWorld): Formation | undefined;
  navigation?(world: SimWorld, e: EntitySnapshot): NavGrid | undefined; // kept
  defence?(world: SimWorld, e: EntitySnapshot): FollowerDefence | undefined; // kept, minus `travel`
  crossesNavOnly?(world: SimWorld, e: EntitySnapshot): boolean; // kept (SolidRegistry)
}
export interface LevelCompanionHooks {
  goal?;
  lookoutNav?;
  phase?;
  flowCatchup?;
} // unchanged; phase() becomes a PaceRule override
// LevelRules.followers: { formation: Formation; pace: PaceRule; groupNature: boolean; swayM: number } — numbers only
```

`ActorPoint` loses `'follower'`, `'companion'` and `'companion-boarding'`. Boarding is mode `boarding`, set by the Boarding service (5.4).

**As built (F5b, src/sim/followers/types.ts + controller.ts).** `LevelFollowerHooks.plan(world, e)` returns a full
`FollowPlan` (not a partial): `mode`, an authored `slot` ({x, z, reachM, startM}) or a `formation` (walked `trail`
spec + rows: natural/compressed rows, walked heading, `forwardM`, `regroup` beyond a distance, `blocked` fallback),
one `pace` rule (`{ baseMs, ramp: { fromM, perM }, capMs, courier: { nearK, farK, splitM, withinM, movingMs } }`,
`planPace`), `nav` (a grid, `'corpses'` or `'body'`), `budget`, `fallback`, and the reactions a level allows
(`yieldsToCourier`, `fleesBiterM`, `aroundCourier`, `farRouteM`, `unjam`, `ally`, `calm`/`brisk`, `offGrid`). A plan
with neither slot nor formation means the level moved the follower itself (boarding). `Followers.follow(e)` runs it;
`Followers.trail` is the one courier trail (trail formations and the companion's escort shoulder). Not yet folded: the
shared survivor formation (survivor.ts, levels without a plan), the companion's follow band and Escorts/defence.

**As built (F5c).** Every follow move is a `FollowPlan` the controller runs (`runPlan`): a level's plan or, for a
follow-mode survivor on a level without one, the default plan `sharedPlan` (mode `formation` + `band`: the
survivorFollow numbers and the level's ingress; band.ts tracks the moving slot at the courier's eased pace) through
`Followers.follow(e, shared)`; the owners' plans through `Followers.run(e, plan)` (returns a `FollowResult`): the
companion's follow (mode `companion` + `CompanionFollow`: band 3.2/2.05 m, beside 1.6 m when escorts walk, threshold,
shoulder and rider heading, lead under threat / moving / phase / base 0.25 s, min pace, far budget, resting spot,
warning hold; followers/companion.ts computes the target, the lead, the yield ahead of a stalled courier and the
pace), its lookout (`hold` slot, startM 0.5), hide and contact-yield moves, a hero escort (`escort` slot on the courier,
startM 5 while she stands) and its cover (`hold`), and a defending survivor's flight (`scripted` slot). One `PaceRule`
covers all paces (`courierK` = pace rides on the courier, `rampFrom: 'courier'`); defence run paces are data
(`survivorFollow.columnMs/limpMs/runMs`, `defencePace`). `FollowerDefence.travel` became `planned: 'keep' |
'disengage'` (the level's plan owns the follower's travel). `Followers.observeCourier` records the one courier trail
(`LevelRules.followers.trail`: step/reset/cap) and the courier's progress once per tick before any follower moves;
`CourierTrail.ahead` replaces `Companion.trailPoint`. Still outside the controller: scripted level walks (L1/L2/L9
beats, L7 departure, L8 guards/keeper/boarding — F6), ally tactics in Allies.ts (`a.run`/`a.follow` moves) and the
companion's fetch.

### 5.3 Pace: one rule

- Perceived courier pace uses the current `courierPace` easing.
- Calm and in-band: speed = pace × 1.05. Beyond the band: pace × 1.2. Never below `walkMs`. Combat: `combatMs`.
- The clamp after separation applies the same function.
- Corpse detour and the swept-step fallbacks move to Unstick (B).
- `followers.corpseDetour` becomes unconditional in F5.

### 5.4 Boarding service (N)

```ts
// src/sim/vehicles/Boarding.ts
export interface BoardingConfig {
  columns: number;
  rowM: number;
  colM: number; // queue geometry (L7: 3 columns, 0.9/0.8 m)
  admitRadiusM: number; // 1.6 + body radius
  gapTicks: number;
  enterTicks: number; // L7 cadence: 15 / 36 (overlapping entries)
  approachMs: number; // 6.5
  stallTicks: number; // 1200; recovery via Unstick (repath → assisted step-through → offscreen relocate)
  playerRole: 'driver' | 'passenger-last' | 'passenger-first' | 'preseated';
  hidesOnEnter: boolean; // bus/truck: hide; APC: seat lerp (existing updatePassengers clip)
}
export const defaultBoarding: BoardingConfig; // = L7 values (src/levels/L7/data.ts:41-62)
export interface BoardingOrder {
  vehicleId: number;
  door?: Point;
  queue?: Point;
  roster: readonly number[];
  companion?: number;
  direction: 'board' | 'disembark';
  config?: Partial<BoardingConfig>;
}
export interface BoardingStatus {
  aboard: number;
  total: number;
  waiting: readonly number[];
  entering: readonly number[];
  done: boolean;
}
export class Boarding {
  start(order: BoardingOrder): number;
  cancel(handle: number): void;
  status(handle: number): BoardingStatus;
  owns(e: EntitySnapshot): boolean; // Followers sets mode 'boarding' for owned actors
  update(): void; // SimPhase.missions
  snapshot(): unknown;
  restore(saved: unknown): void;
}
```

- It owns queue slots (follower `slotIndex`), approach (through `steer`), admission cadence, enter/exit lerp, `hidden`/`passengerOf`/spatial bookkeeping, the stall recovery and the HUD status (`boardingStatus` and the L8 "aboard n/m" text).
- `Vehicles.boardPassenger/disembarkPassenger/groupBoarded/updatePassengers` (`:1279-1480`) become its primitives. The `policy.exitOffsets/exitFinishes` hooks stay.

**As built (F6, src/sim/vehicles/Boarding.ts).** No world-level registry: a level creates one `Boarding(world, order)`
per order (`{ vehicleId, handover: 'hide' | 'seat', door, queue: { at, back, columns, rowM, colM }, signals?, config? }`)
and calls `walk(e)` from its follower plan (mode 'boarding') or companion takeover, `advance()` and `watch(roster)` from
its mission tick, `admitAll(roster)` as a story fallback and `status(roster)` for the HUD. `playerRole` stays with the
level (the courier's seat is story). `seat` hands over through `Vehicles.boardPassenger` (the seat clip is the door
step); `hide` lerps the member to the door in `enterTicks` and parks it with `seatHidden`. Moved: L7 bus, L8 APC; L2/L4/L9
use `seatHidden` only (their walk-ins are open, cleanup-program.md F6 outcome).

Per-level use (each level keeps only its story trigger):

| Level           | Today                                                                                                                         | After                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| L2 fire engine  | `LevelTwoRescue.ts` `seat` `:439`, `boardCompanion` `:452`, `board` `:523` (0.4 s / 0.25 s / 2.4 s)                           | `start({direction:'board', playerRole:'passenger-first', roster: crew, companion})` |
| L4 convoy       | `LevelFourWar.ts:489` `board()` (instant hide), `arrive()` teleport                                                           | `playerRole:'preseated'`; arrival = `direction:'disembark'`                         |
| L7 bus          | `LevelSevenDeparture.claims/update/queue/recover` (`:186-414`)                                                                | `defaultBoarding`, `playerRole:'passenger-last'`; departure shot stays              |
| L8 APC          | `LevelEightZoo` queue block, `companion` `:1454`, `unjamBoarding` `:1477`, `boardingTarget` `:1497`, `canBoardDriver` `:1413` | `playerRole:'driver'` at the L7 cadence (the PO's L8-vs-L7 finding)                 |
| L9 APC → trucks | `LevelNineDriving.seat` `:335`, `claims` `:675`, `evacuate` `:1238`, `keepSaved` `:1554`, `truckEntering`                     | `disembark` from the APC, `board` per truck, corgi/Sam `board` with `door`          |

---

## 6. D — Tier unification (lane J)

**Rule.** The simulation never reads the quality tier. `QualityTier` reaches only views and audio (`src/render/**`, `src/audio/**`, `LevelPresentation.castRoles(tier)`, `qualityBudgets`). The district **W0–W6 tier** (`composition.tier`, `SimWorld.setTier`, `Mission` action `'tier'`) is a different concept and stays. F removes the unused `'tier'` action.

**P1 (D-s, neutral).** One accessor `gameplayTier(world): 'high' | 'low'` in `src/sim/ai/SpawnDirector.ts` replaces every read below, with identical behaviour. **F3 flip:** it returns the D0 choice. A follow-up commit then deletes the accessor and collapses `{high, low}` data to scalars.

Every current sim read and its replacement:

| Site                                                                                                                                                                                                      | Replacement                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `SpawnDirector.ts:24` `tier`, `:38` `setTier`, `:44` `cap` (low → `lowTierCap ?? levelCap/2`)                                                                                                             | `cap = levelCap`; delete `tier`/`setTier`; `levelRules.director.lowTierCap` (`levelRules.ts:67`) deleted |
| `SpawnDirector.ts:71` `characterCaps[tier]`                                                                                                                                                               | `characterCaps: number \| null`                                                                          |
| `SpawnDirector.ts:264,295`; `pool.ts:182`; `level.ts:100` `admitSpawn(…, tier, stage)`; `L10/hooks.ts:93-108`                                                                                             | drop the `tier` parameter                                                                                |
| `humanBrain.ts:282` (contact bite on move: high only)                                                                                                                                                     | `rules.infected.contactBiteOnMove` alone                                                                 |
| `humanBrain.ts:328`; `level.ts:179` `retreatLunge(world, tier)`; `L3/hooks.ts:26`                                                                                                                         | `retreatLunge(world)`; L3 picks one rule                                                                 |
| `reactions.ts:111` (low-tier breach shortcut)                                                                                                                                                             | one behaviour (D0)                                                                                       |
| `MegaPursuit.ts:629-632` `farSpeed` by tier                                                                                                                                                               | one value per approach                                                                                   |
| `ChunkResidency.ts:46,116,382-384,435-436,457,478,485,504`; `TerrainChunks.ts:28` (residency radius 2 vs 1; also gates which colliders and sleeping infected are live)                                    | constant sim radius (2); `ChunkSnapshot.tier` removed; visual prefetch stays in `TerrainView`            |
| `Npcs.ts:337` (density ×0.6), `:341`, `:431-443` `setQuality`                                                                                                                                             | delete; density from the table                                                                           |
| `outbreak/install.ts:25-28` (50 vs 57 civilians)                                                                                                                                                          | one count                                                                                                |
| `Outbreak.ts:47,105` (`options.tier` → `director.tier`)                                                                                                                                                   | delete                                                                                                   |
| `src/Game.ts:444,545,1037,1038,1040`; `src/ui/GameUI.ts:494`                                                                                                                                              | quality → view/audio only                                                                                |
| L2: `LevelTwoRescue.ts:151-158,195,713,806,823`; `L2/data.ts:205-206` `lowScale`                                                                                                                          | scalars                                                                                                  |
| L3: `LevelThreeCollapse.ts:172,196,403,409,513,938,1126,1294`; `L3/data.ts:54,331-333`                                                                                                                    | scalars                                                                                                  |
| L4: `LevelFourWar.ts` (47 `low`/tier reads), `L4Collapse.ts:75-331` `tier()`, `l4AlarmWarmup.ts:18-24`, `L4/data.ts:169` etc.                                                                             | scalars                                                                                                  |
| L5: `LevelFiveAftermath.ts:97-98,118-125,273`                                                                                                                                                             | scalars                                                                                                  |
| L6: `LevelSixSubway.ts:163,167,171`                                                                                                                                                                       | scalars                                                                                                  |
| L7: `LevelSevenEncounters.ts:107,185,309,364,450,454,644,675`                                                                                                                                             | scalars (`:644,675` route budgets disappear with C)                                                      |
| L8: `LevelEightZoo.ts:242,981,1007,1162,1178`; `L8BossArenas.ts:1428`                                                                                                                                     | scalars                                                                                                  |
| L9: `LevelNineDriving.ts:200`                                                                                                                                                                             | delete                                                                                                   |
| L10: `LevelTenEncounters.ts` (14), `encounters.ts:256-274` `cureEncounterSlots(group, tier)`, `alphaContracts.ts:14-16`, `LevelTenEpilogue.ts:90,165,210`, `LevelTenStory.ts:108,115`, `forecourts.ts:53` | one slot set; `castRoles(tier)` in `presentation.ts:64` stays (render)                                   |
| `tools/sim-runner/levels.ts` `quality` option                                                                                                                                                             | becomes view-only; the fingerprint keeps both tiers until `--tiers-equal` passes, then drops the axis    |

Also in D: `world.playerSupportWhenDisabled` (`SimWorld.ts:482`) becomes unconditional.

---

## 7. E — Relative timers and factory reset (wave 4 P)

**Why.** `delta = world.tick - checkpoint.tick` (`Mission.ts:808`). `world.tick` keeps running across a restore, so every absolute deadline is shifted by hand. `+= delta` sites: 236 in `src/sim` + `src/levels`:

- `Npcs.ts` 31, `Vehicles.ts` 28, `infected/restore.ts` 28, `ChunkResidency.ts` 25, `Mission.ts` 14
- `LevelFourWar.ts` 16, `LevelEightZoo.ts` 11, `LevelSixSubway.ts` 11, `LevelNineDriving.ts` 10, `L8BossArenas.ts` 9, `LevelThreeCollapse.ts` 8, `LevelTenEncounters.ts` 8, `LevelNineCrash.ts` 7, `LevelFiveAftermath.ts` 7, `LevelTwoRescue.ts` 6
- `HitQuery.ts` 4, `NavGrid.ts` 4, `LevelOneOutbreak.ts` 4, `LevelSevenDeparture.ts` 3, `LevelNineSetPieces.ts` 2, `L4/data.ts` 1
- Each site needs an audit; a few are not timers.

**Chosen mechanism: tick-field descriptors and one generic walker.** A separate gameplay clock that restore rewinds was rejected: it would touch about 3,400 `tick` reads and the 206 view reads.

```ts
// src/core/ticks.ts
export type TickRule = 'positive' | 'defined' | 'always'; // which values are deadlines (0/-1/MAX_SAFE_INTEGER are sentinels)
export type TickFields<T> = {
  readonly [K in keyof T]?: TickRule | TickFields<NonNullable<T[K]>> | { each: TickRule | TickFields<any> } | { values: TickRule };
};
export function tickFields<T>(): <F extends TickFields<T>>(f: F) => F; // typed builder
export function rebaseTicks<T>(value: T, fields: TickFields<T>, delta: number): void;
export const entityTicks: TickFields<EntitySnapshot>; // composes infected/civilian/ally/companion/escort/combat/vehicle/route descriptors
// SnapshotSeam gains: readonly ticks?: TickFields<unknown>  → checkpointSeams rebases before seam.restore(saved)
// LevelController.restore(delta) shrinks to non-tick work; level state.ts exports its TickFields
```

- **P1 (neutral):** each hand list becomes a descriptor with the same guard per field (`'positive'` for `if (x) x += d`, `'defined'` for `!== undefined`, `'always'` for unconditional). Rebase order must match where it matters (`restoreSpecialTimers` updates `sys.sequence`; keep that outside the walker).
- **F7 flip:** one rule for every field: rebase iff `0 < v < MAX_SAFE_INTEGER`. Fields the coverage test finds unregistered are added. This is the bug fix.
- **Coverage test** (`tests/engine/tick-fields.test.ts`, new): run every level 600 ticks, capture `getState()` plus seams, and walk every numeric leaf whose key matches `/(At|Until|Tick|Ready|started|expires|tick)$/` or lies under a registered parent. It fails on any field without a descriptor or an explicit `notTick` entry.

**Factory reset (pooled infected).**

- `pool.ts:33-95` keeps three hand lists (`transientEntityKeys`, `transientInfectedKeys`, `transientCombatKeys`).
- Replacement: `resetFrom(template, target)` deletes every own key of `target` that is not in the factory template (`pooledInfected()`), then `Object.assign`s the template's scalar values. Reused arrays (`path`, `birdPositions`, `birdAlive`, `statuses`) are cleared in place.
- `initRecord` (`:221-302`) then sets only spawn-specific values. Adding a field stops needing a list edit.
- The same helper applies to civilian→infected turns (`Outbreak.turnNow` `:1366`) **(unverified whether turns reuse records with stale optional fields)**.

**Leaked fields today (bug; fix in F7):** `InfectedState.seekStall`, `wideStuck` and `wideFallbackUntil` (`ai/types.ts:26-27,173`) are in none of the reset lists and none of the restore rebases. A reused pooled body inherits the previous life's stall marker and wide-grid fallback deadline. They disappear entirely in F4 (into `RouteState`), and F7's template reset prevents the class.

**Out-of-snapshot timer maps (bugs to report):**

- `Npcs.escapes`, `unreachable` and `routeless` (`Npcs.ts:24-29`), `LevelSevenDeparture.approaches/progress/from` (`:44-47`), `LevelEightZoo.boardingProgress`: absolute ticks outside any snapshot.
- They vanish with F4/F6, because route and boarding state become serialized components.

**Save impact.** Only L10 has a mid-level resume (`cureResume`, `Save.ts:195-230`). Entities gain `agent` and `route`, and lose `path`/`goal`/`seekStall`… Add a version to the L10 resume codec; an unknown version restarts the L10 checkpoint without its entities.

---

## 8. F — Remaining mission-engine items (wave 4 Q/S)

All of this is neutral for the fingerprint except where noted. Run it in P1 (and for L7/L8 after N).

**Q, encounter-kit leftovers** (review minor): one `emitGunfire` (kit/props.ts:41) replaces the L2 copies (slot formula ×8) and the L6 copy.

- **(unverified:** the slot formulas may differ; if they do, record it and switch in a P2 commit**)**.
- One `spawnCorpse` replaces the L8 copy; one `spawnMedkits` replaces the L7 copy.
- `missionHelpers.ts` splits: geometry to `followers/formations.ts` (C), clearance and relocate to `steering/` (B), blockers (`emitBlocker`, `setWall`) to `kit/blockers.ts`.
- `Survivors` stops importing mission geometry (done by C).

**S, mission-graph trim.**

- Unused trigger kinds (0 uses in `src/levels`): `kills`, `timer`, `dead`, `escort`, `drive`, `hold`, `destroy`, `items`, `any` (`types.ts:33-40`).
- Unused actions: `spawn`, `migration`, `tier`, `timeOfDay` (`types.ts:47-53`).
- `actors`, `groups` and `cinematics` become optional and the empty `{}` are deleted (L3 `mission.ts:18-25`, L4 `:20-21`, L10 `:107-114`).
- `MissionDef.deadline`, `Mission.spawn`, the `defend.convoy` case, `deadBosses`, `SimWorld.spawnMissionActor` **(unverified current line numbers; audit lines are from `ac914c85`)**.
- `schema.ts` validators and `tests/engine` cases for them go too; check the `mission-sandbox` scenario first.

**One cinematic mechanism.**

```ts
// src/sim/missions/story.ts
export interface StoryShot {
  id: string;
  lockInput: boolean;
  hideHud: boolean;
  pausesSim: boolean;
  skippable: boolean;
  camera?: (w: SimWorld) => ShotPose | null;
}
export class Story {
  begin(shot: StoryShot): void;
  end(id: string): void;
  readonly active: StoryShot | null;
  get inputLocked(): boolean;
  get hudHidden(): boolean;
  snapshot();
  restore();
}
```

- It replaces `MissionDef.cinematics` + `state.cinematic`, the `world.storyLock` writers, and the `LevelPresentation.cameraPose()`/`cinematic()` polls (`levelPresentation.ts:521,572`).
- `storyLock` writers: `L1Story.ts` 4, `LevelTenEpilogue.ts` 2, `LevelTwoRescue.ts` 5, `LevelFourWar.ts` 3, `LevelSevenDeparture.ts` 2, `LevelEightZoo.ts` 3, `LevelNineCrash.ts` 4, `MountedGun.ts` 1, `SimWorld.ts` 4.
- `storyLock` becomes derived (`story.inputLocked`), which also fixes the audit's restore bug class B.
- One HUD predicate (`story.hudHidden || epilogue`) replaces the four copies in `HealthBars`/`ObjectiveMarker`/`MissionUI`/`GameUI`.
- `LevelEightZoo.cameraPose()` (always null) is deleted.

**One marker mechanism.**

- `mission.marker.set(source: { anchor: string } | { entity: number } | { point: Point } | null)`, stored in mission state (checkpointed).
- `LevelPresentation.markerAnchor` stays as the only override.
- Deleted: runtime `def.anchors` mutation (`LevelEightZoo.ts` 11, `L8BossArenas.ts` 1, `LevelTenFinale.ts` 1; the `Object.assign` in `L1–L6/mission.ts` are build-time authoring and fine) and raw `state.marker =` writes (`L3` 2, `L4` 2, `L5` 1, `L6` 4, `L7` 1, `L8` 6, `Mission.ts` 2).
- Mission state hash changes only if the values change; keep them equal in P1.

---

## 9. Acceptance impact and how to re-measure

Expected row movement (code reading; **unverified until measured**):

| Flip                       | Rows likely to move                                                                                                                                                        | Direction expected                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| K0 math                    | every level's hashes; float-level noise in all rows                                                                                                                        | neutral; fixes "Mac vs Linux divergence" known failure and Mac-only `tests/engine/l4-contact.test.ts` **(unverified)** |
| F1 RNG/keys/stagger        | crowd composition and decision timing everywhere: density/count rows (L3-02/L3-08, G-05), first-attack timings (G-22, L4-07, L7-05)                                        | neutral on average; single-seed rows near thresholds may flip                                                          |
| F2 path queue + thresholds | reach and first-attack (G-22, L4-07 "locked at sheds", L7-05 reach 83.3 %, L10-11), small-crowd levels (L1, L5, L6)                                                        | improve (no starvation); risk from the 1-tick route latency                                                            |
| F3 tiers                   | every LOW row becomes the HIGH row; fixes `contract.test` "L6/low/32: no seat", qa:threat L4-07 LOW first attack 10.33 s, possibly `l4-tank` LOW foot slide (chunk radius) | improve; tier-split targets need PO numbers (G-05, L10-11, L6 concurrentCap, L3-08)                                    |
| F4 steering + Unstick      | chase/reach in all levels, corgi and follower stuck rows                                                                                                                   | improve stuck rows; risk L7-05 (corridor) and L8 arena                                                                 |
| F5 followers               | G-13 (L8 SLOW_FOLLOWER 356/392), L3-06, L5-08, L6 SLOW_FOLLOWER, L7 follower rows, corgi rows                                                                              | improve (one pace rule); highest tuning risk                                                                           |
| F6 boarding                | L7 departure, L8 escape time (shorter: from 1 s serial to the L7 cadence), L9 evacuation, L2 crew, L4 arrival                                                              | improve L8; L7 unchanged by design                                                                                     |
| F7 timers                  | retry/checkpoint paths (`fingerprint --inputs retry`), L10 resume                                                                                                          | neutral apart from bug fixes                                                                                           |
| F (engine)                 | HUD/marker browser rows (browser-visual NOT CHECKED)                                                                                                                       | neutral                                                                                                                |

**Measurement protocol:**

1. **Per P1 lane.** `sh tools/remote/run.sh $PWD -- npx tsx tools/sim-runner/fingerprint.ts --compare <B1>` reports N/N identical, in two halves (`--levels L1,L2,L3,L4,L5` and `L6,…,L10`). After K0 the Mac can run it locally.
2. **Per P2 flip (on `wave34`).**

- The orchestrator records `fingerprint --out test-results/sim-fingerprint/F<n>.json` (bisect reference).
- The lane runs `npm run qa:accept -- --level LN --skip-browser` for its owned levels and `qa:threat --levels LN` (sharded: `tools/qa/run-threat-remote.mjs`).
- These are not gates. They are an early warning, recorded in the lane report.

3. **After F3.** `fingerprint --tiers-equal` (P0.1 tooling) must report hash(low) == hash(high) for every (level, input, tick). This is lane J's acceptance.
4. **P3, once on `wave34` tip.** Run, in order:

- `fingerprint --out tests/fixtures/sim-fingerprint/base.json` (new committed baseline).
- `npm run qa:accept -- --level all --skip-browser` (both tiers; after F3 they must agree).
- `npm run qa:threat`.
- Seeds 1–3 for any row within 10 % of its threshold (P0.1: add `--seed` to `qa:accept` if absent; **unverified that it is missing**, as no such option is in `tools/qa/accept.ts:17-26`).
- `npm run gate`.

5. **Diff against pre-wave receipts** (`docs/qa/acceptance-status.md` at `1328304a` and the current `qa-threat` receipts). Any worse row needs a written orchestrator decision. To localise it, re-run that row's `qa:accept --level LN` on the F1…F7 commits (each flip is self-contained).
6. **Update** `docs/process/cleanup-program.md` known failures, and remove the cleanup-lane-rules note about the "Mac divergent cases".

---

## 10. Risks

- **Acceptance churn concentrated in one re-baseline.** Seven flips together can hide which one broke a row. Mitigations: per-flip fingerprints, per-flip focused accept runs, and flip commits small enough to revert singly.
- **Performance.**
- F3: LOW simulates the HIGH population and chunk radius 2 on phones (`qualityBudgets.low.simMs 6`).
- F2: per-request search rehydration costs O(visited) per slice; lazy flow builds in small-crowd levels.
- Measure with the perf specs (`tests/perf/**`) and the sim-runner timing hook in lessons-learned (10-27) **(unverified current perf harness for sim ms per tick)**.
- **1-tick route latency (F2)** can change first-attack timings in tight rows (L4-07 ≤ 10 s, L7-05 ≤ 10 s).
- **Behaviour loss in merged fallbacks (F4/F5).** Every deleted per-incident fallback (L8 swept step, the 120-tick trail walk, wideStuck, L1 `path.unshift(start)`, L7 pocket escape) guarded one observed row. Keep each as an `UnstickPolicy` option where its row needs it, and delete it only when the row passes without it.
- **Save and replay invalidation.** Old input replays and goldens break (expected). The L10 `cureResume` needs a version bump and fallback. Checkpoints made before the change are only in-memory, so there is no impact.
- **Tier-split targets** need PO numbers before P3, or P3 reports NOT CHECKED for those rows.
- **Merge order discipline.** C and N both edit `LevelEightZoo.ts`; F edits it after N. B moves `steer` out of `NavGrid.ts` before K edits it. Each lane must not start P2 on a shared file before the predecessor's merge.
- **Rapier cross-platform determinism** is unverified (non-"deterministic" compat build). If K0 does not close Mac vs Linux, this lane grows.

---

## 11. Bugs found while reading (report separately; fix in the named flip, not in a neutral step)

1. **Routing scratch aliasing** (`routing.ts:28-29`, `archetypeBrain.ts:271-273`, `DistrictNavigation.ts:42,60-62`): the pack-slot goal is corrupted mid-`seek`, and attack clearance is applied to a path cell. Fix in F4.
2. **Pooled-state leak:** `seekStall`, `wideStuck` and `wideFallbackUntil` survive pool reuse and are never rebased (`pool.ts:48-82`, `ai/types.ts:26-27,173`). Fix in F4/F7.
3. **Timer maps outside snapshots:** `Npcs.escapes/unreachable/routeless`, `LevelSevenDeparture.approaches/progress/from`, `LevelEightZoo.boardingProgress`. Fix in F4/F6.
4. **Infected global RNG not restored on retry.** `InfectedSystem.snapshot()` reports `rng` (`InfectedSystem.ts:473`) but `Rng` has no restore, so a retry draws a different stream than the first attempt **(unverified whether intended)**. This disappears in F1 (per-entity state rides in the entity snapshot).
5. `DistrictNavigation.target` returns a shared scratch for cross-district goals, so every caller aliases it. Fix in F4.

---

## 12. Not verified

- Nothing was executed. Line numbers are from this tree; counts come from grep with `views/` excluded. "22 ring searches" and "14 routines" are the audit's numbers; the current grep finds about 20 ring loops.
- The Node version on the remote runners, Rapier determinism, and whether K0 alone makes Mac == Linux.
- Whether gunfire slot formulas in the L2/L6 copies equal `kit/props.ts:emitGunfire`.
- Audit-era line numbers for `Mission.spawn`/`deadline`/`defend.convoy`.
- Perf impact of F2/F3; the existence of a `--seed` option for `qa:accept`.
- Whether `Outbreak.turnNow` leaves stale optional fields.

### Critical files for implementation

- /Users/wesner/Workspace/minorincident/src/sim/ai/infected/routing.ts
- /Users/wesner/Workspace/minorincident/src/sim/ai/NavGrid.ts
- /Users/wesner/Workspace/minorincident/src/sim/npc/Npcs.ts
- /Users/wesner/Workspace/minorincident/src/sim/locomotion/AgentMotion.ts
- /Users/wesner/Workspace/minorincident/src/sim/outbreak/Survivors.ts
- /Users/wesner/Workspace/minorincident/src/sim/vehicles/Vehicles.ts
- /Users/wesner/Workspace/minorincident/src/sim/ai/infected/pool.ts
- /Users/wesner/Workspace/minorincident/src/core/deterministicMath.ts
- /Users/wesner/Workspace/minorincident/src/sim/missions/levelRules.ts
- /Users/wesner/Workspace/minorincident/src/sim/missions/level.ts
- /Users/wesner/Workspace/minorincident/tools/sim-runner/fingerprint.ts
