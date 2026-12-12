# Audit closure ledger, 2026-12-07

Checked at HEAD `3514fbaa59c60fe56eaa7fca8c01aa6ed2628632` against the three audits of 2026-11-30 (`docs/process/audit-2026-11-30/{missions,sim-core,render-qa}.md`).
Method: reading and static scans of the current tree. Nothing was run (no tests, fingerprints or browsers), so runtime claims come from code reading.

| Audit | FIXED | DECIDED | OPEN | of these MAJOR | UNVERIFIED | Total |
|---|---:|---:|---:|---:|---:|---:|
| missions.md | 15 | 3 | 14 | 1 | 0 | 32 |
| sim-core.md | 18 | 1 | 8 | 0 | 0 | 27 |
| render-qa.md | 13 | 0 | 4 | 1 | 0 | 17 |
| **All** | 46 | 4 | 26 | 2 | 0 | 76 |

Reading rules used here:
- A row is FIXED when the problem the audit described is gone. Small residue is named in "what remains" and does not reopen the row.
- A row is OPEN when a specific thing the audit named is still in the code.
- MAJOR follows the brief. "Two owners" counts as MAJOR when both are live for the same fact and can disagree. Two small similar helpers in two level packages are OPEN, not MAJOR.
- "Seam decision" = the recorded rule of 2026-12-03 (last entry of `cleanup-program.md`, `src/levels/README.md` "Shared behavior and level data"): a level difference is allowed as plain data in `LevelRules` or as a declared seam (`src/sim/level/seams.ts`, `runtimeFieldSeams.ts`, `src/render/levelViewSeams.ts`).

## 1. missions.md

