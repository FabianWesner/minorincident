# Perimeter fence panel (R4 military zone)

Open diagonal steel mesh between concrete feet and capped steel posts. A warning plate and reflectors face both directions.

The origin sits at ground level. The model measures 3.34 × 2.48 × 0.42 m on the X, Y and Z axes.

The three authored LODs have 540 / 288 / 144 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-mil-fence`. The Blender recipe lives in `tools/blender/sslib/cure_kits_a5.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-mil-fence`.

Scene Lab: `cure-mil-lineup`, `cure-mil-shelter`.
