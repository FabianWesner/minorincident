# Lane r13-tools — R13-2, R13-m1, R13-m8, R13-m9

Date: 2026-12-05
Scope: `tools/**`, `src/debug`, `src/render/game/viewDiagnostics.ts` and the small owner accessors the tools needed
(`GameView`, `SceneLab`, `EntityAssets`, `CrowdAccessories`, `CrowdView` footwork types, `ActionView`, `CharacterView`,
`KeyframeAnimator`, `Game`). Behaviour-preserving: no sim change, no fixture/fingerprint re-record.

## 1. R13-2 — typed Scene Lab game, no private internals through casts

### 1.1 Typed page global instead of 97 hand-written casts

`SceneLab` now takes the game as `constructor(readonly game: Game)`; `SceneLab.game` is public and typed. The page
globals are declared once in `src/debug/testApi.ts` (`__SS__` + `__SCENE__?: SceneLab`); the duplicate declaration in
`SceneLab.ts` is gone. Every `window.__SCENE__ as unknown as { game: … }` site (and the five `window.__SCENE__ as
unknown as SceneLab` sites) now reads `window.__SCENE__!.game` directly, so tsc checks what follows.

Converted cast shapes:

| old | new | sites |
|---|---|---|
| `(window.__SCENE__ as unknown as { game: Game }).game` (and nested `view`/`world` shapes) | `window.__SCENE__!.game` | 97 |
| `window.__SCENE__ as unknown as import(…).SceneLab` | `window.__SCENE__!` | 5 |
| `(lab as unknown as { game: … }).game` | `lab.game` | 5 |
| `(window as unknown as { __SCENE__?: { game } }).__SCENE__?.game` | `window.__SCENE__?.game` | 9 |

`as unknown as` counts: **tools 233 → 112, src/debug 8 → 8, total 241 → 120**. The remaining casts are page
constants (`window as unknown as { __playtest* }`), DOM/three duck typing, and headless test fixtures; none reaches a
game/view/world/solids/controller member.

### 1.2 Stale tools fixed against the current API

- `tools/qa/lod-pop-probe.ts` `--production-pacing` no longer touches the removed `GameView.params`. It calls the
  declared lab control `game.view.labControls().useProductionPacing()`, which keeps the inspection API installed but
  makes `GameView` take the production waits (`swapSlot`, `backgroundReady`, preparation) instead of test-mode
  shortcuts.
- `tools/qa/acceptance/levels/L9/evac-hold.ts` `SETUP=wall` no longer calls the removed `LevelNineDriving.placeCar`.
  It calls the exported free function `placeCar(controller, car, x, z, yaw)` from `src/levels/L9/driving/course.ts`.
- `tools/qa/acceptance/levels/L9/livePrefix.ts` had the same class of stale cast (`missions.controller.level.state`);
  it now reads `systems.vehicles` / the typed `mission.state()` value.
- `tools/playtest/frames.ts` read the removed `world.missions`; it now reads `world.systems.missions`.
- `tools/playtest/capture.ts` read private `view.marker`, `view.districts` and `view.courierForeground`; it now uses
  `diagnostics().objectiveMarker`, `labControls().staging.districts` and the snapshot.

### 1.3 Lint: the remaining cast shapes fail

`eslint.config.js` adds a type-aware rule (`privateCasts/no-private-cast`, tools only, `projectService`):

- rejects any `as unknown as` of the typed page globals (`__SCENE__`, `__GAME__`, `__EVAC_GAME__`);
- rejects a structural target naming `game`, `view`, `world`, `controller`, `systems`, `solids`, `__SCENE__`,
  `__GAME__`, `__EVAC_GAME__`;
- rejects a structural cast of a repository class to a member that is private (or no longer exists);
- rejects `as any` over a repository class instance;
- rejects bracket access (`x['member']`) to a private property.

Ratchet: the rule has **0** sites in the repository. New fixture test
`tests/shared/architecture/tool-private-casts.test.ts` covers the scene-global cast, a private-member local cast, a
removed method on a level controller, `as any`, bracket access, and the allowed typed global/page-record reads.

## 2. R13-m9 — one L3 test-internals exposure, used by tests and the tools

The same-level acceptance tools now use the existing level seam instead of re-writing its type:

- `tools/qa/acceptance/levels/L3/fallback.ts` and `batteries.ts` import `testInternals` from
  `src/levels/L3/LevelThreeCollapse` (the same seam the tests use);
- `tools/qa/acceptance/levels/L6/edgeFixtures.ts` uses `testInternals` from `LevelSixSubway`, whose seam gained the
  `guide` member the tool drives;
- no second L3 type literal remains. `testSeams/no-test-internals` now permits only the **same level's** acceptance
  folder; the fixture test asserts same-level is allowed and a cross-level import still fails.

## 3. R13-m8 — per-level threat observer contributions

`tools/playtest/threat-observer.ts` no longer imports `l10PursuitOf` or reads `world.levelServices.L7`. The two reads
moved to per-level sample contributions (the R9 precedent):

- `tools/qa/acceptance/levels/L7/threatSample.ts` → `{ followerAlarm, group }` from `l7EncountersOf(w)`;
- `tools/qa/acceptance/levels/L10/threatSample.ts` → `{ mega }` from `l10PursuitOf(w)`;
- each level's `lifecyclePolicy.settings().threatSamples` registers its contribution. The shared observer keeps only
  the spread (`...extra`) and no level name.