| Finding | Status | Evidence | What remains |
|---|---|---|---|
| 1.1 No level interface, three wiring patterns | FIXED | One `LevelController` (`src/sim/level/level.ts`), one `controller` field (`Mission.ts:56,70`), packages by id (`src/levels/registry.ts`) | L7 and L10 encounters keep their own tick listeners (`L7/index.ts:43-50`, `L10/index.ts:87`). L10 checks the mission phase; L7 does not, but its steps have no fail trigger |
| 1.2 Four follower implementations | FIXED | One controller: `src/sim/followers/controller.ts` + `Followers.ts`. L6, L7 and L8 only return a `FollowPlan`; shared band, companion, squad, escort and defence run through it | `npc/Escorts.ts` has no campaign caller (see 3.1) |
| 1.3 Five boarding implementations | FIXED | One service, `src/sim/vehicles/Boarding.ts`, created in `L2/rescue/ride.ts:24`, `L7/LevelSevenDeparture.ts:54`, `L8/zoo/boarding.ts:23`, `L9/driving/evacuation.ts:217`. L4 boards nobody on foot (`seatHidden`) | L9 seats corgi and Sam directly with `boardPassenger` (`evacuation.ts:85-91,188-191`) |
| 1.4a Level knowledge inside `Mission.restore` | FIXED | `Mission.ts:708-801` calls controller hooks (`retainOnRetry`, `patchRestored*`, `afterSeams`, `onRestored`); no level names | none |
| 1.4b Forgotten timestamps (`+= delta`) | FIXED | 0 hand shifts in sim and levels; declared tick fields (`src/core/ticks.ts`, `world/rebase.ts`, `stateTicks`, `SnapshotSeam.ticks`) | none |
| 1.4c `storyLock` and caps outside the snapshot | FIXED | `deriveWorldFlags` after begin and restore (`Mission.ts:167,788`); only `worldFlags.ts:67-68` and the world reset write the lock; L1 derives it from its beat | Cap writes by hand: see 1.7b |
| 1.4d Resume snapshots without a version, inline defaults | OPEN | Save version 3 with migrations now covers resumes (`Save.ts:271-285`), but `LevelEightZoo.ts:724-757` still defaults about ten fields inline and keeps `guideRouteVersion !== 6` | Small: move the L8 defaults into `migrateL8Seam` |
| 1.5a Mercy and calm-checkpoint code written twice | FIXED | One kit: `missions/kit/relief.ts` (`RespawnRelief`, `thinEvenly`, `takeCalmCheckpoints`), used by L2 and L3; each level keeps its window | none |
| 1.5b Death handling differs per level | DECIDED | Seam decision. `Respawn.ts` has no level branch; L10 distances are `rules.respawn.mercy`; keep-world (L1, L4) and retained progress (L7, L8, L10) are controller members in `seams.ts` | none |
| 1.6a Objective text: several owners, L8 block duplicated | OPEN **MAJOR** | The duplicated "aboard" block was moved, not removed (`L8/presentation.ts:107-118`). `L8/zoo/escape.ts:196-218` writes a second version into `step.text` with a different count (`Boarding.status`). The presentation wins whenever boarding is incomplete, so the PO 11-30 text "n still coming, farthest m away" (`escape.ts:204-216`) can never show | Small: one L8 boarding line, built from `Boarding.status`. This is a live bug by code reading, present since `73986d67` |
| 1.6b Marker: five ways, definition mutated at runtime | OPEN | One setter and one reader now (`Mission.setMarker`, `presentation/markerAnchor.ts`). `placeAnchor` still writes `def.anchors` (`Mission.ts:595`; used by L6, L8, L10), which no checkpoint stores; `L8/zoo/escape.ts:103-107,190-194` also writes `step.text/anchor/waypoint` | Medium: keep runtime anchors in mission state; stop writing the L8 step definition |
| 1.6c Two HUDs derive the objective | FIXED | One `objectiveView` (`src/presentation/objectiveView.ts`), read by Hud, MissionUI and ObjectiveMarker; radio time is `controller.radioTicks` | Literal `/5` survives in `L5/presentation.ts:132` |
| 1.7a Slot reservation rewritten four times | FIXED | `PopulationBudget.reserve(owner, n)`; levels only compute their own number | none |
| 1.7b `levelCap` conventions | OPEN | L1-L8 use `worldFlags()`. L9 writes `200`, then `authored * 2` (`LevelNineDriving.ts:222`, `LevelNineEncounters.ts:44`); L10 writes it per tick (`LevelTenEncounters.ts:658`), although `worldFlags.ts:6` says no level does | Small: L9 and L10 through `worldFlags()` |
| 1.7c Door-emergence queue copied L2, L3, L4 | OPEN | Shared `doorUsable` and `recordEmergence` (`kit/emergence.ts`) used by L2 and L3. Three queue loops remain (`LevelTwoRescue.ts:455`, `LevelThreeCollapse.ts:549`, `L4/war/collapse.ts:158`); distances 18/25, 15/25 and 24 m are inline, and L4 does not use the kit | Small to medium: L4 on the kit, distances into data |
| 1.7d No single tier-scaling rule | FIXED | No quality branch left in sim or level gameplay code; the cap is `levelCap` (`PopulationBudget.ts:59`) | Comments still say LOW halves the cap (L1, L2, L7, budget) |
| 1.8 Three cinematic mechanisms | FIXED | One `storyShot(world)` (`missions/story.ts`) for lock, HUD, caption, music and camera; the always-null L8 `cameraPose` is gone | L1 beat, L5 metro and L10 reveal/ending set their camera in their own views (`view.cinematic`), a documented level-view hook |
| 1.9a Alpha selection, heavy-body list, L8 arena AI in shared code | FIXED | `rules.infected.alphaMix` with one `alphaTypeFor`; trait `vehicleResistant` replaces four lists; arenas live in `L8/arenas` behind a declared seam | none |
| 1.9b Same enemy, different stats per level | OPEN | L7 Alphas still have 1.5x HP (`L7/rules.ts:21`), the L10 pounce is 8 m instead of 4 (`L10/rules.ts:41`), L9 Mega HP is a literal 3000 (`LevelNineDriving.ts:263`). Now visible level data, kept as fields by LR2, but the values were left to "decide at the wave-3 re-baseline" (`review-2026-12-01-round2.md:26`) and I found no decision | Small code, needs an owner decision against "zombies same everywhere" |
| 1.10 Infected AI switches on level id | DECIDED | Seam decision. No level id in `src/sim/ai`; differences are named `LevelRules` fields (`ignoresDistantShots`, `focusRetention`, `hearingM`...) reviewed in rounds 5-9 | none beyond 1.9b |
| 2a Copied medkits, corpses, gunshot, wall, alarm, corpse detour | FIXED | `kit/props.ts`, `kit/blockers.ts`, `npc/escortAlarm.ts`, `steering/corpseDetour.ts` | none |
| 2b Speech bubble and one-line getters | OPEN | Bubble record and event built in `L1Story.ts:93`, `L2/rescue/phases.ts:295`, `LevelSixSubway.ts:182`; `anchor/outbreak/snap` getters in L2-L5 | Small |
| 2c Scripted ride (`parkNav`, `carry`, `board`) | OPEN | Two versions: `L2/rescue/ride.ts:74,137` + `cast.ts:36`, and `L4/war/convoy.ts:36,88,168`. L4 retypes the kit's `relocatePlayer` | Small |
| 2d Per-level bots | DECIDED | `level-package-design.md:739` keeps them; one contract and registry (`src/debug/bot/`) | none |
| 2e Hand-allocated blocker and event id ranges | OPEN | Still literals without a registry: `900_001` ... `900_700`, `910_300`, gunfire bases. L3 and L4 both use `900_450`, L5 and L6 both `500_000` (never loaded together) | Small |
| 3.1 Engine features without a campaign user | OPEN | Nine trigger kinds, actors, groups, deadline and four actions are gone. Objective `choice` and `timer` remain without any user (`Mission.ts:247,284-286`, `schema.ts:34-58`); `Escorts.spawn` is called only by tests and the test API | Small deletion |
| 3.2 Config nobody reads | OPEN | Identifier scan: about 60 data keys occur once in src, tools and tests. Many are the audit's own examples: `campaignTuning` `capLow/hitDamage/countMin`, L1 `batHitsToKill/chaosCorrelationMin`, L4 `collapseCapInfected`, L5 `atMetroMax`, L6 `stragglerM/collectM/abandonS`, L7 `authoredRegulars` | Small deletion |
| 3.3 Vestigial code | OPEN | Most is gone (`l1Seams`, null `cameraPose`, constant methods, dead switch). Left: `void l4Anchors` (`LevelFourWar.ts:837`), orphaned comments at `Mission.ts:38-39` and `LevelFourWar.ts:225-227` | Small |
| 3.4 History in comments | OPEN | Same regex, old mission and data files against today's level gameplay files: 292 to 276 tags, comment share 23 % to 21 %. Shared AI, outbreak and NPC code did improve (88 to 26) | Medium, mechanical; mostly level `data.ts`, L4, L9 |
| 3.5 Giant files and functions | FIXED | No src file over 1,000 lines (largest `GameView.ts`, 970), no function over 100 code lines (lint error, `eslint.config.js:781-796`). LevelFourWar is split into `L4/war/` | none |
| 4.1 / 4.2 One number in up to five places | OPEN | Checkers read `targets.ts`, level data and `startRack`; `check-doc.ts` ties the document. L3 still has no single population knob, and controllers keep literals (L9 3000, caps 200, `LevelSevenEncounters.ts:335,387`) | Small to medium |
| 4.3 A level change touches shared files | FIXED | No level import, level-id branch or `state.lN` read in shared sim, render, ui or audio. `levels/registry.ts`, `views.ts`, `audio.ts` are composition roots | none |

