# Audit: level / mission code (read-only, 2026-11-30)

Scope: `src/sim/missions/**` (14,745 lines, 42 files), `src/levels/**` (5,220), `src/data/l*.ts` (1,862), and level-specific branches in shared systems. Nothing was edited, run or committed.

How to read the evidence: line numbers are from `main` at `ac914c85`. Lines in these files are very dense (average about 75 characters, many over 300), so "lines" understate size; byte counts are given where it matters. Function lengths come from a crude brace-matching script and are approximate. Items marked **(unverified)** were inferred from reading code, not confirmed by running anything.

---

## 0. The short version

1. **There is no "level" abstraction.** `Mission.ts` hard-codes nine controller fields (`l1 … l6, l8, l9, l10`) and calls a different subset of hooks on each. L7 is not in `Mission` at all (two services on `SimWorld`), and L10 is split between both. Every new level-wide behaviour therefore has to be added per level, and each level got a slightly different version.
2. **The generic mission-graph engine is mostly unused.** Of 17 trigger kinds, 9 are used by no campaign level; no level defines `actors`, `groups` or a `deadline`; 8 of 10 levels have `cinematics: {}`. The real logic lives in per-level state machines that drive the graph through boolean `state` triggers.
3. **Shared systems are full of level switches**: 493 level-id comparisons in `src` (69 in `GameView.ts`, 57 in `InfectedSystem.ts`) plus 286 reads of per-level mission state from outside `src/sim/missions`. The infected AI in particular behaves differently per level, which contradicts the PO rule "zombies same everywhere" (11-09).
4. **Four follower implementations, five boarding implementations, three checkpoint-persistence patterns, three death-relief mechanisms, three cinematic mechanisms.** This is the direct cause of the PO's "seen it totally differently in another level".
5. **Checkpoint restore is a manual-list bug class.** State stores absolute ticks, so each level's `restore()` hand-enumerates every timestamp to shift (about 110 `+= delta` sites), and world-level flags such as `storyLock` must be re-derived by hand in each level (22 writes in 8 files).
6. **Tuning numbers live in up to five places**: data file, inline literals in the controller, the acceptance doc, the acceptance evaluator, and probe scripts. The 11-29 "cut L3 zombies 50 %" change touched 9 separate knobs in the data file plus 4 other files.

---

## 1. Inconsistencies between levels that should be shared behaviour

### 1.1 Level controller wiring: three patterns, no common interface

`src/sim/missions/Mission.ts`

