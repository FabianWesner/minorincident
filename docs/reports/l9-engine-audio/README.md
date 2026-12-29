# l9-engine-audio (PO 12-16, L9 APC drive)

PO findings (verbatim): "What's missing here is engine noise." / "Wheels are not spinning." / "You still need to fix the
spinning wheels, because we also show the same car one level earlier." / "Currently I can switch perspective to outside
view, but I don't want this. This should be a first-person game. No option to go out and have a look from above." /
"Why are these not working?" (dashboard needles) / "Also missing some special effects like blood on the windscreen after
I drove over some zombies or things like maybe more breaking glass over time etc."

## Root causes

- Engine: the L9 APC did emit engine events (every 6 ticks), but `vehicle.engine-low/high` in the vehicles bank are
  78/160 Hz near-sines (measured: zero crossings 78/s, all energy below 100 Hz). Laptop speakers cannot reproduce them,
  and the cab low-pass sat at 700 Hz. Every vehicle engine in the game used the same two cues.
- Wheels: the 12-14 rebuild (`tools/blender/sslib` motor_pool `tyre()` / heavy_transport `rolling_stock`) merged the
  tyres into the body mesh of every drivable shell except the fire engine, so `VehicleChassis.carWheels` found no
  `wheelFL..` nodes. Spin sign was also backwards (positive Z roll turns a +X-facing wheel backwards).
- Camera: `RoadLens` had a cab/map mode cycled by V and a Cab/Overhead button.
- Gauges: needle and compass were drawn from live state, but redrawn only per whole km/h and degree; the road runs east,
  so the compass needle sat on E and the needle barely moved at cruise.

## Changes

- Procedural diesel bank `vehicle-engine` (src/audio/engineSynthesis.ts): one-second four-cylinder firing loops (idle,
  load) whose playback rate is the RPM, plus start (crank/catch) and stop (run-down). src/audio/vehicleEngine.ts:
  speed -> RPM through four gears (idle 750, shift 2350 -> 1250), load layer and level from acceleration, short
  upshift dip; cab low-pass 1.5 kHz. `DrivenEngine` gives any driven car without an authored engine cadence the same
  engine (audio-side, read-only). L2 fire-engine ride uses the diesel.
- Wheels: drivable shells (veh.convoy-carrier = military-apc, rescue-unit, ranch, patrol, school-coach, coupe,
  expedition) get one pivot per wheel (APC: FL/FR/F2L/F2R/ML/MR/RL/RR) with dark spokes so the roll reads; LODs
  rebuilt; draw budgets raised (APC 22 draws). `VehicleChassis` maps each pivot to its physics wheel. Contract test
  tests/shared/render/vehicle-wheel-contract.test.ts (all drivable assets x 3 LODs).
- L9 cab is the only driving camera (no V, no button; `View.simPointer` keeps the steering plane).
- Gauges: smoothed needle with engine shiver, compass card turning under a lubber line (gauges.ts + test).
- Windscreen: blood splat per body hit (size by impact), drips, fade, wipers after 3 hits smear then clear; damage
  stages 2-4 add spider webs at the edges with a glass crack sound. LOW simplified.

## Evidence

- Unit: tests/engine/vehicle-engine-audio.test.ts (RPM/gears/shift, rate/levels, loop energy >150 Hz and seam),
  tests/levels/L9/gauges.test.ts, tests/levels/L9/driver.test.ts, tests/engine/level-audio.test.ts, wheel contract.
- Browser (pooled GPU Chrome, vite dev, L9 seed 1, real keyboard driving): diesel idle/load voices present with gain
  > 0 the whole run (idle rate 0.78 at 0 km/h, 1.62 at 59 km/h, stage-3 damage rate x0.78), context running.
  Frame strip (local, git-ignored): docs/reports/l9-engine-audio/cab-strip-high.jpg — fresh / 60 km/h / turned heading
  42 km/h / after 5 hits / wipers / heavy damage (stage 3).

## Browser QA needed

- L8 escape APC and L9 drive (outside view in L8, rear mirror in L9): wheels roll forward with speed on HIGH and LOW,
  zoom 1 and 0.5; tyres sit on the road (VehicleChassis now settles 8 real wheels).
- Parked/driven sedans, pickups, SUVs, police cars, ambulance, school bus in any level: wheels visible, not floating,
  not doubled (the shells now carry separate wheel meshes).
- L9 cab: listen to the engine on laptop speakers: idle at the start, revs and shifts when flooring it, load when
  accelerating; start sound on entering; L2 fire-engine ride, L4 convoy, L7 bus, L8 car have the same diesel.