## 2. sim-core.md

| Finding | Status | Evidence | What remains |
|---|---|---|---|
| 1A Tuning numbers keyed on level | FIXED | `LevelRules` with typed defaults (`src/sim/level/levelRules.ts`), values in `LN/rules.ts` | Values: missions 1.9b |
| 1B Behaviour switches keyed on level | DECIDED | Seam decision; `LevelRules` data or declared hooks, owners checked by `tests/shared/architecture/` | none |
| 1C Set pieces inside shared systems | FIXED | Hangar (`L10/hangarBoundary.ts`), Mega (`L10/mega/`), L4 approach (`L4/approachOrders.ts`), L8 gates, L3 deck spots (`L3/rules.ts`) all live in packages; shared calls are declared seams | none |
| 1D Loader ternaries, literal motorbike, L1 names for the shared brain | FIXED | `prepareLevelLayouts`, `installWorld`; motorbike in `L10/index.ts:64`; `HumanBrain`, `campaignTuning` | L1's own table is still called `l1v2` |
| 2.1 Six "move to target" implementations | FIXED | One driver: `steering/steer.ts:97`. `steerHuman`, `seek`, `walkNpc`, followers and Mega only set goal, options and motor | none |
| 2.2 Seven follower systems | FIXED | See missions 1.2. Slots in `followers/formations.ts`, pace in `followers/pace.ts` | none |
| 2.3 Six layers that move bodies | OPEN | Still separate: `bodies.ts` depenetrate, `CharacterSeparation`, `followerClamp`, `SolidRegistry.commit` (rolls back), knockback, hull separation. Order is now named and documented (`core/SimPhase.ts:7-32`) and each has its own job, so not MAJOR | Large if merged; small if the layering is recorded as intended. No decision found |
| 2.4 Fourteen unstick routines, 22 ring searches | FIXED | `steering/Unstick.ts` (escape, clear spot, forward cell, nudge, one back-off), one `watchStall`, one `core/findClear.ts` | Five purpose-built 16-ray loops: `bodies.ts:30`, `companion.ts:177`, `squad.ts:62`, `Respawn.ts:69`, `L8/arenas/tactics.ts:302` |
| 2.5 Population cap arithmetic | FIXED | One owner, `population/PopulationBudget.ts`, with named reservations and one turning count | none |
| 2.6 Nav grid variants without one fan-out | FIXED | `world/NavSet.ts` `setBlocker`; the second class is now `WalkGrid` | none |
| 2.7 Timer rebase and pooled reset by hand | FIXED | `core/ticks.ts`; pool reset from a factory record (`pool.ts:55-118`) | none |
| 2.8 Small helper duplication | OPEN | Shared `dist`, `ticks`, `isLiveInfected` exist. Private distance copies remain in `interact/Pickups.ts:44`, `npc/defence.ts:18`, `steering/corpseDetour.ts:15`, `bot/Walker.ts:6`, `bot/helpers.ts:10` | Small |
| 3a Largest files and functions | FIXED | InfectedSystem is 19 modules, largest 700 lines; `updateAlly`, `Damage.apply`, `commit` and the others are under the 100-line lint error | none |
| 3b Comment novels in shared sim | FIXED | 88 to 26 history tags in ai, outbreak, npc, steering and followers; incident coordinates are gone from the cited places | Level files: missions 3.4 |
| 3c Special cases for single observed bugs | FIXED | Stuck fallbacks went into the steering core; L5 contact bookkeeping is `L5/contactObservation.ts` (declared); id epochs are gone | none |
| 3d Dead code and test fixtures in production | OPEN | All named dead functions and the `tests/fixtures` imports are gone. `loadComposition` still calls `loadScenario('survivor')` and overrides it (`SimWorld.ts:436`) | Small |
| 3e Legacy crow, cat and perch features | OPEN | No level spawns `infected.crow` or `infected.cat`; `data/infected.ts:224-225`, `Flock.ts`, perches and the 60-float array per pooled record (`pool.ts:93`) remain. The product check the audit asked for is not recorded | Small, needs an owner decision |
| 4.1 Shared A* budget in `active` order | FIXED | `nav/PathQueue.ts`: per-request allowance, overflow served by waiting time | none |
| 4.2 Shared resumable search state | FIXED | Caller-owned `PathSearch` (`nav/SearchState.ts`) | none |
| 4.3 Global RNG streams | FIXED | `agentRng(e)` per agent (`world/AgentKeys.ts`), keyed one-shot streams elsewhere | none |
| 4.4 Entity ids as gameplay input | OPEN | Infected use agent keys. Still id-based: `Allies.ts:257,406`, `AllyTactics.ts:125,133,229`, `farRoute.ts:37`, `companion.ts:126`, `AlphaSupportMoves.ts:125`, `alphaTypeFor(…, entity.id)` (`pool.ts:279`). `determinism-inventory.md` lists ally and follower sites as pending | Small, but changes fingerprints |
| 4.5 Order-dependent iteration | OPEN | Separation still consumes unsorted bucket order, sequentially (`CharacterSeparation.ts`, `separationPasses`) | Medium; deterministic per run, so an edit-sensitivity issue |
| 4.6 Global crowd-size thresholds | FIXED | Flow field chosen by goal distance, passes by local neighbours (`routing.ts:53`, `CharacterSeparation.ts:425`) | none |
| 4.7 Quality tier changes the simulation | FIXED | PO 11-30; no tier read in ai, population, npc or outbreak code | Equality was not re-run here |
| 4.8 Implicit tick order | FIXED | One pipeline table with named slots (`core/SimPhase.ts`) | `MegaPursuit.ts:105` uses `SimPhase.ai - 0.05`, listed in the table |
| 4.9 Repeated O(n·m) scans | OPEN | `followerInCombat` is uncached and called in `band.ts:81`, `defence.ts:62,107` and `L5/hooks.ts:36`; `PopulationBudget.living` and `turning()` loop on every `room()` call | Small: per-tick cache |
| 4.10 Chaotic rows judged on one seed | OPEN | Agents are decoupled. Two-of-three seeds only for L5, L7 pace and some L3 rows; others use one seed, and `cleanup-program.md` (F5d) records L7 flipping on a 1e-5 m change | Medium, checker work |

