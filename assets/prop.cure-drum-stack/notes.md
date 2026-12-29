# Two pallets of four drums each (R3 service prop)

Eight fuel drums sit in a two-tier timber carrier. Close views include seals, steel hoops and raised stencils.

The origin sits at ground level. The model measures 1.28 × 2.14 × 1.10 m on the X, Y and Z axes.

The three authored LODs have 1,920 / 768 / 184 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-drum-stack`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-drum-stack`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
