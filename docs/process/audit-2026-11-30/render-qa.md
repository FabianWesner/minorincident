# Audit: render/UI and QA/tooling cost (read-only, 2026-11-30, main ac914c85)

Method: file/line census, grep, and a static reachability pass over `tools/**` (roots: package.json scripts, root configs, everything in `src/` and `tests/`; edges: relative imports and repo-path mentions). Nothing was run except read-only shell. "Unreachable" means no npm script, test or src file leads to it; manually invoked CLIs show up as unreachable too, so the delete lists below name a keep-set. Raw lists: `dead.json` / `live.json` next to this file.

## 0. Headline numbers

| Area | Files | Lines |
|---|---:|---:|
| `src/` (the game) | – | 98,133 |
| `src/render` + `src/ui` + `src/assets` | 212 | 32,386 |
| `tools/` (code files) | 1,939 | 128,496 |
| – reachable from scripts/tests/src | 324 | 32,944 |
| – unreachable | 1,615 | 95,552 |
| `tests/` | 84 | 15,915 |

- Tooling is 1.3x the size of the game. 74 % of it (95k lines) is not reachable from any script or test.
- 1,326 of the 1,615 unreachable files were touched by exactly one commit: written once, never maintained.
- Git history starts 2026-11-05 (rewrite) and holds 6,805 commits in 25 days.
- Acceptance: 180 rows in `docs/qa/level-acceptance.md`; status sheet says PASS 36, FAIL 4, NOT CHECKED 140 (106 of those are "browser-visual", i.e. not machine-checkable). `tools/qa/accept` is 295 files / 18,162 lines for that result.

## A. Render / UI

### A1. Per-level special cases live inside shared views (main inconsistency source)

Count of per-level branches (`state.lN`, `scenario === 'LN'`, `def.lN`, `mission.lN`): GameView 55, Hud 29, InteractionView 22, VehicleView 11, EntityAssets 6, HealthBars 5, MissionUI 9.

Three different shapes for "level-specific state" are read by the views:
- `world.missions.state.l1 … l6` (plain state bags), e.g. `src/render/GameView.ts:829, 840, 861, 929, 1367-1377, 1431, 1474`
- `world.missions.l8 / .l9 / .l10` (controller objects), e.g. `GameView.ts:832, 838, 905, 1105`; `src/ui/Hud.ts:332-334, 360, 376`
- `world.l7Encounters`, `world.l7Departure` (on the world, not the mission), `GameView.ts:838`, `Hud.ts:739`

Because there is no common interface, the same concept is re-asked per level with `??` chains:
- story bubble: `l1.say ?? l2.say ?? l6.say` (`Hud.ts:814`)
- alarm cue: `l7Encounters.alarm ?? l5.alarm ?? l6.alarm` (`Hud.ts:739`)
- seated in a scripted vehicle: `l2.seated || l4.seated` (`GameView.ts:829`), again `l2.seated` at `GameView.ts:1275, 1278, 1365` and `VehicleView.ts:562`
- cinematic camera: `l9.cameraPose() ?? l8.cameraPose() ?? l7Departure.cameraPose()` (`GameView.ts:838`)
- indoor/cellar test: `GameView.ts:801-802` (L4 `descendAt` vs L5 `phase === 'cellar'`)
- shader warm-up list of level names: `GameView.ts:445`
- hard-coded world coordinates in the frame loop: `GameView.ts:889` (`x >= 195`, L3), `GameView.ts:1284` (`x >= 2990 && x <= 3025`, L10)

A feature added for one level (say bubble, alarm, seat, camera shot) is therefore not available to the others until someone extends the chain. That is the "not consistent through the levels" effect in code.

Suggested shape: one `LevelPresentation` interface the mission exposes (`say`, `alarm`, `seated`, `cameraPose`, `indoor`, `hudLines`, `keepWhole`), implemented per level next to the level logic; views read only that.

### A2. Per-level props views: 8 classes, 5 hand edits each in GameView