## 3. render-qa.md

| Finding | Status | Evidence | What remains |
|---|---|---|---|
| A1 Per-level cases in shared views | FIXED | `LevelPresentation` and `LevelViewConfig` (`src/presentation/`); the cited chains and coordinates are gone | none |
| A2 Hand-wired props views | FIXED | `LevelViews` registry (`src/levels/views.ts`) and `render/game/LevelSceneViews.ts` | none |
| A3 Id-keyed caches without a lifetime rule | FIXED | `EntityStore.restoreEpoch` and `render/EntityCache.ts` across the views; most remaining id maps are rebuilt each frame or keyed by attack id | One persistent map bypasses it: `L10/views/index.ts:246` (toy mesh); no fault seen. `StaticCorpses` clears its map on restore itself (`clearBodies`) |
| A4a Two vehicle occupant stores | FIXED | `render/characters/OccupantStore.ts` used by EntityAssets and VehicleView | none |
| A4b Two vehicle LOD stores, copied corpse probe | OPEN | `EntityAssets.vehicleVariants` (`:105,296-347`) and `VehicleView` `variants` (`:270-349`); `drawnCorpses` has the same body in `CrowdView.ts:668` and `CivilianBatch.ts:414` | Small to medium |
| A4c Three objective derivations | FIXED | See missions 1.6c | none |
| A5 Dense files, QA hooks in views | FIXED | GameView 970 lines, Hud 887, no function over 100 code lines; `__QA_HOOKS__` in render only in `CrowdFigureProbe.ts` | none |
| A6 Dead render files | FIXED | All five files deleted | none |
| B1a Combat thresholds in 4-7 places | FIXED | `LN/targets.ts` through `acceptance/targets.ts`, read by both evaluators; document checked in the gate; L5-05, L7-05 and L8-06 have one definition | none |
| B1b Global thresholds as literals | OPEN | `globalTargets.followerPace.ratio` exists, yet `0.95` is typed again in `census.ts:219`, `levels/registry.ts:85`, `followerPace.ts:82`, `report.ts:137,167`; the kiting floor `2` and `0.95` in `report.ts:41`; wait share `0.1` in `census.ts:203` | Small |
| B2 Two acceptance systems for the same rows | OPEN **MAJOR** | Observer and simulation runs are shared (`SimObserver`, `stageJobs.ts`). Verdicts are still computed twice: `accept/sharedRows.ts` and `threat/verdict.ts` + `report.ts`. They differ on G-13: sharedRows uses the median of humans only (`:128-131`), the threat side uses the median of all followers including the corgi (`accept/observer.ts:586-587`), with its own constant (`census.ts:217-220`). The program's target was one evaluator (`cleanup-program.md:26`) | Medium: one verdict function per row, used by both outputs |
| B3 Receipt hashes void everything | FIXED | Per level and per layer (`accept/probe.ts:63-88`); status sheet has a machine-rows section | An observer edit in one level still changes `observerHash` for all |
| B4 Test count cap, mega-cases | FIXED | Time budget only (`test-budget.mjs`); the four files now have 22, 11, 21 and 45 cases; tools with `node:assert` fell from 433 to 42 | none |
| B5 No gate command, flakes, redundancy | FIXED | `npm run gate` (`tools/qa/gate/run.ts`): exit codes, JSON summary, named retries, one public build; frame limit moved to `tools/perf/frame-hitch.ts`; matrix filter in one file; partial-level flag gone | Git-ignored `epics-pipeline/gate89-92.sh` and old logs still lie on disk |
| B5b Mac and Linux results differ | FIXED | `core/deterministicMath.ts` with a lint ban on host math | Recorded 60/60 match not re-run here |
| B6a One-off tooling | FIXED | 1,939 to 845 tool code files. Static scan: about 127 files are neither reachable nor named in docs, mostly Blender and asset builders, which the audit set aside for a separate review | That separate asset-tool review |
| B6b `docs/reports` size | OPEN | 987 MB in 7,274 tracked files (1,059 MB in 8,020 at the audit commit, including `tests/fixtures/reports`, which is gone). PO 11-05 approved archiving outside git; not done | Medium, repository hygiene |

