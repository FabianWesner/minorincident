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

## Tiers 2 and 3

[Street before](street-before.jpg) · [First breach](street-breach.jpg) · [Street after three rockets](street-after.jpg) · [Combined reel](reel.mp4)

The street sequence uses the game camera on the L7 bakery row. It starts with the existing boarded, partly ruined shop. One rocket removes a section below the bakery sign and exposes brickwork and a timber-lined room. A second strike drops the upper storeys. The third leaves a low pile of masonry, beams and pieces of the model. The street sequence accelerates the presentation clock between volleys to let the smoke clear. The blasts use the real rocket explosion definition with actor damage disabled for the take. The mission remains paused.

### Breakage and protection

* The original destruction system keeps exclusive ownership of authored placements. Its existing doors, parts and colliders can still open on the same tick.
* The new layer selects ordinary residential and shop shells, sheds, wrecks and street fixtures. Fixed objects, explicit navigation blockers, high-only dressing and placements containing objectives or interaction points are excluded. Fences, enclosure walls, barricades, bridges, tunnels, hangars and special mission buildings receive surface hits. No rule dispatches on the mission name.
* The simulator traces baked collision boxes in model space, including moving prop poses. It saves local damage, blast counts and collapsed states in checkpoints. It uses up to eight ordinary damage sites per placement, followed by at most three blast sites. Two handgun contacts can remove a named glass pane. Wood doors and small fixtures take four ordinary hits and wall patches take seven. Blade strikes count for 2.5 hits and blunt melee for 0.45. Explosions use distance falloff. A qualifying blast can flatten a shed, tall sign, fixture or wreck. An ordinary building takes three.
* Each visible break cuts the LOD1 triangles and retains their palette, material, UVs and normals. New returns, floors and back walls fill facade recesses. Crushed geometry and decorative rubble have no physics bodies. Fires added by this layer are particle effects. The underlying collision footprint stays occupied, including on a flattened building. The player, zombies and followers continue using the same route.
* The ten-level test now includes blasts across every eligible placement in addition to the lethal part sweep. The checkpoint regression replays the last two rockets after restoring the first breach, then restores the intact street.

### Reading the damage

The bakery sign and upper storeys disappearing are the clearest changes at gameplay distance. The smaller recess is hard to see under a smoke column. Night lighting mutes the brickwork. Some freestanding pieces of the original street dressing remain upright. The rubble can look lower than the collision it represents. A collapsed building is still an obstacle.

Named pane and door cuts depend on the baked model zones. On merged or unlabelled assets the cut follows a local box through the real triangles. This can take part of a shutter, sign or awning along with the wall. It does not give each trim piece independent HP. Gun height and the baked collision proxy can limit which details are reachable. Thin bars, low furniture and recessed doors are the most sensitive. The fire, debris and exact appearance of a fall are presentation only.

### Cost of breakage

The renderer keeps intact neighbours instanced. It builds at most one replacement per frame and shows the nearest 16 damaged models within 42 m plus the model radius. The saved damage survives eviction. Beyond that limit the shared intact model can reappear. This is most visible with a distant or overview camera. The first MG pass exposed cold pipeline stalls of 191.0 ms on L4 and 100.1 ms on L7 under WebGPU. The follow-up preserves the intact vertex buffer layout for cuts and warms the detail material behind the loading screen.

### Final collapse run

HIGH, 1280 × 720, headless Metal with the normal frame cap on local main `f87eff4a4`. Same 600 MG contacts and 20 rocket blasts as the first run. Each row recorded one new collapse. L4 uses the corner café and L7 the apartment block near spawn. The L8 zoo gate stays protected. The L10 spawn shed used its existing owner. For a measurable new collapse the second pair uses the L8 storefront and an L10 house. The timing fixture does not test an entire moving street full of buildings.

Triples are baseline / MG / rockets. Peak pairs are MG / rockets. The collapse column is the maximum animation frame interval from building the collapsed mesh through the next two frames. The peak column covers the whole volley, including explosions and the subsequent fall. All times are milliseconds. Live JS heap comes from CDP, including other active game objects and any pending garbage collection. GPU memory is unavailable.

