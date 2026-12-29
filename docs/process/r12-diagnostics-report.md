# Lane r12-diagnostics — R12-2, R12-m1, R12-m5

Date: 2026-12-04
Scope: the missing diagnostic port (R12-2), the L6 gate leaf double prepare (R12-m1) and the load-bearing
GameView construction order (R12-m5). Behaviour-preserving: no fixture re-records, no sim change.

## 1. R12-2 — typed diagnostics port

### New contract

`src/render/GameView.ts` publishes `diagnostics(): ViewDiagnostics` (new `src/render/game/viewDiagnostics.ts`).
It is assembled by `collectViewDiagnostics({ actors, districts, levels })` so the port has one owner and GameView
stays inside its line budget.

`ViewDiagnostics` (`src/render/game/viewDiagnostics.ts`):

| member | owner | content |
|---|---|---|
| `crowd` | `CrowdView` | footwork and batches (Scene Lab / vehicle tools) |
| `entityAssets` | `EntityAssets.diagnostics()` | coach `passengers` map, `seat(id)`, production `updatePassengers()`, QA `setPassengerPlacement()` |
| `vehicles` | `VehicleView.diagnostics()` | seated `occupants` by actor id |
| `healthBars` | `HealthBars.diagnostics()` | `heroScreen` and `snapshot()` |
| `districts` | `DistrictView.diagnostics()` | `lodBatches` (the L2 tour fixture) |
| `interactions` | `InteractionView` | level interaction models |
| `accessories` | `CrowdAccessories.diagnostics()` | `fit(id, model)`, `fitTransform`, children (hat/eye gate) |
| `levels` | `LevelSceneViews.diagnostics()` | each active `LevelView.diagnostics()` in view order |

`SolidRegistry.diagnostics(): SolidDiagnostics` (`src/sim/world/SolidRegistry.ts`) exposes `hulls` by entity id
(entity snapshot + exact contact boxes), replacing the cast into the private `StaticSolids`.

The passenger placement is now an explicit QA seam instead of monkey-patching a private method:
`EntityAssets.setPassengerPlacement(fn | null)` replaces the per-frame placement pass; `null` restores production.
The L7 occluded fixture also used a `passengerSeats` map that never existed at runtime (the real store is an
`OccupantStore`); it now reads `seat(id)`, so that path is no longer a latent `TypeError`.

### Converted sites (all 11 files from R12-2 + the three fixed this afternoon)

