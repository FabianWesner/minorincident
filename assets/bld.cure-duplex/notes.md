# Low two-storey brick duplex (R2 residential fringe)

A shared brick wall joins the twin front porches. Each half has a steep roof, its own dormer, chimney and shuttered windows.

The origin sits at ground level. The model measures 10.04 × 9.03 × 14.16 m on the X, Y and Z axes.

The three authored LODs have 8,260 / 3,560 / 692 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-duplex`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-duplex`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
