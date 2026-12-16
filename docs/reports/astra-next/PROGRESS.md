# Astra next

Based on local main e95f7809c. The previous branch already shipped the articulated long-john, lagoon effects, scenery and civilian motion.

## 1. Cargo bike

[Four sides and L1 parked and mounted pairs](dispatch.jpg). Paired teal canvas panniers clear the pedal sweep. Orange straps, brass clasps, rear reflectors and the backed medical emblem carry the design around the bike. HIGH WebGL2 and LOW WebGPU, zoom 1 and 1.5. The pedal bike has no corgi trailer. Both IDs resolve to the same packed GLBs. No new texture, draw, rider, collision or rig changes. Packed triangles are 12,960 / 4,396 / 1,756 against 30,000 / 6,000 / 2,000. The three courier-bike tier validations and all four bicycle-rider-contract checks pass.

## 2. Shallow water

[L8 lagoon frame strip](lagoon.jpg) from the paused game, moving the courier in 10.2 cm increments every two ticks. HIGH shows the waterline and splashes. LOW uses rings only. This isolates the effects from locomotion. Retained the existing water audio hook, animated surface and pools. Four tests pass including the 40-actor stress case. Actors 1 and 257 could lose step progress when the first track dried. The lookup now checks the full occupied chain before reusing a slot. The three-second drying mask follows sub-cell motion and has a smaller radius at the same texture cost. Wetness is still spatial and can affect a dry figure standing very close.

## 3. Remaining scenery

Reviewed the [district sheet](../astra-motion/districts.jpg) and merged sources. The shortened acacia sprays, tunnel trim and lighting, treatment mats with separate folding cots, crop cards, coach roof, ribbed tent, cellar shutter and roadworks were already present. The picnic plank variation still resolved to woodWarm on every board. Added contrasting boards and recessed brass fastening detail on the existing material path. [Scene Lab comparison](trestles.jpg).

### GAMEPLAY FOR ORCHESTRATOR

L8 at load still uses the [presentation relocation](../astra-motion/parking.jpg) for sedan 428. Its original solid remains inside the tunnel at (104, 32). The visible car is outside the closed boundary at (120, 43). Moving the actual solid would change the layout and is outside this render pass.
