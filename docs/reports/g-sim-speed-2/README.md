# g-sim-speed-2: faster sim on the crowd levels, no behaviour change

Lane `lane/g-sim-speed-2` (Opus, BUILD phase 2026-12-13), branched from `lane/g-headless-game`. Goal: make the levels
that barely gained in the first sim-speed step (L4, L7, L8, L9, L5, L10) faster without changing any result.
`CharacterSeparation.ts` was not touched (another lane owns it; ideas below).

## Result

- 20 perf commits (e8e9d50d .. f42c058e), no behaviour change: remote fingerprints 60/60 identical, QA-bot battery
  ticks identical (196 898), whole-level state-hash traces identical on all ten levels (Mac).
- Mac, whole levels (QA bot to the end), new vs base wall ticks/s: L8 1.50, L3 1.40, L1 1.33, L7 1.28, L9 1.13, L6 1.13,
  L4 1.07, L5 1.07, L10 1.05, L2 1.02 (single pairs; +-15% run-to-run noise, medians of repeated 150 s pairs below:
  L8 1.58, L7 1.30, L9 1.24, L5 1.08, L4 1.03-1.07).
- Runner: battery tick time 1032.9 -> 961.8 s; per-level runner numbers were lost (see Proof) and are left to the
  TEST-phase battery.
- L4 stayed the slowest gainer (~5%): its time is a long tail (ally rescans, contact commits, separation, sight lines,
  A*); next steps under "Ideas not done".

## How it was found

`node --cpu-prof` on the headless QA bot (150 s game time per level, `tools/headless/_bench.ts`, a scratch harness
that is not committed). tsx minifies every module onto one line, so the profiles were taken with a scratch loader
hook that transforms without minifying, and mapped back to source lines with the transform's source map. That gave
line-level hot spots instead of "file:1".

Remaining profile per level before this lane (self time, Mac):

- L8: `rehydrateFrontier` 14.9% (A* frontiers copied back into the shared workspace on every serve), `NavGrid.x`
  4.5% (2.9% from the L8 gate reachability fallback), `infectedTraits` 3.1% (corpse scans), `FollowerNavs.returning`
  ~3% (all walls scanned per follower per tick for the few crowd-only edges).
- L9: A* frontier park + rehydrate ~11% (3.6% was only copying the open heap), destruction ray tests 7%.
- L7: follower corpse detours (`corpseDetour` scanning every entity with `solidLargeCorpse`), per-follower scans of
  all infected (`fleeBiter`, `nearestThreat`), `SpatialHash.query` 5.3% (30% of it the cell `Map.get`).
- L4: allies (rescans, hearing scans over all infected), `SpatialHash.query`, static solids, the L4 per-tick
  authored orders.
- L5: `SpatialHash.query` 7.9%.

## What changed (one commit each)

