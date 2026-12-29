# Determinism inventory (wave 3 K)

The checked-in site list for the K flips. F1 switches the stagger and RNG sites onto agent identity
(`src/core/agent.ts`, `src/sim/world/AgentKeys.ts`, `draw`/`entityStream` in `src/core/Rng.ts`); F2 switches the
budget sites onto `src/sim/steering/PathQueue.ts` and `NavGrid.search` with a caller-owned `PathSearch`. Design:
docs/process/core-systems-design.md §3.

Line numbers are from main after K-s (2026-12-01, base `c5ad8fe8`); grep over `src/sim`, `src/levels` (not `views/`,
not `presentation.ts`). Owner = the lane that edits the site in its flip (design §2): **K** this lane, **B** steering,
**C** followers, **N** boarding. A lane that changes a listed line updates this file.

## What P1 (K-s) put in place, unused by the simulation

| Piece                                                                              | Where                                                 | State after K-s                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seedOf`, `draw(holder)`, `entityStream(holder)`, `RandomSource`                   | `src/core/Rng.ts`                                     | `Rng` uses the same mulberry32 step; `draw` on `seedOf(seed, key)` reproduces `new Rng(seed, key)` exactly                                                                                                                                                                                                       |
| `AgentIdentity`, `phaseOf`, `onBeat`, `sideOf`, `personal`, `goldenAngle`, `mix32` | `src/core/agent.ts`                                   | `personalHash` is the `groupNature.personal` hash                                                                                                                                                                                                                                                                |
| `AgentKeys` (`next`, `assign`, `of`, `snapshot`, `restore`, `reset`)               | `src/sim/world/AgentKeys.ts`, `EntityStore.agentKeys` | assigned at spawn by the infected pool (`pool.ts` `spawn`, incl. conversions via `rise`) and `Civilians.spawn` (`civilian`, pets/zoo `animal`); kept in a WeakMap side table, **not** in `getState`, snapshots or checkpoints; ordinals reset with `EntityStore.reset` and are not rewound on checkpoint restore |
| `PathSearch` class, `NavGrid.search(s, from, to, budget, out)`                     | `src/sim/ai/NavGrid.ts`                               | `path()` now runs on `begin`/`park`/`rehydrate`/`expand`; `search()` shares the workspace and parks any running `path()` request first                                                                                                                                                                           |
| `PathQueue` (`request`, `cancel`, `pending`, `serve`)                              | `src/sim/steering/PathQueue.ts`                       | oldest-first `(queuedAt, owner)`, round-robin `slice` cells per lane budget; `serve()` takes no tick (results are read the next tick by the caller)                                                                                                                                                              |
| `Search.ts` `planSearch`/`wanderGoal` take a `RandomSource`                        | `src/sim/ai/Search.ts`                                | type widening only                                                                                                                                                                                                                                                                                               |

## F1 outcome (2026-12-01)

- Identity: `AgentKeys.assign` writes `EntitySnapshot.agent = { key, rng, look }` (state hash, snapshots and checkpoints
  carry it); `MissionCheckpoint.agentKeys` restores the ordinals on retry. Spawn owners now keyed: infected pool,
  `Civilians.spawn` (civilian/animal), `Companion.spawn`, `Escorts.spawn`, `Vehicles` cars and `Traffic` (vehicle).
  Allies keep the civilian identity they had (no separate `ally` re-key). A conversion (`Outbreak.rise`) takes the
  pooled record's fresh infected identity and keeps the person's `look`.
- Accessors (`src/sim/world/AgentKeys.ts`): `agentOf(e)` (draws; an unkeyed record gets an id-derived identity stored
  on it), `keyed(e)` / `keyedId(entities, id)` (stagger/side/slot, nothing stored), `agentRng(e)` (a `RandomSource`),
  `ordinalOf(e)` (spawn ordinal for authoring hashes), `lookOf(e)` (crowd colours in sim and render).
- Deleted: `EntityStore.beginActorSequence`, `SimWorld.actorSequenceEpoch` and its fixture table, `LevelRules
world.actorEpoch` (all ten levels), the Scene Lab `scene.actorKey`, `withLegacyPropIds`; the shared streams
  `'infected'`, `'infected-l1'` (`humanRng`), `'outbreak'`, `'npc'`, `'combat'`, `'mounted-gun'` and their snapshot
  entries (`ai.rng`, `combat.rng`).
- New stream labels (all `seedOf(levelSeed, label)`): `infected:<n>`, `civilian:<n>`, `animal:<n>`, `companion:<n>`,
  `escort:<n>`, `vehicle:<n>` (per-agent, `n` = system ordinal; a pedestrian's spawn draws start its `civilian:<n>`
  stream), `population:<districtId>` (grove authoring at load), `infected-speed:<tier>` (golden-ratio start per tier),
  `spread:<attacker key or id>:<attackId>` (one draw per shot), `mounted-gun:<roundId>`. `'l4-spectacle'` stays one
  world-level cadence stream.
- Sections 1-3 below: every K row is switched (`onBeat`/`phaseOf`/`sideOf`/`goldenAngle` over `keyed`, `draw`/`agentRng`
  over `agentOf`). Also switched although listed for B: the four `steering/route.ts` staggers (old `routing.ts:157`,
  `:223`, `:257`, `:342`, routeAt keeps `+30 + phase(15)`) and its side (`:294`), needed for the locality test
  (`tests/engine/determinism.test.ts`). Still id-keyed: the C rows (groupNature call sites, Allies, Survivors,
  AgentMotion, Companion, L7 encounters), the N row (`LevelSevenDeparture`), B's `MegaPursuit`/`Respawn` `dCos(e.id)`
  fallback pushes and the keep list.
- Line numbers below are the pre-F1 ones.

## F2 outcome (2026-12-01)

- Path queue (section 4 items 1-9): infected routes (`steering/route.ts` `routeHuman`, `seekRoute`) go through
  `InfectedSystem.paths` (`PathQueue`): one open request per agent key, served at the start of `InfectedSystem.update`,
  read by the brain on a later tick (`take`); a changed goal waits until the open request finishes; requests nobody asked
  for in 60 ticks, released bodies (`pool.release`) and checkpoint restores (infected seam) drop theirs. Serving: every open request expands up to its own allowance per tick (crowd `rules.infected.routeBudget / 4`,
  wide 3000), under a lane safety cap per tick (crowd `4 × routeBudget`, wide 24000) that, when it runs out, serves strictly
  by waiting time (`queuedAt`, then owner key). Design §3.4 asked for one shared lane budget in round-robin slices: a
  shared budget couples routes whenever it saturates (the far-agent locality test failed on it) and every slice evicts
  the other searches' frontiers (L4 high 2.2 -> 6.3 ms/tick with 250-cell slices), so each request owns its allowance.
  Deleted: `RouteBudget`, `routes < 4`, `searchOnStall`
  (`seekStall`), `nav.pending`, the interrupted-search map/pool, `searchResult/searching/searchFrom/searchTo`,
  `rememberPocket` + `fail*` and the pocket shortcut.
- `NavGrid`: `path()` is one-shot (no state between calls); `search(s, …)` keeps the frontier in the caller's `PathSearch`
  (a resident frontier stays in the workspace and is parked only when another search evicts it; a failed search keeps
  its explored pocket in `s.cells`, `s.size`); `escapeCell(position, radius, range, explored: PathSearch | null, minRange)`
  reads only the passed set (route.ts `noRoute` passes the failed request's search; MegaPursuit's former `true` call
  passes null). Immediate callers stay on `path()`; resumable budgeted callers own a `PathSearch`: `steerRoute`
  (per route object, WeakMap in steer.ts) and the debug `NpcPatrol`.
- Thresholds (items 10-14): the courier flow field is built every tick; archetype `seekUsesFlow` and the human ring-slot
  chase (`steerHuman(…, survivor)`) follow it only for a goal within 3 m of the courier (the field leads to her) instead of
  `active.length > 20`; `CharacterSeparation` skips passes 2-3 for a body with more than six separated neighbours in its
  first-pass query instead of `bodies.length > 20`.
- Contact flags (items 15-16): `contact.emergingSolid` and `contact.column` are read as true (fields deleted in F8).
- F1 open item: `checkpointSeams` 'infected' seam carries `speedTiers.count` (a retry hands out the same run speeds).
- Archetype route following keeps walking the cached route while its replacement is queued (a body in the wall margin
  that sees no path cell stood still with the 1-tick latency: L4 outside-wire test).

## 1. Tick-phase staggers from the entity id → `onBeat(e.agent, tick, N[, k])` (28)

| #   | Site                                                                                     | Period | Owner |
| --- | ---------------------------------------------------------------------------------------- | ------ | ----- |
| 1   | `sim/ai/infected/InfectedSystem.ts:317` `(tick + e.id) % 3` depenetrate                  | 3      | K     |
| 2   | `sim/ai/infected/gates.ts:112` `tick % 6 === e.id % 6` far crowd slot                    | 6      | K     |
| 3   | `sim/ai/infected/humanBrain.ts:154` `(tick + e.id) % targetReeval`                       | 60·S   | K     |
| 4   | `sim/ai/infected/archetypeBrain.ts:194` `tick % 240 === e.id % 240`                      | 240    | K     |
| 5   | `sim/outbreak/Outbreak.ts:394` perceive                                                  | 6      | K     |
| 6   | `sim/outbreak/Outbreak.ts:395` hear gunfire (`=== 3`)                                    | 6      | K     |
| 7   | `sim/outbreak/Outbreak.ts:404` contact                                                   | 2      | K     |
| 8   | `sim/outbreak/Outbreak.ts:1037` contact (`tick % 2 === e.id % 2`)                        | 2      | K     |
| 9   | `sim/outbreak/Outbreak.ts:1153` rise hold retry                                          | 60     | K     |
| 10  | `sim/npc/Civilians.ts:447` systemic grab                                                 | 30     | K     |
| 11  | `sim/world/SolidRegistry.ts:948` admission retry                                         | 30     | K     |
| 12  | `sim/world/SolidRegistry.ts:1163` hold proof check                                       | 10     | K     |
| 13  | `levels/L4/LevelFourWar.ts:1502`                                                         | 60     | K     |
| 14  | `levels/L4/LevelFourWar.ts:1540`                                                         | 60     | K     |
| 15  | `levels/L4/LevelFourWar.ts:1578`                                                         | 60     | K     |
| 16  | `levels/L4/LevelFourWar.ts:1642` `% retargetEvery`                                       | var    | K     |
| 17  | `levels/L8/L8BossArenas.ts:1163` `(arena.cycle + member.id) % 3`                         | 3      | K     |
| 18  | `sim/ai/infected/routing.ts:158` direct visibility                                       | 6      | B     |
| 19  | `sim/ai/infected/routing.ts:224` stale route                                             | 15     | B     |
| 20  | `sim/ai/infected/routing.ts:258` shortcut                                                | 3      | B     |
| 21  | `sim/ai/infected/routing.ts:343` `routeAt = tick + 30 + id % 15` (one back-off rule, §4) | 15     | B     |
| 22  | `sim/outbreak/Allies.ts:223`                                                             | 6      | C     |
| 23  | `sim/outbreak/Allies.ts:355`                                                             | 15 / 6 | C     |
| 24  | `sim/outbreak/Allies.ts:938`                                                             | 6      | C     |
| 25  | `sim/npc/Companion.ts:514` `(tick + e.id * 37) % 200 < 40`                               | 200    | C     |
| 26  | `levels/L7/LevelSevenEncounters.ts:639`                                                  | 30     | C     |
| 27  | `levels/L7/LevelSevenEncounters.ts:671`                                                  | 15     | C     |
| 28  | `levels/L7/LevelSevenDeparture.ts:260`                                                   | 15     | N     |

## 2. Side, slot, offset and look from the entity id → `sideOf` / `goldenAngle` / `personal` / slot index (53)

K (40):

- `sim/ai/infected/specials.ts:296` (side), `humanBrain.ts:354` (`id * 2.399963` slot), `bodies.ts:28` (`id % 16` ring)
- `sim/combat/ActionEffects.ts:223` (side), `Damage.ts:558` (`id % 3` reaction), `Damage.ts:623` (`id % 6` reaction)
- `sim/world/SolidRegistry.ts:1255-1256` (golden-angle push-out, one site), `sim/ai/CharacterSeparation.ts:301` (golden angle)
- `sim/npc/Civilians.ts:415` (side), `Civilians.ts:141` (`dogModel(seed, e.id)`, look)
- `sim/outbreak/Outbreak.ts:804` (`id % 9` fan), `:1013` (`id % 60` scatter), `:1026` (`id * 29` duration),
  `:250` and `:309` (`shirtOf(id)` / `freeTint(…, id)`, look; decide in F1 whether looks stay id-keyed)
- `sim/vehicles/Vehicles.ts:360`, `:665`, `:796`, `:967` (side parity; the N flip replaces them with the boarding slot)
- `sim/interact/Hazards.ts:429` (`sourceId * 2.399963` plume angle)
- `levels/L10/CuredPeople.ts:23`, `:73`, `:75`, `:78`; `levels/L10/hangarBoundary.ts:26`
- `levels/L4/L4Collapse.ts:626`; `levels/L4/LevelFourWar.ts:2039`, `:2283`
- `levels/L2/L2TruckDrive.ts:134`, `:252`; `levels/L8/hooks.ts:113`; `levels/L1/forecourt.ts:103`
- `levels/L2/LevelTwoRescue.ts:788` and the `hash(id * k)` block `:1234`, `:1236`, `:1237`, `:1239`, `:1245`, `:1247`, `:1254`

B (3): `sim/ai/infected/routing.ts:295` (side), `sim/ai/MegaPursuit.ts:1088-1089` (`dCos(e.id)` fallback push),
`sim/missions/Respawn.ts:61-62` (`dCos(e.id)` fallback push). F4: both pushes use `goldenAngle(agent)` (the side
site switched in F1).

C (10): `sim/followers/survivor.ts:62` (`id * 11` clip phase), `Allies.ts:263` (`id * 17` clip phase),
`sim/locomotion/AgentMotion.ts:250` (`motion.distance: e.id * 0.137`), `sim/outbreak/groupNature.ts:80`, `:81`, `:88`,
`:96`, `:138`, `:139`, `:140` (`personal(id, …)`; `groupNature.personal` itself moves to `agent.personalHash`).

**Keep (id allocation or authoring order, not per-agent timing):** `sim/missions/kit/props.ts:54`
(`sourceId % 64` event slot), `sim/combat/MountedGun.ts:227` (round counter), `levels/L9/LevelNineSetPieces.ts:305`
and `levels/L9/LevelNineCrash.ts:437` (attack-id construction), `levels/L10/roadsideBelt.ts:114` (authoring ordinal),
`levels/L6/LevelSixSubway.ts:1182`, `:1196` (spawn-log ordinal).

## 3. Shared-RNG draw sites → `draw(e.agent)` or a keyed one-shot `Rng` (56 draws on 6 shared streams)

| Stream (constructed at)                         | Draw sites                                                                                                                                                                                                                                                                                                                                                                                                                     | Draws | F1 target                                                                                                                                                          | Owner                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| `'infected'` (`InfectedSystem.ts:98`)           | `archetypeBrain.ts:405`                                                                                                                                                                                                                                                                                                                                                                                                        | 1     | `draw(e.agent)`                                                                                                                                                    | K                     |
| `'infected-l1'` `humanRng` (`humanBrain.ts:49`) | `humanBrain.ts:50` (speed-tier start, per entity at `initHumanBrain`), `:105`, `:111`, `:235`, `:238`; `humanSearch.ts:47`, `:48`, `:112`, `:113`, `:124`, `:125`, `:153`, `:198`, `:199`, `:211`, `:232`, `:233`, `:351`; `awareness.ts:192`; passed on at `humanSearch.ts:70`, `:160`, `:164`, `:181`, `routing.ts:374` into `Search.ts:142`, `:144`, `:147`, `:159`, `:160`, `:166`, `:182`, `:183`, `:206`, `:207`, `:216` | 30    | `entityStream(e.agent)` into `planSearch`/`wanderGoal`, `draw(e.agent)` elsewhere                                                                                  | K (routing.ts:374: B) |
| `'outbreak'` (`Outbreak.ts:99`)                 | `Outbreak.ts:186`, `:194`, `:211`, `:218`, `:231`, `:239`, `:244`, `:264`, `:1115`, `:1250`; `Population.ts:81`, `:82`, `:138`, `:163`, `:264`, `:296`, `:301`, `:302`, `:355`, `:356`, `:375` (via `rng = outbreak.rng`, `Population.ts:20`)                                                                                                                                                                                  | 21    | spawn-time draws: one keyed `Rng(seed, \`civilian:${key}\`)`per pedestrian; load-time population:`Rng(seed, 'population:<district>')`; tick draws: `draw(e.agent)` | K                     |
| `'npc'` (`Civilians.ts:28`)                     | `Civilians.ts:49`, `:224`                                                                                                                                                                                                                                                                                                                                                                                                      | 2     | `draw(e.agent)`                                                                                                                                                    | K                     |
| `'combat'` (`Combat.ts:56`)                     | `Combat.ts:253`                                                                                                                                                                                                                                                                                                                                                                                                                | 1     | keyed per shot `Rng(seed, \`spread:${attacker key}:${attackId}\`)`                                                                                                 | K                     |
| `'mounted-gun'` (`MountedGun.ts:43`)            | `MountedGun.ts:201`                                                                                                                                                                                                                                                                                                                                                                                                            | 1     | keyed per round id                                                                                                                                                 | K                     |

Also a shared controller stream, outside the design table: `'l4-spectacle'` (`levels/L4/L4Spectacle.ts:28`), draws at
`:178` (tank fire cadence, via a local alias) and `:297` (heli burst cadence); world-level cadence, so it can stay as is
(K decides in F1; it is one stream per level controller, not per agent).

**Fine as is (world-level or one-shot keyed):** `WeatherSystem.ts:82` (6 draws), `SimWorld.ts:253` (`'fixture'`),
`Campaign.ts:161`, `infected/bodies.ts:54`, `Allies.ts:503`, and every level `new Rng(seed, '<level>-…')`
(`L1/LevelOneOutbreak.ts:385`, `:444`, `:710`; `L2/LevelTwoRescue.ts:105`; `L3/LevelThreeCollapse.ts:847`, `:1048`;
`L4/LevelFourWar.ts:571`, `:1993`, `:2103`; `L4/L4Spectacle.ts:263`; `L6/LevelSixSubway.ts:72`) and the authoring
streams in `L6/decor.ts`, `L10/{forecourts,farmLayout,crossingStories,roadsideBelt}.ts` (fixed seeds, load time).

Bug carried to F1 (design §11.4, fixed in F1: the streams live in `e.agent.rng` and the ordinals in the checkpoint): `InfectedSystem.snapshot()` reports `rng`, but `Rng` has no restore, so a retry draws
a different `'infected'`/`'infected-l1'` stream than the first attempt. Per-entity state in the entity snapshot removes it.

## 4. Budget and global-count sites → `PathQueue` / local criteria (F2) (17)

Path budgets:

1. `sim/ai/infected/routing.ts:37-45` `RouteBudget` (`cells`, `routes`, `wideCells = 12000`) → `PathQueue` lanes `crowd` / `wide` (B owns routing.ts; K owns PathQueue)
2. `sim/ai/infected/InfectedSystem.ts:78` `routeBudget` field, `:279` `startTick(rules.routeBudget)` → `PathQueue` budget (`levelRules.ts:223`/`:429` 2000, `L9/rules.ts:11` 500)
3. `routing.ts:225` `routeBudget.cells > 0 && routes < 4` gate (+ `:226` `routes++`)
4. `routing.ts:229-230` `nav.path(start, to, b.path, routeBudget.cells)` / spend `nav.expansions`
5. `routing.ts:238` `nav.pending(start, to)` (reads the shared `searching` workspace)
6. `routing.ts:344` `nav.searchSize < 400` (reads the last workspace search)
7. `routing.ts:547-558` wide/crowd `nav.path` with `routeBudget.wideCells`/`cells`, `reachableWideGoal` spend
8. `routing.ts:583-598` `searchOnStall` private 4000-cell search → deleted (aging replaces it)
9. `sim/ai/NavGrid.ts` workspace sharing to delete: `interruptedPaths`/`interruptedPathPool` (`:123-124`), `searchResult`, `searching`, `searchFrom/To`, `pending()`, `rememberPocket` + `fail*` and the pocket shortcut in `path()`; `escapeCell` reading leftover `pathSeen`/`pathStamp` (callers `routing.ts:329`, `:346`, `:526`, `humanSearch.ts:183`, `Npcs.ts:169`, `:184`, `MegaPursuit.ts:932`, `:966`)

Global-count thresholds (§3.5):

10. `sim/ai/infected/InfectedSystem.ts:290` flow only if `active.length > 20` → lazy `ensureFlow` on first eligible request (K)
11. `routing.ts:169` ring-slot survivor flow only if `active.length > 20` → local visibility criterion (B)
12. `routing.ts:489` `seekUsesFlow` `active.length > 20` clause → dropped (B)
13. `sim/ai/CharacterSeparation.ts:343` extra passes skipped if `bodies.length > 20` (civilian single pass) → own-neighbour density > 6 (K)
14. `sim/ai/CharacterSeparation.ts:344` same, infected → local density (K)

Contact flags made unconditional (§3.6, field deleted in F8):

15. `contact.emergingSolid`: `CharacterSeparation.ts:28`, `:178`, `:195`, `infected/bodies.ts:70` (default `false` `levelRules.ts:406`, L4 `true` `L4/rules.ts:10`)
16. `contact.column`: `CharacterSeparation.ts:132` (default `false` `levelRules.ts:406`)

Fixed per-caller budgets that stay immediate (`NavGrid.solve` / `path` wrapper in F2, not queued):

17. `Companion.ts:503`/`:619` (1600 / `farRouteBudget` 16000), `Allies.ts:82` `runBudget 48000`, `Barricades.ts:414`, `HouseEmergence.ts:140`, `Bicycle.ts:752`, `:755`, `L1/doorRoute.ts:70`, `L7/LevelSevenEncounters.ts:235`, `:879`, `L8/LevelEightZoo.ts:549`, `L8/hooks.ts:88`, `L9/LevelNineDriving.ts:1469`, debug bot `NpcPatrol.ts:45`, `Walker.ts:25`; level flow builds `L3/LevelThreeCollapse.ts:1155`, `L7/LevelSevenEncounters.ts:539`, `:759`, `DistrictNavigation.ts:68`, `:74` (1500-cell flows)

## Counts

| Group                                      | Sites                                       | K   | B                                       | C   | N   |
| ------------------------------------------ | ------------------------------------------- | --- | --------------------------------------- | --- | --- |
| Tick-phase staggers                        | 28                                          | 17  | 4                                       | 6   | 1   |
| Side/slot/look from id                     | 53                                          | 40  | 3                                       | 10  | 0   |
| Keep (id allocation)                       | 7                                           | –   | –                                       | –   | –   |
| Shared-RNG draws (6 streams)               | 56                                          | 56  | (`routing.ts:374` passes the stream on) | 0   | 0   |
| Budget / global-count / contact-flag items | 16 (+ item 17, immediate callers that stay) | 7   | 9                                       | 0   | 0   |

## Audit closure 2026-12-07: remaining ally/follower/Alpha sites

The missions/sim-core behaviour lane moved Allies' danger/target beats, story clip phase and shot rolls,
AllyTactics' sides/spacing beat, FarRoutes' retry beat and the companion shoulder pause to `ordinalOf(e)`.
Alpha type selection and screamer reinforcement count read the infected agent key. These named sites are
closed; entity ids remain reference handles. `tests/engine/agent-decisions.test.ts` exercises the production
choices in the same scene with an unrelated entity allocated first.
