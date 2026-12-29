# Audit: core simulation systems (read-only, 2026-11-30)

Scope: `src/sim/{ai,combat,outbreak,npc,locomotion,world,vehicles,interact}` and `src/core` — 90 files, 18,704 lines, 1.41 MB.
Method: static reading and grep counts only; nothing was run. Counts exclude comment lines unless stated. "~N 80-col lines" = characters / 80, because the code packs several statements per line (154 lines over 300 characters; longest 1,642 in `SimWorld.ts`), so raw line counts understate size by roughly 2x.

## Headline

The shared systems are not shared. Each level has grown its own behaviour inside the common code through `world.scenario === 'Lx'` checks, reads of another level's mission state, and level data imports. In this area there are:

- 226 level literals (`'L1'`..`'L10'`) in code: L10 49, L4 40, L5 27, L7 27, L8 26, L3 17, L1 14, L9 10, L6 9, L2 7.
- 36 reads of `missions.state.lN`, 25 of `missions.def.lN`, 58 direct calls into level controllers (`missions.l8.…`, `missions.l6.follower`), 11 `world.l7Encounters`-style reach-ins.
- 46 of the 90 files import from `levels/` or `data/lN`.

This is the direct cause of "not consistent through the levels": the same zombie, follower or corgi obeys different rules per level. It is also why changes are slow: a fix is scoped to one level because a global change moves another level's acceptance rows (the code says so itself: `InfectedSystem.ts:2281-2285` "Level-scoped: the same global change moved L4 routing (ac99b201)").

---

## 1. Level-specific branches inside shared systems

Per file (code only): `scenario` occurrences | `state.lN` | level-named fields (`.l4FlankTarget`…) | level imports.

| File | scenario | state.lN | lN fields | level imports | Total |
|---|---|---|---|---|---|
| `ai/InfectedSystem.ts` | 75 | 11 | 31 | 9 | 126 |
| `world/SimWorld.ts` (mostly loader wiring) | 13 | 0 | 15 | 17 | 45 |
| `outbreak/Outbreak.ts` | 12 | 9 | 1 | 2 | 24 |
| `npc/Companion.ts` | 15 | 2 | 1 | 4 | 22 |
| `locomotion/AgentMotion.ts` | 15 | 2 | 0 | 3 | 20 |
| `outbreak/Allies.ts` | 7 | 4 | 1 | 5 | 17 |
| `combat/Damage.ts` | 10 | 0 | 1 | 2 | 13 |
| `npc/Npcs.ts` | 12 | 0 | 0 | 0 | 12 |
| `ai/Perception.ts` | 8 | 1 | 0 | 2 | 11 |
| `ai/CharacterSeparation.ts` | 6 | 4 | 1 | 0 | 11 |
| `ai/SpawnDirector.ts` | 6 | 0 | 0 | 3 | 9 |
| `world/DistrictWorld.ts`, `interact/Hazards.ts`, `interact/PickupPlacement.ts`, `ai/MegaPursuit.ts`, `npc/defence.ts` | | | | | 6-8 each |

### What the branches do (grouped by the knob they really are)

**A. Tuning numbers keyed on level — should be per-level config (a `LevelRules` record read once at load).**
- Nav clearance / extra grids: `InfectedSystem.ts:132` (`['L1','L2','L4']` → .35), `:134` (L4 wide grid), `:182`, `:179` (L3 collision).
- A* budget: `:441` (L9 500, else 2000). Corgi budget: `Companion.ts:344` (L8 16000 vs 1600).
- Alpha HP x1.5 in L7: `InfectedSystem.ts:317`. Alpha types enabled per level: `:332` (list of 7 levels).
- Hearing/sight: `InfectedSystem.ts:403` (`['L1','L3','L5']` do not hear), `:407` (L7 cap 35 m), `:413` (L5 12 m), `:653` (L4/L5 authored sight); `Perception.ts:125-126` (L5 hearing 6 m vs 2 m), `:142` (L8 30 m, no LOS), `:178`, `:232` (L6 player bias -6).
- Pounce range: `InfectedSystem.ts:842` (L10 8 m vs 4 m).
- Director caps: `SpawnDirector.ts:49` (low-tier cap from `l4`/`l3` data, else half), `:102,108` (L4 margin 6 m), `:112`.
- Follower response: `AgentMotion.ts:27-42` (`trackingFor`: one branch each for L7, L5, L6, L8), `:121-122` (follow speed clamp L5/L7 only), `:241` (yield ticks L5 30 vs 60); `groupNature.ts:72,77` (L5 x0.3 delay); `Npcs.ts:193` (sway .18 vs .28); `Companion.ts:341` (pace 4.8 L8 / 2.2 L6 exit / 4.5).
- Damage: `Damage.ts:153` (L7 rocket rule), `:158` (L1 melee rule), `:246,252` (L10 mega stagger floor).

