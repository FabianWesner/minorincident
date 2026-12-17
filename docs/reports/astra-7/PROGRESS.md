# Batch 240 visual follow-up

Local main c83e845b7. Paired headless WebGL2 HIGH captures use the follow camera, seed 1 and a 960 × 540 viewport. The first three comparisons use test teleports, the cellar uses the completion bot.

## [L10 farm road](L10.jpg)

At (1357, 6) the apparent shoulder was a drain and service walk painted every 12 m into the industrial terrain. The farm stretch now uses stubble and tractor ruts. Actual road and apron geometry also crossed 23 and 33 plot footprints respectively in the source layout scan. The farm access strip is 8 m wide, with 14 m aprons retained at the complex. The generator fits stalks and furrows together with a 45 cm margin along the road lines. It retains the original centres, fire cells and concealment bounds. In the base layout plus generated decor, 66 of 397 tiles needed a smaller visual footprint. One is in the concealment strip, so its original cover extends beyond its drawn rows.

The new road-joins test checks the scaled plots against triangles from the whole shoulder and apron meshes. The independent scan found zero intersections after the change. No generated layout edits.

## [L7 Northgate](L7.jpg)

At (289, 32) the obstruction is the perimeter rail batch. Dedicated materials apply the foreground cut after static instancing, avoiding the placement mask stream that rails lack. At the metro mouth near (255, 15) the painted NORTHGATE panel bypassed the existing canopy cut. Both now reveal the courier. Checked the reported position, the adjacent approach and six points around the entrance, including zoom 0.5.

## [L2 blossom cutout](L2.jpg)

At (−4, 48) overlapping alpha-tested cards made a hard pink circle. The cards now share a screen-space dither across a wider transition and lose saturation towards the opening. The solid wall cut and the outer foliage colour are unchanged. Checked zoom 0.5, 1 and 1.5.

## [L4 cellar](L4.jpg)

The cellar inherited the plaza smoke grade. Descent now turns off atmospheric haze, pushes fog beyond the room, cools the skylight and concentrates the warm stair lamp against a blue workbench pool. Added a hood above the bench and shortened the cutaway fade. At ticks 9050 and 9250 the room has deeper shadows with the stair still lit. The WebGL2 baseline did not show the full grey wash in the WebGPU QA frame, so that exact transient remains unverified.

## Checks

Typecheck and changed-file ESLint passed. All 162 tests across architecture, render contracts, ground cover and road joins passed with one worker. Strict HIGH fingerprints against the checked-in batch239 fixture matched only 9/30. A direct run from local main c83e845b7 compared with the candidate matched 30/30 including full state. The same tick limits occur on main. No baseline changes. Visual checks used WebGL2 HIGH only.
