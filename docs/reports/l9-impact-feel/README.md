# l9-impact-feel (PO 2026-12-17)

## 1. P1 gatling: LMB did nothing ("I click the mouse button to shoot ... nothing happens at all")

Cause: while driving with no movement key held, every mouse move switched the input to the `mouse-only` hold-LMB-to-drive scheme,
and `VehicleGun` ignores LMB in that scheme (heat stayed 0 %). `InputSystem.setDriving(on, gun)` / `setVehicleGun` keep the mouse in
`mouse-keyboard` while a gun vehicle is driven: keys drive, mouse aims, LMB fires. The cab cursor projects through the cab camera
(View.simPointer off while the gun is manned), so tracers go where the cursor points. Hold-LMB steering is gone in the L9 APC (keys only).
No gamepad support exists in the game; touch LEFT already fired.

- `tests/engine/input.test.ts` "Driving a vehicle with a roof gun": scheme, left held, aimPoint, throttle 0 from LMB.
- `tests/e2e/l9-cab-gatling.spec.ts` (real mouse move + LMB down 2.5 s in the cab, no key): passes; with `setVehicleGun` disabled it
  fails with HUD "Gatling (LMB) heat 0%" (the PO's symptom). Passing run: heat 27 %, rounds > 5.

## 2. Fuel station on the road

The station is an L9 sim set piece (`spawnSetPiece('bld.gas-station', (418, 41))` in `driving/course.ts`), not a layout placement,
so the layout placement sweep never saw it. It stood on the countryside gravel lane (centre x 424 at z 41). Now (417.8, 32.6),
yaw -0.559: west of the lane, pump forecourt facing the road and touching its edge (footprint clear of all route + detour lanes by
0.2 m, cuts in at 0.6 m). New sweep `tests/levels/setpiece-lanes.test.ts`: loads L1-L10 natively, every spawned `bld.`/`kit.`
footprint vs the district lanes (+ L9 detours); level-crossing kits exempt. Before: 1 offender (the station); now 10/10 pass.
Art note: the station model reads old/flat (red box, little texture) — for the art lane, not restyled here.

## 3. Ride / impact feel (presentation; one sim tweak)

- `src/render/vehicles/vehicleRide.ts` RideDetector per tick: landing (all wheels off >= 8 ticks, strength from sink speed),
  kerb/ramp lip (suspension stroke >= 3 cm/tick), solid hit (>= 2.5 m/s lost in one tick from >= 4 m/s: poles, lamps, walls),
  rumble 0..1 (authored strips via `presentation.vehicle.rumble` = L9 boost strips, plus rough ground). Teleports ignored.
- `VehicleBumps`: landing sinks hull + cab eye 16 cm then rebounds; kerbs kick the nose; prop rams knock it down; rumble buzzes
  (20 Hz) body and eye; `View.shake` for the driven car (cab and follow camera), camera-shake setting honoured. Windscreen blood
  only from bodies.
- Audio (`src/audio/vehicleRideAudio.ts`): landing = vehicle.crash + impact.thump + impact.body.metal + explosion.debris; solid hit
  similar; kerb = thump + clank; strips = `prop.roll` drone pitched by speed; prop rams layered by material (wood: prop.break +
  thump + crash; metal: crash + clank + thump; glass: lamp.break ...); flung prop landing = thud. Existing CC0 cues only.
- VFX (`src/render/vfx/effects/propImpact.ts`): material chips, metal/glass sparks, dust; landing dust.
- Sim (Obstacles.fling): light props were thrown at 0.85 x hull speed straight ahead and stayed under the bonnet, below the cab
  view. Now carry 1.4 (cap 26 m/s) plus a sideways kick (0.15 x speed) away from the centre line. L9 fingerprints pending.
- Masts/poles: street lamps and utility poles stay solid (layout props with static colliders; making them knockable is a sim
  change across the district collider pipeline). Hitting one now bangs (solid-hit layers) and jolts the camera. Street signs,
  benches, bins, cones, crates, fences, carts, pallets, mailboxes are the knockable obstacles (unchanged list).
- Shared code: every driven car (L2 fire engine, L4, L8 APC) gets the jolts, shakes and sounds; the rumble strips are L9 only.

Tests: `tests/levels/L9/impact-feel.test.ts` (native: culvert jump landing = layered crash + sink < -5 cm + shake > 0.3; boost
strip rumble > 0.5 with drone and body buzz, drone stops after; bench ram = prop kick + wood crash layers, gain > 1).
Browser: `tests/e2e/l9-impact-feel.spec.ts` (real W from the L9 start through the x -468 barricades, high, WebGL, audio on):
audio log has prop.wood, prop.break, impact.thump, vehicle.crash. `ram-strip.jpg`: frames 4 ticks apart — barricades at the
bonnet (row 1), speed 63 -> 57 km/h at the ram, a barricade tumbling off the left pillar (row 2, frames 1-3).

## Browser QA needed

- L9 high then low, zoom 1, WebGPU and WebGL: drive the first stretch (x -500..-430) through the barricades/clutter at 50+ km/h:
  do props visibly fly in the windscreen (not only at the pillars)? Is the cab jolt readable but not nauseating? Chips/dust visible?
- Culvert jump (-320, road) at full speed: landing sink + shake + crash sound; strips at x -290 (road): buzz + drone, not too loud.
- Hit a street lamp / utility pole at speed: bang + jolt, no false crash on checkpoint loads or the L9 crash handover.
- L2 fire engine and L8 APC: kerbs and prop hits shake the follow camera lightly; no shake on idle.
- Rough-ground rumble (off-road) is subtle by design; dashboard needles/wipers do not jitter (not built).

## 12-18 follow-up: gatling still cold on PROD c14f023b8 (lane gatling-fire-2)

PO: "The Gatling gun is following the mouse, but is not shooting when I click." Her replay (440d02a0, replayed on main): input fine
(scheme mouse-keyboard, `left` held, aimPoint set, vehicle manned) but `VehicleGun` saw `left` all false. Cause:
`ControlIntent.resolve` moves LMB (`left`) onto the selected weapon's side when `mouseAttack` is set; her save had the army MG
selected in the RIGHT rack, so `left` was zeroed and `right` set. A fresh save selects LEFT, which is why the 12-17 e2e passed.
Fix: no remap while the roof gun is manned (`vehicleGun.manned()`). Also: Hide UI (H) hid the cab frame (it lives in `.hud`); the
frame/gauges now stay (`body.ui-hidden .hud>:not(.apc-controls)`). The "huge floating barrel, no frame" PO screenshot was Hide UI.
e2e `l9-cab-gatling.spec.ts`: LEFT and RIGHT selected weapon, real mouse at start, after culvert ramp, after checkpoint restore;
RIGHT is red without the fix (0 rounds).
