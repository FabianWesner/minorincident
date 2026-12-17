# Route review

Headless WebGL2 on Metal, seed 1, complete bot with god mode, HUD hidden. Sampled simulation every 270 ticks on HIGH with requests for zoom 1 and 1.5, plus wider intervals on LOW. Scripted cameras can override zoom. These are route samples and cannot exclude transient defects between frames.

The [L2 follow-up](L2.jpg) sampled the rescue every 65 ticks. At tick 5151 the terrace made the café windows and awning dissolve behind the courier. The wall and roof checks now use the dimensions of the shop itself. The bottom row compares HIGH before and after with LOW after. The render contract checks the view from both sides of the shop.

## GAMEPLAY FOR ORCHESTRATOR

L9, seed 1, complete bot with god mode on 597882217 plus this branch. The first two close-ups above the cab comparisons on the [crash sheet](L9.jpg) show the corgi stranded behind the APC. At tick 7173, LevelNineCrash.seatCompanion moves entity 3 about 27 m to the passenger door before boardPassenger rejects the moving car (18.02 m/s, limit 1). The dog stays visible at (478.87, 1.45) as the APC drives away. The next offscreen attempt succeeds at tick 7243 with scripted speed zero. Both the position and passenger flag come from simulation. Consider seating the dog atomically at the offscreen cut. No gameplay or visibility override here.

## Level sheets

The follow-up HIGH run captured 297 frames at three-tick intervals from tick 7036 through the result at 7923. The Mega landed on the roof, fell beside the wreck, recovered, roared and ran out of view. No renderer errors were logged.

- [L9](L9.jpg) Keep roof fires visible beyond the cab far plane. The bypass run reached the crash. The 300 m comparison and crossing use staged APC positions.
- [L10](L10.jpg) Hide interior plaster when buildings dissolve as a whole. Verified at the farm bus stop. Both runs reached progression. After rebasing onto 95258347f, replayed the crash checkpoint through the campaign handover at both tiers. The same view shows the river, wreck and courier at the same spot (527.5, 2.6 for the courier). The dog moves about 2.9 m between shots. Staged field checks with the HUD visible at x 785 showed the hidden badge and a clear cutout at z 94 and 102, no badge at z 82. Accelerated captures skipped montage detail during the aerial pullback.
- [L6](L6.jpg) Clear the platform waypoint at eye level before it covers Northgate. Checked the blackout, retreat and the same exit approach near x 240.
- [L1](L1.jpg) Review depot, annex handover, alarm and escape to the fire station. No additional visual change warranted in these samples.
- [L8](L8.jpg) Align tyre prints with the elephant yard truck and replace ladder stripes with worn tread. Route frames show the original tracks, the contact check shows the fix. Staged dog combat retained its bite and shake at both zooms.
- [L3](L3.jpg) Review precinct through evacuation. HIGH god mode circled the ring at (225, 0) through tick 48346. HIGH without cheats closed the gate at 11992 and progressed at 13192. LOW progressed at 12045. No simulation edits.
- [L2](L2.jpg) Restore both faces of the fuel sign and the standing-seam canopy across detail tiers. Rechecked the courier cutout on the return from the market at tick 5956.
- [L4](L4.jpg) Separate the coach rims and hub caps from the tyre rubber on the original spinning wheel batches. Checked both tiers on arrival, then reviewed the plaza, retreat and cellar.
- [L5](L5.jpg) Restrict the metro stair reveal to the last 12 m so the courier and dog no longer appear on top of a ruined wall. Restore roof ribs and vent hatches on intact and wrecked school buses at LOD2.
- [L7](L7.jpg) Lay shared medkit pickups flat with the cross facing up. At the evacuation ring the uncollected pack now sits underfoot instead of covering the courier’s legs. Pickup positions and collection rules are unchanged.

Checks passed before the batch 242 follow-up with typecheck, ESLint on changed files, asset validation for veh.school-coach and veh.school-bus, 23 targeted tests and 109 architecture tests. Route captures began on 64d5c614c. The river and corn checks, final bus roof and medkit captures and validation include main through 95258347f.

## Batch 242 follow-up

- [L9](L9.jpg) The cab now draws only the camera-mounted gun between the mirror and radar. The world model returns with the exterior view. The extra rows compare the same firing tick on HIGH and LOW and show a 390 × 844 phone. After the bot reached tick 650, the capture harness held fire and swept aim through tick 816. The old HUD overlap was reproducible. The old second silhouette was inconclusive. The new frames show a single barrel cluster.
- [L10](L10.jpg) At tick 9361 near (1153, 8), the existing liner fix clears the pink slab on HIGH at both zooms and on LOW. The narrow cream footing remains visible at ground level. At tick 12211 near (1354, 5), the group cutaway exposed an entire plot of bare rows. Stalks now lower around the courier with a smooth return to full height over 0.95–3.2 m. Checked the road edge and a staged position inside the field at (785, 94) on both tiers.

Typecheck, ESLint on all three follow-up files and 165 tests across 16 files passed, including the architecture guards, render contracts, driving and road joins.