B7 and the ranked moves of all three audits are covered by the rows above.

## OPEN items by importance

1. **MAJOR** missions 1.6a: L8 boarding text has two owners and hides the PO's "who is missing" line. Small.
2. **MAJOR** render-qa B2: two verdict calculations for the same acceptance rows, with different G-13 medians. Medium. Do B1b with it.
3. missions 1.9b: L7 Alpha HP, L10 pounce range, L9 Mega HP. Owner decision, then small.
4. missions 1.6b: runtime anchors and L8 step fields written into the mission definition. Medium.
5. sim-core 4.4, 4.5, 4.10: remaining id staggers, bucket order, one-seed rows. Small to medium, moves fingerprints.
6. missions 1.7b, 1.7c, 4.1/4.2: L9/L10 caps, emergence queue, inline numbers. Small to medium.
7. sim-core 2.3: record the body-movement layering as intended, or merge it.
8. render-qa A4b, missions 2b, 2c, sim-core 2.8, 4.9: small duplicates and uncached scans.
9. Deletions: missions 3.1, 3.2, 3.3, sim-core 3d, 3e (3e needs an owner decision).
10. missions 1.4d, 2e, 3.4, render-qa B6b: inline L8 defaults, id registry, comment history, report archive.

## Progress after the ledger

- 1.6a (MAJOR) fixed 2026-12-07: `zoo/escape.ts` is the only owner of the L8 boarding line; the presentation shows it for the escape and depart steps. The test in `tests/engine/vehicles.test.ts` reads the text the player sees and fails on the old code.
- B2 (MAJOR) and B1b fixed 2026-12-07 (lane audit-qa): follower pace and wait, announced cohorts and attack rates have one evaluator each in `tools/qa/accept`, used by both views; thresholds come from `targets.ts`. G-13 uses the median of human followers only (orchestrator decision). **No MAJOR row is open; 23 others are.**
- Merge gate: the suite now includes `tests/tools`; three fingerprint-gate tests had been failing there unnoticed.
- The other open rows follow as closed lists, one lane per area, after the lanes that are running now. No new review round.
- B6b fixed 2026-12-07: 6,156 raw evidence files (862 MB) moved to the archive outside git and checked by SHA-256; `docs/reports` is 82 MB (`docs/reports/README.md`). Git history is not rewritten.
- sim-core 2.3 DECIDED: the six layers that move bodies stay separate. Each has its own job and their order is fixed and documented in `core/SimPhase.ts`; merging them would be a rewrite of the crowd feel with no concrete defect behind it.
- sim-core 3e DECIDED: no level spawns the crow or cat enemies, so both archetypes, the flock code and authored perches are deleted (lane audit-structure). The `perched` state stays: the L8 animals use it.
- missions 1.9b DECIDED (corrected): the L7 Alpha health factor stays, because the PO asked for stronger Alphas in L7 on 2026-11-08 and L7-04 requires 450 HP; the 2026-11-09 rule covers ordinary zombies. The pounce range belongs only to the dog, and every dog now uses the L10 value of 8 m. Mega health is one shared value (3000).
- Running: audit-neutral (11 rows), audit-behaviour (1.9b, 4.4, 4.5), audit-seeds (4.10). Next: audit-structure (1.6b, 1.7c, 2e, 3e, 3.4, 4.1/4.2) after audit-neutral merges, because they edit the same level files.
- audit-neutral merged 2026-12-07 (60/60 fingerprints identical). Fixed: missions 1.4d, 1.7b, 2b, 3.1, 3.2, 3.3, sim-core 2.8, A4b corpse probe, and 2c as far as the code is the same. DECIDED, kept: A4b vehicle caches (two views, different vehicles), sim-core 3d (the survivor start-up creates state and RNG draws every level depends on), sim-core 4.9 (the values change within a tick, so a per-tick cache would be wrong).
- **Open now: 10 rows.** audit-behaviour 1.9b, 4.4, 4.5 (reviewed); audit-seeds 4.10; audit-structure 1.6b, 1.7c, 2e, 3e, 3.4, 4.1/4.2. Then every level is re-measured.
- audit-seeds merged 2026-12-07: sim-core 4.10 fixed. Rows that depend on a bot run carry `basis: 'course'` where they are defined and need two of three seeds; targets are unchanged. **Open now: 9 rows** (audit-behaviour 3, audit-structure 6).
- audit-behaviour merged 2026-12-07: 1.9b and 4.4 fixed. 4.5 DECIDED: the sorted separation order made the L5 shutter crowd snap more often, so the current order stays.
- audit-structure merged 2026-12-07: 1.6b, 2e, 3e and 4.1/4.2 fixed; 1.7c fixed for the door rule and distances (L4 keeps its own queue, which follows different rules). 3.4 DECIDED: comments that name a PO request, an acceptance row or a measured reason stay.
- **No row of the original audits is open.** Each is fixed or DECIDED with its reason above. Last step of the program: every level is re-measured against its acceptance targets.