| Hook | Called on | Evidence |
|---|---|---|
| construct | `l10` by `def.id === 'L10'`; `l1…l6, l8, l9` by `def.lN` flag; L7 nowhere | `Mission.ts:63-71` |
| `prepare()` | l1–l6, l8, l9; L7 via `world.l7Encounters`; **not l10** | `:105-106` |
| `begin()` | **only l8, l9** | `:115` |
| `update()` | l10, l1–l6, l8, l9 (L7 and `l10Encounters` tick from `SimWorld.ts:363-371`, outside the mission's `phase === 'playing'` gate) | `:165` |
| `completed(id)` | l1–l6 only; l5 gets an extra `cheat` flag | `:209` |
| `advance()` (cheat/test) | l1–l6, l8; not l9/l10; L1 has an extra special case in `loadCheckpoint` | `:219`, `:465` |
| `result()` | l1, l5, l6, l8, and L7 via `world.l7Departure` | `:250-251` |
| auto-continue after result | hard-coded `def.l2 || l3 || l4 || l5 || l8 || epilogue` | `:255` |
| `restore(delta)` | l1 (early), l2–l6 (late), `l9.rebuild()`, `l10.cure.apply()`; l7/l8/l9/l10 through "seams" | `:593`, `:608`, `:615` |
| `dispose()` | **only l2, l3, l8** | `:625` |

Three wiring patterns exist:
- **A (L1–L6):** controller is a `Mission` field; state lives in `MissionState.lN` (typed in `types.ts:99-270`) and is cloned with the checkpoint.
- **B (L8, L9):** controller is a `Mission` field but owns its state and persists it through `snapshot()/restore(saved: unknown)`.
- **C (L7, half of L10):** services on `SimWorld` (`l7Encounters`, `l7Departure`, `l10Encounters`; `SimWorld.ts:114-116, 362-371`) with their own `sim.tick` subscriptions.

Because L7 and `l10Encounters` tick independently of `Mission.update()`, they do not automatically stop when the mission is in `retry`, `result` or `cinematic` **(unverified whether each guards this itself)**.

### 1.2 Followers / escorts: four implementations chained by if-cascades

| Level | Implementation | Speed | Formation | Evidence |
|---|---|---|---|---|
| L5 (base) | `updateSurvivor` | run 3.8 m/s, walk 2.6 | slot 2–5 m behind | `src/sim/outbreak/Survivors.ts:38-173` (136 lines); `src/data/l5.ts:21` |
| L6 | `LevelSixSubway.follower` | 2.2 m/s | column, own regroup rules | `LevelSixSubway.ts:429-490`; `src/data/l6.ts:5` |
| L7 | `LevelSevenEncounters.follower` plus 6 helpers | 6.5 m/s | `formationSlot`, escape pockets | `LevelSevenEncounters.ts:418-660` (about 240 lines) |
| L8 | `LevelEightZoo.follower` plus trail/unjam helpers | `min(cap, 4.8 + …)`, cap up to 6.4 | recorded trail slots | `LevelEightZoo.ts:943-1081` (139 lines) |
| L3/L4/L9 allies | `updateAlly` | per-ally `runSpeed` (2.2 / 1.4 / 3.8 / 6 set by callers) | post / follow | `src/sim/outbreak/Allies.ts:49-343` (295 lines) |
| generic `e.escort` | Mission `escort` trigger + `gatherAllies` | n/a | n/a | `Mission.ts:145, 212`; `Respawn.ts:23-34` — no campaign level uses the `escort` trigger |

Dispatch is a hand-ordered cascade spread over four files, each asking the levels in turn:
- `Survivors.ts:43-44`: `l8.follower(e)` → `l7Encounters.follower(e)` → `l6.follower(e)` → L5 default.
- `src/sim/npc/defence.ts:48-69`: L5, L6 and L7 special cases before the generic self-defence.
- `src/sim/outbreak/Outbreak.ts:229-254`: eight level-conditioned `continue`s in the civilian tick (L7 knockdown, L3 waiting ids, L9 claims, L5 arming, L6 phases, L5 metro, L8 breach, L5 station ids).
- `Allies.ts:60`: L6 subway run hooks into the ally update.

The L7 follower speed 6.5 is defined three times: `src/data/l7.ts:35` (read by `AgentMotion.ts:123`), `LevelSevenEncounters.ts:48` and `LevelSevenDeparture.ts:72` (both `return 6.5`).

Follower pace is the subject of open acceptance failures (G-13 L8 follower 0.947, L3-06), and each level has to be fixed separately because none shares the pace code.

### 1.3 Vehicle boarding / passengers: five implementations (PO example, 11-30)

A shared mechanism exists: `Vehicles.boardPassenger / disembarkPassenger / groupBoarded / updatePassengers` (`src/sim/vehicles/Vehicles.ts:729-829`, about 100 lines; documented in `src/sim/vehicles/README.md`). Only L8 and parts of L9 use it. 60 direct writes of `passengerOf` / `hidden` exist outside it.

| Level | Vehicle | Who boards | Mechanism | Cadence | Stuck handling | Player | Evidence |
|---|---|---|---|---|---|---|---|
| L2 | fire engine | 4 crew, corgi, player | Own code: sets `hidden` + `passengerOf` by hand, own `npc-sit-down` lerp | crew strictly one after another, 0.4 s each; corgi 0.25 s, only after crew and 2.4 s delay | none | boards first through an `interact` objective; `storyLock` | `LevelTwoRescue.ts:255-340, 640-660` |
| L4 | 5-vehicle convoy | player (pre-seated), evacuees spawned outside | No boarding at all: `board()` hides the player at level start; `arrive()` teleports her and the corgi out | instant | n/a | passenger, `storyLock` | `LevelFourWar.ts:270-278, 451-468` |
| L7 | evac bus | follower roster, then player + corgi | Own state machine `LevelSevenDeparture` (387 lines): 3-column queue, own `entering` map, own lerp to the door | **one admitted every 15 ticks (0.25 s), entries overlap, 36 ticks each → about 4 per second**; approach at 6.5 m/s; admission within 1.6 m of the queue spot | after 20 s without progress: re-path, then scripted "assist" walk, or offscreen relocate | boards automatically last, cinematic | `LevelSevenDeparture.ts:143-288`; `src/data/l7.ts:31-46` |
| L8 | APC | roster + guards + corgi, player drives | Shared `boardPassenger`, wrapped in own queue code | **strictly one at a time**: only queue index 0 may board, and a passenger counts as "ahead" until `phase === 'seated'`, i.e. for the full 60 ticks; must be within 0.7 m of the door; double-file queue starts 1.7 m back | per-follower unjam after 1.5 s; corpse detours; after the player has sat in the driver seat for 10 s everyone is teleported to the door (`reach 99`) | must enter the driver seat herself, and may only do so after everyone is seated (`canBoardDriver`) | `LevelEightZoo.ts:733-748, 826-900, 1017-1057` |
| L9 | APC → 3 trucks | roster leaves the APC, enters trucks; corgi and Sam re-board the APC | Mixed: `disembarkPassenger` every 45 ticks; truck entry is own code (`truckEntering` map, 45-tick timer, `passengerOf = nearest truck`); corgi/Sam use `boardPassenger` with a custom `doorReach`; `seat()` writes the passenger list directly | exit one per 0.75 s; truck entry 0.75 s each, in parallel; walk at 7 m/s | fallback exit spots after defend time + grace; `keepSaved` re-applies after reload | stays driver | `LevelNineDriving.ts:151-155, 657-840` |

Why L8 feels slow next to L7 **(from code reading, not measured)**: L8 is serial at 1 s per passenger plus the walk from the queue slot to a 0.7 m door radius, so a group of 12 needs at least 12 s and usually more; L7 admits a passenger every 0.25 s with overlapping 0.6 s entries from a 1.6 m radius, so the same group is aboard in about 3–4 s. L8's followers also approach at up to 6.4 m/s against L7's fixed 6.5 m/s, and L8 has three separate anti-jam mechanisms layered on top.

Level-specific code has also leaked into the shared mechanism: `Vehicles.ts:761-762` and `:818-821` read `world.missions.l9.driving.state` inside `disembarkPassenger` / `updatePassengers`.

**Recommended single mechanism** — one `Boarding` service next to `Vehicles` that every level configures with data only:

- Input: vehicle id, roster (ids), door (from `passengerDoor`), and a small config `{ queueColumns, admitRadiusM, gapTicks, enterTicks, approachMs, stallTicks, playerRole: 'driver' | 'passenger-last' | 'passenger-first' | 'preseated' }`.
- Owns: queue slot assignment, approach movement, admission, the enter/exit animation (the existing `updatePassengers` lerp and `npc-sit-down` clip), `hidden` / `passengerOf` / spatial bookkeeping, one stall-recovery rule, the "aboard n/m" HUD text, and its own snapshot/restore.
- Use L7's cadence as the default (overlapping entries, `gapTicks 15`, `enterTicks 36`, admit radius about 1.6 m), since that is the version the PO reads as right. L8 then needs only `playerRole: 'driver'`.
- Levels keep only their story triggers ("start boarding when the courier reaches the ring", "depart when `allAboard`").
- Expected removal: most of `LevelSevenDeparture.claims/update/recover/queue` (about 180 lines), L8 boarding helpers and queue block (about 150), L2 crew/corgi boarding (about 80), L9 truck entry and `seat/keepSaved` (about 80), plus the two L9 branches in `Vehicles.ts`. Rough total 450–550 dense lines.
- Risk: changes sim timing in L2/L7/L8/L9, so state hashes and replays for those levels change; acceptance rows on boarding times (L7 departure, L8 escape, L9 evacuation, G-13) need re-measuring; mid-boarding saves from before the change need a fallback (treat as "not yet boarded").

### 1.4 Checkpoints, restore and resume

`Mission.restore()` is 154 lines (`Mission.ts:471-624`) and contains level knowledge directly:
- L7 retry: keeps encounter snapshot and alphas of packs 700–714 (`:473-477`, `:607`).
- L10: five separate "retained" values (`:481-493`, `:511-518`), plus a checkpoint-specific entity filter in `capture()` (`:415-418`).
- L8: arena retries keep animal wounds (`:498-503`, `:530-534`); `fail()` rewrites the checkpoint for L8 (`:261`).
- L1 and L4 (war/collapse) do not restore at all on death, they keep the live world (`:271-274`).

Three persistence patterns:
1. `MissionState.lN` cloned with the checkpoint, then `restore(delta)` shifts timestamps by hand (L1–L6).
2. `snapshot()/restore(saved)` through the misnamed `l1Seams.ts` registry, a hard-coded list of 13 names resolved by an if-chain (`l1Seams.ts:22-39`); used by L7, L8, L9, L10 encounters, mega pursuit, props, chunks.
3. String-keyed `state.states[...] / state.counters[...]` (L10: 50 distinct keys, 47 references in `LevelTenStory.ts`, 31 in `LevelTenFinale.ts`; L8: 22 states).

**Bug class A — forgotten timestamp.** Every `xxxAt` field is an absolute tick. Each level lists them by name on restore:
- L2: 9 keys + 5 arrays (`LevelTwoRescue.ts:990-995`)
- L3: 11 keys + 6 collections (`LevelThreeCollapse.ts:896-907`)
- L4: 16 keys + director lines, jobs, armed, `lastShot`, `hmgLastAt`, `edgeNext`… (`LevelFourWar.ts:1686-1700`)
- L8: about 20 fields over 6 statements (`LevelEightZoo.ts:1161-1178`)
- Totals: about 110 `+= delta` sites in missions, plus 23 in `InfectedSystem.ts`, 20 in `Vehicles.ts`, 16 in `Npcs.ts`.
A field added to state and not added to the list is silently wrong after a retry. Storing durations/elapsed ticks, or keeping a per-mission clock that does not advance across a restore, removes the whole class.

**Bug class B — world flags outside the snapshot (the L4 `storyLock` class).** `world.storyLock` is not part of any snapshot and `Mission.restore()` never resets it. It has 22 writes in 8 files; each level re-derives it by hand in its own restore:
- L2 `LevelTwoRescue.ts:1005-1006`, L4 `LevelFourWar.ts:1685` (with a comment explaining the past bug), L7 `LevelSevenDeparture.ts:385`, L8 `LevelEightZoo.ts:1177`, L9 `LevelNineCrash.ts:374-377`.
- **L1 does not**: `LevelOneOutbreak.restore` (`:102-109`) shifts timers but does not rebuild `storyLock` from `l1.beat` (set in `L1Story.ts:45`). A save/resume in the middle of an L1 story beat may come back with a restored beat and no lock, or the reverse **(unverified)**.
- Same pattern for the infected director knobs (`levelCap`, `strict`, `reserved`), which L8 re-applies by hand at `LevelEightZoo.ts:1181`.

**Old-save defences without a version.** Mid-level resume snapshots carry no schema version (only the campaign has one, `Campaign.ts:17`), so controllers default missing fields inline: about 70 `??=` across mission files (13 in `LevelTenEncounters.ts`, 11 in `LevelNineDriving.ts`, 10 in `LevelThreeCollapse.ts`), and one hand-rolled migration (`guideRouteVersion !== 6`, `LevelEightZoo.ts:1168-1173`).

### 1.5 Death / retry handling

| Level | On death |
|---|---|
| L1 | world kept, player moved to checkpoint (`Mission.ts:272`) |
| L2 | restore + "mercy": thins nearby infected by a growing fraction from the 2nd death (`LevelTwoRescue.ts:959-983`; `l2.mercy`, `src/data/l2.ts:122`) |
| L3 | restore + a different mercy (window ahead of the respawn, pending-queue thinning, pursuit delay; `LevelThreeCollapse.ts:838-889`; `l3.mercy`, `src/data/l3.ts:139`) |
| L4 | war/collapse keep the world; other phases restore (`Mission.ts:271`, `LevelFourWar.ts:1678-1680`) |
| L5, L6 | plain restore, no relief |
| L7 | restore, but encounters and alphas keep progress (`Mission.ts:473-477`) |
| L8 | restore, arena animals keep wounds (`Mission.ts:494-503`) |
| L9 | restore + APC special case in `Respawn.ts:114-121` |
| L10 | restore with five retained values and a per-checkpoint clear radius of 150 m (`Respawn.ts:108-112`) |

`Respawn.ts` calls itself "the one respawn path of every level" but branches on L3 (`:42`), L6 (`:82`), L9 (`:50`, `:114`) and L10 (`:108`). The L2 and L3 mercy code share the same core (per-checkpoint respawn counter, `stepFrac/maxFrac/fromDeaths`, deterministic thinning) written twice, about 60 lines each; `calmCheckpoint` is copied too, with the L2 thresholds in data and the L3 ones inline (`.7`, `10`; `LevelThreeCollapse.ts:738`).

### 1.6 Objective text, markers, HUD

- Objective text has three styles in one function (`objectiveText.ts:20-82`): override functions (`l3EvacuationText`, `cureFinaleText`, `LevelSixSubway.text`), inline blocks per level (L4 `:27-36`, L6 again `:37-50`, L7 `:53-59`, L8 `:60-80`), and controller methods (`l9.driving.text()`, `l5.metroStatus()`, `l8.bosses.statusText()`). The L8 "aboard n/m" block is duplicated verbatim (`:70-74` and `:75-79`).
- The marker has five ways to be set: step `anchor`, the `marker` script action, direct `state.marker =` writes (L8 ×6, L6 ×4, L4 ×2, L3, L5, L7), per-level overrides in `markerAnchor.ts:19-59` (L4, L5, L9, L10), and **mutating the mission definition at runtime**: 11 `Object.assign(this.mission.def.anchors[...])` in `LevelEightZoo.ts` (`:198-666, :1157, :1174`), also `LevelTenFinale.ts:26` and `L8BossArenas.ts:37`. A mutated definition is not in the checkpoint, so L8 has to redo it in `restore`.
- Two HUDs render the objective (`objectiveText.ts:19` says "Both objective HUDs"): `src/ui/Hud.ts` and `src/ui/MissionUI.ts` repeat the same logic, e.g. the L1 "last completed step" line (`Hud.ts:420` / `MissionUI.ts:174`) and the L3 distance anchor (`Hud.ts:425` / `MissionUI.ts:130`). `Hud.ts` has about 25 level branches; `Hud.ts:714` hard-codes `Survivors found n/5` although `l5.survivors.count` exists.
- Radio subtitle duration is chosen by level id inline: `action.id === 'L10.research' ? 840 : def.id === 'L1' ? 240 : 300` (`Mission.ts:367`).

### 1.7 Spawn / wave directors

Every level drives the shared `SpawnDirector` by poking its fields and re-implements queueing on top:
- `director.levelCap` is assigned in 17 places with four conventions: data `high` only (L3 `:119`, L4 `:227`, L7 `:78`), `low ? cap.low * 2 : cap.high` (L2 `:110`, L5 `:73`, L6 `:99`, L10 `:397`), `authored * 2` (L9 `LevelNineEncounters.ts:30`), and a literal `200` (L8 `:117`, `:1181`; L9 `LevelNineDriving.ts:75`).
- Slot reservation is rewritten four times: `reserveArrivals` (L2 `:82`), `reserveWaves` (L3 `:65`), `reserveSlots` (L4 `:99`, 12 call sites), `reserveSlots` (L7 `:311`).
- The "emerge from doors, offscreen, not too close" queue is copied L2 → L3 → L4 with drift: `emergePending` in `LevelTwoRescue.ts:546-563` and `LevelThreeCollapse.ts:555-600` share the loop and final bookkeeping line verbatim; exclusion distances are inline literals (18 / 25 / 15 m). L4 has its own `pendingDoor`, `emerge`, `emergeCollapse`, `emergePerimeterPressure` (about 250 lines).
- Quality-tier scaling has no single rule: `{high, low}` objects (L4, L5, L7), `lowScale` multipliers (L2, L3), inline `tier === 'low' ? 3 : 6` literals (L8 ×4, L7 ×5, L10 ×2), and 51 `this.low` branches in `LevelFourWar.ts`.

### 1.8 Cinematics / story locks: three mechanisms

1. `MissionDef.cinematics` + `state.cinematic` (engine feature, pauses the sim, skippable): used by L1's sibling levels' "twist", L6 "night", L8 `l8-hale` only.
2. `world.storyLock` (input lock, sim keeps running): L1 beats, L2, L4, L7, L8, L9.
3. Controller getters polled by the renderer: `cameraPose()` on L9, L8, L7 (`GameView.ts:838`), `l7Departure.cinematic` / `.fading`, `l5.fading` (`Game.ts:183-184`).

Every HUD element therefore tests all of them: `HealthBars.ts:138`, `ObjectiveMarker.ts:32`, `MissionUI.ts:126`, `GameUI.ts:405` each repeat `storyLock || l7Departure.cinematic || state.cinematic || epilogue`. `LevelEightZoo.cameraPose()` now always returns `null` (`:808`) but is still polled every frame.

### 1.9 Bosses / alphas

- Alpha type selection per level: `alphaTypeFor` (L4), `alphaMixFor` (L7), inline job mapping (`LevelFourWar.ts:1069`), data-authored (L3 `:546`, L9 set pieces), region contracts (L10 `alphaContracts.ts`).
- **Stats differ per level in shared code**: `InfectedSystem.ts:317` gives L7 alphas ×1.5 HP; `:842` pounce range 8 m in L10 vs 4 m elsewhere; `LevelNineDriving.ts:99` sets the L9 mega to a literal 3000 HP.
- L8 arenas are a separate 856-line AI (`L8BossArenas.ts`, `control()` alone is 231 lines) hooked into the infected update at `InfectedSystem.ts:456-457`.
- The "heavy bodies resist vehicles" archetype list is copied four times (`Vehicles.ts:455, 508, 646`; `Bicycle.ts:226`).

### 1.10 Infected AI differs per level (shared system, level switches)

`InfectedSystem.ts` has 57 level-id comparisons. Examples that change how the same zombie behaves:
- noise ignored in L1/L3/L5 (`:403`); hearing radius capped at 35 m in L7 (`:407`); 12 m rule only in L5 (`:413`)
- focus retention for `['L3','L4','L6','L7','L8']` (`:540`) but a different set `L3/L4/L6` at `:1277` and `L3/L4/L8/L6` at `:1404-1405`
- sight rules `L4 || L5` (`:653`), gunfire reaction `L4 || L5` (`:1264`)
- nav clearance by level list (`:132`), path budget 500 in L9 vs 2000 (`:441`)
- two brains: the "L1 brain" (`e.infected.l1`, `:1179-1193`) and the older `state` path; `Respawn.ts:76-99` has to handle both.

---

## 2. Duplicated / parallel implementations

| What | Copies | Evidence | Size |
|---|---|---|---|
| `snap`, `anchor`, `outbreak`, `get s`, `get world`, `get low` one-liners | 3–7 each | `LevelTwoRescue.ts:70,96,97`; `LevelThreeCollapse.ts:93-95`; `LevelFiveAftermath.ts:52-55`; `LevelFourWar.ts:90-91,180,192`; `LevelOneOutbreak.ts:48`; `L1Story.ts:35` | about 30 lines |
| `spawnMedkits` (identical except the data object) | 3 | L3 `:210-216`, L4 `:379-385`, L5 `:209-215` | 21 |
| `spawnCorpses` | 3 | L2 `:202-212`, L3 `:199-205`, L5 `:151-159` | 25 |
| `gunshot` (distraction event with id base 300_000 / 400_000 / 500_000) | 3 | L3 `:435-442`, L4 `:1603-1608`, L5 `:492-497` | 18 |
| `wall` + restore loop for gate blockers (id base 900_300 / 900_400) | 2 | L2 `:251, :998-1002`; L3 `:75, :909-912` | 14 |
| `mercy` / relief / `calmCheckpoint` | 2 | see 1.5 | about 120 |
| `emergePending` queue | 2 (+L4 variant) | see 1.7 | about 100 (+250) |
| slot reservation | 4 | see 1.7 | about 80 |
| `say` speech bubble | 3 | L1 `L1Story.ts:50`, L2 `:847`, L6 `:171` (plus `LevelTenStory.ts:23` radio variant) | 15 |
| `alarm(e, kind)` | 2 | L5 `:40`, L6 `:29` | 10 |
| `parkNav`, `carry`, `ride`, `board` for scripted vehicle rides | 2 | L2 `:151, 329`; L4 `:270, 437` | about 150 |
| `cameraPose()` shot providers | 3 | L7Dep `:134`, L8 `:808`, L9Crash | about 30 |
| corpse-detour approach (stall timer + `corpseDetour`) | 2 | `LevelSevenDeparture.ts:162-187`, `LevelEightZoo.ts:867-890` | about 50 |
| follower logic | 4 | see 1.2 | about 650 |
| boarding | 5 | see 1.3 | about 500 |
| L8 "aboard" HUD text | 2 (same file) | `objectiveText.ts:70-79` | 8 |
| objective HUD | 2 | `Hud.ts` / `MissionUI.ts` | not sized |
| per-level bots | 10 | `src/debug/bot/Level*Bot.ts` | 1,420 |

Magic entity/blocker id ranges are allocated by hand per level (`900_001`, `900_300`, `900_400`, `910_300`, `300_000`, `400_000`, `500_000`, pack ids `700–714`) with no registry.

---

## 3. Overengineering, dead code, history in comments

### 3.1 Mission-graph engine features with no campaign user

Counts of `kind: '…'` in `src/levels` (level definitions):

| Used | Unused in any level |
|---|---|
| `state` 29, `start` 11, `objectives` 10, `interact` 9, `volume` 2, `event` 2, `all` 2, `count` 1 | `kills`, `timer`, `dead`, `escort`, `drive`, `hold`, `destroy`, `items`, `any` |

Also unused by every level: `actors`, `groups` (so `Mission.spawn`, the `defend.convoy` special case at `Mission.ts:313`, boss bookkeeping `deadBosses`, and `SimWorld.spawnMissionActor` have no campaign caller), script actions `spawn`, `migration`, `tier`, `timeOfDay`, `MissionDef.deadline` (the code path remains at `Mission.ts:168, 519` and `Hud.ts:422`), objective `choice`, `timer`, `optional`. Only two gates exist (L1 fire shutter, L5 metro shutter), and `gateWall`/`setGate` hard-code `'fire-shutter'` (`Mission.ts:321-353`).

These are kept alive by `tests/engine` and the `mission-sandbox` scenario. Estimated removable: 150–200 lines in `Mission.ts`, `schema.ts` (83) and `types.ts`, plus their tests. Check `tests/engine` before deleting.

### 3.2 Config nobody reads

Automated grep of object keys in `src/data/l*.ts` against `src`, `tools`, `tests` (7 spot-checked by hand with `git grep`; re-verify each before deleting):
- Spec acceptance thresholds copied into data and never read: `bots: { completeMedianS, newbieMedianS, newbieMaxMedianDeaths, newbieMinSeeds }` in `l1v2.ts`, `l2.ts`, `l3.ts`, `l4.ts`, `l5.ts`; in `l1v2.ts` about 35 more (`axisCrossSecondsMin/Max/Target`, `countMin/countMax`, `chaosCorrelationMin`, `batHitsToKill`, `idleFacingNowhereMaxS`, …).
- Misleading duplicates of real values: `l1v2.infected.hitDamage`, `l1v2.director.capLow` (only `capHigh` is read, for both tiers), `l7Encounters.authoredRegulars: { high: 560, low: 280 }` (`l7.ts:17`, unread), `l4 … collapseCapInfected`, `l6.follow.stragglerM / collectM`, `l6 … abandonS`, `l5 … atMetroMax`.
- `l1v2.ts` says "Lanes read these numbers instead of hard-coding them" (`:2-3`); in practice it is the base tuning table for the AI used by all levels, under an L1 name.

### 3.3 Dead or vestigial code

- `LevelFourWar.ts:1711`: `void l4Anchors;` (keeps an unused import alive).
- `LevelEightZoo.ts:808`: `cameraPose()` always `null`.
- `LevelSevenEncounters.ts:48`, `LevelSevenDeparture.ts:72`: constant-returning methods duplicating data.
- `l1Seams.ts`: name and doc comment describe an L1 "other lanes" interface from October; it is now the checkpoint registry for 13 systems.
- `Mission.ts:28-29`: two stacked doc comments, the first orphaned; `LevelThreeCollapse.ts:837-838` same.
- `src/levels/missions.ts:19-74`: `campaignMission` is a 10-way if-chain, then a `switch (id)` with a single case (L1) and a generic "twist" cinematic that `if (id !== 'L1')` can never reach.

### 3.4 Comment novels

In `src/sim/missions/*.ts` + `src/data/l*.ts`: 3,165 of 16,518 lines are comment lines, and comments are 291 KB of 1,210 KB (24 %). There are 301 history tags (`PO 2026-11-07`, `r36-l9l5`, `fix69-r`, `Q-192`, `E22-AC10`, `v3-D1`, `c8-D3` …). Many record what the code used to do ("was 30 / 60 / 100", "no longer …", "dropped as a suspect in a zebra softlock, see docs/reports/…"). That history belongs in git and `po-decisions.md`; in the source it hides the current rule and makes every edit a negotiation with past decisions.

### 3.5 Biggest files and functions

Files (lines / KB): `InfectedSystem.ts` 2,317 / 195; `LevelFourWar.ts` 1,711 / 128; `LevelEightZoo.ts` 1,183 / 85; `LevelTwoRescue.ts` 1,008 / 73; `LevelNineDriving.ts` 980 / 76; `LevelThreeCollapse.ts` 929 / 69; `L8BossArenas.ts` 856 / 71; `LevelTenEncounters.ts` 748 / 55; `LevelSixSubway.ts` 731 / 60; `LevelSevenEncounters.ts` 693 / 47; `Mission.ts` 626 / 51; `src/data/l4.ts` 489 / 40.

Functions (approximate lines / KB):

| Function | Lines | KB |
|---|---|---|
| `LevelTenEncounters.update` (`:252`) | 397 | 30 |
| `Allies.updateAlly` (`:49`) | 295 | 27 |
| `L8BossArenas.control` (`:304`) | 231 | 17 |
| `LevelEightZoo.update` (`:524`) | 226 | 15 |
| `LevelTenStory.update` (`:28`) | 177 | 11 |
| `LevelNineDriving.evacuate` (`:657`) | 170 | 13 |
| `LevelTwoRescue.update` (`:613`) | 155 | 11 |
| `Mission.restore` (`:471`) | 154 | 13 |
| `L4Collapse.alphaJobs` (`:205`) | 153 | 12 |
| `LevelEightZoo.follower` (`:943`) | 139 | 10 |
| `LevelNineCrash.update` (`:115`) | 136 | 9 |
| `Survivors.updateSurvivor` (`:38`) | 136 | 10 |
| `LevelFourWar.funnel` (`:574`) | 127 | 9 |
| `L8BossArenas.update` (`:150`) | 123 | 12 |
| `LevelSixSubway.prepare` (`:41`) | 121 | 11 |

`LevelFourWar` has 99 methods; `LevelEightZoo` 50; `LevelThreeCollapse` and `LevelTwoRescue` about 55 each. `LevelSixSubway.ts` is written without spaces (minified style), unlike every other file.

---

## 4. What makes a level change slow

### 4.1 Worked example: "cut L3 zombies by 50 %" (commit `8994151e`, 2026-11-29)

Files touched: `src/data/l3.ts` (19 lines), `docs/qa/level-acceptance.md`, `tools/qa/accept/evaluate.ts`, `tools/qa/accept/fixtures.ts`, `tools/qa/accept/l3-pressure.ts`.

- In the data file there is no single population number: nine knobs had to be halved by hand (`streetMultiplier`, `targets`, `s1LiveBudget`, `s1Preload`, `horde.packSize`, `spill.size`, `pressure.count`, `finale.packs`, plus the wave door share).
- The checkers had the old numbers as literals (`>= 25 && <= 75`, `total * .2` exact). The commit had to rewrite them to import `l3` — so before it, the number existed in data, in two checkers and in the acceptance text.
- `docs/qa/acceptance-status.md:97` still shows the low-tier fixture measuring `[75,120,390]` against target `63/120/355`.

### 4.2 Where numbers are duplicated

1. `src/data/lN.ts` (or `src/levels/L10/encounters.ts` — L10 has no data file for encounters; L8 has `l8Bosses.ts` but zoo waves are inline).
2. Inline literals in the controller: `levelCap = 200` (L8, L9), `health.max = 3000` (`LevelNineDriving.ts:99`), wave sizes `tier === 'low' ? 3 : 6` (`LevelEightZoo.ts:574, 594`), `8 : 15`, `60 : 120`, `200 : 400` (`LevelSevenEncounters.ts:223, 336, 464`), nine checkpoint coordinates (`LevelFourWar.ts:1657`), exclusion radii, boarding timers (L2 `.4`, `.25`, `2.4`; L9 `45`).
3. Shared systems with level conditions (`InfectedSystem.ts:317` L7 alpha HP ×1.5).
4. `docs/qa/level-acceptance.md` rows restating the numbers (e.g. L3-02 "15 / 25 / 35", L3-08 "63 / 120 / 355", L4-04 "≤ 160 / 80").
5. `tools/qa/accept/evaluate.ts` (800 lines, 283 row-id references) and `fixtures.ts`.
6. One-off probes: of 1,173 tracked files in `tools/qa`, roughly 500 are dated or batch-named scripts (`fix*` 186, `r*` 112, `s*` 81, `sweep-c*` 60, `batch*` 14, `final-g*` 11 …); 124 files in `tools`/`tests` import `src/data/l*`. `tools/` holds about 97,000 lines of TS/JS, the same order as `src` (98,000).

"Make a boss stronger" example: L8 animal HP is in `l8Bosses.ts:5-10`, but arena behaviour constants are in `L8BossArenas.ts`, retry wound rules in `Mission.ts:494-534`, the shared HP multiplier `INFECTED_TOUGHNESS` and L7 exception in `InfectedSystem.ts:317`, the L9 mega HP inline, and L10 mega in `megaAlpha.ts` / `MegaPursuit.ts`.

### 4.3 Structural causes

- **Adding a behaviour to "all levels" means editing up to 10 controllers plus `Mission.ts`**, because hooks are per-field calls (section 1.1).
- **A level change usually needs edits in shared files**: 493 level-id comparisons and 286 external reads of level state mean the level is not contained in its folder. Top files: `GameView.ts` 69 + 27, `InfectedSystem.ts` 57 + 31, `CrowdView.ts` 39, `Outbreak.ts` 12 + 29, `AudioService.ts` 25, `CivilianCrowd.ts` 20, `Allies.ts` 7 + 16, `Hud.ts` 8 + 13.
- **Every new timed field needs a restore entry** (section 1.4), and every restore bug needs a full play-to-checkpoint reproduction.
- **Per-level test surface**: each level has its own bot (`src/debug/bot`), Scene Lab fixtures (`missionFixtures.ts`), acceptance fixtures and probes, none parameterised over levels.
- **Level content is spread over three places with no rule**: `src/data/lN.ts`, `src/levels/LN/*`, and constants at the top of the controller (e.g. `WALLS`, `L3_GATES`, `guideRoute`, `perimeterGates`).

---

## 5. Top 10 cleanup moves (ranked by payoff ÷ risk)

| # | Move | Payoff | Risk |
|---|---|---|---|
| 1 | **`LevelController` interface + registry.** One interface (`prepare, begin, update, onObjectiveCompleted, advance, result, snapshot, restore, onRespawn, dispose, objectiveText?, markerOverride?, cameraPose?`), a `controllers[]` array in `Mission`, L7 and `l10Encounters` moved under it. Replace the nine fields and `l1Seams` name list. | Removes the "forgot to call hook X for level Y" class (begin/dispose/result today). Makes every later move a single-site change. About −80 lines, mostly mechanical. | Low if call order is preserved exactly (order affects determinism). L7 tick phase must stay at `SimPhase.missions`. No save change. |
| 2 | **Relative time in level state** (store elapsed ticks or use a mission clock that restore does not advance) so `restore(delta)` lists disappear. Do it level by level. | Removes bug class A entirely; about −110 `+= delta` sites and most of each level's `restore`. | Medium: touches every timer comparison in a level; state hash changes; existing mid-level saves need a one-time conversion or invalidation. Start with L5/L6 (smallest). |
| 3 | **Derive world flags from state in one place.** `storyLock`, director caps/strict/reserved, hidden/collider for a seated player are recomputed by a single `applyDerived()` called after begin, restore and resume. | Removes bug class B (the L4 `storyLock` bug and the suspected L1 one). About −40 lines, 22 scattered writes become state changes. | Low–medium. Lock timing must stay tick-identical in L2/L4/L7/L8/L9. |
| 4 | **One boarding service** (section 1.3). | Fixes the PO's L8-vs-L7 finding by construction; −450 to −550 lines; one place to tune. | Medium: L2/L7/L8/L9 timing and hashes change; boarding acceptance rows re-measured; mid-boarding saves. |
| 5 | **One follower/escort system** with per-level config (pace, formation shape, catch-up rule, "column" vs "slot" mode) and level hooks only for route ownership. Fold the dispatch cascades in `Survivors.ts`, `defence.ts`, `Outbreak.ts`, `Allies.ts` into one decision. | −500+ lines; G-13 / L3-06 / L5-08 style failures get fixed once; consistent feel. | High: follower pace is under active acceptance tuning in L8 and L3; do after those rows pass, one level at a time, starting by moving L7/L8 onto the L5 base. |
| 6 | **Shared encounter kit**: door-emergence queue, slot reservation, offscreen/min-distance rule, tier scaling (`byTier(high, low)`), and one death-relief ("mercy") module with data-only config; one `levelCap` rule. | −400 to −500 lines across L2/L3/L4/L7; "cut zombies N %" becomes one multiplier per level; relief available to L5–L10 without new code. | Medium: spawn order drives RNG and hashes; L3/L4 density rows re-measured. Keep per-level data values unchanged in the first step. |
| 7 | **Single source for numbers + checkers import data.** Move inline literals (section 4.2 item 2) into `src/data/lN.ts`; forbid numeric literals for counts/HP/timers in controllers; acceptance checkers and the acceptance doc reference data keys, not values; delete unread keys (section 3.2). | Level tuning touches one file; removes stale-threshold failures like L3-08 low. About −150 lines of dead config. | Low for code (no behaviour change). The doc/checker rewrite is tedious but safe. |
| 8 | **Remove per-level branches from the infected AI.** Replace `scenario === 'Lx'` in `InfectedSystem.ts` with named behaviour flags set by the level's config (`hearsPlayer`, `hearingCapM`, `retainsCourierFocus`, …), then delete flags that turn out equal everywhere. Remove the L7 alpha HP ×1.5. | Enforces "zombies same everywhere"; the differences become visible in one table per level; fewer surprises when a level is retuned. | High for balance: each removed difference changes a level's difficulty. Step 1 (flags with identical values) is behaviour-neutral and low risk. |
| 9 | **Trim the mission-graph engine to what levels use** (section 3.1): delete unused trigger kinds, actors/groups/spawn, deadline, choice, convoy special case; decide on one cinematic mechanism and one marker mechanism (stop mutating `def.anchors`). | −200 to −300 lines in engine + tests; restore gets simpler; one HUD-visibility predicate instead of four. | Low for deletions (no campaign user; check `tests/engine` and sandbox). Marker/cinematic unification is medium (L8 route marker, L7/L9 shots). |
| 10 | **Strip history from comments; split the giants.** Move PO quotes and "was X" history to `po-decisions.md` / git; keep one line stating the current rule. Split `LevelFourWar` (99 methods), `LevelEightZoo`, `LevelTenEncounters.update` (397 lines) by phase. Archive the roughly 500 one-off probes in `tools/qa`. Merge `Hud.ts` / `MissionUI.ts` objective rendering. | About −250 KB of comment text; faster reading for humans and for agent lanes (less context per file = cheaper, fewer wrong edits). | Very low for comments (no behaviour). File splits are low if purely mechanical. |

Suggested order: 1 → 3 → 7 → 10 (cheap, behaviour-neutral, unblock the rest), then 4 (answers the current PO finding), 2 and 6 level by level, then 9, and 5 and 8 last because they move acceptance rows.

General cautions for the cleanup phase:
- The sim is deterministic; any change in call order, spawn order or RNG draws changes state hashes and recorded replays. Do refactors that must be behaviour-neutral in commits separate from ones that change behaviour, and compare a state hash per level before/after for the neutral ones.
- Mid-level save snapshots have no schema version. Add one before moves 2–6, with "unknown version → restart the level from its start checkpoint" as the fallback.
- Moves 4, 5, 6 and 8 invalidate current PASS rows in `docs/qa/acceptance-status.md` for the levels they touch; plan a re-run per level.

---

## Not covered / limits

- `src/levels/**` layout and district files were only skimmed (mission definitions and the builder were read).
- `tests/**` and `tools/**` were counted, not read; the per-level counts are file-name based.
- Renderer branches (`GameView.ts`, `CrowdView.ts`, `AudioService.ts`) were counted only.
- The unused-config list comes from a grep script; seven keys were verified by hand.
- Nothing was executed; boarding cadence and the L1 `storyLock` risk are from code reading.
