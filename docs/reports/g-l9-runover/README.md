# g-l9-runover: run-over sound and bump in the L9 APC

PO, verbatim: "L9, when driving over Zombie, I want sounds and the car should make a bump".

## Cause

The sim side already worked in L9. The driven vehicle is the `vehicle.military-apc` (armoured), so contacts go through
`src/sim/vehicles/ApcContacts.ts`. A headless probe (L9 loaded, APC driven at full throttle through 6 runners on the road
at course x 80–95) recorded 5 `vehicle.infected-hit` events with `runOver: true` and 2 chassis bumps from the old
`car.bumpAt` path. The PO missed the feedback because of how it was presented:

1. **Sound muffled in the cab.** `AudioService.play` counts every cue in the `vehicle-squash` bank as an "infected sound".
   While the player sits in a vehicle, infected sounds get the `interior-small` zone and a 2.45 kHz low-pass (meant for
   zombie voices outside the hull). So the hull's own impact came through as a dull wet pop at 0.8–0.9 gain, under the APC
   engine. The procedural cue also had no body-weight low end: 19 small wet pops and no thump.
2. **Pack anti-spam too coarse.** `AudioEventMapper` used one global 90 ms gate. Bodies hit in the same instant collapsed
   into one sound, and there was no pitch or level variation between them.
3. **No bump in the default cab view.** The bump only pitched the drawn chassis (`VehicleView`, from `car.bumpAt`). The L9
   cab lens (`src/levels/L9/views/driver.ts`, the default mode) puts the eye at the sim transform, so the eye never moved.
   The only camera reaction was `Vfx`'s run-over shake: 0.035 × 0.4 = 1.4 cm, which you cannot see. `bumpAt` was also
   throttled to one bump per 12 ticks in the sim.

## Fix (presentation only, no sim file changed)

- `src/render/vehicles/vehicleBumps.ts` (new): `VehicleBumps` turns each `vehicle.infected-hit` into wheel-pass impulses.
  - **Run-over:** the front axle lifts the nose; one wheelbase later (wheelbase ÷ speed) the rear axle drops it at 70 %.
  - **Frontal knock** (resistant body, no run-over): the nose dips.
  - **Strength** = speed (0.3 at walking pace, 1 by about 13 m/s) × body size (heavy 1.4, elephant 1.6, bloated 1.25) ×
    hull weight (an APC is 0.7 of a sedan).
  - **Limits:** each pass lasts 0.2 s. The sum is capped at 13 cm lift and 0.05 rad pitch, so a big pack never rocks the
    view.
- `src/render/VehicleView.ts`: calls `bumps.sync()` once per frame (the bump store subscribes to `vehicle.infected-hit`
  itself and drops finished passes) and applies the pose to the drawn chassis (lift plus pitch on top of the ride feel). It no longer reads `car.bumpAt`. The view also exposes `bumps` for a level lens.
- `src/levels/L9/views/driver.ts` (`RoadLens`):
  - **Cab view:** the eye rides the same pose, lifting and nodding the aim point 13 m ahead, plus a small alternating roll
    kick per hit through `View.roll`.
  - **Chase view:** gets half the lift and no pitch, because the drawn hull already bumps in front of the camera.
  - The eye movement is off when the camera-shake setting is off.
- `src/audio/AudioService.ts` and `src/data/audioCues.ts` (`cabMuffled`): `vehicle-squash` cues are exempt from the
  in-vehicle muffle (zone and low-pass); the hit travels through the chassis.
- `src/audio/infectedSynthesis.ts`: cues with the new data field `chassisThumps` (the two vehicle cues) get a chassis layer: a 72→38 Hz thump plus 4 dry cracks. A
  run-over gets a second rear-axle thump at 0.3 s (70 %). Still procedural; no samples.
- `src/data/audioCues.ts`: cue gains raised, hit 0.8 → 0.9 and run-over 0.9 → 1.0.
- `src/audio/vehicleHitPacing.ts` (new) replaces the global 90 ms gate in `AudioEventMapper`:
  - thumps at least 60 ms apart, at most 5 in any 0.6 s window;
  - each further thump in a window plays slightly quieter (1 → 0.64) at its own rate (1, 0.91, 1.08, 0.95, 1.04), so a pack
    sounds like several thumps.

Sim leftover (not touched on purpose, to keep fingerprints identical without a run): the sim still writes `Car.bumpAt`
(`Vehicles.squashBump`, `ApcContacts` controls) but nothing reads it now. It is safe to delete in a cleanup; doing that
triggers all-level fingerprints in `test:changed`.

## Review follow-up (P3s)

- The camera roll kick is per car. `VehicleBumps.kick(carId)` returns the car's latest hit with a sequence number, only
  while that hit's bump is still running. The L9 lens kicks once per new sequence of its own car, and only in the cab
  with camera shake on. Other cars' hits, and stale hits when the lens comes back, never roll the camera.