`L2Props` (167), `L2RescueProps` (115), `L3Props` (98), `L8Gates` (88), `L8FlamingoLandings` (52), `L9Props` (202), `L10Perimeter` (59), `MilitaryPerimeter` (L4). All are `Group` + `update()` + `dispose()`, but each is wired by hand: import (`GameView.ts:30-35`), field (`:124-129, :201`), construction (`:321, :353-357`), update (`:1156, :1217`), dispose (`:1542-1550`). `update` signatures differ (`()`, `(alpha)`, `(world)`). L1, L5, L6, L7 have no props view; their specials sit inline in GameView/InteractionView/Hud (L6 gates and hatches: `InteractionView.ts:109, 416-482`; L5 survivors/metro: `Hud.ts:648-779`).

Fix: a `levelViews: Record<LevelId, (ctx) => LevelView[]>` registry and one loop for create/update/dispose. About 40 lines out of GameView and every new level set piece becomes a one-file change.

### A3. Id-keyed caches: about 60 maps in 30 files, no shared lifetime rule

Entity ids are reused after an in-place checkpoint restore. Commit `0904073f` (2026-11-30) patched this per view with ad hoc "owner" strings: `ActionView.ts:457`, `InteractionView.ts:45, 57, 174`, `HealthBars.ts:84, 95, 226`, `VehicleView.ts:359`, plus EntityAssets, NpcView, GameView. Each view invented its own key (archetype; `actionId|survivorOnly|reachM`; `interactionOwner(e)`).

Still unguarded `Map<number, …>` caches keyed by entity id (same bug class): `CrowdView.ts:123, 142, 162`; `vfx/Vfx.ts:98-116` (6 maps); `characters/CrowdLocomotion.ts:59-61, 107-117` (7 maps); `MotionPresentation.ts:11`, `MotionPhase.ts:4`, `GaitPhase.ts:6`, `CrowdPosePalette.ts:22`, `AnimalMoves.ts:46-47`, `AlphaMoves.ts:32`, `InfectedMoves.ts:14`, `CorpseLayout.ts:145, 163`, `StaticCorpses.ts:42`, `PickBodies.ts:15`, `npc/RoutineProps.ts:18-21`, `vfx/Blasts.ts:80-82`, `vfx/VehicleFeedback.ts:10`, `CrowdVisibility.ts:10`. There is no restore epoch in `src/` (grep for `restoreRevision|epoch|onRestore` finds nothing).

Fix at the root: the world bumps a `restoreEpoch` on in-place restore; one small `EntityCache<V>` helper (get/set/drop + clear on epoch change + optional owner key) replaces the hand-rolled maps. One place to get right instead of 60.

### A4. Duplicated view code

- Two vehicle renderers with the same cache set. `EntityAssets.ts:59-72` (`records`, `vehicleVariants`, `pending`, `passengers`, `passengerLoads`, `passengerSeats`) vs `VehicleView.ts:34-57` (`records`, `variants`, `pending`, `occupants`, `occupantLoads`, `occupantSeats`). Both load `VehicleOccupant` copies and seat them (`EntityAssets.ts:215-238`, `VehicleView.ts:69-97, 371-400`). `BicycleView.ts` (346) is a third. Scripted vehicles (L4 convoy/tank/heli, evac passengers) and drivable ones should share one LOD/occupant store.
- Two crowd renderers repeat probe/corpse plumbing: `CrowdView.ts:1097-1098` and `npc/CivilianCrowd.ts:514-518` (`deadFeet` + `drawnCorpses()`), same pattern at `CrowdView.ts:737` / `CivilianCrowd.ts:227`.
- Two objective trackers compute the same text. `Hud.ts:418-426` and `MissionUI.ts:128-132, 174` both derive active objective, the L1 "done" tick (identical expression), the L3 deadline, `distanceAnchor` (same L3 special case) and the distance. `Hud` owns `hud-tracker`, `MissionUI` owns `mission-tracker` + map + marker; `ObjectiveMarker.ts:24-29` adds a third copy of the anchor selection (L3 route, L4 cellar door, L5 metro). A wording or anchor change needs 2-3 edits and can drift.

