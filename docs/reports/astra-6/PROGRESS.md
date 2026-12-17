# Vegetation review · 17 December

## L10 · farm road

[Tick 11900, HIGH and LOW at both zooms](corn.jpg). The old mask clipped the folded blades as well as the upright stalk cards. The cards now carry alternating curved leaves and five strands of silk. The shorter blades retain their actual outline. Green roots grade into backlit straw, with the original placement tint on transmitted light. Bending now finds the root in prototype space before applying the placement once.

The crop keeps its existing instanced LOD meshes. Each vertex gets two normalized bytes of card coordinates. One 128 × 256 cutout serves all LODs. A single indexed ground batch adds two triangles per planted tile and a 320 × 320 furrow map. No per-frame CPU plant updates, additional lights or shadow casters. Existing positions, including isolated square plots near paved edges, stay fixed.

## Campaign · mass planting

[Selected HIGH before and after views](vegetation.jpg). These are headless WebGL2 inspection cameras at plant height or above the beds, with the player teleported nearby. I compared the actual rendered hedge runs across the following areas.

| Area | Finding and change |
| --- | --- |
| L1 and L2 residential gardens | Bright tops already read in sun. Larger leaves with a folded light and dark face break up the round clipped sides. |
| L3 checkpoint approach | Smoke flattened the front faces of the hedge. The new leaf highlights separate them without lifting the whole street. |
| L4, L5 and L7 fair | Checked hedges under pink canopies in daylight, after the cellar and at night. The night row benefited most from transmitted light. |
| L6 night exit | No planted fields underground. Checked the procedural shopfront beds after tick 10800. Cool highlights on upward-facing cypress sprays separate the tiers and lifting the flower clusters by 14 cm clears the paving. |
| L8 zoo | The shadowed perimeter showed the strongest loss of detail. The same shrub treatment helps here. Four pond cattails now have folded rosettes at their bare bases, built into the existing bank mesh from actual reed placements. |
| L9 crossing | The abutment sedge had thin, straight spikes. Tapered two-sided ribbons now bend outwards, with a bright shoulder and upright seed heads. |
| L10 roadside | Checked the residential hedges at x 843 and x 2776 as well as the farm. |

The shared crown texture still uses one sample and the existing 80 or 40 cards. The red channel keeps the tree silhouette. Green and blue carry the fold and larger shrub outline, fading out by 2.2 m. The first attempt used narrow highlights and looked grainy. The second uses 15 larger leaves per shrub card. No additional shrub, pond or creek draw batches.

## Checks

A quiet uncapped 1280 × 720 WebGL2 HIGH run resumed at L10 tick 11900 and measured 186.7 FPS over 2.4 seconds from ticks 11971 to 12115. This measures a short window on this Mac. At zoom 1.5 the screenshot probe recorded 113 to 114 draws and 423,912 to 424,674 submitted triangles on HIGH and 110 to 111 draws and 304,024 to 304,786 triangles on LOW. The first HIGH comparison used a different intermediate tick sequence and showed more streamed geometry. Repeating the original steps at 135, 5600 and 11900 gave exactly one additional draw and 762 additional triangles at both zooms in all three HIGH samples.

The strict full comparison matched all 30 cases in the committed HIGH baseline. This includes the existing 14,400-tick limits in L3 retry and both bot runs for L8 and L10. No simulation or generated data changed.

After the exit-street edit, all three L6 cases matched again. Typecheck, changed-file ESLint and 112 tests across the architecture suite and ground-cover tests passed. Browser checks used headless WebGL2 on Metal. WebGPU was not tested.