The shared sample now has no `followerAlarm`, `group` or `mega` literal; the per-level samples supply the same keys in
the same shape for their own level (and `{}` / `{ mega: null }` elsewhere, preserving the prior JSON).

## 4. R13-m1 — read-only diagnostics port, one QA surface

`src/render/game/viewDiagnostics.ts`:

- `crowd` is now `CrowdDiagnostics`: `footwork.cap/count/states/far` (read-only typed maps) plus `batchKeys`; it is no
  longer the live `CrowdView`;
- `interactions` is `InteractionDiagnostics` (`drawnPickups()`), no longer the live `InteractionView`;
- `entityAssets` no longer hands out `setPassengerPlacement`; `accessories` no longer hands out `fit`;
- `objectiveMarker`, `render`, `figures()`, `renderProbe()` and `snapshot()` joined the port.

`GameView.labControls()` is the one mutation seam: `setPassengerPlacement`, `fitAccessory`, `setCrowdFootworkCap`,
`resetCrowdFigure`, `useProductionPacing`, and the Scene Lab staging objects (`staging`, formerly `labProbes()`).

GameView's overlapping public QA methods `getState`, `labProbes`, `crowdFigures`, `renderDiagnostics` and
`renderProbe` are removed. Callers use `diagnostics().snapshot()`, `.figures()`, `.render`, `.renderProbe()` and
`labControls().staging`. The new `EntityAssets.setPassengerPlacement`, `CrowdAccessories.fitAccessory`,
`ActionPickups.diagnostics`, `CharacterView.characterFor` and `KeyframeAnimator.phaseValue` accessors are the only
owner changes; no construction order changed.

### Seam classification (r13-common rule)

- Typed page global, `ViewDiagnostics`/`labControls` and the owner accessors are **(a) neutral shared data**: every
  level gets the same shape, and no branch is encoded.
- The L7/L10 threat contributions are **(b) declared level seams** in the per-level QA folder
  (`tools/qa/acceptance/levels/LN/threatSample.ts`), registered through that level's lifecycle policy (R9 precedent).
  They live outside shared `tools/playtest`; no shared code names a level.
- The L3/L6 `testInternals` use is **(b) the existing declared level test seam**; only the same level's acceptance
  folder may import it (lint), so it cannot become a shared path.

## 5. Gate evidence (this worktree, after `origin/main` = 045241e4)

| check | result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npx tsc --noEmit -p tsconfig.sim.json` | PASS |
| `npm run -s lint` | **0 errors**, 118 warnings (unchanged) |
| `npx tsx tools/qa/lint-ratchet.ts` | `ok: {"max-lines":1,"max-lines-per-function":117}` |
| `npx vitest run tests/shared/architecture` | **10 files / 30 tests passed** |
| fingerprints L1–L5 (`--strict-full --compare base.json`) | **30/30 identical** |
| fingerprints L6–L10 (`--strict-full --compare base.json`) | **30/30 identical** (60/60, no re-record) |
| remote `vitest run tests/engine tests/shared` | **80 files / 361 tests passed** with `--maxWorkers=2` (672 s) |

Notes: the same remote command without `--maxWorkers=2` had one failure,
`runtime-field-owners.test.ts` timing out at 31 s under concurrency (the file takes 29.9 s alone). Rerun alone:
**1/1 passed, 37 s**; the two-worker full run is green. The sparse worktree was missing the tracked
`assets/inf.flamingo/model.skin.glb`; it was copied from the primary checkout (content identical to HEAD, no source or
fixture change) before the remote run.

## 6. Browser QA needed

This sandbox has no listeners. Run headless against this revision:

1. **lod-pop-probe production pacing** (the formerly broken `--production-pacing` path):
   ```
   SCENE_PORT=3491 E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/qa/lod-pop-probe.ts --tier high --backend webgl2 --level L10 --production-pacing
   ```
   Expect no `view.params` TypeError; the probe should wait for production pacing and still report placements.
2. **L9 evac-hold wall setup** (the formerly broken `placeCar` path):
   ```
   SETUP=wall POLICY=passive TIER=high node --import tsx/esm tools/qa/acceptance/levels/L9/evac-hold.ts
   ```
   Expect no `placeCar` TypeError; the APC is parked at 467.5,-20 and the run reaches the evacuation log.
3. **Converted browser tools (representative)**:
   ```
   npm run scene:hat-eye
   npm run qa:evac-buses
   npm run qa:vehicle-motion
   npm run qa:vehicle-campaign-motion
   npm run playtest -- --levels L7 --quality low --mode continue
   npm run scene:gate
   ```
   The first exercises `fitAccessory`; the second/third/fourth exercise the lab controls (passenger placement,
   footwork cap/reset); the L7 playtest exercises the new level threat sample and the capture snapshot fields; the
   last loads the touched render files (orchestrator runs it per lesson 2026-12-04).

## 7. Open items

- Browser verification above is the only unrun gate.
- `runtime-field-owners.test.ts` sits at 29.9 s of its 30 s budget on the runner; under four-way concurrency it can
  time out. The final remote gate therefore used `--maxWorkers=2` (r7 rule); no timeout was raised.
- Fingerprints and fixtures were not touched; no delta report is needed.