**B. Behaviour switches keyed on level — should be capability flags on the level or on the entity (set by the mission when it spawns/orders the actor).**
- Target retention / focus: `InfectedSystem.ts:539-540` (`['L3','L4','L6','L7','L8']`), `:1225` (five levels), `:1277`, `:1404-1405`.
- Route follower mode: `Npcs.ts:107-110` (L3 def, L5, L9, `['L7','L8']`), `:86` (R12 group behaviour "disabled for L7"), `:137`.
- Separation: `CharacterSeparation.ts:17,80,84` (emerging bodies solid only in L4), `:18,51,63,79` (L5 metro queue), `:177,180` (L9 evacuation).
- Civilians: `Outbreak.ts:107,194,277,471,518` (L4 refuge doors), `:239` (L5 arming), `:365` (L2), `:661,677` (slot yielding L4/L1 only).
- L1-only routing rules in the generic steer: `InfectedSystem.ts:2136-2148`.
- L7-only pocket escape in generic `seek`: `:2280-2287`.

**C. A specific level's set piece living inside the shared system — should move to the level controller behind a hook.**
- L10 cure hangar boundary: `InfectedSystem.ts:475-494` (`hangarBoundary`, called for every infected every tick, `:459`), `Damage.ts:163-164`, `Companion.ts:290`.
- L10 overpass mega staging: `InfectedSystem.ts:1842,1857`, `Damage.ts:245`.
- L10 corn sight: `InfectedSystem.ts:947-948`, `Perception.ts:153,157,166`, `Companion.ts:441`, `SimWorld.ts:7`.
- L4 breach/army approach: `InfectedSystem.ts:247,393,503-513,612-619,1226,2162-2176` (ring detour around the courier during L4 war), `:2242,2254,2313`; fields `l4FlankTarget`, `l4ArmyApproach` on the shared `InfectedState` (`ai/types.ts:43,83`).
- L8 gate approach: `InfectedSystem.ts:520,609,629-639` (`'l8-north-gate'` strings), field `l8ShotRefreshAt` (`ai/types.ts:33`); arena boss control `:455-456`.
- L1 forecourt/house: `InfectedSystem.ts:1342-1360`, `Outbreak.ts:643`.
- L3 officers/squad: `InfectedSystem.ts:285-303` (sprinter-every-N counter `l3HumanSpawns`), `:598,1503,1530,1540`; `Allies.ts:347` and `:427` contain **hard-coded L3 world coordinates** (`x >= 167.5 && x <= 179.5`, deck spots 168.4..179.3); `TrapRescue.ts:105`.
- L5 metro / L6 subway / L8 breach: `Outbreak.ts:243-254`, `Allies.ts:113,302`, `defence.ts:48-50`, `SolidRegistry.ts:285`.
- L2 firefighter turn slots in the generic rise-slot rule: `Outbreak.ts:635-644`.
- L9 pose ownership: `AgentMotion.ts:86`, `Vehicles.ts:105`, `PropSystem.ts:373`.
- `SpawnDirector.recoveryRoom()` (`:66-76`) reads `l4.war.caps.characters` for every level.
- Loader: `SimWorld.ts:310` is a 9-way `composition.id` ternary for layout preparation; `:313,318,323,355,365` and `npc/install.ts:22-26,58,72`, `DistrictWorld.ts:70,77,145` add more. `SimWorld.ts:357` spawns a motorbike at a literal `{x: 2800, z: 45}`.