| Commit   | Change | Hot spot |
| -------- | ------ | -------- |
| e8e9d50d, 8b3572cc | `solidLargeCorpse` returns false for a living body when no lifecycle hook exists (only L10's hook can make a living body solid, and it is still asked exactly as before), and looks the archetype traits up once | corpse scans: every entity, per follower, per tick |
| c5943d92 | `fleeBiter`, `nearestThreat`: distance test before the flag reads; ally hearing scan applies `Perception.hears`' own 2 m test (same operands) before `isLiveInfected` and the line of sight | O(followers x infected) scans |
| 2b741545 | **Lazy A\* frontier rehydration**: a resumed `PathSearch` no longer copies every explored cell back into the shared workspace; only cells the search touches are restored (`touchCell`, via a cell -> position table on the search). Parking writes the dirty positions and the new cells as before; a checkpoint copy takes the untouched prefix from the search itself. `canResume` reuses the table instead of building a Set. `visitSolids` reuses one `blocker:<id>` string per id | `rehydrateFrontier` 15% of L8 |
| 63a2b418 | A rehydrated search runs on its own heap array (no heap copy on rehydrate or park; a checkpoint copy still copies) | heap copies 3.6% of L9 |
| e0c38279 | The cell -> position table is `CellSlots` (Int32Array open addressing) instead of a `Map` (3x faster in a micro benchmark) | lazy restore cost |
| 4c93b4ea, 835528fe | `SpatialHash` cells in `CellTable` (Float64Array keys, open addressing, Map key equality incl. -0/NaN/Infinity) instead of a `Map`; slot from the hash's high bits | cell lookup, ~30% of `SpatialHash.query` |
| cc5bc285 | `FollowerNavs.returning` tests only the grid's `navOnly` walls, cached per grid, revision and wall count | ~3% of L8 |
| d8ed34d4 | L8 `gates.reachable` fallback reads each column's x and each row's z once (bit-identical values) | `NavGrid.x` 2.9% of L8 |
| eedee9fa | L4 per-tick authored orders read `breachLeg`/`clearingStreet`/`armyApproach` once per actor, in the order the literal first read them | 1.8% of L4 |
| 3f6bb88b | `corpseDetour` scans only the store's possible solid corpses (enclosure animals and `solidCorpse` archetypes, in store order), re-read whenever `EntityStore.revision` (membership) changes; with a lifecycle hook (L10) the whole store as before | settled corpses stay entities all level: every follower scanned the whole store per tick (~5% of L7) |
| 79f7d82e | `Pickups.armSurvivor` scans the store's weapon pickups (same cache rule; every field still checked live) | 1.4-1.6% of L7/L8 |
| bc41e40d | `AgentMotion.forced` tests states against module Sets instead of an array literal per call | 1.8% of L5 |
| dd93e73a | `Destruction` `rayBox` tracks the entry axis and builds the normal once at a hit (was `normal.fill(0)` per slab entry: 70% of rayBox) | rayBox 5.3% of L9 |
| 106e021f | `Destruction.trace` skips objects the shot segment cannot reach (largest box-corner distance x largest scale, 0.1% + 1 cm margin; only unit quaternions and finite non-zero scales) | per shot: frame transform + slab tests of all 216 L9 destructibles |
| 5115a734 | `bakeWalkGrid` tests only the excluded areas whose z range holds the row (walk-grid hashes of all ten levels identical) | 2.2% of L9 |
| f7296213 | `allyRescan` rejects bodies beyond the widest reach (+0.5 m hysteresis, outside officer defence) before the other pure candidate tests | allyRescan 4.5% of L4 |
| 5a5caae7 | L5 `escortBesideM` walks the store instead of sorting it for a `some()` | 0.8% of L5 |
| f42c058e | L7 follower catch-up tests its two ranges before `isLiveInfected` and the sight lines | 0.8% of L7 |

Design notes:

- Lazy rehydration keeps the invariant the stamp-preserving rehydrate (6ab045c3) relied on: a cell carrying the
  search's own stamp holds its parked values; any other cell of the search is restored from its parked arrays on
  first touch, exactly as the eager copy wrote it (stamp, index, parent, cost, state). Touch points: the popped heap
  candidate, each neighbour before its state is read, and each cell of the found path. `parkFrontier` throws if a
  resident search's arrays changed while resident (never happens: residents are only edited through the workspace).
- `PathSearch.slots` is kept in step by `SearchState.ts` (cleared with the arrays, rebuilt on a full park, appended
  on an incremental park, built on demand after `restorePathSearch`). PathSearch objects are not part of hashed state
  (route snapshots use `snapshotPathSearch`, which lists its fields).
- The two store caches (corpse candidates, weapon pickups) rely on `EntityStore.revision`, which every membership
  change bumps (create, adopt, delete, replace, restore, reset). The only in-place archetype change of a stored
  record (a bitten human turning, `InfectionLifecycle`) deletes the pooled record in the same step, and pool records
  get their archetype before `adopt`; enclosure animals and weapon pickups are created with those fields. The list
  is a superset: every field is still tested live, in the old order.
- NavGrid.ts stays at 946 lines (the size ratchet): the session state lives in the `Frontier` object
  (`prefix`, `slots`), `beginFrontier`/`touchCell` in SearchState.ts, `blockerKey` in gridQueries.ts.

## Proof

Equivalence, local (Mac): headless bot, 150 s game time, full state hash (`stateHash(getState())`) every 600 ticks,
on a clean worktree at the branch point (base) and on the lane (new), alternating, one process at a time, each run
only when `mac-ok.sh heavy` is GREEN.

**Whole levels** (the QA bot plays each level to its end; f42c058e vs base, one alternating pair per level): every
level's full state-hash trace is identical, and the bot's tick count equals the runner battery of the branch point
(`docs/reports/g-headless-game/bots-after-perf.json`):

| Level | Bot ticks base / new / battery | Base wall t/s | New wall t/s | Ratio | CPU ratio | Hash trace |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | 6918 / 6918 / 6918 | 725 | 964 | 1.33 | 1.24 | identical (12 hashes) |
| L2 | 8882 / 8882 / 8882 | 604 | 617 | 1.02 | 0.98 | identical (15 hashes) |
| L3 | 11536 / 11536 / 11536 | 468 | 657 | 1.40 | 1.30 | identical (20 hashes) |
| L4 | 18726 / 18726 / 18726 | 323 | 347 | 1.07 | 1.06 | identical (32 hashes) |
| L5 | 14691 / 14691 / 14691 | 837 | 896 | 1.07 | 1.04 | identical (25 hashes) |
| L6 | 11995 / 11995 / 11995 | 1623 | 1833 | 1.13 | 1.07 | identical (20 hashes) |
| L7 | 8994 / 8994 / 8994 | 353 | 453 | 1.28 | 1.21 | identical (15 hashes) |
| L8 | 22863 / 22863 / 22863 | 405 | 608 | 1.50 | 1.42 | identical (39 hashes) |
| L9 | 10620 / 10620 / 10620 | 554 | 627 | 1.13 | 1.08 | identical (18 hashes) |
| L10 | 81673 / 81673 / 81673 | 2862 | 3017 | 1.05 | 1.03 | identical (137 hashes) |

Final round at f7296213 (all commits), base = 51e5cdaf (the branch point), Mac, headless QA bot, first 150 s of
game per level. "CPU t/s" divides by the process's user+system CPU time (less sensitive to the shared Mac's load than
wall time; it counts GC threads too, so it is lower). Single runs vary by about +-15% on this shared Mac (the same
L10 code measured 0.91-1.07 across rounds; a profile pair of base and new L10 ran at 2847 and 2874 t/s).