- Reversing (`forwardSpeed < -0.25`): the rear axle leads, so the nose drops first, then the front wheels lift it. A
  knock on the tail lifts the nose.
- `tests/levels/L9/driver.test.ts` now has a lens test with fake bumps:
  - cab: full lift, aim nod, one roll per hit;
  - chase: half lift, no pitch, no roll;
  - camera shake off: no lift and no roll.

## Other vehicles

- **L4 and other drivable cars and trucks** (non-armoured): `Vehicles.ts` emits the same event, so they get the same
  sound and drawn-body bump automatically. They have no cab lens: the follow camera keeps the existing small Vfx shake.
- **L9 school bus:** a hostile scripted vehicle, not driven by the player. It does not go through these contacts.
- **Bicycle and motorbike:** these already have their own bump (`BicycleView` with `squashBumpAt`) and the same event for
  sound. `VehicleBumps` ignores them because they are not cars.
- **L2 siren truck ride:** a passenger ride, not driven. `L2TruckDrive.shoveInfected` damages and shoves infected but
  emits no `vehicle.infected-hit`, so there is no squash sound or bump there. It was not changed (not a driven vehicle;
  adding the event there would touch sim). Follow-up if the PO wants it.

## Checks

Results are filled in below from the single remote bundle (Mac was RED on disk the whole session, so nothing ran locally):

- `npx tsc --noEmit -p .`: 0 errors.
- `eslint` on the 12 changed files: clean. The first run flagged size growth in AudioService and VehicleView and an id
  branch in synthesis. Fixed by moving the logic into `VehicleBumps` and into the cue data field `chassisThumps`.
- Focused vitest: tests/engine/vehicle-runover-feel.test.ts (3), tests/engine/core.test.ts (mapper pacing expectations
  updated), tests/levels/L9/runover.test.ts, tests/levels/L9/driver.test.ts, level-audio, street-panic-audio,
  escort-alarm, level-views, l9-shake-fall, qa-drivers: all pass.
- tests/shared/render-contracts.test.ts: 45/46 pass. The one failure, `ENOENT assets/inf.flamingo/model.skin.glb`, is
  the slimmed worktree (no .glb synced), not this change.
- Architecture project: 11 files, 106/106 pass.
- L9 fingerprints (`--levels L9 --tiers high` vs tests/fixtures/sim-fingerprint/base.json): 3/3 cases identical. This
  ran before the last render-only refactor; no sim file changed.
- `tests/levels/L9/runover.test.ts` (the L9 APC at full throttle through 6 runners): at least 3 run-over events, the hull
  bumps for more than 10 ticks, and the mapper plays `vehicle.zombie-runover` for at least 3 of them.

## For the TEST phase (from `npm run test:changed -- --plan`)

- Vitest deferred: tests/engine/vehicles.test.ts, tests/engine/ally-recovery-data.test.ts, tests/engine/missions.test.ts,
  tests/engine/tick-fields.test.ts, tests/tools/playtest-marker-ring.test.ts
- Full suite needed: yes (src/levels/L9/views/driver.ts: 29 tests load L9)
- Architecture guards: yes (import lines changed)
- Fingerprint levels: none (no sim file changed). Expect identical hashes everywhere.
- Acceptance: none

## Browser QA needed

Worktree was slimmed (no assets), and disk was below 11 GB, so no captures were taken here.

1. **L9 cab view, HIGH then LOW, zoom 1** (cab ignores zoom). Start L9 (`L9-default`) and drive the crossing road
   with W. The headless repro in `tests/levels/L9/runover.test.ts` places the APC on the road at course x = 60
   (`busRoadTarget(driving, 60)`), heading +x, and 6 runners at x = 80–95. At full throttle the first run-over lands at
   about tick +135 (speed about 16 m/s), with more over the next 50 ticks.
   - Check that each body gives a clear low thump and crunch above the engine, not one merged pop.
   - Check that the view nods up then down (front, then rear axle) and lifts a few cm, with a slight roll kick.
   - Check that it is never nauseating, even through a pack.
2. **Same spot, chase view** (camera cycle button). The drawn APC hull lifts and pitches over each body; the camera
   lifts half as much. Check that the wheels and hull do not sink into the road at the end of the bump.
3. **Natural play.** Run L9 to the rail stall (course x ≈ 380, wave at the stall) and the dry-shortcut zebra stampede
   (around x −80, z −115). Drive through the bodies after the restart.
4. **Settings.** With camera shake OFF, the cab eye must stay still while the hull still bumps in chase view.
5. **Cross-check one non-armoured drivable car** (L4 sedan or pickup): run over a walker on the follow camera. Expect the
   same sound and a visible chassis hop.
