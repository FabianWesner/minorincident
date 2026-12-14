# Quarantine fence panel (R5 research campus)

Opaque screen with folded seams, braced feet, striped header, red seal and double-sided exclusion mark.

The origin sits at ground level. The model measures 3.18 × 2.10 × 0.90 m on the X, Y and Z axes.

The three authored LODs have 500 / 324 / 120 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-quarantine-fence`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-quarantine-fence`.

Scene Lab: `cure-research-lineup`, `cure-res-lab-front`, `cure-res-annex-airlock`.