| Level | Ticks (150 s) | Base wall t/s | New wall t/s | Ratio | Base CPU t/s | New CPU t/s | CPU ratio | Hash trace (every 600 ticks) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | 6918 | 844 | 975 | 1.16 | 508 | 551 | 1.08 | identical (12 hashes) |
| L2 | 8882 | 602 | 732 | 1.22 | 425 | 487 | 1.15 | identical (15 hashes) |
| L3 | 9000 | 606 | 730 | 1.20 | 477 | 545 | 1.14 | identical (15 hashes) |
| L4 | 9000 | 392 | 405 | 1.03 | 300 | 308 | 1.03 | identical (15 hashes) |
| L5 | 9000 | 908 | 974 | 1.07 | 690 | 724 | 1.05 | identical (15 hashes) |
| L6 | 9000 | 1845 | 2081 | 1.13 | 1168 | 1269 | 1.09 | identical (15 hashes) |
| L7 | 8994 | 332 | 458 | 1.38 | 264 | 345 | 1.31 | identical (15 hashes) |
| L8 | 9000 | 313 | 494 | 1.58 | 262 | 375 | 1.43 | identical (15 hashes) |
| L9 | 9000 | 580 | 718 | 1.24 | 452 | 533 | 1.18 | identical (15 hashes) |
| L10 | 9000 | 2650 | 2834 | 1.07 | 1612 | 1698 | 1.05 | identical (15 hashes) |

All alternating base/new pairs of the final code (rounds v7-v9 at f7296213/f42c058e; f42c058e only adds the L7
catch-up reorder, its L7 trace is identical too), median and range per level:

