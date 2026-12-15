# g-save-hitch: story-beat autosaves off the simulation frame

Lane: `lane/g-save-hitch` (Opus, non-visual). Finding (Astra, verbatim): "L9 seed 1, approach at tick 4720 (191.21, −299.94), zoom 0.74. At tick 4766 one simulation update took 12.6–13.1 ms on each of HIGH and LOW WebGPU and WebGL2. Frame intervals were 28.1, 30.9, 30.3 and 26.0 ms respectively. In the separate HIGH WebGPU CPU trace the matching callback spent approximately 9.95 ms under Game.saveCampaign → write (14 inclusive samples). The signal handler saves on every l9.* signal. Check the synchronous serialization cost and whether any writes duplicate work before considering changes to save timing."

## Cause (measured headless, L9 native complete bot, seed 1)

L9's `autosave.signal` saves on every `l9.*` mission signal: **62 saves per run** (bus-spill ×6, leaper-crouch/pounce ×5, …), only **1** of them a same-tick duplicate. Every save ran inside the simulation update (`world.events` handler):

| step | median ms | max ms | note |
|---|---|---|---|
| `liveSave` (L9 crash record: structuredClone of every actor + chunks) | 1.6–3.7 | 3.7 | captured at the event tick |
| `cloneData` → `progression.campaign` | ~1 | 2.3 | sim state, must stay at the tick |
| `SaveStore.write` = validate + `JSON.stringify` (1.2 MB) + fflate gzip level 1 + binary string + `setItem` | **9–14** | 20 | gzip alone 6.5–16 ms, stringify 0.8–4 ms |
| **total in the sim update** | **14.6** | **22.8** | sum over the run 852 ms |

Tick 4766 is `l9.setpiece.thrower-2`: 12.0 ms headless (write 9.1 ms), matching Astra's 12.6–13.1 ms update and 9.95 ms under write. The record is ~1.2 MB JSON / 120–250 KB gzipped, so the codec, not duplication, is the cost.

## Fix

- `SaveStore.queue(save)` (src/sim/progression/Save.ts): mid-level autosaves (story signals, checkpoint set/restored) persist **after the frame**: validation, stringify and `setItem` run in an idle callback (`requestIdleCallback`, timeout 500 ms; `setTimeout` fallback); several autosaves before that write once (latest wins). The gzip runs in **fflate's async worker** (`gzip(bytes, saveGzip, cb)`), same options (`level 1, mtime 0`), so the stored string is **byte-identical** to the synchronous record: no format change, old and new saves load both ways. A worker error (CSP, old engine) falls back to the synchronous codec, still outside the frame.
- Crash safety: `write()` (menus, settings, level completion, new game), `load()`, `clear()`, `flush()` supersede or settle anything queued/compressing (a generation counter drops late worker results). `src/game/deferredSaveHost.ts` flushes synchronously on `visibilitychange → hidden`, `pagehide` and `Game.dispose`. Validation failures and storage errors are logged as before and never replace the stored campaign. A rejected save (immediate or queued) changes nothing, including a pending autosave. Any newer persisted state retires an older one still compressing, whichever path stores it (review P1, see below).
- Crash window: a browser or tab crash (not a normal close/reload/hide, which flush) can lose the newest autosave for at most the idle delay (≤ 500 ms) plus the worker's gzip time (~10–30 ms); the previously stored record stays intact and loads.
- `Game.saveCampaign(atCheckpoint, autosave)`: the live records (`liveSave`, the `progression.campaign` copy, the selected action/racks) are still taken **synchronously at the event tick**, so the simulation sees exactly what it saw before; the queued save is a `cloneData` snapshot of that moment (a later attack/pickup belongs to the next save).
- L9 crash record actor snapshots use `cloneData` instead of `structuredClone` (identical result, faster).

## Numbers (headless, Mac, same probe, L9 seed 1, 62 saves)

| | before | after |
|---|---|---|
| save work inside the sim update, median / max | 14.6 / 22.8 ms | **3.9 / 8.0 ms** (live 2.1 + progression copy 0.9 + snapshot 0.9)<br>the "after" figures include the extra `cloneData(this.campaign)` queued snapshot (the 0.9 ms) |
| tick 4766 | 12.0 ms | **2.7 ms** |
| sum per run inside updates | 852 ms | 236 ms |
| deferred main-thread persist (idle callback), median / max | – | 2.9 / 7.5 ms |
| worker result landing (`setItem`), median / max | – | 0.5 / 1.0 ms |
| gzip in the worker (off the main thread), median / max | – | 9.9 / 31.6 ms |

Probes (outside git): `test-results/g-save-hitch/save-probe2.mts` (after), the before probe timed the old pipeline stage by stage.

