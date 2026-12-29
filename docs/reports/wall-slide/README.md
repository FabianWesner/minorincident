# wall-slide: L4 forced-nook spearhead stall (seed 3)

## Finding: not shared steering; the corgi plugs the corridor

Probe: L4 passive, courier teleported into the 1 m nook at (-27.3, -5.3) when the north breach opens
(`scratch` diag based on otf/diag-scripts/l4diag.ts, per-tick writer trace on `SolidRegistry.wrote/commit`).

- #346 stands at (-25.66, -6.53). `steer` picks the corridor waypoint (-27.25, -6.75) in straight view (route
  ... -27.25,-6.75 → -27.25,-6.25 → nook), i.e. the "way round" is already chosen; the response velocity (-3.18, -0.43)
  points at that waypoint, not into the wall. A 0.05 m step west is clear of statics and bodies.
- Every tick `infected.update` moves it ~0.05 m west and `cleanup.separation` pushes it back east: the corgi (#5, standing
  passive companion at (-26.74, -7.19), yaw -1.2, i.e. its spine laid across the corridor) is 1.26 m away; the
  infected-vs-companion spacing reach is 0.35 + 0.9 (companion ring, no Metro queue) + 0.015 = 1.265 m, and a passive
  companion is `fixed` in separation, so it never yields.
- Physically it is plugged too: a `solids.clear` scan across the corridor (x -27.6..-26.0, z -7.2..-6.45, r 0.35) is
  body-blocked in every cell (corgi capsule r 0.44 ± 0.4 spine, plus #334 holding the nook's north mouth). No wall slide,
  corner rounding or re-path can pass it; the only other way in is the south mouth, which is already full.
- Corgi moved off to (-32, -2.5) every tick (diagnostic only): north spearhead attacks at 8.0 / 8.6 / 9.2 s on seed 3.
- The courier is not unthreatened on seed 3: 482 attack telegraphs on her from other infected over the probe
  (seeds 1/2/4: 608/433/284), #334 from the north mouth and #232/#139 from the south.

North-member first attack, forced nook, main 2b641e063: seed 1 7.0 s, seed 2 8.6 s, seed 3 none (plugged), seed 4 7.3 s.

## Changed

- No sim change (it would change every level's sim for a queue that is physically full).
- `tests/engine/nook-approach.test.ts`: a melee chaser starting against the corridor's south face, 1.6 m from a 1 m
  dead-end nook (0.25 m grid like L4), reaches melee range inside the nook within 4 s without entering a wall. Passes on main.

## Proposals (orchestrator decision)

1. The audit row "first north attack <= 20 s with the forced nook" counts only north-breach members; in a 1 m nook the two
   attack slots are taken by whoever arrives first. Measure "first attack on the courier" (any infected) instead, or keep
   seed 3 as a known saturated case. Not changed here (never loosen targets).
2. Risk worth a separate check: a standing corgi is an immovable plug for infected (fixed in separation, 0.88 m capsule,
   1.265 m spacing ring). In a dead-end 1 m nook with the corgi in the mouth the courier could become unreachable. Not
   reproduced here (this nook is open at both ends).

Fingerprints: not needed (no sim change). Browser QA needed: none.
