# Sandbagged guard post (R4 military zone, checkpoint MG pickup anchor)

Standing seams and a ridge cap cover the brass-railed lookout. A divided window band, sun hoods, corner angles and a drained concrete apron frame the watch box. Staggered courses of sandbags line the approach.

The origin sits at ground level. The model measures 9.00 × 7.20 × 9.33 m on the X, Y and Z axes.

The three authored LODs have 6,968 / 2,928 / 452 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-guard-post`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-guard-post`.

Scene Lab: `cure-mil-lineup`, `cure-mil-post-lane`.
