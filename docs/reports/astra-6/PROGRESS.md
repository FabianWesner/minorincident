# Vegetation review · 17 December

## L10 · farm road

[Tick 11900, HIGH and LOW at both zooms](corn.jpg). The old mask clipped the folded blades as well as the upright stalk cards. The cards now carry alternating curved leaves and five strands of silk. The shorter blades retain their actual outline. Green roots grade into backlit straw, with the original placement tint on transmitted light. Bending now finds the root in prototype space before applying the placement once.

The crop keeps its existing instanced LOD meshes. Each vertex gets two normalized bytes of card coordinates. One 128 × 256 cutout serves all LODs. A single indexed ground batch adds two triangles per planted tile and a 320 × 320 furrow map. No per-frame CPU plant updates, additional lights or shadow casters. Existing positions, including isolated square plots near paved edges, stay fixed.
