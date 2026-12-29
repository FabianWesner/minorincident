# g-l8-restore: exact batched navigation-grid updates on checkpoint restore

Lane: `lane/g-l8-restore` (Opus, non-visual, simulation perf). Finding (g-save-hitch, verbatim): "L8 restore spike (tick 26816). This is not a save cost. On restore, every prop wall is first removed from the navigation grid and then added back, which costs about 48 ms in 2,058 updates. Why no fix: skipping or batching those updates changes the order of blockers in the grid. Contact resolution reads that order, and path searches read the recorded changes. So I could not cheaply show it leaves gameplay unchanged … Not reproduced headless: on the fingerprint retry route (death at tick 3000), the prop restore is never called. Proposed follow-up lane: an exact batch mode for the navigation grid, run on the checkpoint-restore route Astra's replay took (stop at tick 26800, (88.0, 62.4))."

## Reproduced headless

- The L8 native complete bot (seed 1) dies and restores its checkpoint at **tick 8037** (player (−23.6, −29.5)). That restore calls `PropSystem.restore` with **1,012 prop walls**: 2,024 `world.blocker.changed` events, 4,048 `NavGrid.setBlocker` calls (the base grid plus the player route grid it feeds). Same code path as Astra's browser restore at 26816 (the browser bot took a different route, its live windows change bot progress). The fingerprint `complete` case for L8 runs through this restore.
- A direct reproduction without the bot: `loadLevel('L8', 1)`, `mission.checkpoint(cp0)`, `mission.restore(cp0)` (the new L8 test) or `props.restore(props.snapshot())`.
- Cost split (plain path, CPU profile): almost all of it is `updateBlockerCells` → `clear()` per cell, mostly the static route-wall scan (`routeHits`) and the blocker bucket scan. Every withdrawn wall re-evaluates its cell range twice (old bounds, then the same bounds again), every re-added wall once more: ~215,000 `clear()` calls per grid.

## Fix: an exact blocker batch (`src/sim/nav/BlockerBatch.ts`)

A batch changes **how** a cell is re-evaluated, never **which** edits happen or in what order:

- Every `setBlocker` inside a batch still runs in order: same `revision` increments, same `blockers` / `blockerBuckets` / `nearestBlockers` / `blockerGeometry` Map operations (so blocker order, bucket order and the ids contact resolution visits are unchanged), same `updateBlockerCells` ranges, same per-revision changed-cell arrays in the same order recorded in `SearchRevisions`, same `invalidateNearest`, same player-route forwarding.
- Only `clear(x, z, clearance)` per cell is replaced by a cached answer: a per-cell static code (outside the navigation domain / inside a route wall / open, computed once per 4 m bucket on first use) plus a per-cell count of the live blockers in the cell's bucket that hit it. The count is kept exact by re-testing only the edited blocker's own entries before and after each step (the margin-box test is separable, so rows and columns are tested once). A cell whose count did not change since it was last re-evaluated keeps its stored answer, which equals `clear()` (it was set by it); the first re-evaluation of every cell in a batch always compares fully, so cells whose baked value differs from `clear()` are recorded as changed exactly when the plain path records them.
- A second visit of the same cell range within one step (withdrawals visit their bounds twice) is skipped: it cannot change anything.
- Scope: `NavSet.batchBlockers(fn)` opens a batch on every grid in the set (base, admission, wide, districts, attached); a grid's player route grid joins when the first forwarded edit reaches it. Used by `PropSystem.restore`, `Destruction.rebuild` (its reconcile re-announces every intact part), `ChunkResidency.refreshNavigation` (L9/L10 streamed re-announce) and the blocker replays of `NavGrid.withClearance` (follower body grid, admission/wide grids, Mega grid) and `forPlayer`. Nothing reads a grid's cells during those loops. `rebake()` inside a batch drops the cache.
- Assumption (documented in the file): no live blocker wall object is mutated in place while a batch runs.
- Test hook `NavGrid.exactBatch = false` runs every batch as the plain sequential calls (the reference of the dual-run tests).
- `SearchRevisions.record` (perf, same content): it evicted the oldest of 2,048 revisions with `changedCells.keys().next()`, which walks every deleted slot at the front of the Map: thousands of records in one tick became quadratic. It now keeps the insertion order in an array queue; the Map holds the same keys and arrays.
- `NavGrid.intersects` moved to `wallSegments.ts` as `wallIntersects` plus `wallHits`/`routeHits` (the exact `clear` wall tests, shared by `clear` and the batch so both use the same expressions). `NavGrid.ts` is 925 lines (baseline 946).

