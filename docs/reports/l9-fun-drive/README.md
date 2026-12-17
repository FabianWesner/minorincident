# l9-fun-drive (PO 2026-12-16)

PO: "I really dislike this scene. I just want to drive through the street ... no forced stop ... more curves, obstacles, jumps ...
run over all the objects standing around there, so that they go flying and crash loudly ... give me a gatlin gun fixed to the car".
PO: "One car is driving through the other."

## Native receipt (seed 1, complete bot, `npx tsx tools/qa/acceptance/levels/L9/funDriveReceipt.ts 1`)

completed, 134.1 s, 0 deaths, route road (detour), 4 evacuees at the trucks; longest APC stop while driving 153 ticks (2.55 s, the
bridgehead drop-off at x 450); 34 props smashed; gatling 589 rounds, 57 kills; vehicle footprint overlap > 0.2 m: none. The bot
drives the authored detours, which skip the ramps and chicanes by design (jumps are proven in tests/levels/L9/fun-drive.test.ts).

## Browser QA needed (not run in this lane)

- L9 high then low, zoom 1 and 0.5, WebGPU and WebGL: the roof gatling on the APC from outside (any driving tick, e.g. after load):
  sits on the roof behind the existing turret, not floating or sunk (VehicleGunView look: baseY 2.2 m on the model, scale 0.8, mount
  forward -0.7 m), the deck base is hidden, pivot turns toward the cursor, barrels spin, heat glow shows when hot.
- Cab view (L9 is cab-only while driving): hold LMB with W held: tracers and muzzle flash start at the roof gun; is the gun or its
  fire readable from the cab? No dedicated cab barrel model was built: if the barrel is not visible from the cab, a cab-side barrel
  view is the follow-up. HUD heat bar "Gatling (LMB) heat n%" and the overheat lock after ~8 s.
- Roadside clutter (first stretch ~x -430 on every route): cones, bins, benches, mailboxes, signs, crates, recycling bins, fences,
  carts, pallets on the verges and lane; drive through at speed: props fly 1-4 m up, tumble, settle; crash and landing sounds; first
  appearance hitch of the new prop models (not prewarmed).
- Jumps: road culvert (-250, -338) and hardstand (290, -329), countryside hayrick (-200, 247.7) and cattle-grid (260, 238), shortcut
  dry-wash (-100, -24.4) and spoil-heap (300, -12.9): ramp geometry on the road, airtime, landing shake.
- Chicanes (jersey barriers): road x -200..-152 and 170..218, countryside -10..38, shortcut -60..-12: barriers on the asphalt.
- Rail crossing x 380: drive-through, no stop, no hatch scene; bridgehead: 3 s drop-off, hatch shut, survivors run to the trucks,
  the trucks leave only once nobody walks and never through the APC/bus.

## l9-fun-drive-2 (follow-up)

- Cab barrels: with the camera in the hull looking along it, a second copy of the gatling (barrels + receiver, scale 0.2) sits in
  the upper right of the cab picture, swings up to 20 degrees toward the aim, spins, and the muzzle flash and tracers leave from it.
- Roof gun moved to the rear deck behind the turret (model forward -1.6 m, base 2.15 m, scale 0.9; sim pivot forward -1.6 m).
- Obstacle prop models are loaded and staged in the loading warm-up when a level has vehicle obstacles.
- Curves: routes.json gained rounded S-bends (road x -280..-170 and 150..242, countryside -190..-104; turns 10-29 degrees per
  vertex); D-CROSSING regenerated (dress re-run renumbers/moves scatter). Road 1606 m, countryside 1377 m (+2 %).
- Native receipt seed 1: complete 134.2 s, longest stop 2.55 s (drop-off), 37 props smashed, gatling 594 rounds / 61 kills, no
  vehicle overlap > 0.2 m.
- Frame strip (pool, 1 GPU context, WebGL high, real W/A/D + mouse): cab gatling with tracers, roadside clutter, culvert jump
  (0.93 s airtime at 57 km/h), the S-bend taken at 64 km/h, roof gun from outside behind and in front.

Browser QA still open: low tier, zoom 0.5, WebGPU; the cab copy's size on portrait/phone aspect; first-stretch stutter measurement.
