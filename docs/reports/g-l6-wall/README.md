# g-l6-wall: L6 station walls are solid

PO 12-15 (L6, first person, "Rejoin Marcus"; debug pose x 8.59 z -17.74 by D-SUBWAY/maintenance-b): "I can walk through the wall."

## Root cause (pre-existing on main/PROD, not the QA restyle)
- The sim's L6 station collision comes from the frozen `public/assets/layouts/D-SUBWAY.layout.json` (its generator
  `tools/l6/build-layout.ts` was removed in 0ea85e30). Those boxes are the old `int.metro-station` helper boxes from
  `src/data/physicsAssets/int-4.json`, whose back-wall piers, platform columns and door lintels came out of
  `tools/assets/physics-metadata.ts` with Y/Z sizes swapped: 0.3 m horizontal slabs at y 2.35–3.15 instead of walls.
  The old generator also skipped every box starting above 2.4 m, so the columns never existed in the sim at all.
- Why the swap: the size-convention heuristic scores each collider's size against the asset's whole extents. When every
  side is smaller than the asset (walls, piers, columns, steps), |log| ratios sum to the same value either way, so the
  tie keeps the unswapped order (and float noise flips some steps). 124 colliders across ~28 assets are such ties.
  Not changed here (it would rewrite physics data for every level); see "Follow-up".
- The drawn station (int.vaulted-concourse, `tools/blender/sslib/concourse.py`, Astra rebuild 33e41149 on main) has a
  full back wall with two closed service doors, ten cast-iron columns, open hall sides (z -9.2..2) and nothing north of
  the platform beyond the hall. With the top-down camera this was hidden by the cutaway; in first person it is a wall.
- Native walk battery (real move input, 160 ticks) on main: the courier walked through the back wall and both service
  doors to z -27.45, out of both hall sides to |x| 25, off the platform's north edge to z -7.95, and through all ten
  columns. 117 escapes from the drawn floor.
- Astra's QA commit ff1bde1c only adds ceiling-height canopy/lighting (y >= 4.1); the QA station mesh and layout are the
  same as main. Not a first-person camera artefact (eye at the body centre, near 0.1 m).

## Fix
- `src/levels/L6/stationShell.ts`: level-owned solids that follow the drawn mesh (world z = -8 - Blender y): back wall
  incl. both doorways (x -15..15, z -18.3..-17.6), hall sides between the returns and the platform, platform north edge
  for |x| 15..30, the ten columns (0.86 x 0.7 m, y 0.6..5) and the two ticket dispensers by the back wall.
- `src/levels/L6/hooks.ts`: the standard `layout.geometry.prepare` step returns a D-SUBWAY copy with the shell solids,
  so they exist before the nav grid, physics, infected and follower walls are built (review: no new seam exception).
  The same step excludes the sealed pockets behind the back wall (z -28..-18.3) and beside the hall north of the
  platform (|x| 15.3..30, z < 1.6) from the walkable grid/spawn placement (declared L6 seam for `DistrictLayout.walkable(.excluded)` in
  src/sim/level/runtimeFieldSeams.ts). `src/levels/L6/mission.ts` moves the mission anchors maintenance-a/b from the
  door line z -18 (now inside the wall) to the hall side z -16.6, so the 'Stop the infected' marker and steering stand
  on reachable floor (service-0/1 have no reader). Generated layout data untouched.
- After the fix the battery leaves only the 0.76 m north overshoot onto the siding walk (z 18..18.8, bounded by the
  walkable grid), which is drawn floor of Astra's siding side.

## Tests
- `tests/engine/l6-station-walls.test.ts` (new): fails on main (back wall: courier at z -26.76), passes with the fix.
  Covers the back wall at 8 x positions (both doors), both hall sides and the return/side-wall corners (x +-15,
  z -9.4), the dispensers, the moved door anchors, the platform north edge and all ten columns.
- Remote (Hetzner) run: the new test and the L6 tunnel-wall/corgi tests in tests/engine/npcs.test.ts pass; tsc clean
  after a test-typing fix (re-checked locally); eslint clean on changed files.
- Remote final run (c893d2c1): tsc OK; architecture + architecture-fixtures 13 files / 109 tests pass; L6 tests pass.
- L6 fingerprints vs old base: empty core identical (full-state digest differs); complete and retry diverge from tick
  120. Both now finish: complete 94 samples, last tick 11280 (base 99); retry 94, complete (base 120, tick-budget).
  L6 rows (high + low) re-recorded in tests/fixtures/sim-fingerprint/base.json (Linux runner, compact JSON, L6 only).
  tests/nightly/sim-determinism.baseline.json has no L6 run: unchanged.

## For the TEST phase
- Fingerprints: L6 changes (new static solids alter the walk grid and contact). Expected: L6 hashes differ.
- Acceptance: L6 rows (escort, waves 1-2 from the shelter doors, retreat). Spawns at doors 0/1 are at z -4/+2 (inside),
  never behind the wall.
- Full suite: no (L6-only change).

## Browser QA needed
- L6, first person, high then low, zoom default: walk into the back wall at maintenance-b (x 8.6, z -17.7) and
  maintenance-a; the view must stop at the dado, not see past it. Walk into a platform column (x 12, z 9) and the hall's
  open side (x 15, z -5) and the platform's north edge (x 20, z 2).
- The 'Stop the infected' marker now stands 1.4 m in front of maintenance-a (z -16.6): check it reads as the door.
- Column light shadows on the platform floor (the columns are now solid blockers, check no light/shadow change).
- Defence phase: the columns now act as cover; check infected path around them and nobody snags on them.

## For Astra (visual-only items found while comparing mesh and collision)
- int.vaulted-concourse hall benches at Blender (4, 5) and (9, 5) = world (4, -13) and (9, -13), 3.8 m wide
  (x 2.1..5.9 and 7.1..10.9), both overlap the station stair (x 4.3..7.7, z -10..-16). The model's six benches have no collision (world (4,-13), (9,-13), (+-20, 5), (+-7, 5)).
- The hall sides between the returns and the platform (|x| 15, z -9.2..2) and the platform north of z 2 for |x| > 15
  are drawn open with nothing behind them; they are now invisible walls. A drawn wall/rail there would read better.
