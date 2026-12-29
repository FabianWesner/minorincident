# Quarantine annex (R5 research campus)

A compact isolation wing with a sliding airlock, louvred roof equipment and a cylindrical scrubber.

The origin sits at ground level. The model measures 12.84 × 7.15 × 12.26 m on the X, Y and Z axes.

The three authored LODs have 7,390 / 1,896 / 588 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-lab-annex`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-lab-annex`.

Scene Lab: `cure-research-lineup`, `cure-res-annex-airlock`.