## L8 checkpoint restore spike (tick 26816): not changed, analysis

Astra traced it to `PropSystem.restore → clearNavigation → world.blocker.changed → NavSet.setBlocker → NavGrid.updateBlockerCells` (2,058 setBlocker calls, 48 ms). It is not save/snapshot cost. Restore first un-blocks every prop wall and then re-blocks it, so `NavGrid.fastReannounce` (which skips unchanged re-announces) never applies. A cheaper restore (skip unchanged walls, or batch cell updates) changes the insertion order of `NavGrid.blockers`/`blockerBuckets` (contact resolution in `StaticSolids` visits solids in that order) and the per-revision changed-cell records that `SearchRevisions.canResume` reads, so it cannot be shown gameplay-neutral cheaply. Proposed follow-up lane: NavGrid batch mode inside `PropSystem.restore` that keeps every Map operation and revision number, evaluates the union of touched cells once, and records the exact per-step changed sets only where a live partial search could read them; accept on all-level fingerprints incl. L8 retry plus the navigation fastReannounce tests.

Headless check: on the fingerprint retry route (L8 seed 1, death at tick 3000) `PropSystem.restore` was not called at all (respawn path), so the headless retry route does not reproduce Astra's tick 26816 restore; the follow-up lane needs the checkpoint-restore route that Astra's replay took (stop 26800 (88.0, 62.4)).

## Review follow-up (P1 + P3s)
- P1: `persistQueued` now clears `compressing` and bumps the generation before storing, so a newer autosave stored on the checkpoint or small/synchronous path retires an older one still in the worker; a later `flush()`/`load()`/page hide can no longer write the stale state over it. Regression case in `save-deferred.test.ts` (large A in the worker, small B stored, A resolves late: `pending` false, `flush()` and `load()` keep B).
- P3: `write()` and the deferred persist validate before superseding anything; one shared record builder (`SaveStore.store`: checkpoint record, quota fallback, plain/gzip) serves both paths; level/tick reference removed from the `deferredSaveHost.ts` comment.

## Tests

- New `tests/engine/save-deferred.test.ts` (4 cases): latest-wins single write after the frame, record identical to `write`; large L9 record (b60 PROD fixture) gzipped by the host lands byte-identical and decodes; a sync write while the worker runs wins over the late result; worker failure falls back; flush/load/clear settle pending saves; invalid queued save keeps the stored campaign; `Game.saveCampaign(…, autosave)` captures the event-time state and settings saves stay synchronous.
- Local: `npx vitest run tests/engine/save-deferred.test.ts` 4/4; `tsc --noEmit -p .` and `-p tsconfig.sim.json` clean; eslint on changed files clean (Game.ts kept under its size baseline by moving the page-hide flush into deferredSaveHost.ts).
- Remote (one bundled run.sh job, 1300 s): focused set from `test:changed` plus missions and sim-timing-determinism, 20 files / 108 tests passed; `tests/engine/tick-fields.test.ts` (batch) 27/27; architecture project 11 files / 106 tests passed; **all-level fingerprints vs tests/fixtures/sim-fingerprint/base.json: 60/60 cases identical** (simulation unchanged, incl. the L9 cloneData change). The runner CPU is ~3x slower than the Mac (L9 save probe there: tick-side median 12.3 ms after, not comparable to the Mac table).

## For the TEST phase (from `npm run test:changed -- --plan`)
- Vitest deferred: tests/nightly/campaign.test.ts, tests/nightly/mission-interactions.test.ts, tests/engine/vehicles.test.ts, tests/engine/sim-timing-determinism.test.ts, tests/engine/missions.test.ts, tests/engine/tick-fields.test.ts, tests/tools/playtest-marker-ring.test.ts
- Full suite needed: yes (src/sim/progression/Save.ts is imported by 15 tests; the 12 nearest run now)
- Architecture guards: yes (an import/export-from line changed (architecture guards read the import graph))
- Fingerprint levels: L5,L9 (all levels were run, see above)
- Acceptance: none expected to change (simulation unchanged)

## Browser QA needed
- L9 seed 1, approach at tick 4720 (191.21, −299.94), zoom 0.74, HIGH then LOW, WebGPU and WebGL2: tick 4766 sim update should drop from ~13 ms to ~3 ms; no frame above 33 ms there. Check the console for `Campaign save failed` (none expected) and that fflate's worker runs (Performance panel: a short-lived worker per beat), no CSP error.
- L9 mid-level: reach a crash beat, reload the tab immediately (pagehide flush) and use Continue: the crash record resumes at the last beat. Same for L10 checkpoint autosave + reload.
- Settings change during L9 then Continue: settings persisted (synchronous path).
