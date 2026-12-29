# Low flat-roof service/utility building (R3)

The switch house has a tiled entrance, twin exhausts, raised roof trim and two louvred condensers.

The origin sits at ground level. The model measures 11.24 × 7.00 × 8.18 m on the X, Y and Z axes.

The three authored LODs have 4,220 / 1,204 / 432 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- bld.cure-service-building`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts bld.cure-service-building`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
