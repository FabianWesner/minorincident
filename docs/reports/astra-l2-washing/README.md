# Engine 3 on the station apron

[Reviewed comparison sheet](sheet.jpg) · Seed 1 · 1600 × 900 · Headless Chromium, Metal WebGL2

At zoom 1 and 1.5 on HIGH and LOW, the jet connects the nozzle to the truck even when the helmet hides a glove. The firefighter braces and sweeps the rear compartments. Spray and mist follow the impact. Runoff trails it into the puddle beside the bucket and sponge. The line runs to a wheeled reel at the edge of the paving.

The alarm fired at tick 1390 in both runs. Water stopped, the nozzle fell behind the boarding group, and all six assembled by the truck. The courier boarded and the mission entered the ride on both tiers. The reel, hose and cleaning kit are view objects with no collision or navigation state.

## Station walk-through

| People | What read at a glance | Change |
| --- | --- | --- |
| 1 | Standing by the step with no clear task | Holds a cup and takes intermittent sips. |
| 2 | Standing in front of the bay | Carries a bag. Its contents are ambiguous at game scale. |
| 3 and 4 | Facing each other and gesturing in conversation | Kept their gestures. |
| 5 | Empty hands and a few drifting dots | Added the wash and release. The other crew members can deliver the captain’s line while the operator stays at the nozzle. |
| 6 | Looking out toward the truck | Checks a phone. The small screen is easiest to see from the side. |
| All four civilians | Seated in pairs, with little to suggest shelter | Added striped lap blankets. The blankets suggest relief, though individual injuries remain hard to read. |

## Other water routines

The campaign search found the shared garden routine in L1 and L4. The spout could dip behind a planter and its spray was faint. The gardeners now lift the can and pour a continuous arc from the tilted rose into the flowers. The sheet includes L1 in game view and L4 from an inspection angle during the bus opening. The L8 groundskeeper carries a can without a watering schedule. The other campaign levels have no further water routines.

## Verification

Captured through `tools/e2e-lock.sh` with one GPU browser at a time. The comparison uses the game camera for all L2 images. The two zoom 1 images show the same tick. The last LOW frame shows a later part of the sweep. Only the view consumes the wash clock and hand targets.

The focused checks cover the actual gloves in three mesh detail levels, nozzle angle and clearance, release at the alarm, garden spout placement, shared held props and the existing truck route. The view architecture checks also passed. Two levels now call `setPreferredProps`, so it no longer belongs in the list of commands with only one caller.

## For the TEST phase

The local change planner flags the full suite, architecture guards and L2 fingerprint for the integrated run. Check L2 acceptance if its fingerprint changes. The remaining deferred checks include the simulation and ownership guards, escape waves and save progression.