**Recommended target shape.** One `LevelRules` object per level (data, typed, defaults for everything) covering group A and B: `nav.clearance`, `nav.wideBodies`, `ai.pathBudget`, `ai.hearsPlayer`, `ai.hearingM`, `ai.retainsCourierFocus`, `ai.pounceRangeM`, `director.lowCap`, `followers.tracking`, `followers.maxSpeedRule`, `followers.routeFollower`, `companion.pace`, `civilians.refugeDoors`, etc. Group C becomes hooks the level controller registers (`preBrain(e)`, `sightBlocked(a, b)`, `damageModifier(hit)`, `turnSlotPolicy(victim)`). The shared files then contain zero `scenario` strings, and a lint rule (`no-restricted-syntax` on `scenario ===` and `data/lN` imports in these folders) keeps it that way. The naming also needs a pass: `L1Brain`, `configureL1v2`, `steerL1`, `l1Ticks`, `l1v2.*` are the campaign-wide human-infected brain (`InfectedSystem.ts:208` enables it for L1-L10), not L1 code.

---

## 2. Parallel / duplicated mechanisms

### 2.1 "Move toward a target with nav fallback" — at least six implementations
| Implementation | Where | Used by |
|---|---|---|
| `steerL1` | `InfectedSystem.ts:2112-2184` | human infected (the default brain) |
| `seek` | `InfectedSystem.ts:2240-2317` | archetype brain (alphas, heavies, animals), scripted |
| `NavGrid.steer` | `NavGrid.ts:543-620` | `hangarBoundary`, MegaPursuit (8 calls), L4/L7 missions, `Npcs.move` |
| `Npcs.move` | `Npcs.ts:61-179` (119 lines) | allies (11 calls), corgi (7), L6/L7/L8/L9 missions, civilians |
| `MegaPursuit.drive/coarseNavigate` | `MegaPursuit.ts:216-290, 369-516` | mega alpha (own coarse 80x80 grid) |
| Survivor slot tracking | `Survivors.ts:36-186` then `Npcs.move` | L5-style followers |

`steerL1` and `seek` are two copies of the same idea (visibility check → cached A* path → waypoint skipping → `moveAgent`) with different stuck handling, different budgets, different retry rules and different per-level exceptions. A fix in one (failed-route back-off, pocket escape, start-cell choice) has repeatedly been re-done in the other: compare `:2134-2144` with `:2289-2296`, and `noRoute`/`watchStuck` (`:2185-2213`) with the L7-only escape at `:2280-2287` and `wideStuck` at `:2256-2260`.

### 2.2 Follower / escort movement — seven systems
1. `Survivors.updateSurvivor` (`Survivors.ts`, L5-tuned slots, reads `l5.follow` for all levels).
2. `Allies.regroup` (`Allies.ts:350-441`, squad band, L3 special cases and coordinates).
3. `npc/defence.ts` (armed follower defence, dispatches to L6 or L7 follower).
4. `npc/Escorts.ts` (hero escort, own downed/revive lifecycle).
5. `Companion.update` (`Companion.ts:216-375`, 160 lines; plus `rejoin`, `respawnNear`, `l8ArenaWait`, trail).
6. Level followers: `LevelSixSubway.follower` (`:429`), `LevelSevenEncounters.follower` (`:415`, own `formationGoal` `:565`), `LevelEightZoo.follower` (`:943`, own follower nav cache `:1134`), `LevelSevenDeparture`, `LevelNineDriving` boarding.
7. Post-hoc clamps in `AgentMotion.ts:114-144` (follow speed cap for L5/L7 after separation) and `trackingFor` (`:25-43`).

`updateSurvivor` starts by asking three level controllers whether they want the follower (`Survivors.ts:44-45`), so there is no single owner. Slot geometry exists in at least four places (`Survivors.ts` rows 2.7/3.4 m, `missionHelpers.formationSlot`, `Allies.regroup` 3.8 m + side 1.8, `LevelSevenEncounters.formationGoal`). This is where G-13 / L5-08 / L3-06 style rows keep failing: each level's pace rule was tuned separately.