## Re-measurement (2026-12-07/08)

Every level was measured on 1c113af1, compared with the status before the cleanup (1328304a, 2026-12-01), repaired, and measured again with the repairs (`docs/qa/acceptance-status.md`). Differences were judged over 10 to 20 seeds per version, not on the three acceptance seeds.

Regressions caused by the cleanup, all fixed with a test or a shared rule:

| Regression | Cause | Fix |
|---|---|---|
| L1: the technician left the lab behind the staff; one infected could stay stuck in the doorway | emerging bodies became solid in every level (d69fbf0b) | staff start behind the technician; `tests/engine/l1-lab-exit.test.ts` |
| All levels: infected stepped back and forth in front of narrow doorways | the merged steering driver braked only at the final goal (d4b39a9a) | `waypointBrake` for both infected brains; `tests/engine/infected-doorways.test.ts` |
| Threat check: L3-08 judged against the old cap of 100 | a second copy of the rule | `L3/survivalVerdicts.ts`, used by both checks |
| Threat check: follower pace asked for entity ids that had moved | ids written into the L5, L7 and L8 probes | a required number of measured people |
| L8-02 expected the marker at tick 1 | play starts at tick 2 since worlds are prepared before begin | the first observed marker |

Machine rows that fail now: G-13, G-22, L3-06, L4-07 and L5-08 also failed on 2026-12-01. L5-05 and L6-07 passed then on lucky seeds: over ten seeds the old version missed them in most runs too. L3-02 fails because one infected of a wave is not admitted in about one run of ten, on main as well. L4-07's first attack is slower than on 2026-12-01 (median 11.4 s against 10.8 s, more slow runs), partly because panicking civilians now run away as intended. These are level tuning and stay on the game list; L10-11 passes now.

