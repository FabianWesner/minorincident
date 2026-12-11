# art-nightly: nightly content-invariant entries fixed

Contact sheets (game camera, FOV 25, azimuth 45; columns LOD0 / LOD1 / LOD2; `tools/assets/qa-sheet.ts`) are kept outside git
because docs/reports images are ignored: `epics-pipeline/art-nightly/`.

## Decided (corn block)

`veg.corn-block` keeps main's LOD1/LOD2 and caps (LOD0 untouched). Its four LOD fidelity entries (lod1 front, lod1 side,
lod2 front, lod2 side silhouette IoU) are in `tests/nightly/lod-fidelity.baseline.json` (see its `decided` key):
DECIDED 2026-12-11 (orchestrator): sparse corn far tiers would need about 10x triangles for IoU 0.8; perf over silhouette fidelity.
Measured: LOD1 3397 and LOD2 2165 triangles reached 0.8 in every view, against 1805/194 on main (L10 tiles this asset).

## Zoo prop LOD caps raised in the manifest

reeds LOD2 50 -> 70, rock cover LOD2 40 -> 56, log barrier LOD2 30 -> 48, climbing frame LOD1 160 -> 240 / LOD2 100 -> 150.

## Placements

- D-ZOO (`crowd-fence:1932`) and D-CROSSING (`traffic-cone:362`, `pallet:479`) are fixed in their generators
  (`layouts/D-ZOO/layout.py`, `layouts/D-CROSSING/layout.py`).
- D-ZOO.layout.json and base.glb were rebuilt with `npx tsx tools/layouts/build.ts D-ZOO --force`: the only differences from main
  are the fence (scale, position, visualAabb), its collider aabb, the geometryHash, and 12 bytes of meshopt buffer offsets in base.glb.
- D-CROSSING: a rebuild from main's UNCHANGED generator already differs from the committed layout.json (3350 vs 3358 placements,
  84 vs 87 buildings, shifted ids, walkable.excluded 42/43). The committed output is stale against its source. To avoid pulling
  that unrelated drift into L9, the committed D-CROSSING.layout.json is main's plus only the cone and pallet moves (same values the
  generator now produces). Re-record / rebuild D-CROSSING separately.
- D-SUBWAY has no generator; its six jersey-barrier edits (l6-62/64/66/68/69/71, north end at z 18.78) stay a hand patch of
  `public/assets/layouts/D-SUBWAY.layout.json`.
