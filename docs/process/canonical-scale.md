# Canonical object sizes and radar range (scale-unify, 2026-12-17)

PO (verbatim): "Also, I want to make sure that the dimensions stay the same. So radar is the same everywhere. Figures have somehow equally sized these things."

## One size per object type

`src/content/districts/canonicalScale.json` holds one uniform placement scale per asset id. It is applied in two places:

- At load, for every level: `prepareLevelLayouts` runs `withCanonicalScales` (canonicalScale.ts) before and after the level's own
  layout edits, so baked placements and TS dressing (L2, L3, L5, L7, L10, render decor) all show the canonical size; its visual box
  and baked colliders are rescaled about the placement's base point. The TS dressing sites also use `canonicalScale()` directly so
  their own clearance logic sees the real size.
- In the generator, for the districts where objects GROW and need room (`generatorDistricts`: D-GROVE, D-FAIR, D-ZOO):
  `tools/blender/sslib/canonical_scale.py` in `Layout.place`, `Grove.place` and the D-ZOO `put`, then the layouts are rebuilt.
  D-CORRIDOR, D-CROSSING and D-CURE only shrink objects, so their committed bakes stay (a rebuild of D-CROSSING/D-CURE re-rolls the
  random dressing after the first soft placement that changes; D-CORRIDOR's committed bake is not reproduced by main's generator:
  +35 duplicated privacy fences, pre-existing drift, see the lane report). D-SUBWAY (L6) is frozen.

`tests/levels/canonical-scale.test.ts` fails on any placement of a listed type with another size in any level.

Reference: the courier is 1.5 m. The models are authored in metres; where a model is authored at real size its scale is 1.0.

| Asset | Scale | Size at that scale | Why |
| --- | --- | --- | --- |
| bld.house-c / house-d | 0.8 (accepted by the orchestrator 12-17) | eaves ~3.1 m, door 1.66 m | The L1-L7 street grids (D-GROVE lots 9.5 m deep, D-FAIR, D-CORRIDOR) are planned for it; at 1.0 house-d (9 m deep) no longer fits a lot. At 0.8 these two match house-a/b at 1.0 (craftsman eaves 2.7 m). L8-L10 shrink to it. |
| bld.house-e | 0.85 | | as above (the shipped L1-L7 size) |
| bld.garage-detached, bld.shed | 1.0 | garage door 2.6 m | a car fits the garage (L1 Henderson garage is 1.0); L4/L5/L7 (0.7/0.75-0.8) and L8 (0.9) grow |
| sedans (blue/white/green/red), veh.pickup-white, veh.fire-engine, veh.school-bus | 1.0 | sedan ~4.5 m | the drivable car's size; the L1-L3 alarm cars (0.7), the L1/L2 parked fire engine (0.75), the L5/L7 bus (0.92) and the L4-L7 pickup (0.9) grow |
| prop.bench | 0.7 | seat 0.39 m, back 0.76 m, 1.33 m long | a 0.45 m seat for a 1.75 m adult is 0.39 m for the 1.5 m figures; the squashed 0.52-0.55 high benches of L1/L2/L4/L5/L7 and the 1.0 benches (seat 0.56 m) of L3/L6/L8 become one shape. Seated civilians' hips stay on the seat (seatAnchor lift) and their feet on the ground (seated rows, below). |
| prop.lawn-chair-a/b | 0.8 | seat 0.39 m, 0.94 m tall | same seat height as the bench; was 1 x 0.68 x 1 (squashed) in L1/L2 and 1.0 in L3 |
| prop.trash-bin | 0.82 | 1.0 m tall | was 0.61-0.79 m (L1/L2/L4/L5/L7) vs 1.22 m (L3/L8/L10) |
| prop.vending-machine | 0.85 | 1.85 m | was 1.41 m (L1/L2) vs 2.17 m (L8/L10) |
| prop.mailbox-blue | 0.8 | 1.23 m | a real collection box; L10 (1.0) shrinks |
| prop.street-sign | 0.8 | 2.3 m | the L1-L7 size; L8/L9 shrink |
| prop.fire-hydrant | 0.8 | 0.87 m | already uniform; listed so it stays so |

Natural size variety (trees, bushes, hedges, rubble, debris) is not listed: those are meant to vary.

## Radar

Top-down levels: the radar range follows the visible ground width (`radarScale.ts`, 30 m at the standard framing, zoom 1).
Lenses at her height (eyes, behind, L9 cab, any `View.playLens`): a fixed 30 m range (`radarCameraFactor`), the top-down
default-zoom feel. From above (L6 and L9 too since 2027-01-01) the range follows the ground width as in every level; behind the vehicle it is the fixed one. Before, the L9 cab followed the follow rig under it and read 41-46 m on ramp jumps and drive speed.

## Seated figures follow the seat height

The `npc-sit` hold has the hip 0.43 m above the root with level thighs and vertical shins, so on a taller seat the feet hung in the
air (9.5-17 cm on the canonical bench, measured per body). The civilian pose atlas (`civilianPoses.ts`) now bakes extra seated rows
`npc-sit@<i>`, one per seat height in `sitRowLifts`: every authored seat type at its canonical size (bench, lawn chairs) plus a 4 cm grid
from -12 to +12 cm for staged seats. Per body, each row's thigh angle (thighs pitched, knees opened by the same angle, shins
vertical: `seatedAt` in routines.ts) is bisected until the lowest foot vertex stands where it stands in `idle`. The renderer picks the
row nearest to the sitter's seat lift (`seatLift`, or the staged hip height); unseated sitting and vehicle occupants are unchanged.
`tests/shared/render/seated-feet.test.ts` checks every fitted crowd body at every seat height: feet within 2 cm of the ground (it fails
with 9.5-17 cm on the plain `npc-sit` row).
