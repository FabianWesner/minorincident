# Collision sources

The order of each map in catalogue.json is the generated table order. Register new physical assets explicitly in static (geometry) or physics (ss_physics and authored boxes), or both. Use the actual source for each bake. The two maps may reference different revisions of a model.

GLBs here are build inputs recovered by matching the accepted SHA-256 hashes. Only the numeric bake and its provenance belong in the runtime tables. The renderer and public asset pack use the visual catalogue. When replacing a model that still supplies collision from public/, freeze the existing GLB here and change the corresponding source path before retiring it.

Run `npm run assets:collision`, then `npx tsx tools/assets/physics-metadata.ts`. Check with `npm run assets:collision:check`. The check recomputes both tables, including the static geometry, and compares formatted bytes without writing files. Review any shape changes and run simulation fingerprints before accepting them.