### 2.3 Separation / depenetration / contact — six layers that all move bodies
- `InfectedSystem.depenetrate` (`:887`, every 3rd tick per id), `settleBodies` (`:865`), `resolvePhysical` (`:1887`, 79 lines), `resolve` (`:1006`).
- `installCharacterSeparation` (`CharacterSeparation.ts:28-222`, one 196-line closure, 3 passes).
- `SolidRegistry.commit` (`SolidRegistry.ts:548-785`, 238 lines) with `pairExempt` (`:46`), `contactExempt`, `letPass`, `courierFollower` soft contact, `pendingAdmission`.
- `NavGrid.move` (static sweep) and `KinematicController` (player).
- `SimWorld.knockback` (`:460`).
- Vehicle hull separation (`Vehicles.ts:591-660`, `drivenHull.separateHull`).
Each runs at a different phase (`SimPhase.missions + .5`, `cleanup`, `cleanup + .5/.6/.75/1`), and later layers undo earlier ones (comments at `CharacterSeparation.ts:176-179`, `AgentMotion.ts:116-118`, `:198-204`).

### 2.4 Stuck recovery / unjam / relocate — at least 14 routines
`InfectedSystem.watchStuck` (`:2185`), `noRoute` (`:2204`), `giveUp` (`:2214`), `wideStuck` fallback (`:2256`), L7 pocket escape (`:2280`), `NavGrid.escapeCell` (`:764`), `Npcs.move` escape cache + L8 swept step + `routeless` trail walk (`Npcs.ts:114-166`), `Npcs.planYield`/`letPass` (`:36-60`), `Companion.rejoin` (`:376`), `Companion.respawnNear` (`:101`), `Companion.clearRestingSpot` (`:182`), `TrapRescue.relocate` (`TrapRescue.ts:95`, player teleport, L3 squad special), `SolidRegistry.relocate` (`:516`, 18 callers), `missionHelpers.relocatePlayer`/`snapToClear`/`findClearPoint`, plus per-level `LevelEightZoo.unjamBoarding`/`unjamEscort` (`:867,1086`), `LevelSevenDeparture.recover` (`:262`), `L8BossArenas.recover` (`:819`), `LevelFiveAftermath.teleport` (`:112`), `VehicleBody.clearStuck/recoverFlip`. The 16-ray ring search (`Math.PI / 8`) is re-typed 22 times in 15 files.

### 2.5 Population cap accounting — one number computed many ways
Living count (`SpawnDirector.count`, `:52`), `cap` (`:49`), `levelCap`, `reserved`, `pendingTurns`, `ambientTarget`, `strict`, `downedExcluded`, `recoveryRoom()`, `clampReserved()`, the request queue, `ownsTurnSlot` (`Outbreak.ts:32`), `riseSlot` (`Outbreak.ts:633-657`), `yieldDownedSlot`, `retireForTurn`, `makeRoom`, the L10 cure-region alpha caps (`InfectedSystem.ts:291-294`, `SpawnDirector.ts:200,222`), crow weighting (x0.25). Writers: 19 files touch these fields; `LevelFourWar` 21 times, `LevelSevenEncounters` 17, `LevelEightZoo` 10, `LevelTwoRescue` 9, `LevelSixSubway` 9. Five missions re-count turning bodies by hand with the same loop (`LevelFourWar.ts:112`, `LevelSixSubway.ts:499`, `LevelEightZoo.ts:538`, `LevelTwoRescue.ts:465`, `LevelSevenEncounters.ts:313`). `reserved` is a bare integer incremented and decremented in six places in `MegaPursuit.ts` alone (`:121,156,179,709,710,722`) with `Math.max(0, …)` guards against going negative — a sign the bookkeeping is not trusted. A single `PopulationBudget` with named reservations (`reserve(owner, n)`, `release(owner)`, `room(kind)`) would remove a whole class of "wave did not spawn / body never rose" bugs.

### 2.6 Nav grids — eight variants
`ai.nav`, `admissionNav`, `wideNav` (L4), per-district grids in `DistrictNavigation`, `playerRoutes` (`NavGrid.ts:114`), L6 `navigationFor`, L8 follower grid, MegaPursuit local + coarse grids, plus a second unrelated class also called `NavGrid` in `world/NavGrid.ts` (district layout grid used by `TrapRescue`, `Interactables`). Every blocker change must be applied to each by hand (`InfectedSystem.ts:193-204` repeats the same 4-grid loop three times; `setInfectedWalls` `:116-123` a fourth).

