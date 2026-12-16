# Hotfix: courier bike riding pose (P1, PO 12-16)

PO: "L1 Bike riding is broken. Heroine looks wrong" (crouched, knees up, feet off the pedals, hips off the saddle, arms in the air).

## Root cause
Not today's figure merge: Scene Lab `qa-courier-bike` is byte-identical on f4b80ff3 (batch237) and 6cfd8e02 (batch238).
Bisect: good at 33e41149^, broken at 33e41149 ("Astra visual rebuild L1–L10", on PROD since 12-14/15).
That squash re-pointed the manifest entry `veh.courier-bike` to the static `veh.parcel-cycle` GLB
(`aliasOf`, one `body` mesh, `requiredNodes: [root, body]`, no wheels/seat/grips/pedals) and deleted the rigged bike GLBs.
`BicycleView.build()` finds no `wheel_front` and silently swaps in the code box placeholder, which has no
`grip_*`/`pedal_*` nodes, so `riderContacts()` returns nothing: the skinned courier plays the bare ride clip
without saddle/pedal/handlebar contacts (no seat, no IK).

## Fix
- Restore the rigged `veh.courier-bike` GLBs (public + source, all LODs) and its manifest entry from 33e41149^.
- `BicycleView` logs `console.error` when a registered bike GLB lacks the rider node contract (Scene Lab `consoleErrors: 0` gates catch it).
- `tests/shared/render/bicycle-rider-contract.test.ts`: required nodes declared, present on lod0/1/2, saddle and hubs
  match `bicycleGeometry` (sim mount offset), grips ahead/either side, pedal reach 0.6–1.0 model units under the saddle.
  Fails 4/4 on 6cfd8e02, passes 4/4 with the fix.

The rider solve itself is unchanged and generic (pelvis to the `seat` node, two-bone IK to `grip_l/r` and `pedal_l/r`
sampled every frame), so it is not tuned to a body mesh. Verified with the `.trellis` courier candidates too (Scene Lab
`candidate: "courier"`).

## Evidence
`/private/tmp/claude-501/s/703325048040/scratchpad/bike/bike-pose-before-after.jpg` (images stay out of git): pre-Astra, broken main, fixed (zoom 0.5); fixed heroine/hero gear 4 HIGH close; heroine gear 0 LOW close;
TRELLIS heroine and hero candidates on the fixed bike.

## Open (not part of this hotfix)
The same squash dropped rig nodes from many aliased vehicles (wheels/lights/doors; `driverSeat`/`exitL/R` on
veh.pickup-white, sedan-green, suv-green, fuel-truck, wreck; `turret`/`gun`/`front` on veh.military-apc). Most are static
props or use per-level `modelAssets`; worth an audit by the art lane. Static `veh.courier-bike` props (L2 continuity, L10
roadside) now draw the rigged bike again instead of the parcel-cycle look.

## Browser QA needed
L1 start, mount the cargo bike, ride the Grove street: HIGH and LOW, zoom 1 and close; heroine and hero; gear 0 and 4.
