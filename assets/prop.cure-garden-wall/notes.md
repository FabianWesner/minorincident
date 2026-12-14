# Masonry garden wall segment with iron rail (3 m, instanceable)

Brick piers with stone sills and finials frame a raised rail of pointed wrought iron spindles.

The origin sits at ground level. The model measures 3.54 × 1.94 × 0.54 m on the X, Y and Z axes.

The three authored LODs have 668 / 252 / 132 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-garden-wall`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-garden-wall`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