### 2.7 Restore / timer rebase
Timers are absolute ticks, so every checkpoint restore must add `delta` to each field by hand: 236 `+= delta` sites in `src/sim` (`InfectedSystem.restoreSpecialTimers` `:1705-1732` lists ~30 fields; `Vehicles` 20; `Npcs` 16). A forgotten field is a silent post-respawn bug. Pooled infected are reset the same way: `spawn()` has ~45 `delete entity.infected!.x` statements (`:305-315`); a new optional field that is not added there leaks into the next spawn. `InfectedState` has 96 optional fields, `EntitySnapshot` 53; 239 `delete` statements in the area.

### 2.8 Small duplication
`const dist = …Math.hypot…` defined 13 times, `ticks(s)` 9 times (`l1Ticks` included); 763 `Math.hypot(` calls; the "live visible infected" predicate (`health > 0 && !hidden && !infected.hidden && !infectionRise`) is typed out 12+ times with small differences (some add `!emerging`, some `finishable`); `entities.get(1)` 313 times.

---

## 3. Overengineering, dead weight, size

### Largest files (bytes are the honest measure)
| File | Lines | KB |
|---|---|---|
| `ai/InfectedSystem.ts` | 2,317 | 195 |
| `vehicles/Vehicles.ts` | 931 | 74 |
| `outbreak/Outbreak.ts` | 842 | 61 |
| `ai/NavGrid.ts` | 878 | 59 |
| `world/SolidRegistry.ts` | 833 | 58 |
| `ai/MegaPursuit.ts` | 732 | 50 |
| `outbreak/Allies.ts` | 592 | 49 |
| `world/SimWorld.ts` | 513 | 41 |

`InfectedSystem.ts` is one class holding: pool, spawn, two brains, perception glue, bites, specials, pins, throws, physical resolution, routing, L1 forecourt, L10 hangar, restore. 106 of its lines exceed 200 characters (max 906).

### Largest functions
| Function | Location | Lines | ~80-col lines |
|---|---|---|---|
| `updateAlly` | `Allies.ts:49` | 296 | 336 |
| `Damage.apply` | `Damage.ts:138` | 212 | 254 |
| `SolidRegistry.commit` | `SolidRegistry.ts:548` | 238 | 205 |
| `installCharacterSeparation` | `CharacterSeparation.ts:28` | 196 | 196 |
| `Companion.update` | `Companion.ts:216` | 160 | 175 |
| `Vehicles.apcInfected` | `Vehicles.ts:465` | 126 | 137 |
| `installAgentMotion` | `AgentMotion.ts:96` | 138 | 135 |
| `Npcs.move` | `Npcs.ts:61` | 119 | 117 |
| `SimWorld.loadScenario` | `SimWorld.ts:204` | 105 | 108 |
| `InfectedSystem.spawn` | `:284` | 76 | 106 |
| `InfectedSystem.startSpecial` | `:1734` | 81 | 104 |
| `InfectedSystem.seek` | `:2240` | 79 | 90 |
| `InfectedSystem.resolvePhysical` | `:1887` | 79 | 89 |
| `Allies.regroup` | `Allies.ts:350` | 92 | 86 |

### Comment-novels of tuning history
About 16% of `InfectedSystem.ts` (30 KB), 27% of `Allies.ts`, 23% of `Outbreak.ts` is comment, much of it incident history with entity ids and coordinates ("hazmat 246 stood in 'chase' at 2986.7,73.7 for 19 minutes", `InfectedSystem.ts:2243-2246`; `Npcs.ts:156-160`; `Survivors.ts:86-93`; lane ids r31/r36/r42, fix67-a, G-13, L5-08). They document why a special case exists, which is useful, but they are also the evidence that each one is a patch for one observed sample. The history belongs in the commit/lessons file; the code should keep one line of intent.

### Defensive special cases for single observed bugs (candidates to delete once the general mechanism exists)
- `wideStuck`/`wideFallbackUntil` (`InfectedSystem.ts:2253-2260`), L7 `escapeCell` in `seek` (`:2280`), L1 `path.unshift(start)` (`:2141`), L1 waypoint visibility break (`:2148`).
- `Npcs.move`: L8 four-direction swept step (`:121-129`), `routeless` 120-tick trail walk (`:156-164`), `unreachable` cache, `arenaWait` direct leg, `vehicleYield` direct leg — five separate fallbacks in one function.
- `AgentMotion.ts:185-232`: L5-only corgi contact-rejection bookkeeping (`rejectedCompanions`, `contactFrom`, `contactRejected`, `letPass`, `heldBySpacing`), L7-only momentum clear (`:202`).
- `EntityStore.actorSequenceEpochs` (`EntityStore.ts:6-9`): per-level id offsets (L8: 352, L9: 665) kept only so entity ids, and therefore AI phases, match an old replay baseline. This is a fossil that proves ids are a hidden gameplay input (see 4).

