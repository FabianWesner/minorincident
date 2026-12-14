# Low gabled warehouse with loading docks (R3 industrial area, 18 x 30 m footprint, ridge 10 m)

Three sawtooth roofs light the depot. Four shuttered bays, a long canopy and rubber bumpers face the road.

The origin sits at ground level. The model measures 23.18 × 10.03 × 31.96 m on the X, Y and Z axes.

The three authored LODs have 12,530 / 3,758 / 712 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-warehouse`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-warehouse`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
