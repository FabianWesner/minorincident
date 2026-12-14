# Main research laboratory (R5 research campus)

The campus laboratory has amber glazing, a lit vestibule, condenser bank, twin water towers and an aerial.

The origin sits at ground level. The model measures 26.53 × 7.45 × 14.73 m on the X, Y and Z axes.

The three authored LODs have 8,764 / 2,756 / 824 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-lab-main`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-lab-main`.

Scene Lab: `cure-research-lineup`, `cure-res-lab-front`.