### Dead or near-dead code
- `SpawnDirector.migration()` + `advanceMigration` + spline tables (`SpawnDirector.ts:233-281`, ~50 lines): no caller in `src` outside debug; one test.
- `InfectedSystem.tryGrabCivilian` (`:146-155`) returns null whenever the campaign brain is on, which is every level (`:208`); `turnCivilian` (`:157`) and `l1Speed` (`:1196`) have no callers.
- `Npcs.configureSlice`, `sliceIncident`, `dinerIncident` (`Npcs.ts:230-261`): no callers.
- `SimWorld.prepareTier` (`:85`, 37 lines) no caller in src; `enableInfected` (`:382`) only tests; `Perception.unregister` no caller.
- `SpawnDirector.wave()` / `spawnPoints` ring / `ambientTarget`: one production caller (itself, `:219`).
- `SimWorld.loadScenario` (`:204-308`) carries the pre-campaign fixture arena path with name checks (`'drive-course'`, `'barricade-stress'`, `'perf-horde-100/200'`) and **imports test fixtures into production code** (`SimWorld.ts:31,36,37` import from `tests/fixtures/scenarios/*`). `loadComposition` then calls `loadScenario('survivor')` and overrides half of it (`:312-330`).
- 33 exports are not referenced by any other `src` file (most are just needlessly exported; list in the scan: e.g. `massResponse`, `combatLevel`, `truckBoxOverlap`, `supportSeam`, `l1AccidentEvents`, `roundhouseDefinition`).
- Legacy archetype brain features that may no longer ship (worth a product check before deleting): crow flocks (`birdPositions` 60-float array allocated on each of 350 pooled brains, `:190`), `infected.cat`, perches, packs.

---

## 4. Determinism and performance hazards — why every change reshuffles the sim

1. **Shared per-tick A\* budget, consumed in `active` order.** `InfectedSystem.ts:441` sets `budget = 2000` (500 in L9), `routes < 4` (`:2134`), separate `wideBudget = 12000`. Whoever comes first in `active` gets a route; the rest wait 15-45 ticks (`:2143`, `:2206`, `:2295`). `active` order is spawn order with `splice` on release (`:362`). So adding, removing or re-timing one infected anywhere changes who gets routes for everyone after it. The code documents starvation incidents at `:2243-2246`.
2. **One shared A\* workspace per grid with resumable searches.** `NavGrid.path` (`NavGrid.ts:801-878`) keeps a single search frontier, parks interrupted searches per result array, and caches a "failed pocket" (`rememberPocket`, `:795`). Results depend on which other agent searched in between; `escapeCell` reads the leftover visited set (`:848-850` comment). This is hidden global state in the pathfinder.
3. **Two global RNG streams shared by all infected.** `'infected'` and `'infected-l1'` (`InfectedSystem.ts:179,1179`): 25 draw sites (`wander`, `search`, `look`, `herdTurn`, `panicGoal`, speed tiers). One extra draw by one zombie shifts every later zombie's decisions for the rest of the level. Contrast with the correct pattern already used in places: `new Rng(seed, \`infected-recover:${e.id}:${b.downs++}\`)` (keyed per entity and event).
4. **Entity ids are gameplay inputs.** 46 id-modulo uses in this area (`(tick + e.id) % 3/6/15`, `e.id % 5`, `e.id * 11 % 30`, side choice `e.id % 2`). Ids are a global counter (`EntityStore.adopt`, `:39`) shared with props, pedestrians and pickups, so adding one authored prop or pedestrian before an infected spawns re-phases its perception and routing ticks. `actorSequenceEpochs` exists to freeze this by hand.
5. **Order-dependent iteration.** 119 `entities.iterate()`/`values()` loops in the area (Map insertion order); separation consumes "the same unsorted bucket order directly" (`CharacterSeparation.ts:188`) and pushes pairs sequentially over 3 passes, so the outcome depends on spatial-hash bucket history.
6. **Thresholds on global crowd size.** `this.active.length > 20` switches infected from A\* to the shared flow field (`InfectedSystem.ts:451,2130,2267`) and changes separation pass counts (`CharacterSeparation.ts:180-181`). The 21st body anywhere on the map changes how the first 20 path.
7. **Quality tier changes the simulation.** `director.tier` low/high changes caps (`SpawnDirector.ts:49`), and behaviour branches read it (`InfectedSystem.ts:393,1503,1526`). HIGH and LOW are two different games, which doubles acceptance work and explains rows that pass on one tier only.
8. **55 `sim.tick` subscribers in 21 fractional phases** (`SimPhase.cleanup + .25/.5/.6/.75/1`, `missions ± .1/.5`, `ai - .05/-.1`, `input - .25/-.5/-1`), insertion-ordered within a phase (`EventBus.ts:18-30`). Ordering is implicit in load order and magic decimals; there is no single place that lists the tick pipeline.
9. **Per-tick O(n·m) scans.** `followerInCombat` (`Survivors.ts:11-18`) runs `active.some` + two LOS checks per follower per tick and is called up to three times per follower (`Survivors.ts:79`, `AgentMotion.ts:131`, `defence.ts:49`); `Companion.ts:294,332`, `Npcs.reacting` (`:187`) and `SpawnDirector.count` (a getter that loops `active`, called repeatedly inside loops, `:52`) do the same; `riseSlot` iterates all entities per victim.
10. **Float-sensitive chaos by design.** Movement is intent → response filter → nav sweep → separation (3 passes) → solid commit with rollback → follow-speed clamp → facing. A 1 cm difference changes a visibility test, which changes a route request, which changes the budget for everyone (point 1).

