# Scenery response

TIER 1 DONE

13 focused tests and all 468 tests in the default engine suite passed. Typecheck passed. Lint ratchet reported 0 errors and 117 warnings. Threat audits found 0 flags in L3, L7, L8 and L10. L10 was also rerun after route shortening with 0 flags.

## What counts as a hit

The campaign preset resolves layout hooks, world decay and replacements before the count. One solid is one surviving placement classified by `solidObject`, owning a non-walkable collider or carrying an explicit destruction policy. Counts include parked bodies and streamed placements across the full route. They exclude actors, bare terrain and gates assembled separately by mission views.

The starting count is the number of placements with an active, unprotected damage policy on local main `f87eff4a4`. Each of the five weapon families shared this same eligibility. This counts a persistent surface response. Existing generic tracer flashes, rigid-body kicks and blast effects do not count.

The new probe sends a handgun ray, one pellet, an axe strike, a bat strike and a direct rocket contact to the largest triangle of each isolated base model (LOD1 if available). Results are weighted by the number of placements of each asset. The probe tests the surface path. A specific street shot can still miss a narrow rail, hit another object first, or land on a different decay mesh.

| Level | Solids | Before, each | Handgun | Pellet | Axe | Bat | Rocket |
|---|---:|---:|---:|---:|---:|---:|---:|
| L1 | 1309 | 24 (1.83%) | 1309 | 1309 | 1309 | 1309 | 1309 |
| L2 | 1347 | 35 (2.60%) | 1347 | 1347 | 1347 | 1347 | 1347 |
| L3 | 1517 | 4 (0.26%) | 1517 | 1517 | 1517 | 1517 | 1517 |
| L4 | 826 | 9 (1.09%) | 826 | 826 | 826 | 826 | 826 |
| L5 | 820 | 9 (1.10%) | 820 | 820 | 820 | 820 | 820 |
| L6 | 134 | 0 (0.00%) | 134 | 134 | 134 | 134 | 134 |
| L7 | 524 | 0 (0.00%) | 524 | 524 | 524 | 524 | 524 |
| L8 | 1981 | 4 (0.20%) | 1981 | 1981 | 1981 | 1981 | 1981 |
| L9 | 1989 | 187 (9.40%) | 1989 | 1989 | 1989 | 1989 | 1989 |
| L10 | 2024 | 54 (2.67%) | 2024 | 2024 | 2024 | 2024 | 2024 |

All five contact probes registered for models representing 12,471 of 12,471 placements (100%). The pre-change policy covered 326 (2.61%). The initial census at `04a998494` covered 375 of 14,774 (2.54%). The parallel L10 shortening changed its row from 103 of 4,327 to 54 of 2,024. The table uses the shortened route on both sides.

## Damage without opening

The existing level data grants the right to remove collision. The default response is surface damage. Keeper gates, enclosure walls, perimeter rails, authored roadblocks, bridge and tunnel supports, mission buildings, doors and combat cover keep their original owners. The boss can still unlock explicitly scripted targets. No weapon, ammo, actor damage, collision mask, pathfinder or mission script changes are needed for surface hits.

The regression loads all ten real missions, snapshots the boundary boxes, bounds, excluded polygons, road graph, start flood at road nodes and gameplay objectives, and fixed cover. It then applies lethal rocket damage to every part, including protected ones, and compares again. Existing local openings can change individual walk cells. High lintels are part-owned cover even though they are above the navigation grid.

## Budget and method

One extra main-view draw per district with marks, zero extraction for surface-only damage. Two dynamic buffers hold 512 × 96 vertices with XYZ and RGB (1.125 MiB total). At capacity, evict the oldest mark beyond 32 m first. The presentation feed holds at most 96 rays. Bursts borrow the existing effect pool. Target HIGH p95 is 16.7 ms and individual blasts should stay inside 50 ms.

The performance fixture holds the mission and camera fixed to isolate rendering. It advances the effect clock by 60 s over 600 MG contacts, then plays 20 rocket blasts. After each stage it skips 15 frames and samples 50. Wall time includes waiting for the next animation frame. Heap means Chromium JS heap, not VRAM. A peak is the worst frame during the volley.

### Tier 1 measurements

HIGH, 1280 × 720, headless Metal on the original campaign layout at `04a998494`. Each triple is baseline / MG / rockets. Peak pairs are MG / rockets. Times are milliseconds. CPU times cover the scripted view update. A peak here covers a blast, since tier 1 introduces no collapse. The normal frame cap and concurrent work on the Mac affect wall times.

