# l7-rocket-fx

PO: "L7 - The explosions of the rocket launchers are completely lost. That's a bug."

## Root cause found
- Ground blasts (grenade, pipe bomb, barrel, propane, car, tank shell) carry no height; `Blasts.play` drew fireball,
  debris, scorch and smoke at y = 0 and the E15 ring at 0.7 m. L7's Northgate street is 3.9 m high (terraces 2.55 m and
  0.75 m further west), so these blasts were buried under the paving. Pre-existing (also before the Astra rebuild).
- Fix: `Vfx` passes the district `groundHeight(x, z)` under the blast (same source as its pounce/fire/smoke effects);
  air bursts (rocket) keep their burst height. Regression: `tests/shared/render/blast-surface.test.ts` (fails without the fix).
- Sheet: `l7-grenade-before-after.jpg` (grenade 3 m beside the courier on the 3.9 m street, real-time play, WebGL2 high).

## Rocket itself
The rocket is an air burst at the sim's burst height and already drew on L7 (WebGL2 and WebGPU, real-time play).
What makes rockets feel lost in L7 is the swarm: native probe at the corridor checkpoint, firing at the nearest
infected every 75 ticks: 14 presses -> 10 refused ("too-close", < 5 m), 1 silent dud (body inside 5 m arming), 2 bursts.
A dud vanishes without any effect. Options for the orchestrator: a small visible dud puff; lower swarm density
(see branch `lane/l7-spawn-spread-wip`).

## Browser QA needed
- L7 corridor checkpoint, HIGH and LOW, zoom 1 and 1.5: throw a grenade / blow a barrel on the raised street near the
  pickup truck (x 270-285, z 10-20): fireball, debris, scorch and smoke on the street surface, not under it.
- L4/L1 (flat ground): grenade and car blast unchanged.
- Note: `a.step()`-driven captures do not advance the VFX clock (frozen fireballs); capture blasts in real-time play.
