# Astra next

Based on local main e95f7809c. The previous branch already shipped the articulated long-john, lagoon effects, scenery and civilian motion.

## 1. Cargo bike

[Four sides and L1 parked and mounted pairs](dispatch.jpg). Paired teal canvas panniers clear the pedal sweep. Orange straps, brass clasps, rear reflectors and the backed medical emblem carry the design around the bike. HIGH WebGL2 and LOW WebGPU, zoom 1 and 1.5. The pedal bike has no corgi trailer. Both IDs resolve to the same packed GLBs. No new texture, draw, rider, collision or rig changes. Packed triangles are 12,960 / 4,396 / 1,756 against 30,000 / 6,000 / 2,000. The three courier-bike tier validations and all four bicycle-rider-contract checks pass.

## 2. Shallow water

[L8 lagoon frame strip](lagoon.jpg) from the paused game, moving the courier in 10.2 cm increments every two ticks. HIGH shows the waterline and splashes. LOW uses rings only. This isolates the effects from locomotion. Retained the existing water audio hook, animated surface and pools. Four tests pass including the 40-actor stress case. Actors 1 and 257 could lose step progress when the first track dried. The lookup now checks the full occupied chain before reusing a slot. The three-second drying mask follows sub-cell motion and has a smaller radius at the same texture cost. Wetness is still spatial and can affect a dry figure standing very close.