### A5. File size and density

| File | Lines | Chars | Lines > 200 chars | Longest line |
|---|---:|---:|---:|---:|
| `src/render/GameView.ts` | 1,593 | 127k | 55 | 833 |
| `src/render/CrowdView.ts` | 1,144 | 104k | 60 | 1,595 |
| `src/ui/Hud.ts` | 842 | 67k | 25 | 529 |
| `src/render/VehicleView.ts` | 590 | 48k | 25 | 1,255 |
| `src/render/InteractionView.ts` | 545 | 47k | 25 | 525 |

`GameView.updateFrame` runs from `:1150` to `:1410` (260 dense lines); `Hud.update` from `:309` to `:637`. At normal formatting GameView is about 2,100 lines. Multi-statement lines make diffs and merges hard: two lanes touching one line conflict, and playbook notes record repeated merge-interaction breakage.

`__QA_HOOKS__` appears 53 times in render/ui (19 in GameView), 23 files in `src`: test probes are compiled into view classes rather than attached from outside.

### A6. Dead code in `src/render`, `src/ui`, `src/assets` (small)

No importer in `src`:
- `src/ui/MegaRing.ts` (20 lines, no reference anywhere)
- `src/render/characters/ProceduralAnimator.ts` (2-line compatibility re-export, no reference)
- `src/render/characters/infectedEyes.ts` (21; only `tools/qa/e25-extra-audit.ts`, itself unreachable)
- `src/render/characters/proneDeath.ts` (138; only three unreachable tools)
- `src/assets/viewer.ts` (211; no html or import references it; check before deleting)

About 390 lines. The render side has little dead code; its cost is the special-casing above.

## B. QA / tooling / process

### B1. One design change, many places

Example: the passive attack floor for a level (row L4-07, "first attack ≤ 10 s, ≥ 6/min, reach ≥ 90 %"):
1. `docs/qa/level-acceptance.md:179` (prose target)
2. `tools/qa/accept/evaluate.ts:19-29` `attackRows` (`first: 10, rate: 6, reach: 90`)
3. `tools/qa/threat/report.ts:28-44` `specs` (`floor: 6`, `floor: 90`)
4. `tools/qa/threat/criteria.ts:17-19` (literal `≤10 s`, `<= 10`)
5. `tools/qa/threat/phases.ts:10` (row label)
6. `tools/qa/accept/l4-scope-proof.ts:21-25` (asserts on the clause text)
7. `docs/qa/acceptance-status.md` (regenerated)

The two tables (2 and 3) already disagree: L8-06 is measured on `phase/breached` with rate 4 in `evaluate.ts:28` but on step `escape` with `totalAttacks ≥ 4` in `threat/report.ts:42`; L5-05 and L7-05 are per-minute rates in one and totals in the other.

Other duplicated data:
- Opening arsenal per level: `src/data/levelStartWeapons.ts:10-15` and again `tools/qa/accept/evaluate.ts:93-103` (`startSets`).
- L3-11 band `3–40/min`: `threat/criteria.ts:31` with the comment "keep this summary aligned with the authoritative acceptance evaluator".
- Follower pace `≥ 0.95`, G-22 `≥ 3 members / 20 s`, pickup `1.5 m / 2.2 m`, run-out `300 ticks`: literals in `evaluate.ts:57-58, 76, 107, 125-127`, not read from `src/data`.
- Wave names as regexes in the checker: `evaluate.ts:119-120` (`market-ambush|station-0|war-0@|…`). Renaming a wave silently drops its clause.
- `tools/qa/accept/audit.ts:132-141` asserts that `src`/`specs` and the acceptance text are unchanged since a base receipt except one named L4-07 sentence: a lane-specific lock left in the tree.

Today's commit `5039b5aa` changed the L4 death target in the doc only; no checker moved with it, so doc and checkers can already differ.