| file | old read | new read |
|---|---|---|
| `tools/scenelab/evac-bus.ts` | `view.entityAssets` casts (4) | `view.diagnostics().entityAssets` |
| `tools/qa/acceptance/levels/L4/evac.ts` | `view.entityAssets.updatePassengers` patch | `setPassengerPlacement()` |
| `tools/qa/acceptance/levels/L7/evac.ts` | `view.entityAssets` patch + `passengerSeats` | `setPassengerPlacement()` + `updatePassengers()` + `seat(id)` |
| `tools/qa/acceptance/levels/L8/apc.ts` | `view.vehicles.occupants` (2) | `view.diagnostics().vehicles.occupants` |
| `tools/qa/acceptance/levels/L2/tourBrowser.ts` | `view.districts.lodBatches` | `view.diagnostics().districts.lodBatches` |
| `tools/qa/acceptance/levels/L6/threatObserver.ts` | `view.healthBars`, `mission.controller` | `view.diagnostics().healthBars`, typed `L6Controller` |
| `tools/qa/acceptance/levels/L3/evac.ts` | `view.l3Props.passengers` (existed nowhere) | `view.diagnostics().levels[].passengers` (L3's own view) |
| `tools/scenelab/hat-eye-gate.ts` | `view.accessories` cast | `view.diagnostics().accessories` + the public `view.scene` |
| `tools/scenelab/vehicle-contact-motion.ts` | `view.actors.crowd.footwork` (2) | `view.diagnostics().crowd?.footwork` |
| `tools/scenelab/vehicle-campaign-motion.ts` | `world.solids.scenery.hulls`, `view.actors.crowd` (2) | `world.solids.diagnostics().hulls`, `view.diagnostics().crowd` |
| `tools/perf/campaign-handover-time.ts` | `view.actors.crowd.batches` | `view.diagnostics().crowd?.batches` |

The L6 hold audit therefore compares the real hero bounds instead of `undefined` on every frame, and the L3 evac
read counts the L3 view's own static coach passengers again (12 expected by the policy).

### Lint rule

`eslint.config.js` adds a `no-restricted-syntax` rule for `tools/**` and `src/debug/**`:

```
TSAsExpression[typeAnnotation.type="TSUnknownKeyword"]
  > MemberExpression.expression:matches(
      [property.name=/^(view|world|solids|controller)$/],
      [object.property.name="systems"])
```

It rejects `as unknown as` over a member ending in `.view`, `.world`, `.solids`, `.systems.*`, `.controller`; the
`window.__X__` page-boundary cast is still allowed. A temporary probe (deleted afterwards) confirmed the rule fires
on `.view`, `.solids` and `.systems.missions.controller` and does not fire on `(window.__SCENE__ as unknown as …)`.

Counts:

- Rule sites after the port conversions: **4** (`L8/evac.ts` ×2, `L8/softlock.ts`, `L9/threatSample.ts`). All four
  were `.controller` casts to real exported controller types (`L8Controller`, `L9Controller`); converted.
- Rule sites now: **0**. No ratchet entry was needed.
- `as unknown as` totals: `tools` **256 → 233**, `src/debug` **8 → 8** (none of the debug casts crosses the banned
  boundary; the remainder are page/`window` and DOM boundaries).

### Seam classification (per r12-common rule)

- `GameView.diagnostics()` / `SolidRegistry.diagnostics()` and their sub-objects are **shared neutral data**: they
  are read-only projections of shared services. No level branch is encoded; every level gets the same shape.
- `LevelView.diagnostics` is a **declared seam (b)**: declared in `src/render/levelView.ts` and the view-seam
  catalogue `src/render/levelViewSeams.ts` (`'LevelView.diagnostics': { levels: [3] }`), implemented in
  `src/levels/L3/views`. The architecture guard discovers it by type and requires the catalogue entry; both
  architecture checks pass (20/20).

## 2. R12-m1 — one prepare per L6 gate leaf

`src/levels/L6/views/serviceGateLeaf.ts`: `create()` no longer calls `prepare()`; `InteractionView` already calls
`levelObject.prepare?.(object)` once after the load (`InteractionView.ts:257`). Before this, the first set of frozen
`PaletteMaterial` copies was overwritten in `userData.occluders` and never disposed (double `frozenCopy` per load).
`release` is exported as `releaseGateLeaf` so the release path is testable; the prewarm closure uses it.

New test `tests/shared/level-gate-leaf.test.ts`:
`one prepare per load and one dispose per frozen copy` — a stub registry returns one mesh with a counting
`PaletteMaterial`; `create()` must create 0 frozen copies, the shared `prepare()` exactly 1, `releaseGateLeaf()`
disposes exactly 1, and a repeated release does not dispose again.

## 3. R12-m5 — getter-based level view host

`src/render/game/levelViewHost.ts`: every GameView-owned service (`districts`, `actors`, `courier`, `missionUI`,
`hud`, `revealState`, `lightFrame`) is now a getter in `LevelViewHostSource`; the host no longer snapshots them at
construction. `GameView.levelViewHost()` passes `() => this.…`. No GameView construction order was changed (the
orchestrator's Scene Lab load requirement still applies to the render files touched here).

New test `tests/shared/level-views.test.ts`:
1. `reads actors, districts and courier through getters after construction` — mutate the source holders after the
   host exists and assert `character()`, `materials` and `presentCourierStage()` see the new values.
2. `every registered level builds its setup views and interaction factory with a stub host` — for every id in
   `src/levels/views.ts`, builds `LevelSceneViews` with a stub world/host and calls `interactionObjectFactory()`
   plus `add('setup')` without WebGPU or a real GameView.

## 4. Gate evidence (this worktree)

| check | result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npx tsc --noEmit -p tsconfig.sim.json` | PASS |
| `npm run -s lint` | PASS, **0 errors**, 118 warnings (ratchet unchanged) |
| `npx tsx tools/qa/lint-ratchet.ts` | `ok: {"max-lines":1,"max-lines-per-function":117}` |
| `npx vitest run tests/shared/architecture.test.ts` | **20/20 passed** |
| remote `vitest run tests/engine` | **49 files / 233 tests passed** (482 s) |
| remote `vitest run tests/shared` | **21 files / 109 tests passed** (51 s) |
| fingerprints L1–L5 | **30/30 cases identical** |
| fingerprints L6–L10 | **30/30 cases identical** (60/60 total, no re-record) |
| `npm run build` | PASS (`[public-build] PASS: 22 HTML/JS files …`) |

Note: the shared test `render-contracts.test.ts > shipped flamingo …` first failed remotely with `ENOENT
assets/inf.flamingo/model.skin.glb`. This worktree is a sparse checkout that excludes `assets/**/*.glb`; the file
exists in the primary checkout and was copied in locally (it is tracked, no source change). The rerun passed
21/21 files. No test, fixture or fingerprint file was modified.

## 5. Browser handoff (orchestrator; this sandbox cannot open listeners)

Run against this revision, headless. All commands assume the usual `tools/e2e-lock.sh` browser unit budget and a
free `SCENE_PORT`; none uses 3300.

1. **Evac-bus gate**
   ```
   npm run qa:evac-buses
   ```
2. **L6 hold audit** (now reads `diagnostics().healthBars`; bar violations must be real)
   ```
   PLAYTEST_L6_HOLD_AUDIT=1 E2E_PORT=4761 npm run playtest -- --levels L6 --quality low --mode continue --session-seconds 900
   ```
   Inspect `test-results/playtest/**/*-l6-hold.json`: `barFrames` must be > 0 and `barViolations` must be consistent
   with actual overlapping follower bars (not `missingHero: true` every frame).
3. **L2 tour** (exercises the `districts.lodBatches` bench fixture)
   ```
   npm run qa:ab -- --levels L2 --candidate dist --baseline <PROD_URL> --stops l2-ride-start --inject bench
   ```
4. **L8 APC acceptance** (reads `diagnostics().vehicles.occupants`)
   ```
   SCENE_PORT=4961 E2E_UNITS=1 APC_TIER=high sh tools/e2e-lock.sh npx tsx tools/qa/acceptance/levels/L8/apc.ts
   SCENE_PORT=4961 E2E_UNITS=1 APC_TIER=low  sh tools/e2e-lock.sh npx tsx tools/qa/acceptance/levels/L8/apc.ts
   ```
5. **Vehicle motion** (reads `diagnostics().crowd.footwork`)
   ```
   npm run qa:vehicle-motion
   ```
6. **Hat/eye gate** (reads `diagnostics().accessories`)
   ```
   npm run scene:hat-eye
   ```
7. **L6 gate Scene Lab load, high and low** (the R12-m1 render path)
   ```
   E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts tests/scenes/catalog/qa-l6-po-gate.json --backend webgl2 --tier high --out test-results/r12-diagnostics/l6-gate-high
   E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts tests/scenes/catalog/qa-l6-po-gate.json --backend webgl2 --tier low  --out test-results/r12-diagnostics/l6-gate-low
   ```
   The gate leaf must load, pose and release without console errors; the high/low shots must match the current
   gate appearance (one prepared material set, not two).

Also recommended once for the touched render files: `npm run scene:gate`.

## 6. Open items

- Browser verification (section 5) is the only unrun gate; this environment cannot open the Scene Lab listener.
- The four extra `.controller` sites found by the new rule were converted with direct casts to the exported
  `L8Controller`/`L9Controller` types (level-owned QA folders). They are not `as unknown as` and the rule no longer
  fires; no controller API was widened.
- `tools/qa/acceptance/levels/L10/tourBrowser.ts` and `L9/threatSample.ts` still cast returned objects
  (`labProbes().npcs`, `getObjectByName(...)`); neither crosses a `.view/.world/.solids/.systems/.controller`
  member, so the rule intentionally leaves them.