| Level | pairs | wall ratio median (min-max) | CPU ratio median (min-max) | base wall t/s median | new wall t/s median | hashes |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | 1 | 1.16 (1.16-1.16) | 1.08 (1.08-1.08) | 844 | 975 | identical |
| L2 | 1 | 1.22 (1.22-1.22) | 1.15 (1.15-1.15) | 602 | 732 | identical |
| L3 | 1 | 1.20 (1.20-1.20) | 1.14 (1.14-1.14) | 606 | 730 | identical |
| L4 | 5 | 1.03 (0.81-1.12) | 1.03 (0.89-1.12) | 384 | 405 | identical |
| L5 | 5 | 1.08 (1.07-1.12) | 1.07 (1.05-1.11) | 897 | 975 | identical |
| L6 | 1 | 1.13 (1.13-1.13) | 1.09 (1.09-1.09) | 1845 | 2081 | identical |
| L7 | 4 | 1.30 (1.10-1.38) | 1.21 (1.03-1.31) | 340 | 450 | identical |
| L8 | 3 | 1.58 (1.57-2.03) | 1.43 (1.41-1.77) | 292 | 471 | identical |
| L9 | 3 | 1.24 (1.06-1.33) | 1.18 (1.03-1.24) | 580 | 710 | identical |
| L10 | 1 | 1.07 (1.07-1.07) | 1.05 (1.05-1.05) | 2650 | 2834 | identical |

L4 measured in parallel (base and new started together, same load, twice): 317 -> 337 and 324 -> 347 t/s wall
(1.06-1.07), 247 -> 251 and 249 -> 262 CPU t/s. So L4 gained only ~5%: its remaining time is a long tail (allies
rescanning all infected every tick while they have no target, contact commits, separation, sight lines, A*), see
below.

Earlier rounds of the same harness (same base, earlier lane states) also gave identical traces on every level run:
v3 (at 8b3572cc) and v5 (at bc41e40d) all ten levels, v4 (at 3f6bb88b) L3, L4, L5, L7, L8, L10.

Unit tests (`tests/engine/sim-speed-equivalence.test.ts`): `solidLargeCorpse` equals the old function for every
archetype/health/enclosure/world/hook combination and asks a lifecycle hook exactly as before; interleaved A\*
searches (random budgets, evictions, checkpoint copies, snapshot restores, live blocker edits, `escapeCell`) park,
checkpoint and route exactly like the same searches alone on their own grid (also passes on the pre-change code);
`CellTable` and `CellSlots` answer like a `Map` across growth and clear; the corpse-candidate and weapon-pickup lists
equal a store scan through spawns, deaths, settles, releases and removals; `rayBox` equals the old function on 20k
rays; `Destruction.trace` with the reach cull returns the same hit as the full trace on 3000 rays in L3. The walk-grid
hashes of all ten levels are identical before and after the `bakeWalkGrid` change. `nav-frontier`, `navigation`
(walk-grid cases), `core` (SpatialHash), `shared-correctness`, `ally-recovery-data` pass. Locally (Mac, 1 worker, 64 s) the
`test:changed` run-now files plus `navigation`, `combat`, `npcs` (41 files, `remote/runnow.txt`): 226 passed, 2 failed,
both ENOENT on GLB assets this `--no-assets` worktree does not check out (`render-contracts` flamingo atlas,
`layout-source-hash` river terrain); no render, asset or layout file changed. `npx tsc --noEmit -p .` clean; eslint and prettier clean on the changed files.

Remote proof (one bundled `tools/remote/run.sh` job of the lane HEAD at sync time, f42c058e or a later docs commit, `docs/reports/g-sim-speed-2/remote/run.sh`): all-level,
all-tier fingerprints against `tests/fixtures/sim-fingerprint/base.json`, the QA-bot battery
(`tools/headless/cli.ts run --levels all --jobs 2`, ticks and ticks/s vs `docs/reports/g-headless-game/bots-after-perf.json`)
and the `test:changed` run-now files plus `navigation`, `combat`, `npcs` (41 files).

Result (queued 54 min behind another lane's job, then 24 min on the runner, two slots):

- **Fingerprints: `[fingerprint] 60/60 cases identical`, exit 0** (all ten levels, both tier labels, empty/complete/retry
  inputs; no fixture re-recorded).
- **QA-bot battery: 10/10 complete, 196 898 ticks in total, exactly the branch point's total** (`bots-after-perf.json`:
  L1 6918 ... L10 81673). Tick time of the whole battery 1032.9 s -> 961.8 s (1.07x; `--jobs 2`, the runner was shared
  at the start of the job). L10: 601 -> 607 t/s, same 81 673 ticks.