Fix: one typed `acceptance/targets.ts` (per row: level, phase, metric, floor/ceiling, tier, policy) imported by both the evaluator and the report; the markdown table is generated from it (or the reverse), never typed twice.

### B2. Two acceptance systems measuring the same thing

- `npm run qa:threat` → `tools/qa/threat-audit.ts` (250) + `tools/qa/threat/*` (24 files, 2,547 lines: `observer.ts` 760, `proof.ts` 380, `kiting.ts` 271, `waves.ts` 210).
- `npm run qa:accept` → `tools/qa/accept.ts` + `tools/qa/accept/*` (295 files, 18,162 lines: `evaluate.ts` 800 lines / 91 KB, `fixtures.ts`, `edge-fixtures.ts`, `battery-fixtures.ts`, `observer.ts` 353, `report.ts` 305, `proof.ts`).

`accept/probe.ts` embeds the threat observer result, then `evaluate.ts` re-derives the same attack/reach/wave verdicts that `threat/report.ts` and `threat/criteria.ts` already print. Four observers exist (`threat/observer.ts`, `accept/observer.ts`, `playtest/threat-observer.ts`, `accept/fix53-l8-observer.ts`). Each has its own "proof" script that tests the checker itself (92 `*proof*` files, 4,542 lines).

`tools/qa/accept.ts:1-41` imports 40 receipt modules named after the lane that produced them (`fix55-*`, `sweep-c3/c4/c5-*`, `*-r10`) and reads evidence from lane folders (`docs/reports/fix65-c`, `docs/reports/sweep-c5/L9-04`, `accept.ts` L9 line). The permanent checker is a stack of lane leftovers; only 98 of the 295 files are reachable from it.

### B3. Receipt hashing makes every edit invalidate everything

`tools/qa/accept/probe.ts:36-39`: `sourceHash` = hash of all tracked files in `src`, `layouts`, `public/assets/layouts`; `observerHash` = all of `tools/qa/threat` + `tools/sim-runner`. Plus `fixtureHash` (`fixtures.ts:32`), `checkpointHash` (`checkpoints.ts:14`) and `browserHash` (`browser.ts:12-16`, includes every `tools/playtest/*.ts`).

Effect: a CSS or HUD text change voids all L1–L10 native and browser receipts; a checker edit drops reports silently (lessons-learned line 412: coverage fell 102 → 53 of 180 after a checker merge). Browser-visual rows can never stay PASS across a batch, which is why 140 rows sit at NOT CHECKED. Per-level hashing (level data + shared sim, not UI/render for native rows) would keep most receipts valid.

### B4. The test budget pushes checks to the wrong places

`tools/qa/test-budget.mjs:13` caps the suite at 150 cases / 45 files. Current state: exactly 150/150 and 45/45 (`test-results/timings/test.json`).

Consequences seen in the tree:
- Mega-cases. `tests/engine/vehicles.test.ts`: 2 cases, 297 `expect`, 1,210 lines. `tests/engine/l4-contact.test.ts`: 1 case, 172 `expect`, 845 lines. `tests/engine/npcs.test.ts`: 3 cases, 152 `expect`. `tests/shared/render-contracts.test.ts`: 14 cases, 387 `expect`, a 2,394-char line. The first failing assertion hides the rest, and a single case cannot be run in isolation.
- Adding a check fails the gate: lessons-learned line 432 (gate 213): one new per-tier case made 151/150 and failed unit and smoke.
- Assertions moved out of the budget into `tools/`: 433 tool files import `node:assert` with 2,906 assert calls (tests have 3,706 `expect`). They run only when someone remembers the script.

A wall-time budget (already there: 240 s) controls cost; the case count only controls how assertions are packed. Dropping the case/file cap (or raising it to a non-binding number) costs nothing in runtime.

### B5. Gate: what it costs and where it flakes

There is no gate command in the repo. The gate is `epics-pipeline/gate89.sh … gate92.sh` (git-ignored, numbered copies, "reconstructed 2026-11-20 after the scratchpad copy vanished"). Verdicts are `grep | tail` on logs; lessons-learned line 400 records it printing "gate exit 0" with `scene rc=1` and a threat flag.

