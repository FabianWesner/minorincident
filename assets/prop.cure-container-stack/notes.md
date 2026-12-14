# Stack of three shipping containers (R3 stack prop, top box rotated 90 degrees)

Three marked containers stack crosswise on corner guides. Doors, locking rods and ribbed panels follow the orientation of each module.

The origin sits at ground level. The model measures 6.16 × 4.99 × 6.16 m on the X, Y and Z axes.

The three authored LODs have 1,908 / 972 / 252 triangles. They share the original collision and placement contract.

Rebuild with `npm run assets:build -- prop.cure-container-stack`. The Blender recipe lives in `tools/blender/sslib/cure_kits.py`. Refresh the static delivery with `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.cure-container-stack`.

Scene Lab: `cure-residential-lineup`, `cure-industrial-lineup`, `cure-res-duplex-door`, `cure-res-security-lane`, `cure-ind-dock`, `cure-ind-stacks`.