## Numbers (headless, this Mac, L8 seed 1)

| | plain | batch |
|---|---:|---:|
| `props.restore`, base grid only (median of 8) | 43.3 ms | **10.2 ms** |
| `props.restore`, base + player route grid (median of 8, 2 runs) | 79.6 / 83.2 ms | **25.8 / 19.9 ms** |
| bot route, restore at tick 8037: `props.restore` | 89.5–94.6 ms | **22.7–28.9 ms** |
| bot route, tick 8037 `world.update` | 141–153 ms | **66–75 ms** |

The Mac was shared with other lanes (load 4–10); plain/batch pairs were run back to back. Remote numbers (runner CPU, ~3× slower) below.

**Target "restore under 5 ms": not reached.** What is left is the per-call bookkeeping the exactness requirement keeps: with all cell work switched off (measurement-only hack, not committed) the same restore still costs **6.2 ms** (base grid) / **10 ms** (with the player route grid): 2,024 event emits with their log copy (`cloneData`), the `InfectedSystem` listener (`dropPath` for every active infected per event), 4,048 × (geometry key string, bucket Map deletes and inserts, `nearestBlockers`, changed-cell array, revision record, nearest-memo invalidation), and the Rapier pose writes of `place()`. Getting below 5 ms needs fewer edits (e.g. not withdrawing walls whose pose did not change), which changes the blocker and bucket insertion order and the recorded revisions, i.e. it is not gameplay-neutral by construction and was out of scope.

The remaining 40–50 ms of the tick-8037 update is outside the prop restore: the rest of `Mission.restore` (entity `structuredClone`, seams, vehicles/destruction rebuild ~17 ms) and, on the next survivor plan, the follower body grid rebuild (`FollowerNavs.body` → `withClearance(0.4)`, ~23 ms before, now batched as well).

## Other levels (checkpoint 0 restore, `loadLevel` + `mission.checkpoint` + 4 × `mission.restore`, player route grid present; this Mac, median ms)

| level | prop walls | props.restore plain → batch | whole mission.restore plain → batch |
|---|---:|---:|---:|
| L1 | 102 | 21.4 → 8.3 | 27.5 → 14.7 |
| L2 | 145 | 41.7 → 13.1 | 49.0 → 22.9 |
| L3 | 74 | 18.6 → 6.8 | 26.1 → 14.0 |
| L4 | 42 | 7.3 → 2.3 | 16.8 → 11.4 |
| L5 | 47 | 6.9 → 2.6 | 16.9 → 12.9 |
| L6 | 14 | 2.0 → 0.7 | 3.2 → 1.9 |
| L7 | 57 | 7.2 → 3.7 | 10.7 → 6.7 |
| L8 | 1,012 | 74.1 → 19.4 | 84.2 → 28.0 |
| L9 | 781 | 11.4 → 7.1 | 87.1 → 59.3 (first 136 → 126) |
| L10 | 518 | 17.9 → 3.1 | 61.1 → 26.8 (first 103 → 66) |

Same pattern on every level with props; L8 is by far the largest. On the streamed levels (L9, L10) the prop restore is small (most props are not resident); their restore is dominated by `ChunkResidency.restore` (Rapier body removal in `PropSystem.unloadChunk`, `Destruction.reconcile` with ~6,000 live blockers in L9, the grid recentre/rebake) and the entity `structuredClone`. Follow-up candidates there are not grid work.

## Tests