| Backend | Level | Wall p95 | CPU p95 | Draws | Geometries | Heap MiB | Peak | Collapse |
|---|---|---|---|---|---|---|---|---|
| webgl2 | L4 | 18.1 / 16.8 / 18.1 | 6.7 / 6.9 / 6.5 | 158 / 160 / 170 | 851 / 854 / 854 | 172.9 / 200.2 / 204.3 | 19.7 / 35.3 | 15.9 |
| webgl2 | L7 | 18.2 / 18.2 / 18.4 | 5.5 / 4.2 / 5.6 | 110 / 112 / 118 | 630 / 632 / 632 | 551.4 / 550.2 / 560.2 | 18.7 / 51.5 | 26.5 |
| webgl2 | L8 | 18.2 / 18.1 / 18.2 | 4.5 / 5.2 / 5.3 | 45 / 47 / 57 | 816 / 818 / 818 | 211.9 / 238.7 / 240.0 | 18.7 / 28.3 | 16.6 |
| webgl2 | L10 | 18.3 / 17.9 / 17.5 | 5.3 / 7.6 / 6.1 | 88 / 90 / 96 | 1245 / 1247 / 1247 | 386.9 / 390.8 / 377.9 | 18.7 / 20.0 | 17.6 |
| webgpu | L4 | 16.8 / 16.8 / 17.6 | 6.1 / 6.6 / 5.6 | 158 / 160 / 170 | 851 / 854 / 854 | 188.9 / 192.5 / 197.8 | 20.3 / 38.2 | 16.6 |
| webgpu | L7 | 16.8 / 16.8 / 16.8 | 4.7 / 4.8 / 4.6 | 110 / 112 / 118 | 630 / 632 / 632 | 203.1 / 237.2 / 220.7 | 18.7 / 53.2 | 27.6 |
| webgpu | L8 | 16.8 / 16.9 / 18.7 | 4.8 / 5.6 / 5.3 | 45 / 47 / 57 | 816 / 818 / 818 | 257.8 / 276.5 / 284.5 | 18.5 / 32.4 | 17.3 |
| webgpu | L10 | 16.8 / 16.8 / 18.5 | 5.2 / 5.2 / 5.8 | 88 / 90 / 96 | 1245 / 1247 / 1247 | 426.7 / 423.1 / 423.3 | 18.7 / 21.1 | 13.7 |

After the warm-up change, the largest measured MG frame was 20.3 ms. One damaged shell added two draws over the baseline after the MG sequence. The worst collapse interval was 27.6 ms. Both L7 volleys still exceeded the 50 ms target, at 51.5 ms on WebGL2 and 53.2 ms on WebGPU. The capped wall p95 missed 16.7 ms on both backends, including the idle measurements. These are single runs on a shared Mac. The numbers cannot establish a precise uncapped rate or isolate garbage collection.

### Final checks

16 focused tests and all 471 tests in the default engine suite passed. Both TypeScript projects passed. The lint ratchet found 0 errors and 117 warnings. The threat audit reported 0 fail flags for L3, L7, L8 and L10. Skilled runs completed on all four. L7 passive completed, while the other passive runs reached their tick budget. L7 and L8 had 0 follower pace flags in both modes. No test target changed.

## Reproduction

Run from the worktree, sequentially. The default stress probe uses the normal headless frame cap. For uncapped timing use the repository quiet-run wrapper and pass `--native` to the probe.

```sh
node --import tsx tools/destruction/coverage.ts
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/capture.ts
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/perf.ts
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/perf.ts --webgpu
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/street.ts --reel
sh tools/destruction/reel.sh
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/perf.ts --collapse
SCENE_PORT=4867 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/destruction/perf.ts --collapse --webgpu
npm test -- --maxWorkers=2 tests/engine
npm run typecheck
npm run lint:ratchet
npm run qa:threat -- --levels=L3,L10 --maxWorkers=2 --out=test-results/scenery/threat-a
npm run qa:threat -- --levels=L7,L8 --maxWorkers=2 --out=test-results/scenery/threat-b
```
