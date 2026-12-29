# ds-l2-firetruck — smoother L2 fire-engine drive and sound (PO 2026-12-19)

PO: *"The firefighting car level 2 and the sound could be much more smoother and better. Let a DeepSeek work on it."*

The L2 fire engine kept its route, departure tick (1657) and story timing (ride 24.32 s → 24.28 s, arrival tick
3116 → 3114 = **−0.03 s**, inside the ±1 s allowance and L2-03's 15–25 s window). The drive is now
curvature-continuous, jerk-limited and stops on a zero-deceleration S-curve; its wheels roll with the real distance
and its front wheels steer with the commanded path; the siren, diesel and air brake are new original procedural
sounds played positionally (distance attenuation + subtle Doppler) with smoothed parameters and fade envelopes.

## Files changed

- Drive: `src/levels/L2/data.ts` (path, clothoid corners, curvature/braking envelope, tuning),
  `src/levels/L2/L2TruckDrive.ts` (jerk-limited controller, terminal S-curve, wheel spin/steer, fixed steering
  autopilot scaling), `src/sim/vehicles/VehicleBody.ts` (kinematic `scriptedRide` wheels are no longer double-integrated
  from Rapier's unreliable rolling velocity).
- Presentation: `src/render/VehicleView.ts` / `src/render/vehicles/VehicleChassis.ts` were already driving
  `rideFeel` roll/pitch from `state.speed` + `state.steer` and wheels from the physics wheel state; the smoother speed,
  steering and exact wheel state now feed those unchanged paths. Beacon/siren lamp rhythm in `VehicleView.updateLamps`
  and `L2Props` is untouched.
- Audio: `src/audio/sirenSynthesis.ts` (new original siren + air-brake synthesis), `src/audio/emergencyEngine.ts`
  (slew-limited drivetrain rig), `src/audio/synthesis.ts`, `src/levels/L2/views/audio.ts` (level-owned procedural cues,
  positional loops, throttle-driven diesel, air-brake event), `src/audio/AudioGraph.ts` / `AudioService.ts`
  (parameter smoothing with `setTargetAtTime`, loop fade-in/out), `src/data/audioCues.ts` (new sound shapes only).
- Tests: `tests/engine/vehicle-engine-audio.test.ts` (siren/air-brake seam/decay and engine/siren parameter curve
  continuity), `tests/levels/L2/truck-drive-smooth.test.ts` (native L2 drive smoothness, timing, wheels, stop).
- Measurement harness + receipts: `docs/reports/ds-l2-firetruck/measure-drive.ts`, `before.json`, `after.json`.

## 1. Smooth drive

### Path

- The station apron keeps its authored 6.2 m arc (station geometry) and now eases into Elm's right lane with a
  curvature-matched S correction (curvature ramps from −1/6.2 through +0.092 back to 0; previously it jumped from
  −1/6.2 to 0 at the join).
- The two 90° street corners are **clothoid-blended** turns: 9 m centre-line radius (**10.7 m outer body sweep**,
  the fire-engine turning envelope), 4 m curvature ramps (clothoid entry → circular → exit) replacing the abrupt
  line-to-arc curvature steps. Max curvature stays 1/9 on the streets; the tighter apron arc is the authored station
  constraint.
- Speed limit is a smooth curvature/yaw-rate cap with a backward braking envelope at `planBrakeMs2 = 1.4`; the stop at
  the market is a separate symmetric S-curve (zero acceleration at both ends, `stopJerkMs3 = 1.8`, from the 4.5 m/s
  corner speed with a short dock once stopped).
- Path length 113.139 m (was 113.391 m), same endpoint `[-43,-32]`, all static solids and route props clear (checked
  with the invariant's OBB sweep and the L2 route test).

### Measured (native sim, seed 1, 60 Hz, whole drive including arrival tick)

| metric | before | after |
|---|---:|---:|
| departure → arrival ticks / seconds | 1459 / 24.32 s | 1457 / 24.28 s |
| max speed (m/s) | 7.60 | 8.98 |
| max accel / max decel (m/s²) | 2.60 / 4.00 | 2.60 / 2.87 |
| **max \|jerk\| from speed (m/s³)** | **170.2** (fwd 284.8) | **2.00** (position-derived **2.09**, discrete rideV fwd 3.30) |
| **max yaw acceleration (rad/s²)** | **12.23** | **1.06** |
| **max lateral acceleration (m/s²)** | 1.62 | **2.49** (≤ 3 target) |
| heading direction changes / short reversals inside turns | 1 / 0 | 1 / 0 (0 oscillations) |
| max path curvature step between samples (1/m) | 0.1605 | 0.00139 |
| max position step vs speed·dt + 1 cm | 0 violations (max excess −1.00 cm) | 0 violations (−1.00 cm) |
| final pre-stop speed / stop behavior | 0.159 m/s, 4.0 m/s², 0.1 s snap | 0.0010 m/s at endpoint, tail decel 2.87 m/s² then S-curve to 0, last step 1.7e-5 m |
| front wheel steer vs commanded | 0.6159 vs 0.6278 rad (decayed by old autopilot scaling) | 0.6278 vs 0.6278 rad (exact) |
| total wheel rotation vs distance / 0.34 m | 333.449 vs 333.504 rad (mismatch) | 332.7614 vs 332.7614 rad (exact, all 4 equal) |

The stop is the biggest qualitative change: the old driver hit the destination at 0.16 m/s with constant 4 m/s²
braking and then snapped to zero; the new S-curve brings acceleration smoothly from 0 to −2.87 m/s² and back to 0,
with the last 16 ticks moving 0.56 mm → 0.16 mm → 0. The test (`truck-drive-smooth.test.ts`) guards timing ≤25 s,
lateral ≤3, yaw accel <2, position jerk <3, jump violations 0, heading oscillations 0, wheel-spin equality and final
pre-arrival speed <0.02 m/s.

## 2. Vehicle presentation

- Kinematic wheels: `L2TruckDrive` now advances all four wheel rotations by the actual travelled distance /
  `wheelRadius` and sets the front pair to the path-curvature steering angle; `VehicleBody.postPhysics` skips its
  Rapier-derived rolling integration for `scriptedRide` (that was a second, slightly wrong rotation increment).
  The repaired steering autopilot compensates for `highSpeedSteering` so wheels keep the commanded angle at speed
  (previously decayed from 0.628 to 0.616 rad).
- Body roll/pitch: the existing `VehicleChassis.rideFeel` (clamped ±0.02 rad roll / ±0.016 rad pitch, 6/s response)
  now receives smooth acceleration and steering inputs, giving ~1° roll in the 2.5 m/s² corners and ~0.6° pitch
  under accel/brake without kinks.
- Lamps/beacons: unchanged rhythm (red/blue siren lamps every 30 ticks, station beacons every 15 ticks).

## 3. Audio

New original procedural cues (**self-made MIT**, no recordings, synthesised in the existing `vehicle-engine`
procedural bank like the diesel cues):

- `vehicle.fire-siren` (4.4 s loop): US-style **wail (2.8 s) → yelp (5 × 0.32 s)** alternating; analytic phase
  closes at exactly 4444 cycles with matching pitch/amplitude at the loop seam; layered additive harmonics (6)
  for the mechanical siren tone, smooth cosine pitch sweeps 600–1420 Hz, gentle periodic wobble.
- `vehicle.air-brake` (0.9 s one-shot): filtered-noise compressed-air hiss with low reservoir thump, fast attack,
  smooth fade to exact zero endpoints. Played by L2's `l2.truckArrived` event at the truck's 3D position (replacing
  the old `vehicle.skid` cue).
- Diesel: existing `vehicle.diesel-idle` / `vehicle.diesel-load` layers driven by speed (geared RPM → playback
  rate) and estimated throttle (acceleration + speed fraction → load/volume), with upshift dip. A pure
  `emergencyEngine` rig slews pitch and both layer gains per frame (rate ≤2.2/s, idle ≤1.2/s, drive ≤1.4/s) so
  gear/throttle changes never click or zipper.
- All three loops are positional (`position` + yaw-derived `velocity` each tick) → WebAudio inverse-distance
  attenuation and subtle Doppler (`dopplerRate`, 343 m/s) as the engine passes the courier.
- Parameter smoothing: `AudioGraph.updateEmitter` now uses `setTargetAtTime` for gain, filter cutoff and playback
  rate (smoothing constant 0.03–0.04 s); `AudioGraph.play` supports `fadeIn` (linear ramp from 0) and long
  `fadeOut` (exponential release before stopping the source); `AudioService.loop` uses the same smoothing for
  non-positional loops. L2 uses 0.18–0.22 s fade-in and 0.25 s fade-out.
- Unit test (`tests/engine/vehicle-engine-audio.test.ts`): asserts whole-cycle siren phase, seamless first/last
  sample step for 24 k and 48 k, max per-frame siren pitch step bounded (≤ yelp analytic derivative),
  air-brake zero endpoints/decaying tail, and engine rig per-frame `rate`/`idle`/`drive` deltas within
  `emergencyEngineSlew × dt` across both upshifts and a brake to rest; also checks throttle raises engine level.

## 4. Determinism

The drive is simulation state (`rideS`, `rideV`, truck transform) and the route/controller changed, so **L2
fingerprints are expected to change** (truck position/tick and carried crew/courier positions during the ride).
No shared-system rule was changed for other levels; the only shared sim edit is the `scriptedRide` wheel integration
skip (that flag belongs only to the fire engine). LOW/HIGH share one simulation (no tier branches added).

## Checks run

- Local: `npx tsc --noEmit -p tsconfig.json` clean; `npx eslint` on all changed files clean;
  `npx vitest run tests/engine/vehicle-engine-audio.test.ts tests/engine/level-audio.test.ts` 17/17 pass;
  `tests/engine/core.test.ts -t "rng streams"` and `street-panic-audio.test.ts` pass;
  all `tests/levels/L2` (smooth drive, carried props/bench, courier bike, market fronts) 6/6 pass in 9 s locally.
- **Remote runner queue was blocked for this lane** (`tools/remote/run.sh` sat in the FIFO behind
  `ds-infected-ring` for 23+ min while the single runner's two slots stayed held; the command was cancelled and the
  same production checks were run locally while `tools/remote/status.sh` showed the local slot free/eligible):
  - `npx vitest run tests/levels/L2 tests/engine/vehicle-engine-audio.test.ts tests/engine/level-audio.test.ts tests/engine/core.test.ts --maxWorkers=2` — all pass locally (L2 6/6, vehicle-engine-audio and level-audio suites; `core -t "rng streams"` passed separately).
  - `NODE_OPTIONS=--max-old-space-size=6144 node --import tsx/esm tools/qa/threat-audit.ts --levels L2 --maxWorkers=1`
    — **0 fail flags**, skilled `complete`, passive `complete` (skilled 162.15 s sim; receipt in `test-results/qa-threat-l2/`, not committed).
    (Main baseline at `4777f1308` was also audited for comparison: 0 flags; a first tuning that arrived 20 ticks late
    tripped the fragile 20 s L2 kiting probe, which is why the final tuning matches the original arrival tick within 2 ticks.)
  - `npx tsx tools/sim-runner/index.ts --level L2 --policy complete --seed 1 --completion-only` — **completed**
    (160.23 s sim, 0 deaths, collision failures 0).

## Browser QA needed

No browsers were launched in this lane. Check on a quiet machine (headless Playwright only; never headed):

1. **Tick 1657 (27.62 s)** — station apron `(-68.8, 36.7)`, zoom 1 and 1.5. Truck departs north, turns right out
   of the apron into Elm's lane (`z=31.25`) without any heading snap; listen for the siren wail/yelp fading in
   smoothly and the diesel idle climbing in pitch. Check the front wheels are visibly steered right during the exit
   and all four wheels roll without stutter.
2. **Ticks 2172–2280 (36.2–38.0 s)** — Elm/Juniper corner `(-40.8, 31.25) → (-28.75, 19.1)`, zoom 1 and 1.5.
   Look for one smooth clothoid turn (no yaw jerk, gentle ~1° body roll), truck centre staying in the right lane;
   listen for the siren passing the courier (subtle Doppler + distance attenuation), engine pitch dropping at the
   upshift and rising again on the straight.
3. **Tick 2571 (42.9 s)** — Juniper straight `(-28.75, 0)`, zoom 1.5. Truck at speed ~8.9 m/s, no lane wiggle;
   siren alternates wail→yelp→wail seamlessly with no loop click/zipper; check beacons still flash red/blue at the
   0.5 s rhythm.
4. **Ticks 2721–2890 (45.4–48.2 s)** — Juniper/Main Row corner `(-28.75, -19.9) → (-40.9, -32)`, zoom 1 and 1.5.
   One smooth left turn into the market street, roll visible but gentle, no curb/prop contact and no oscillating
   steering correction.
5. **Ticks 3090–3114 (51.5–51.9 s)** — stop `(-43, -32)`, zoom 1.5. Truck glides to rest over the last ~7 m with
   deceleration tapering to zero; the air-brake hiss fires on `l2.truckArrived` at tick 3114 at the truck's
   position; siren and diesel fade out over ~0.25 s (no pop). Check the crew/courier dismount overlap and the old
   story beats (doors, trapped people) are unchanged.