Steps and measured times:

| Step | Evidence | Time |
|---|---|---|
| typecheck (2 tsconfigs) + lint (src, tests, tools: 1,939 tool files) | `package.json` | not recorded |
| `npm test` (remote, fallback local) | `test-results/timings/test.json` | 125 s, budget 240 s |
| `tests/nightly/mission-interactions` (remote) | `gate92.sh` | not recorded |
| `npm run build` | `gate92.sh` | – |
| `npm run test:smoke` (builds `build:qa` and `build` again: `tools/qa/smoke.sh`) | gate logs | 129–246 s, budget 240 s |
| `npm run scene:gate` | `specs/scenes/gate-list.json`: 91 rows (doc says 62, target ≤ 8 min) | ~8–12 min |
| `qa:threat` in 2 shards + merge | `threat-shard-{1,2}/shard.json` | 119 s + 127 s |
| `test:nightly:remote` | last local record 1,200.3 s = budget failure (11-09) | ≤ 20 min |
| then: `qa:invariants`, `qa:ab`, `qa:accept`, Opus visual QA, real-input playtest, Luna | `docs/qa/regression-gate.md` | hours, partly manual |

Flakiness with evidence:
- Smoke runs at 54–102 % of its own budget; `gate131` needed 5 runs (3 with all tests failing in 0–1 ms = stale browser pool, 1 budget overrun at 245.9 s, then pass). `test-results/gate131-smoke{,2,3,4,5}.log`.
- Smoke asserts "no frame over 200 ms" (`tests/e2e/smoke.spec.ts:61`): a perf assertion in a functional gate; one 283 ms frame failed gate 209 (lessons-learned line 418).
- `tests/engine/l4-contact.test.ts` fails on the Mac "even at PROD" and passes on Linux (`gate92.sh` comment); threat audit diverges between Mac and Linux runners (lessons-learned line 407).
- `scene:gate` rows fail with "Execution context was destroyed" and pass on rerun (lessons-learned line 377).
- `qa:threat --levels X` always exits 1 (`PARTIAL_LEVEL_SELECTION`, lessons-learned line 293): a focused run cannot give a green/red answer.

Redundancy:
- The smoke script builds twice and the gate builds once more before it.
- `qa:threat` runs standalone and again inside `qa:accept` probes (same observer, same seeds).
- `scene:matrix` and `scene:matrix:remote` carry the same 957-character, 71-glob filter typed twice in `package.json`.
- `test:unit` and `test:gate` are aliases of `test`; 61 npm scripts in total.
- 18 `gate*-smoke*.log` files and other run output are kept in `test-results/`.

### B6. One-off tooling (delete or archive)

Static reachability, grouped. Counts are unreachable/total files and unreachable lines.

