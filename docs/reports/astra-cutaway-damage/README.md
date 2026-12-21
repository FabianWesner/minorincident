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
