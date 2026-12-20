# L1 field report · 20 December 2026

Reproduced from the three PO descriptions on `7571fe50e`. Each sheet shows **before above, after below**. I inspected the full set of paired captures on headless WebGPU at 1440 × 900, HIGH and LOW, with zoom 0.5, 1 and 1.5. I used the game camera angles and distance in inspection mode, switched render quality in place and captured the same simulation ticks. The sheets use crops. The PO screenshots were unavailable.

## 1. Bench coffee · a3dc2a225

At seed 1, pedestrian 17 on D-GROVE bench 1298 matches the blond man in purple. His hand hung down alongside the cup. The handle offsets and fingertip measurements came from the earlier model, while the painted hand had no cup grip. The old smile joint also put the sip below his mouth.

The paper cup now sits inside a curl of the figure's own hand mesh. The wrist stays upright until the sip, then the arm solver brings the near rim to the painted lip. The lip positions come from the mouth line in the face shader intersecting each head mesh. A tangent plane keeps coarse finger triangles clear of the cup. A stable presentation choice gives odd entity IDs the right hand and even IDs the left. Other props keep their existing hand. In L4 the off-duty machine gunner also displayed his weapon in the cup pose. His weapon override now applies only when he holds a rifle.

The sheet shows HIGH at 0.5, then close views of the hold at tick 450 and sip at tick 600. I also checked L1 left-hand seated and standing views and L4 civilians and guards, including the gunner. The tests cover the two men, two women, elderly pedestrian and national guard used by L1 and L4, both hands and LOD0–2. They check finger reach, triangle intersections, upright hold and rim contact within 1 mm across standing and seated pose frames.

![Bench grip and lip contact](cup.jpg)

## 2. Medical Annex · 782af5320

I loaded L1 seed 1 at the accident checkpoint and placed the courier at x 73.07, z −15.94, y 0.705 and yaw 0.785. This reproduces the view without replaying the original 7,210 ticks. The sheet shows HIGH at 0.5 and 1, then LOW at 1.5.

Hiding the Annex left the strip visible. A ray through it hit `walkable-height-step-edges` with `emi_picketWhite` at 0.425 and 0.375 m, above the model's 0.32 m kerb. The renderer capped each collision sample of already modelled surfaces. The model also had crossing white boxes and weeds along its edge.

The shared renderer now skips those `/geometry-N` samples. Exposed outdoor terrain edges use non-emissive chamfered stone with shared mitres. The subway keeps its narrow treatment. The Annex generator now fits the tiles inside the stone perimeter, cuts matching corners and clears the weeds. I rebuilt the normal and burned `bld.reception-annex` models at all three LODs, including a window jamb adjustment to avoid a coplanar edge. Asset validation passed on all six models and the coplanar overlap scan found zero. Layouts and collision data are unchanged.

![Forecourt edge at the side exit](annex.jpg)

The seed 1 survey below counts duplicate edge segments by source. Exposure and material vary by level. L2 and L5 already used different colours. The clinic placement accounts for 171 segments each in L1 and L2, and 2,258 in L10. L1 substitutes the reception model at that placement.

| Level | Duplicate / total | Affected placement groups |
| --- | ---: | --- |
| L1 | 631 / 701 | Clinic, houses A and D, large flower beds, gas and fire stations |
| L2 | 717 / 778 | L1 groups, market and annex rubble |
| L3 | 317 / 936 | Supermarket, houses A and D, utility poles and sandbag pallets |
| L4 | 275 / 275 | Town hall, church, supermarket, house A, all three flower beds and kiddie pool |
| L5 | 335 / 360 | L4 groups, crater and rubble |
| L6 | 8 / 1,419 | Placement `l6-36` |
| L7 | 371 / 398 | L5 groups, corridor checkpoint, alley rubble, large crater and north gate decor |
| L8 | 1,716 / 1,716 | Gas station, supermarket, houses A and D and large flower beds |
| L9 | 208 / 208 | House A, supermarket, town hall and utility poles |
| L10 | 4,818 / 4,818 | Cure campus buildings, dispersal platform and turbine hall, houses A and D, shed, gas station, clinic and hangar |

## 3. Bat pickup · 4714ae9e1

I triggered the garage bat from the accident checkpoint, advanced the dialogue and skipped the beat with movement input. The story lock cleared while the 120-tick `rack-grab` intent was still active. The animator kept that whole-body clip over measured travel. The skip alone reproduces the problem without requiring an infected hit.

The HIGH 0.5 sequence shows ticks 673, 680 and 687. In both runs the courier travelled 1.05 m from z 37.198 to 36.148. The original base clip stayed on `rack-grab` for all three frames. The new base clips are walk, run and run. The arms finish the gesture on the action clock.

![Courier after the bat pickup](bat.jpg)

Moving pickups, interactions, handovers, equip and hurt now use the upper body. Mobile strikes also acquire their upper layer when movement starts mid-action. Kicks, knees, spinning backfists, the bat roundhouse and knockdown or get-up intervals hold the player motor through the last planted tick. The tests measure foot travel for both couriers and both detail levels over the gesture and weapon roster and check release of the motor under held input. The simulation changes are in `src/data/meleeCombos.ts` and `src/sim/entities/Player.ts`. No files listed for the infected get-up lane changed.

## Checks

- `npm run typecheck` passed.
- `npx tsx tools/qa/lint-ratchet.ts --errors-only` reported 0 errors and 118 warnings.
- 129 focused tests passed in 12 files with two Vitest workers. These cover the fixes, combat and body motion, resident poses and seated feet, render contracts and the HIGH/LOW simulation check.