## Follow-up on the rows that still failed (2026-12-08)

The first closing statement came too early: following up the failing rows found further defects. Fixed, with every level measured again (`docs/qa/acceptance-status.md`):

| Defect | Cause | Fix |
|---|---|---|
| A survivor could stay in a room for good and the level waited (L5, 1 run in 20) | only infected walked out of pockets the route grid cannot leave | followers do too, through the pocket cell that has an exit; `tests/engine/follower-pocket.test.ts` |
| L4: the breach Alpha pushed against standing wire beside the gap | one fallen segment opened the whole site for the crossing code | the way in must be clear, else through the site's real mouth |
| L8: the announced trumpet group had two infected; fence groups lost members | fixed count of two; unsafe spots dropped without replacement | three infected, spare spots along the fence, retry without an entry point |
| L9: a road group stood 5.7 m from the detour (target 20 m) | road redrawn on 2026-11-22 | back on the road, 27 m away |
| Checks: L3 wave size after a death, follower pace of people found late, one-seed residents in L6, the threat self-proof | counted bodies instead of slots; compared different stretches; stale fixtures | fixed, the self-proof runs in the suite |

Failing machine rows: G-13 (tail of the L8 line, Dale in L5), L3-06, L4-07, L5-05, L5-08 and L6-07. The PO decided on 2026-12-08: L5-05, L3-06 and the L5 pace by the mean of ten runs, lower L6-07 targets, L4-07 tuned in the level.

**No audit row is open.** The remaining rows are level tuning with a decision for each, except the L8 line, which is on the game list.

## Final check before the release (2026-12-08/09)

The nightly tests had not been run in full during the cleanup. Running them found 14 failures, triaged against the version of 2026-12-01 (1328304a). Fixed in the game:

| Defect | Cause | Fix |
|---|---|---|
| All levels: an infected could stand still for good after leaving a pocket | the escape step waited for a start cell at full body width | it walks the checked way out (`src/sim/steering/steer.ts`) |
| All levels: wide infected stalled on the narrow fallback grid | it kept that grid after stalling | back to its own grid at once (`src/sim/ai/infected/routing.ts`) |
| Two registries for what blocks sight | `Toys` and `Outbreak` each kept a list | one, `systems.infected.hearing.los` |
| L8: way around the flamingo pen; a cleared pen could shut the player in | missing corner fences; two gate rules | fences added; one `gateContext()` for barriers and views |
| L9: the Mega Alpha jumped 4 m when leaving the wreck; late evacuees missed the trucks | the wreck pushed it; walkers not driven in the bridge ending | attached to the wreck until its leap; walkers driven to the end |
| L10: 4 of 10 final attackers wandered off | the charge gave them no target position | `charge()` sets it |

Verified on 2bf3af72: suite 541 passed, L1 to credits in one piece, simulation identical on Linux and Mac, all ten levels measured. The status sheet carries that revision; 617a9919 only corrects the threat audit's wave size for L6 service doors (one infected each, L6-06) and renews the fingerprints.

