# restore-cache-audit: loud render-update errors + id-keyed render caches across an in-place restore, 2026-11-30

Base: main a380caee (after l4-weapon-litter 68616d75). Follow-up to docs/reports/l4-weapon-litter.

## Cause class
`EntityStore.restore` (every death retry, Continue resume and playtest `--checkpoint` load) replaces the entity objects with clones and
resets `nextId` to the checkpoint's maximum, so the next spawns reuse ids of entities from the discarded timeline. The render views are
not reset in place. A view that keys built objects by id and prunes only "id gone" keeps drawing the old object (or, like InteractionView,
throws every frame on it).

## Guard (no new test())
- `GameView.renderErrors` / `lastRenderError`: every frame whose update or draw threw is counted (never reset); repeats are logged again
  at 2, 60 and 3600 frames (the first message still goes through `Game.renderError` once, as before). Exposed as
  `__SS__.perf().renderErrors` / `lastRenderError`.
- Playtest (`tools/playtest/session.ts`): P1 `render-error` on the first increase in a session, `renderErrors` per run in
  runs-*.json and in summary.json `segments`. `PLAYTEST_FORCE_DEATH_SECONDS=N` kills the courier once N sim seconds into the run so a
  checkpoint segment covers the game's own retry restore.
- Smoke (`tests/e2e/smoke.spec.ts`, existing "L1 handover + outbreak" case, L3 retry step): spawns a medkit and a sedan after the
  `armory` checkpoint, restores, spawns them again in swapped order (same ids, other kind), and expects `renderErrors` 0 and only the
  new car to own a drawn VehicleView body.
- Negative check: the guard on the pre-fix InteractionView (68616d75^), L4 line-1, HIGH, 60 s: P1 `render-error`
  ("Cannot set properties of undefined (setting 'visible')"), **3526** failed frames. Same segment on this branch: 0.

## Caches audited
| View / cache | Before | Fix |
| --- | --- | --- |
| InteractionView objects | stale object, threw every frame | done in 68616d75 (owner key) |
| EntityAssets records + vehicleVariants (L4 tank/convoy/heli, set pieces, obstacles, scripted actors) | pruned only when the id vanished: a reused id kept the old model (also when the id became an infected/car drawn elsewhere) | `assetFor(entity)` is the owner key; mismatch drops all LOD variants; a load finishing for a re-owned id is discarded |
| EntityAssets passengers (evac bus) | copy kept the old look | rebuilt when the asset differs |
| VehicleView records/variants/reveal/paint copies | never pruned: a car that existed only after the checkpoint stayed parked on screen; a re-owned id kept the old body | dropped when the id is no car or its def asset differs (records released, paint copies disposed) |
| VehicleView obstacle props | never pruned | owner = archetype, frame stamp prunes discarded ones |
| ActionView weapon pickups | old weapon model at a new pickup | owner = actionId/survivorOnly/reachM, rebuild on mismatch |
| NpcView heroes (corgi, escorts, pet dogs) | pruned only when the id vanished: a hero figure followed an infected/pickup that took its id | dropped when the id is no hero |
| HealthBars boss chips | old chip on a new boss | owner = archetype |
| StaticCorpses, CorpseLayout | safe (compare entity object identity) | – |
| CivilianCrowd conversations / deadFeet, CrowdView deadFeet / feedback, PickBodies, MilitaryPerimeter segmentIds, Vfx tells/ashPuff, Blasts columns, CrowdAccessories | safe (re-checked or rebuilt per frame) | – |
| MotionPresentation, CrowdLocomotion/PosePalette, GaitPhase, hero/foot LOD bands, Vfx hit flash | at most a few frames of inherited footwork/interpolation (reset on > 3 m jumps) | not changed |
| ObjectiveMarker, MountedGunView, BicycleView, PropFixtureView, L2/L3/L8/L9 props, src/ui (minimap) | no id-keyed caches | – |

## Verification (real input, checkpoint segment 60 s, forced death at 25 s → game retry restore, zoom 1.5, headless, port 5447)
`PLAYTEST_FORCE_DEATH_SECONDS=25 E2E_PORT=5447 npx tsx tools/playtest/play.ts --levels <L> --checkpoints <id> --session-seconds 60 --quality <q> --zoom 1.5`.
Every segment is itself a restore (snapshot applied to a fresh load) plus the forced death's in-place retry; "retry" = tick when the
courier is back at full HP. Render errors are for the whole segment.

| Level / checkpoint | HIGH: render errors, retry tick | LOW: render errors, retry tick | Frame after the retry (opened) |
| --- | --- | --- | --- |
| L2 escape | **0**, t1734 | **0**, t1741 | street, houses, fences, parked car, lamps, HUD/minimap/objective all drawn |
| L3 segment-2 | **0**, t1720 | **0**, t1700 | police car, smoke columns, medkit, HUD and rack (3 slots) correct |
| L4 line-1 | **0**, t1976 (5 deaths) | **0**, t1748 (5 deaths) | tent, registration tables, generator light towers, sandbags; no weapons on the floor (HIGH was the litter repro) |
| L6 gate-90 | **0**, t1739 | **0**, t1738 | tunnel, follower column with bars, rack 4 slots |
| L7 rocket (corridor/rocket: see below) | **0**, t1696 | **0**, t1752 | ash field, group 24/24, full 6-slot rack incl. rocket launcher |
| L8 arena-zebra | **0**, t1708 | **0**, t1683 | arena fence, glowing boundary, zebra with health bar, crowd, benches |
| L10 cure-research | **0**, t1733 | **0**, t1692 | ambulance, light tower, crates, lamps, 10-slot rack |

Negative control (guard on the pre-fix InteractionView): L4 line-1 HIGH → P1 render-error, 3526 failed frames in 60 s.
Contact sheet `sheet-after-restore.jpg` (14 frames) and single frames in `frames/` are git-ignored; copies in the orchestrator scratchpad
`restore-cache-audit/`. The L4 frames at both tiers show no HUD panels at that tick (only the "South wall breached" banner); same in
the pre-change litter report frames, not investigated here.

## Found on the way: L7 checkpoint load threw (fixed)
`--checkpoints corridor` and `rocket` failed before play: "Level load failed RangeError: Racks require 1–4 actions". The retry record
carries 5 right-hand weapons after the rocket pickup (Pickups grows `rackCapacity` in the session), but a retry record applied to a fresh
load (Continue / resume path) rebuilt the loadout at the campaign size 4. `Mission.restore` now grows `rackCapacity` to the saved racks
before `setLoadout` (same rule as `Vehicles` restore). L7 rocket then loads and plays at both tiers (rows above). corridor not re-run.

## Checks
- `npx tsc --noEmit`, eslint on changed files: clean.
- `tests/shared/render-contracts.test.ts` 14/14 (remote). `tests/engine/save-progression|world-systems|missions` 17/17 on the second
  remote run (the first remote run reported 1 failure; log not kept, rerun green).
- Smoke "L1 handover + outbreak" (contains the new L3 id-reuse step): 1/1 passed (58 s) on the QA build of this branch, headless, one browser.

## Open
- VehicleFeedback (E09 placeholder boxes for `vehicle.feedback` events on non-car ids) keeps boxes per id; production emits feedback
  only for cars, so not changed.
- A corpse that existed at the checkpoint and was shot further in the discarded timeline keeps that limb mask (CrowdView feedback,
  dead entity); cosmetic.
