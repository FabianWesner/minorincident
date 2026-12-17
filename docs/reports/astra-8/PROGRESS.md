# Batch 241 polish

Based on local main 0dacdd823. The comparisons use the follow camera at 1280 × 720, DPR 1, HIGH, headless WebGL2 on Metal.

## [Northgate lamp](lamp.jpg)

Replayed the eastward input from (283, 32). The yellow cube belongs to the boundary hazard lights. The rail disappeared under the foreground mask while the instanced lamp glass stayed opaque. Applied the same mask to the emitters in batches with hazard lights. The ground pool stays lit. Checked three positions at zoom 0.5 including the point where lamp and rail return.

## [Paused cellar](pause.jpg)

At ticks 9050 and 9250 the paused renderer kept the exterior flash at 0.296417 opacity because no animation frame had advanced the indoor blend. Apply the indoor mask on the first presented frame after descent and retain the timed fade on exit. Checked the paused HUD and Escape menu, both with zero residual flash.

## [Stair panels](stairs.jpg)

The cellar model exempted the entire stair enclosure from the foreground cut. Added a view trait that reuses the existing depth test against the courier’s projected bounds. The back shelves, railing and floor remain visible. Checked the full figure at ticks 9050 and 9250 with overlays hidden.

## [Camp nook](tent.jpg)

The group cut removed most of the tent and part of the neighbouring awning, leaving the black base exposed. The reception kit now uses the same bounded cut as the panels. Checked both zooms beside the entrance at (−27.3, −5.3) and stepped closer to (−27, −6).

## [Tree canopy at DPR 1](crown.jpg)

At (−4, 48) the dark road showed through a binary noise pattern. The palette output now carries the feather to alpha-to-coverage, with jitter limited to one of four MSAA samples. Shadows retain the leaf mask. Compared native crops at zoom 1 and 1.5 and checked LOW separately. HIGH submitted the same 357 and 195 draws at those zooms. Some fine stippling remains at the transition.

## Verification

Typecheck, changed-file ESLint and 158 tests across shared architecture, render contracts and ground cover passed. Strict full-state fingerprints matched a fresh run of 0dacdd823 for 18/18 cases across L2, L4 and L7 (empty, complete and retry, both tier labels). No simulation or generated layout files changed. WebGPU was not tested.
