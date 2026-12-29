# Police/security post with lane canopy (R2 entrance, handgun pickup anchor)

Wraparound windows, paired lane indicators and knee braces sit under a navy canopy with raised seams.

The origin sits at ground level. The model measures 9.92 × 4.86 × 8.32 m on the X, Y and Z axes.

The three authored LODs have 7,464 / 3,048 / 360 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-security-post`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-security-post`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