- New `tests/engine/nav-blocker-batch.test.ts` (dual run, plain vs batch, full grid state incl. Map insertion orders, `blocked`, revision, changed-cell log, nearest caches, player route grid):
  - 12 seeds × fast re-announce on/off × with and without static walls/mask: 260 random edits (move, withdraw, re-announce, footprints, player half extents) with a nested batch in the middle;
  - a restore-shaped withdraw-all / re-announce-all batch, also with `exactBatch = false`;
  - `withClearance` and `forPlayer` replays;
  - L8: checkpoint, 25 props displaced, `mission.restore`: every AI grid identical.
  - Mutation checks (not committed): dropping the per-cell count update or the pending flag fails all four tests.
- Local: the new test 4/4; `tsc --noEmit -p .` and `-p tsconfig.sim.json` clean; eslint on changed files clean; prettier on the new/edited files (NavGrid.ts and ChunkResidency.ts were not prettier-clean on main; only their touched lines follow the file style).
- Remote (one bundled run.sh job, 1,247 s):
  - Focused set from `test:changed` plus `world-systems` and `missions`: 18 files, 81 tests passed (incl. `navigation.test.ts` restore parity on L10/L8, `follower-body-nav`, `residency-owners`, `infected-ai`, `sim-speed-equivalence`).
  - Architecture project: 11 files, 106 tests passed.
  - **All-level fingerprints vs tests/fixtures/sim-fingerprint/base.json: 60/60 cases identical** (the L8 `complete` case runs through the tick-8037 restore).

## Remote results (runner CPU, ~3x slower than the Mac)

- Bot route, L8 tick 8037: `props.restore` **222.2 → 76.9 ms**, that tick's `world.update` **372 → 227 ms**.
- Checkpoint 0 restore per level, median ms, `props.restore` plain → batch: L1 64.2 → 17.9, L2 102.3 → 24.9, L3 46.1 → 16.4, L4 18.8 → 6.5, L5 14.5 → 6.9, L6 4.1 → 3.1, L7 20.6 → 9.8, **L8 228 → 64.6**, L9 15.4 → 11.4, L10 13.1 → 5.0. Whole `mission.restore`: L8 252 → 92, L9 182 → 172, L10 88 → 76 (first L10 restore 144 → 174 in this run, 103 → 66 on the Mac: first-call JIT and allocation noise, the median is lower).

## For the TEST phase (from `npm run test:changed -- --plan`)

- Vitest deferred: tests/engine/world-systems.test.ts (ran in the remote bundle)
- Full suite needed: yes (src/sim/world/NavSet.ts is imported by 129 tests)
- Architecture guards: yes (new module src/sim/nav/BlockerBatch.ts, import lines changed)
- Fingerprint levels: L1–L10 (shared simulation code). Expected: **all identical** (no simulation change).
- Acceptance: none expected to change (only if a fingerprint changes).

## Browser QA needed

- L8 seed 1 complete-bot replay to Astra's stop (tick 26800, (88.0, 62.4)): the tick-26816 restore frame should drop from 112–120 ms to roughly 50–60 ms (the prop part ~48 → ~10–15 ms on a desktop browser); no behaviour change expected anywhere (fingerprints identical).

## Review follow-up (P3s)

- One API: `NavGrid.batchBlockers(fn)` (callback form, like `NavSet`'s) with `try/finally`; the raw open/close calls in `forPlayer`, `withClearance` and `ChunkResidency.refreshNavigation` are gone, so a throwing `setBlocker` cannot leave a grid in batch mode (new test: a batch that throws closes, later edits match the plain path).
- Lazy: opening a batch only raises a depth counter; the per-cell arrays are allocated by the grid's first edit inside it, so untouched district grids allocate nothing on a restore. Player route grids join on the first forwarded edit and close with their parent.
- `blockerCellRange` writes into a caller-owned scratch array (no tuple per `updateBlockerCells` on the normal non-batch path).
- Test: a `recenter` (rebake) in the middle of a batch; removing the cache reset in `rebake` makes it fail.
- Remote: the focused set (8 files, 35 tests, including `navigation`, `world-systems`, `follower-body-nav` and `residency-owners`) passed; **fingerprints for L8, L9 and L10 vs base.json: 18/18 cases identical**. Local: `tsc` (both configs) and eslint on the changed files are clean.
- Mac, L8 `props.restore` with the player route grid after the change: plain 83.6 → batch 22.3 ms (median of 8), unchanged from before.