| Group | Files | Lines | Notes |
|---|---:|---:|---|
| `tools/qa/*.{ts,mjs,py,sh}` top level | 642 / 686 | 36,079 | prefixes: `sweep-*` 75, `l10-*` 27, `e25-*` 26, `vqa*` 37, `l9-*` 22, `v3-*` 21, `fix5x–fix7x` ~90, `release-*` 15, `r2…r31` ~60, `uat-*` 12, `s1xx/s2xx` ~35, `batch4x/51` 14 |
| `tools/qa/accept/*` | 197 / 295 | 10,015 | `sweep-c6-*` 23, `final-g-*` 11, `fix51/53/56/59/61/68/70/72-*`, `v3-*`, `*-proof.ts` |
| `tools/scenelab/*` | 168 / 194 | 9,677 | core is 26 files; rest are `l{1..10}-all-new-*`, `luna-fixes-*`, `tex-infected-*`, `polish-26-*`, `s183-*`, `s226-*`, `vfx-stunning*`, `r15-*`, `p01-*`, `*-performance.ts` |
| `tools/qa/diag/*` | 89 / 89 | 2,977 | one-off probes; 8 are named in docs/playbook (`l8-route-map.ts`, `l10-actor-trace.ts`, `l8-*-standshoot.ts`, `l8carrier.ts`, `l9bay.ts`, `l9zero*.ts`) |
| `tools/qa/{fix54,fix55,fix63,fix67,fix68,fix69,r12-l8story,r31,r32,r33,r36,r39,r42,s55-lionmotion,s59-apcvisual,decay-fallback}/` | ~80 | ~3,300 | whole lane folders |
| `tools/perf/*` | 63 / 67 | 3,729 | live: `quiet-run.sh`, `uncapped.ts`, `heap-audit.ts`, `campaign-handover-time.ts`; doc-named: `cold-load-time.ts` |
| `tools/l2 … tools/l7`, `tools/l9` | ~55 | ~1,800 | per-level `probe.ts`/`map.ts`/`at.ts`/`where.ts` clones (`tools/l3/probe.ts` vs `tools/l4/probe.ts` differ in 23 lines of 30); `_dbg.ts`, `_map.ts`, `_track.ts`, `_where.ts` in `tools/l3` |
| `tools/q249`, `tools/q257`, `tools/slim`, `tools/atmosphere`, `tools/crowdfoot`, `tools/weather-live`, `tools/motionlab`, `tools/roof-audit`, `tools/survivors-ai`, `tools/skinpilot`, `tools/playeranim`, `tools/performance`, `tools/balance` | ~110 | ~4,200 | finished experiments |
| `tools/playtest/*` | 34 / 52 | 2,694 | keep `live.ts`, `luna-play.sh`, `route-probe.ts`, `death-sources.ts` (playbook) |
| `tools/blender/*`, `tools/assets/*` | 126 / 177 | 17,326 | asset pipeline; figures now go through TRELLIS (playbook), so Blender figure builders (`tools/assets/heavy-roles.ts` etc.) are obsolete; review separately |

Keep-set that the static pass marks unreachable but is in use: `tools/ops/*` (safe-wt-remove, slim-worktree), `tools/sim-lock.sh`, `tools/playtest/{live.ts,luna-play.sh,route-probe.ts,death-sources.ts}`, `tools/qa/{make-checkpoint.ts,inject-regressions.mjs,evidence-retention.py,probe-baseline.ts}`, `tools/qa/accept/audit.ts` (if the lock in B1 is wanted), `tools/perf/cold-load-time.ts`, `tools/l4/map.ts`, `tools/l5/{map,at,trace}.ts`, the 8 diag probes above. Full doc-referenced list: 54 files (see `docref.json`).

Conservative deletable total (everything above except blender/assets and the keep-set): about 1,300 files / 70,000 lines. Lint and typecheck currently walk all of `tools/` on every gate, and every worktree carries it.

Also: `docs/reports` is 989 MB in the tree; `tests/fixtures/reports` (37 MB) is an evidence archive under `tests/`.

### B7. What slows edit → verify → deploy most (ranked)

1. No single trusted gate command; verdict by reading logs; reruns for flakes (B5).
2. Acceptance as receipts with whole-repo hashes: any change voids all rows, 140/180 rows permanently NOT CHECKED, yet the deploy rule refers to this sheet (B3).
3. Thresholds typed in 4–7 places, two evaluators that already disagree (B1, B2).
4. Per-level branches in shared views: a fix for one level is re-done or missed for others, and each needs its own visual QA pass (A1, A2).
5. Case-count test budget: checks cannot be added where they belong; mega-cases hide failures (B4).
6. Dense 1,000+ line view files with 500–1,500-char lines: merge conflicts between parallel lanes (A5).
7. 95k lines of one-off tools: lint/typecheck time, worktree size, and every new lane re-reads or re-writes probes because nobody can find the existing one (B6).
8. Platform-dependent sim results (Mac vs Linux) make "run it locally" unreliable (B5).

## Ranked top 10 cleanup moves

