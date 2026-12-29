# Vehicle shelter (R4 motor pool)

Steel motor pool with striped heels, lit inspection bays, wheel stops and a separate cutaway roof.

The origin sits at ground level. The model measures 8.73 × 4.55 × 11.90 m on the X, Y and Z axes.

The three authored LODs have 4,128 / 1,244 / 384 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-motor-shelter`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-motor-shelter`.

Scene Lab: `cure-mil-lineup`, `cure-mil-shelter`.
