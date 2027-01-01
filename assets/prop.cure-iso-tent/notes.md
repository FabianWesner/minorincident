# Isolation tent (R5 research campus medical/quarantine area)

Arched isolation ward with coloured inflatable ribs, a plain white ring on both ends and a low decontamination porch.

The origin sits at ground level. The model measures 6.39 × 3.07 × 7.59 m on the X, Y and Z axes.

The three authored LODs have 1,668 / 972 / 436 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-iso-tent`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-iso-tent`.

Scene Lab: `cure-research-lineup`, `cure-res-tent-generator`.