| # | Move | Payoff | Risk |
|---|---|---|---|
| 1 | Check in one `npm run gate` (typecheck, lint, unit, build once, smoke, scene:gate, threat) with real exit codes and a JSON summary; delete `epics-pipeline/gate8x–9x.sh`. Build once and reuse for smoke. | Dev speed: high (no log reading, no missed red). Saves 1–2 builds (~1–2 min) per gate. | Low |
| 2 | Delete/archive one-off tooling per B6 (start with `tools/qa` top level, `tools/qa/diag`, lane folders, `tools/scenelab` one-offs, `tools/l*`, `tools/q2*`). Keep the keep-set; move 5–10 useful probes into one `tools/diag/` CLI with `--level`. | ~1,300 files / ~70k lines removed; faster lint/typecheck; smaller worktrees; less re-invention. | Low (git keeps history); check the 54 doc-named files first |
| 3 | Single source of acceptance targets (`targets.ts`) used by `evaluate.ts`, `threat/report.ts`, `threat/criteria.ts`; generate the markdown rows; read counts/arsenals from `src/data` (`levelStartWeapons.ts`) instead of copying. Resolve the L8-06/L5-05/L7-05 mismatches while doing it. | One edit per design change instead of 4–7; removes silent doc/checker drift. | Medium (verdicts may shift where the two tables disagree) |
| 4 | Merge `qa:threat` and `qa:accept` into one observer + one evaluator; fold the 40 lane-named receipt modules into per-level modules; drop `*-proof.ts` checker self-tests that only guard removed code. | ~10k lines and ~200 files removed; half the sim runs in the gate. | Medium |
| 5 | Scope receipt hashes per level and per layer (sim rows: sim + level data; visual rows: render + level); stop hashing all of `src`. Split the status sheet into "machine rows" (gate) and "review rows" (PO/Opus checklist) so NOT CHECKED stops being the permanent state. | Receipts survive unrelated edits; acceptance sheet becomes usable as a deploy criterion. | Medium |
| 6 | `LevelPresentation` interface + level-view registry (A1, A2): move `say/alarm/seated/cameraPose/indoor/keepWhole/hudLines` behind one mission-level API; register props views instead of hand-wiring. | Consistency across levels; ~150 per-level branches leave GameView/Hud/InteractionView; new set piece = one file. | Medium-high (touches every level; do level by level behind the same visuals) |
| 7 | World `restoreEpoch` + shared `EntityCache` for all id-keyed view maps (A3). | Closes the stale-owner bug class in ~60 maps instead of 8; fewer invisible/wrong-model reports. | Low-medium |
| 8 | Replace the 150-case/45-file cap with the time budget only; split mega-cases (`vehicles`, `l4-contact`, `npcs`, `render-contracts`) into named cases; move the frame-time assertion out of smoke into the perf window. | Failures become readable and isolated; no more gate failures from adding a check; less smoke flake. | Low |
| 9 | One objective/tracker path: `Hud` and `MissionUI` and `ObjectiveMarker` read one `objectiveView(mission, player)` result (text, anchor, distance, deadline); unify the two vehicle occupant stores (`EntityAssets` / `VehicleView`). | Removes 2–3x edits for HUD/marker changes; ~300 lines. | Medium (visible UI; needs a HUD capture pass) |
| 10 | Format the dense view files (one statement per line), then split `GameView.updateFrame` and `Hud.update` into camera / occlusion / mission-sync / lights units; attach QA probes from outside instead of 53 `__QA_HOOKS__` branches. Remove the ~390 dead lines in A6. | Fewer merge conflicts between parallel lanes; reviewable diffs. | Low for formatting (mechanical, do it in a quiet window with no open lanes); medium for the split |

Not verified in this audit: actual wall time of typecheck/lint, `scene:gate`, `qa:accept` and `qa:invariants` (no run allowed); whether `src/assets/viewer.ts` is loaded by a dev-only entry; whether any unreachable tool is called from git-ignored `epics-pipeline/` briefs.