| Backend | Level | Wall p95 | CPU p95 | Draws | Geometries | Heap MiB | Peak |
|---|---|---|---|---|---|---|---|
| webgl2 | L4 | 18.0 / 16.7 / 16.8 | 7.7 / 7.3 / 7.4 | 158 / 159 / 169 | 851 / 851 / 851 | 1144.4 / 1144.4 / 1144.4 | 18.8 / 26.4 |
| webgl2 | L7 | 16.8 / 16.8 / 16.8 | 4.7 / 5.3 / 5.3 | 110 / 111 / 117 | 630 / 630 / 630 | 1144.4 / 1144.4 / 1144.4 | 16.9 / 45.4 |
| webgl2 | L8 | 17.9 / 16.8 / 17.5 | 5.4 / 5.0 / 6.2 | 87 / 88 / 98 | 816 / 816 / 816 | 1144.4 / 1144.4 / 1144.4 | 18.6 / 17.0 |
| webgl2 | L10 | 16.8 / 16.8 / 16.8 | 5.6 / 5.5 / 5.7 | 71 / 72 / 110 | 1569 / 1569 / 1571 | 1144.4 / 1144.4 / 1144.4 | 16.9 / 50.0 |
| webgpu | L4 | 17.5 / 17.9 / 18.4 | 6.5 / 5.9 / 6.2 | 158 / 159 / 169 | 851 / 851 / 851 | 1144.4 / 1144.4 / 1144.4 | 18.7 / 28.8 |
| webgpu | L7 | 17.3 / 16.9 / 17.3 | 5.0 / 5.1 / 4.7 | 110 / 111 / 117 | 630 / 630 / 630 | 1144.4 / 1144.4 / 1144.4 | 18.7 / 55.1 |
| webgpu | L8 | 18.4 / 17.5 / 18.6 | 5.6 / 5.4 / 5.7 | 87 / 88 / 98 | 816 / 816 / 816 | 1144.4 / 1144.4 / 1144.4 | 18.7 / 17.7 |
| webgpu | L10 | 18.2 / 18.4 / 18.7 | 5.5 / 4.9 / 5.4 | 71 / 72 / 110 | 1569 / 1569 / 1571 | 1144.4 / 1144.4 / 1144.4 | 18.8 / 128.1 |

The MG adds one draw in every sample. Blast counts include existing fires, particles and any authored breakage. Chromium exposed a bucketed heap value for all samples. It cannot resolve the allocation delta. The p95 goal is missed on most rows, including the idle baseline. The L7 and L10 WebGPU volleys exceeded 50 ms. L10 also gained two geometries in the rocket pass. These measurements do not separate the cost of the new marks from the existing explosion and part effects.

Shortened L10 rerun on `f87eff4a4`. The updated probe reads live V8 heap usage over CDP, including garbage awaiting collection. Both rocket peaks exceeded budget.

| Backend | Level | Wall p95 | CPU p95 | Draws | Geometries | Heap MiB | Peak |
|---|---|---|---|---|---|---|---|
| webgl2 | L10 | 18.2 / 18.3 / 18.2 | 5.2 / 5.1 / 5.7 | 73 / 74 / 112 | 1245 / 1245 / 1247 | 406.4 / 409.1 / 429.8 | 18.7 / 54.1 |
| webgpu | L10 | 16.8 / 16.8 / 16.9 | 4.9 / 5.6 / 5.3 | 73 / 74 / 112 | 1245 / 1245 / 1247 | 350.2 / 366.2 / 381.9 | 17.0 / 105.3 |

## Camera review

[Matrix](matrix.jpg) · [L3 porch](facade.jpg) · [L8 enclosure](fence.jpg) · [Game camera reel](reel.mp4)

The matrix projects the actual mark triangles onto flat swatches at the pixel scale of a 720p camera. It leaves out occlusion, lighting, airborne chips and material identification. The L3 and L8 shots are real HIGH WebGL2 scenes with the mission paused. The fixture injects the MG, pellet and axe rays into the presentation feed and triggers a rocket explosion at the enclosure. The reel advances the view clock at 15 fps. It shows the resulting impacts, without aiming or player animation.

The MG line reads most strongly on glass. The porch post takes some of the pellets in front of the siding. The diagonal axe cut is easier to distinguish than a bat or fist dent. Those two blunt hits look similar at zoom 1. The fence crease is an overlay and can overhang the thin bars. Smoke initially obscures it. Large merged meshes sometimes inherit the primary finish if a separately named part or palette swatch is missing. Individual marks can drift on an LOD swap. Cosmetic marks reset on checkpoint restore. This tier adds no new removable parts.

## Reproduction

Run from the worktree, sequentially. The default stress probe uses the normal headless frame cap. For uncapped timing use the repository quiet-run wrapper and pass `--native` to the probe.

```sh
node --import tsx tools/destruction/coverage.ts
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/capture.ts
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/perf.ts
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/perf.ts --webgpu
npm test -- --maxWorkers=2 tests/engine
npm run typecheck
npm run lint:ratchet
npm run qa:threat -- --levels=L3,L10 --maxWorkers=2 --out=test-results/scenery/threat-a
npm run qa:threat -- --levels=L7,L8 --maxWorkers=2 --out=test-results/scenery/threat-b
```