Machine rows that fail: G-13 (tail of the L8 line), L3-06 (an officer follows at up to 6.7 m, limit 6) and L4-07 (short paths). L5-05, L5-08 and L6-07 no longer fail. Three nightly art checks fail with the same entries as on 2026-12-01 (LOD fidelity 60, asset inventory 14, placement against solids 9). All of these are on the game list.

## Closure of the remaining machine rows, 2026-12-11

All three machine rows that failed above are fixed and merged; main e9115e99:

| Row | Fix | Merge | Measured |
|---|---|---|---|
| L3-06 | L3 squad pace as numeric `squadPace` data (catch-up scale, calm second row), `waypointBrake` from L3's travel strategy | 0eadc6a8 | PASS clauses, row NOT CHECKED (browser) |
| G-13 | L8 line keeps even 0.9 m rows, regroup beyond 14 m | 23734cfe | PASS clauses, row NOT CHECKED (browser) |
| L4-07 | census counts legal detours of any length and recent attackers (PO 2026-12-09), and inflates the parked convoy like the AI grid (it was padded twice for bodies ≥ 0.45 m) | 44b9f552 | 3/3 seeds, both tiers, 97.6–100 % |

Machine verdict on the status sheet: no fresh failing clause. Full suite on main 44b9f552: 542 passed, 1 skipped. An Opus review of `0eadc6a8^1..main` found no major finding (one catalogue wording nit, fixed in e9115e99). **Audit program closed: 0 MAJOR open.**

## PO decisions, 2026-12-11

- L4 fence climbing: parked (branch `lane/l4-climb` 9bbf3acf, report docs/reports/l4-climb/README.md). The code cleanup counts as done without it.
- Nightly art checks (LOD fidelity 60, asset inventory 14, placement vs solids 9; same entries as on 2026-12-01): asset work on the game list, handled in a separate asset lane; they do not block the cleanup.
- Nightly on main 4b886395: campaign L1 → credits PASS; sim-budget (determinism + tick budget) PASS on the Mac (the cx33 runner exceeds its 600 s limit even alone).

**Cleanup goal closed.**

## Row-by-row check, 2026-12-11

Each of the 74 ledger rows was matched to its final entry. The 48 rows FIXED or DECIDED at ledger time stand as written. The 26 rows OPEN at ledger time are resolved:

- Fixed: 1.4d, 1.7b, 2b, 3.1, 3.2, 3.3 and 2.8 (audit-neutral); 1.6a (MAJOR); 1.6b, 1.7c, 2e, 3e and 4.1/4.2 (audit-structure); 1.9b and 4.4 (audit-behaviour); 4.10 (audit-seeds); B2 (MAJOR) and B1b (audit-qa); B6b (archive).
- Fixed in part and DECIDED for the rest: 2c ("as far as the code is the same"); A4b (corpse probe fixed; vehicle caches DECIDED: two views, different vehicles).
- DECIDED, with the reason in the entry: 2.3 (body layers stay separate, order documented), 3d (survivor start-up), 3.4 (comments that cite a PO request or a measured reason stay), 4.5 (sorted order made L5 snap more often), 4.9 (per-tick cache would be wrong).

0 rows open.

## Final whole-codebase review, 2026-12-12

An Opus review of the whole codebase (major findings only, ledger rows excluded) reported two:
1. Shared audio named L6's music bank for L10's pursuit band, so two owners declared one fact. Fixed: L10 declares `levelCues: ['cure.recording']` (L10 view seam) and AudioService loads the bank each cue lives in. The fix also exposed a live bug: the cure recording was composed at module load, before the L6 stem registered, so it had no bank and never played. Stock-alias cues now compose on first lookup; a regression test covers it. The eager first-level music bank moved to AudioRegistry, and data no longer imports sim.
2. Two copies of "route start cell" in steer.ts and gridQueries with different reach. Merged into one function with an explicit `reach: 'near' | 'wide'`. Both reaches are load-bearing: a wide walk-out guard strands L4's outside-wire attackers (l4-contact), and narrow planning changes L3/L4 play. Behaviour is identical to before (60/60 fingerprints).
Verification: full suite 544 passed / 1 skipped (default + architecture), 60/60 fingerprints identical.
Post-fix review 2026-12-12 (Opus, diff 0f1065c8..c731fcf4: art, layout generators, final review fixes): no major findings. Checked: audio bank loading, cue-alias caching, start-cell reach, generator default switches, layering, seams, typecheck.
