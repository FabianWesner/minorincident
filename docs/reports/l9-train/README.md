# l9-train (PO 2026-12-17)

PO: "There are tracks alongside. It's best to have a train going in a circle. A burning train. A burning, wrecked train that just
keeps going in a circle. I can't stop it, I can't do anything about it. But if I get in its way, it will run me over and shove me
aside, and do heavy damage to my car."

## What was built

- **Loop** (`src/levels/L9/driving/trainLoop.ts`): a rounded rectangle x 60..245, z -375..300 (corner radius 25 m, 1677 m). Both legs
  run north-south and cross every route line and detour square-on on straights between the ramps/chicanes; the south edge runs
  alongside the road, the north edge alongside the countryside lane. The old x 380 stub crossings (three disconnected 41 m stubs, no
  train) are gone; their `mid-crossing` checkpoint at x 380 is unchanged.
- **Train**: locomotive 16 m + coach, boxcar, open wagon (13 m each), 16 m/s steady (one lap 105 s), pose = `trainCars(tick)`
  (bogie chord, cars cut corners like stock). No entity, no physics body: cannot be stopped, damaged or derailed.
- **Contacts** (`driving/train.ts`, per tick in the drive): SAT of each car box vs every enabled vehicle hull (APC, bus, ...), the
  courier on foot and infected. Vehicles are pushed out sideways every overlapping tick (never left inside), get 11 m/s lateral +
  60 % of the train speed along the track + a yaw spin; the first contact of a pass (150-tick cooldown) costs 30 % of max durability
  (floored APC: never killed). Courier: knocked 6 m, 55 % of max health. Infected: smashed (vehicle damage, permanent). Every hit is
  in `driving.state.trainHits` (tick-rebased), emits a metal `prop.impact` (impulse 80: sparks/chips/dust, crash layers, hull jolt
  from l9-impact-feel) and a `noise`.
- **Crossings**: six `kit.rail-crossing` set pieces (route lines, both legs); the roadway gap, apron and box-junction paint moved to
  the legs. Signal lamps (4 per crossing) flash red alternately from 9 s before the nose arrives until the last car has passed; the
  static always-on beacon accents at x 380 were removed.
- **Layout**: the L9 layout hook clears every D-CROSSING placement within 3.6 m of the track centre line (28 props: hedges, bushes,
  a parked school bus, a sedan, a utility pole, fences); generated layouts untouched.
- **Render** (`views/train.ts`): loop railbed (ballast, sleepers, rails; LOW: sparser sleepers), wrecked scorched cars with blown-out
  windows lit by the fire inside, roof fires via the shared fire columns (`Blasts.movingFire`, new: flames, glow, smoke and light
  follow a moving pose; HIGH 7 fires, LOW 4), wheel sparks, crossing lamps. `LevelNineCamera` shakes 1.6 on an APC/courier hit.
- **Audio** (`views/audio.ts` layer): diesel drone + fire crackle on the nearest car (fade over 260 m), crossing bells at every
  approached crossing within 160 m, two deep horn blasts when the nose is within 110 m of a crossing near her, and on a hit the ride
  impact layers x1.7 + a deep crash (on top of the shared metal prop crash).
- **Bot**: the complete bot waits (brakes) before a leg while the train will be over its crossing point before the hull clears it.

## Evidence

- `npx vitest run tests/levels/L9/train.test.ts` (local, 4/4): loop closed per lap; 6 route crossings; no placement within 2 m of the
  rails; APC parked on the road crossing: 1 hit, 30 % hull, shoved off the track, never overlapping the train after; infected on
  the rails killed; courier on foot: 1 hit, > 40 % health, thrown off the rails.
- `npx tsx tools/qa/acceptance/levels/L9/funDriveReceipt.ts 1`: PASS, complete 132.3 s, 0 train hits, longest stop 2.8 s (drop-off),
  36 props smashed, 60 gatling kills, no vehicle overlap.
- `npx tsx tools/qa/acceptance/levels/L9/trainMeet.ts 1 <startM>` (train phase forced onto the bot's crossing): startM 495 / 470 /
  559 / 580: complete every time, 0 hits, waits 8.2 / 9.8 / 4.2 / 2.9 s and crosses behind the last car.
- Browser (pool, 1 context, WebGL, real time): `tests/e2e/l9-train.spec.ts` HIGH and LOW pass: APC hull 1.0 -> 0.7, shoved from
  x 246 to 253.2 / z -331 to -323 (identical HIGH/LOW). `hit-strip.jpg` (git-ignored, in the lane worktree docs/reports/l9-train/): APC on the road crossing, train arriving, contact, APC
  thrown east and spun (windscreen cracks), train runs on; last frame the train burning up the east leg.

## Fingerprints

L9 fingerprints pending (sim change: new contacts, layout clearing, crossing kits moved, bot waits).

## Browser QA needed

- L9 HIGH then LOW, zoom 1 and 0.5, WebGPU and WebGL, cab view (real drive): is the train readable from the cab at 300+ m (smoke
  columns, fire), the bells/horn audible and not too loud, the signal lamps visible from the cab at ~60 m?
- Crossings at x 60 (countryside, 12 degree route slope) and x 245: the kit's rails vs the loop rails (small kink where the route is
  not square to the leg); the kit deck vs the asphalt gap.
- Train look up close (zoom 1.5): the wrecked cars are procedural (Sculpt), no GLB; flames sit on the roofs. Art pass if it reads
  too toy-like next to the APC.
- First appearance hitch of the train meshes (built in the view constructor, not prewarmed).
- On foot near the rails (hatch fights): the knock reads, no stuck capsule.

## Known issues / left

- `npm run lint` on main already fails on `LevelNineDriving.prepare` (103 lines > 100, from an earlier merge); not touched here.
- The sim has no collision with the train outside the drive phase (crash/approach phases), by design.
- Wheel sparks are small at the outside cameras; not verified from the cab.
