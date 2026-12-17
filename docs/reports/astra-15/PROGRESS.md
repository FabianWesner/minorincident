# Route review

Headless WebGL2 on Metal, seed 1, complete bot with god mode, HUD hidden. Sampled simulation every 270 ticks on HIGH with requests for zoom 1 and 1.5, plus wider intervals on LOW. Scripted cameras can override zoom. These are route samples and cannot exclude transient defects between frames.

The [L2 follow-up](L2.jpg) sampled the rescue every 65 ticks. At tick 5151 the terrace made the café windows and awning dissolve behind the courier. The wall and roof checks now use the dimensions of the shop itself. The bottom row compares HIGH before and after with LOW after. The render contract checks the view from both sides of the shop.

## GAMEPLAY FOR ORCHESTRATOR

L9, seed 1, complete bot with god mode on 597882217 plus this branch. The first two close-ups at the bottom of the [crash sheet](L9.jpg) show the corgi stranded behind the APC. At tick 7173, LevelNineCrash.seatCompanion moves entity 3 about 27 m to the passenger door before boardPassenger rejects the moving car (18.02 m/s, limit 1). The dog stays visible at (478.87, 1.45) as the APC drives away. The next offscreen attempt succeeds at tick 7243 with scripted speed zero. Both the position and passenger flag come from simulation. Consider seating the dog atomically at the offscreen cut. No gameplay or visibility override here.

## Level sheets

The follow-up HIGH run captured 297 frames at three-tick intervals from tick 7036 through the result at 7923. The Mega landed on the roof, fell beside the wreck, recovered, roared and ran out of view. No renderer errors were logged.

- [L9](L9.jpg) Keep roof fires visible beyond the cab far plane. The bypass run reached the crash. The 300 m comparison and crossing use staged APC positions.
- [L10](L10.jpg) Hide interior plaster when buildings dissolve as a whole. Verified at the farm bus stop. Both runs reached progression. The corn pocket is still on a separate lane. Accelerated captures skipped montage detail during the aerial pullback.
- [L6](L6.jpg) Clear the platform waypoint at eye level before it covers Northgate. Checked the blackout, retreat and the same exit approach near x 240.
- [L1](L1.jpg) Review depot, annex handover, alarm and escape to the fire station. No additional visual change warranted in these samples.
- [L8](L8.jpg) Align tyre prints with the elephant yard truck and replace ladder stripes with worn tread. Route frames show the original tracks, the contact check shows the fix. Staged dog combat retained its bite and shake at both zooms.
- [L3](L3.jpg) Review precinct through evacuation. HIGH god mode circled the ring at (225, 0) through tick 48346. HIGH without cheats closed the gate at 11992 and progressed at 13192. LOW progressed at 12045. No simulation edits.
- [L2](L2.jpg) Restore both faces of the fuel sign and the standing-seam canopy across detail tiers. Rechecked the courier cutout on the return from the market at tick 5956.
- [L4](L4.jpg) Separate the coach rims and hub caps from the tyre rubber on the original spinning wheel batches. Checked both tiers on arrival, then reviewed the plaza, retreat and cellar.
- [L5](L5.jpg) Restrict the metro stair reveal to the last 12 m so the courier and dog no longer appear on top of a ruined wall. Restore roof ribs and vent hatches on intact and wrecked school buses at LOD2.
