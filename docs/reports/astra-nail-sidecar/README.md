# Nail gun and sidecar shooting

Compared with `3a298c449`. The two fixes change presentation only. Weapon stats, collision queries, vehicle permissions and the pin timer are unchanged.

![The moving rider fires, recoils and returns to the grips. A train of nails reaches the infected, lodges briefly and fades.](sheet.jpg)

## Nail gun

The white rod in the PO capture was a pin marker. Its shaft could reach 1.65 m and its orange washer was 22.4 cm across. A second box marker at the foot and oversized wound markers could also draw on the same actor. I removed the pin markers and replaced the large wound markers with small steel nails attached to the posed joint.

Each gameplay round draws four short streaks spaced 23 ms apart, starting at the muzzle. They travel at the projectile's 60 m/s. A moving streak is at most 21.5 cm long, including motion blur. The exposed shaft is at most 9.9 cm on the body or 7.8 cm on cover. The shaft diameter is 1.4 cm and the head diameter is 2.8 cm. Each lodged zone shows up to three small nails. They shrink away by 1.1 s on a body and 0.96 s on cover. The victim still struggles until released.

**Damage remains 14 per round at six rounds per second**, or 84 damage per second during uninterrupted fire. No damage was split between the visual streaks. The 24-round magazine and 1.6 s reload are unchanged.

## Riding

The only motorcycle-compatible action is the handgun. The actual discharge direction includes the simulation's 100° limit on either side. The seated animation now stays active while the right hand leaves the grip, the head turns toward the shot and the wrist lifts with recoil. The hand returns after the burst. The left hand keeps steering. The original motorbike grips were 71 cm ahead of the saddle. The measured steering-hand gap reached 33 cm during the draw. A swept-back riser brings the existing bar and both grip sockets into reach on both detail levels.

The firing event can arrive before the vehicle's render pose. The renderer waits for the interpolated saddle and hand transforms, then starts the flash and tracer at the selected model's muzzle. This also covers exposed passengers firing carried weapons, including the L9 APC hatch, where shoulder aim now follows the downward slope toward ground targets. The roof and deck guns retain their own articulated muzzles. The ordinary bicycle disables attacks.

## Capture method

The [Scene Lab check](../../../tools/qa/nail-sidecar.ts) mounts the real motorbike with the corgi and fires while moving. A second scene fires from the street at a runner. Both use the game camera at 1440 × 900 with seed 33. The sheet uses native pixel crops. Scene Lab multiplies camera distance by zoom, so 1.5 shows a wider view. The camera check covers the motorbike and nail gun. The APC hatch uses a loaded-model render test with a downward shotgun shot.

Run each backend and quality pair from the repository root. The command uses the shared headless browser pool and writes raw frames and measurements under `test-results/nails/`.

```sh
for backend in webgpu webgl2; do
  for quality in high low; do
    SCENE_PORT=3765 BROWSER_POOL_BACKEND=gpu npx tsx tools/qa/nail-sidecar.ts "$backend" "$quality"
  done
done
```

## What the camera shows

I inspected all eight rows. On WebGPU and WebGL2 the dark handgun stands out against the road, the flash meets the barrel, and the barrel tips up before the courier puts her right hand back on the bar. The left hand stays on the grip. The four short silver streaks remain separate on both tiers and at both zoom settings. The thin line behind them is the aim guide. I saw no white pin rod or orange disc.

At zoom 1 on HIGH the embedded nails show as a small spray of silver near the runner's face. On LOW the runner bends forward and the helmet obscures some of the metal. At zoom 1.5 I can follow the volley and the tug, but cannot reliably count the embedded nails on either tier. Cover contacts were verified in the render test.

| Measurement | All eight camera configurations |
| --- | --- |
| Moving motorcycle | Two shots per run, 16 total |
| Distance from model muzzle to tracer start on discharge | 0 m for every shot |
| Barrel lift three ticks later | 9.34° |
| Largest left hand to steering grip gap from frame 35 through return | Less than 0.001 mm |
| Nail gun | Three rounds at ticks 20, 30 and 40, two hits, runner HP 60 → 46 → 32 |
| Embedded nails | Six at frame 59, zero at frame 120 while still pinned |

## Checks

Typecheck passed. ESLint on all 24 changed TypeScript files reported zero errors and one existing function-length warning in `first-person-weapon.test.ts`. All 74 focused render tests and five motorbike and hatch tests passed. The architecture and architecture-fixtures projects passed all 109 tests on one worker with a 7 GB heap.

A broader run of `tests/engine/vehicles.test.ts` had one failure at line 998. The L9 APC fence breakout test counted three boarders with right steering and expects at least four. Running that case again with the original `3a298c449` source produced the same result. I left the simulation and assertion unchanged.