**Why acceptance rows are chaotic run-to-run:** points 1-6 make the sim a chaotic system with respect to *edits* and *inputs* (it is deterministic per seed and input, but a bot that turns one tick later, or a prop added in another district, produces a different crowd). Rows measured as single samples near a threshold ("follower 0.947", "66.7 %") then flip. The fix is to decouple agents (per-entity RNG, per-entity or fair-queued path budget, stable agent-local stagger keys) so a local change has local effect, and to judge rows over several seeds with a margin instead of one seed with a hard threshold.

---

## 5. Top 10 cleanup moves, ranked

| # | Move | Payoff | Size | Risk |
|---|---|---|---|---|
| 1 | **`LevelRules` config + level hooks; ban `scenario ===` in shared folders.** Start with group A (pure numbers), then B (flags), then move group C set pieces into controllers. | Removes the main source of level inconsistency; a rule can be seen and compared across levels in one table; new level features stop touching `InfectedSystem`. | ~230 literals, ~120 reach-ins; net maybe -300 lines in shared code. | Low if done as a pure refactor (values unchanged → state hash unchanged). Do group A first and verify hash equality per level. Saves untouched. |
| 2 | **Decouple agents: per-entity RNG streams, stable stagger key (spawn ordinal per system, not global id), fair path queue (round-robin by waiting time) instead of first-in-`active` budget.** | Local edits stop reshuffling the whole level; acceptance results become stable; `actorSequenceEpochs` can go. Biggest dev-speed lever. | ~25 RNG sites, 46 id-modulo sites, 3 budget sites. | High: changes every state hash, replay and golden once. Needs a planned re-baseline of all acceptance rows; do it in one batch, not incrementally. Old input replays become invalid. |
| 3 | **One steering routine.** Merge `steerL1` and `seek` (and route `Npcs.move` through the same core): one path cache, one retry/back-off, one stuck detector, one pocket escape; body radius picks the grid. | Removes the "fixed in one brain, broken in the other" bug class (stuck in chase, starved routes, pocket standing). | ~450 dense lines → ~200. | Medium-high: moves infected routing in all levels; hashes change. Do after #2 so it is re-baselined once. |
| 4 | **One follower controller** (slot provider + pace rule + catch-up), with level controllers supplying only the slot/target and a mode (column, loose, boarding). Replace `Survivors`, `Allies.regroup`, `defence` dispatch, L6/L7/L8 `follower`, the `AgentMotion` clamps and `trackingFor`. | G-13 / L5-08 / L3-06 class fixed once for all levels; corgi and humans share one yield rule. | ~900 lines across 8 files → ~350. | Medium: follower rows on L3, L5, L6, L7, L8 must be re-measured; saves unaffected if `survivor`/`ally.follow` fields are kept. |
| 5 | **`PopulationBudget`** with named reservations replacing `reserved`/`pendingTurns`/`strict`/`downedExcluded`/`ownsTurnSlot` loops/`recoveryRoom`/cure-region caps. | Removes "wave did not spawn", "body never rises", negative-reserve bugs; missions stop hand-counting. | 19 writer files; ~150 lines removed. | Low-medium: can be made hash-neutral (same arithmetic behind an API) first, then simplified. Checkpoint format gains named reservations (migration needed). |
| 6 | **Split `InfectedSystem.ts`** into pool/spawn, human brain, archetype brain, bites, specials, physical resolution, routing; reformat to one statement per line (Prettier) with a `max-lines-per-function` lint. | Reviewable diffs, fewer merge conflicts between lanes (today every AI lane edits the same 195 KB file), agents read less context per task. | Mechanical; +lines, -density. | Low (no behaviour change, hash-neutral). Causes one large conflict with open lanes → do in a quiet window. |
| 7 | **Relative timers + generic reset.** Store timers as "ticks remaining" or register them (`timer(b, 'roarUntil')`) so restore rebases generically; build pooled infected state from a factory instead of 45 `delete`s. | Removes post-checkpoint and pooled-leak bug classes; adding a field stops needing three edits. | 236 `+= delta` sites → one loop; ~45 deletes → 1 assignment. | Medium: touches save/checkpoint format (version bump + migration) but not live sim behaviour. |
| 8 | **One nav-grid set with a single blocker fan-out** (`NavSet.setBlocker` updates base, admission, wide, district, follower grids); rename `world/NavGrid` (district grid) to avoid the clash; make the A\* search state per request, not per grid. | No more "blocker applied to 3 of 4 grids" bugs; pathfinder loses hidden cross-agent state (supports #2). | ~80 lines removed; 4 repeated loops. | Low for the fan-out (hash-neutral); medium for per-request search state (changes search interleaving → hashes). |
| 9 | **Single stuck/unjam service + one `findClear` helper.** Replace the 14 routines and 22 ring searches with `Unstick.tryEscape(e, reason)` and `findClearPoint`. Delete per-incident fallbacks in `Npcs.move` and `seek` once #3 lands. | One place to fix stuck actors; consistent behaviour for corgi, followers, infected. | ~300 lines removed. | Medium: each deleted fallback guards one acceptance row; remove one at a time with that row's check. |
| 10 | **Delete dead and test-only paths**: `migration`, `tryGrabCivilian`/`turnCivilian`/`l1Speed`, `configureSlice`/`sliceIncident`/`dinerIncident`, `prepareTier`, fixture imports in `SimWorld` (move fixture arenas to a test-side loader), un-export 33 symbols, shared `dist`/`ticks`/`liveInfected` helpers; move incident history from comments to `docs/process/lessons-learned.md`. | Less to read (est. 400-600 lines and ~40 KB of comments), production bundle no longer contains test fixtures. | Small. | Very low; hash-neutral. Tests that use `migration`/`enableInfected` need updating. Good first step to build confidence. |

**Suggested order:** 10 → 6 → 1(A) → 5 → 8(fan-out) as hash-neutral steps with a state-hash equality check per level after each; then one planned re-baseline batch for 2 + 3 + 8(search state); then 4, 7, 9, 1(B/C) behind per-level acceptance re-measurement.

**Also decide (product, not code):** whether LOW quality may keep changing gameplay (item 4.7). Making the sim identical across tiers (render fewer, simulate the same) would halve the acceptance matrix.

## Not verified
- Nothing was executed; "no callers" is from grep across `src` (debug excluded where stated) and `tests`. Dynamic access by string would be missed.
- Line/size estimates for the cleanup moves are judgement, not measured.
- `src/sim/missions/**` was read only where shared systems reach into it; its internal duplication is another auditor's area.
