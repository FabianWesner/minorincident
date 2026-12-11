# art-nightly: nightly content-invariant entries fixed

Contact sheets (game camera, FOV 25, azimuth 45; columns LOD0 / LOD1 / LOD2; `tools/assets/qa-sheet.ts`) are kept outside git
because docs/reports images are ignored: `epics-pipeline/art-nightly/` (zoo props a/b, motorbike + corn + zebra + supermarket).

Open: `veg.corn-block` side silhouette (LOD1 0.76, LOD2 0.35) and LOD2 front (0.37). Shifting LOD0 itself by 2 cm along x gives
side IoU 0.63 (5 cm: 0.56, 10 cm: 0.51): the field is ~600 thin leaf ribbons and the 48 px raster is sampling noise, so a
simplified tier cannot meet it. LOD1 front now passes (0.50 -> >= 0.80).

Zoo prop LOD triangle caps raised in the manifest where a 40-100 triangle cap could not hold the LOD0 silhouette:
reeds LOD2 50 -> 70, rock cover LOD2 40 -> 56, log barrier LOD2 30 -> 48, climbing frame LOD1 160 -> 240 / LOD2 100 -> 150,
corn block LOD1 1500 -> 1850. All stay below the next-better tier.
