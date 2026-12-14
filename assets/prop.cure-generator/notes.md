# Emergency generator (R5 research campus)

Mobile generator on skids with vents, lifting handles, rain hood, gauges and status lamps.

The origin sits at ground level. The model measures 2.79 × 2.38 × 1.20 m on the X, Y and Z axes.

The three authored LODs have 916 / 492 / 148 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-generator`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-generator`.

Scene Lab: `cure-research-lineup`, `cure-res-tent-generator`.
