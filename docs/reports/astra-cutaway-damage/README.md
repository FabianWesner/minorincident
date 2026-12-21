# Keeping damaged walls cut away

[Compare the five impacts at zoom 1 and 1.5](sheet.jpg)

Both columns in each pair show the scene **after** impact. The left image uses batch265 (`6ecae19f7`), the right uses the fix. These are matched crops from the game’s follow camera on HIGH WebGL2 at 1184 × 740 with the HUD hidden. I reconstructed the pavement and house cases from the PO image without a save file.

## What changed on screen

- **Shotgun, rows 1 and 2.** An upright brown patch used to stand above the grass at the edge of the pavement and again next to the picket fence. The patch now dissolves with the rest of each building. The pale stone cap traces the blocked edge. Loose fragments still land on the pavement.
- **Machine gun, row 3.** The standing panel is gone at both zooms. Dust and flying pieces still show where the burst hit. Individual holes are hard to pick out on the faded surface.
- **Rocket, row 4.** A box-shaped room used to fill the breach. Now the same cut clears the room and shell. The dark blast effect still covers part of the pavement and the courier’s legs.
- **Shotgun, row 5.** The entire roof used to hide the courier when this house switched to breakable parts. At zoom 1 the foreground clears to the foundation. At 1.5 the roof stays visible outside the opening around the courier.

## Camera checks

Scene Lab used seed 1 and the L5 `outside` checkpoint, then L3. Face +z except in row 2, which faces +x. The positions are the courier’s x and z in metres at the shot.

| Row | Placement | x | z |
| --- | --- | ---: | ---: |
| 1 | D-FAIR/bld.storefront-row:2 | −12.5 | −36.1 |
| 2 | D-FAIR/bld.house-b:458 | 89 | −8.5 |
| 3 | D-FAIR/bld.apartment-block-a:0 | −47 | −35.9 |
| 4 | D-FAIR/bld.apartment-block-b:3 | 0 | −36.15 |
| 5 | D-CORRIDOR/bld.house-a:407 | −44.65 | 14.875 |

The shotgun and machine gun used attack input. For the close comparison I triggered the game's `explosion.rocket` two metres ahead at height 1.24 with actor damage disabled. A projectile would be a dud inside five metres. Two more blasts brought down the apartment. I moved the courier eight metres away and returned without firing.

I also fired the launcher through normal attack input on HIGH WebGPU from (−2, −40.5) and (−49, −40.3), aiming ten metres along +z. Both armed shots damaged the apartment in front of the camera. The impacts sit at the lower left of the frame. Both apartments stayed cut away at both zooms. The first shot also damaged the adjacent storefront, which correctly stayed opaque.

On HIGH and LOW with both WebGPU and WebGL2, I checked the replacement and mark attributes against the placement at both zooms and after collapse, departure and return. All 13 checkpoints per configuration matched. The collapsed shell and rubble followed the apartment from whole-building fade to opaque and back. The L3 house switched from the foreground cut to the bounded circle. The outline stayed present at the impacts.

## Regression coverage

The replacement batches now follow the original placement after the camera selects occluders, even on frames without new damage. Exposed interiors, rubble and marks use the same cutaway and shadow masks. Scars on different objects still share a draw. The foundation follows the surviving collision boxes, including after a checkpoint restore. Simulation, damage and collisions are unchanged.

`tests/shared/render/cutaway-damage.test.ts` exercises both swap paths, partial fades, collapse, wrecks, hit circles, independent marks in one draw and foundation restoration at the same damage revision.

## Follow-up • Preserve the surface after impact

[Compare the original window, the broken swap and the fix](materials.jpg)

**What caused the boxes.** A completed small patch cut out a rectangle, then drew a new backing, four raised edges and twelve little bricks at the collision plane. It did this on boards, glass and siding as well as masonry. Each completed patch added its own box. I reproduced two adjacent boxes with two volleys on one window. I found no evidence that one hit repainted a shared texture.

There were two more ways to change the surrounding model. Both replacement paths fetched LOD1 independently of the visible model, and the facade clipper dropped material groups. The renderer now uses the placement’s selected model, including its lighting, decay variant and streamed detail level. It retains the material objects, mesh transforms, tint, face slots and vertex attributes. A shallow building hit indents the original triangles locally by up to 3.6 cm. Only through-cuts get an interior, recessed behind the cut. Earlier marks on surviving surfaces remain. Simulation and weapon settings are unchanged.

### Reproduction and observations

The sheet uses matching crops from the L5 follow camera at zoom 1.5, 1600 × 1000, seed 1, checkpoint `outside`. Both weapons used attack input. The first two columns of each triplet use `5b8add2e7`. In the final machine-gun row, the first column already contains the earlier shotgun hit. I reconstructed the boarded-window case from the screenshots. In this lighting the raised boxes read almost black.

- The shotgun at (−40.5, −13.6) and MG at (−40.5, 12.25) face −x into the boarded brick apartments `D-FAIR/bld.apartment-block-a:4` and `bld.apartment-block-b:6`. The diagonal boards, blue glass, masonry pattern and pale sills remain continuous at both quality settings. The MG hits behind the plank are faint on LOW.
- Moving to (−40.5, −12.65) and firing the MG into the end of the first plank leaves a bright splintered cluster. The prior holes remain visible next to it.
- On the two houses near (100.8, −6.8) and (100.8, 1.9), the crossed boards, window trim, shutters and plaster keep their shape and colour. At the café edge near (−43.4, 23.1), the old box extended over empty pavement. The corrected view shows small scattered fragments there. I cannot pick out a hole on that glass.

All four headless runs checked the live replacement against the selected batch and its material objects at seven impact stops, then brought the storefront down with three staged rocket blasts. The table counts pixels changing by at least 20 on an 8-bit greyscale conversion of the absolute RGB difference between pre-volley and post-volley frames. The same 360 × 265 window crop starts at (400, 150) in each capture. Counts include genuine damage, dust and lighting changes.

| Renderer | Quality | Shotgun before → fixed | MG before → fixed |
| --- | --- | ---: | ---: |
| WebGPU | HIGH | 9,025 → 1,450 | 10,430 → 933 |
| WebGPU | LOW | 6,071 → 1,079 | 5,397 → 447 |
| WebGL2 | HIGH | 9,065 → 1,451 | 10,437 → 938 |
| WebGL2 | LOW | 6,106 → 1,141 | 5,393 → 441 |

`tests/shared/render/damage-material.test.ts` checks material slots, texture identity and UVs on all six sides of a textured box after cutting an opening. It also compares shared material identity, tint and untouched vertex attributes on one shipped model from each of L1–L10. Those ten fixtures use the same local patch to isolate the renderer. The cutaway tests also check the height of added debris, survival of neighbouring marks and tint on a separately breakable model.