- The per-level battery lines and the Vitest step are lost: the file list for the Vitest step was a git-ignored `.txt`
  the runner never received, so `vitest run` started without files (= the whole suite); I stopped the job at once,
  and the stop also discarded the job directory before the pull. `remote/run.sh` now refuses to start without its list.
  The same 41 files ran locally instead (above). Per-level runner ticks/s are therefore not measured by this lane;
  the Mac whole-level runs above are the per-level evidence.

## Ideas not done (for the CharacterSeparation lane and later)

- `CharacterSeparation.separationPasses` is the largest caller of `SpatialHash.query` (3-6% of L4/L5/L7). Each body
  queries up to three passes with the same radius; the first pass's neighbour list could be reused when no body in
  it moved (needs the per-pass order kept).
- `FollowerNavs.corpses` rebuilds a cleared NavGrid copy (`withClearance`, 1.3% of L7) whenever a solid corpse
  appears or moves; it could use the same corpse candidate list and a blocker edit instead of a new grid.
- `StaticSolids.solids` loops every barrier per contact test (L4); a barrier bucket index would need the visit order
  kept (the shared `contact` record is last-write-wins).
- L4 allies (`allyRescan`, 3.5% of L4 after this lane): an ally without a target rescans every infected every tick
  (the 15/6-tick cadence only applies while it has one). A per-tick "nearest candidates" index would need the active
  order kept for score ties.
- The runner runs the sim through tsx, which compiles with `keepNames`: every named closure created per tick (e.g. the
  ten filters `allyFilters` builds per ally) also calls `__name` (`Object.defineProperty`), ~1.5% of L4 in a tsx
  profile; the browser build has no such cost. Hoisting those closures, or running the headless tools through a
  loader without `keepNames`, would remove it.
- `NavGrid.visible` allocates a Set and a closure per multi-bucket segment (L4 2.5% in `collect`); NavGrid.ts is at
  its size limit, so this needs the segment walk moved out first.

## For the TEST phase

For the TEST phase (from `npm run test:changed -- --plan`):
- Vitest deferred: tests/engine/infected-doorways.test.ts, tests/engine/navigation.test.ts, tests/engine/l4-contact.test.ts, tests/nightly/mission-interactions.test.ts, tests/engine/npcs.test.ts, tests/engine/world-systems.test.ts, tests/engine/combat.test.ts, tests/qa/invariants/waves.test.ts, tests/engine/vehicles.test.ts, tests/shared/architecture/entity-fields.test.ts, tests/qa/invariants/escape-waves.test.ts, tests/qa/invariants/scripted-scenes.test.ts, tests/qa/invariants/war-waves.test.ts, tests/shared/architecture/level-owned-reads.test.ts, tests/engine/missions.test.ts, tests/engine/tick-fields.test.ts, tests/engine/determinism.test.ts, tests/qa/invariants/contract.test.ts, tests/engine/player.test.ts
- Full suite needed: yes (src/sim/world/actorContact.ts is imported by 96 tests; the 10 nearest run now)
- Architecture guards: yes (an import/export-from line changed (architecture guards read the import graph))
- Fingerprint levels: L1,L2,L3,L4,L5,L6,L7,L8,L9,L10
- Acceptance: levels among L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 whose fingerprints change

Runner ticks/s per level: compare the TEST-phase QA-bot battery with `docs/reports/g-headless-game/bots-after-perf.json`
(this lane's own per-level runner lines were lost). Expected: nothing changes. Fingerprints identical for every level and tier (no fixture may be re-recorded for this
lane), headless QA-bot ticks identical, so acceptance should not need re-running (no fingerprint changes). The new
unit file is `tests/engine/sim-speed-equivalence.test.ts`. `sim-budget` / timing: the lane only gets faster; if the
orchestrator has a quiet window, `tests/nightly/sim-determinism.baseline.json` stays valid (no sim change).

## Browser QA needed

None: no render, asset or presentation change; the sim's results are unchanged (identical hashes).
