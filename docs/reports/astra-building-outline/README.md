# A readable wall when the building fades

[Before and after on HIGH and LOW](sheet.jpg) · [Passage walk and corner turn](reel.mp4) · [Collision overlay](overlay.jpg)

The first row shows the grass passage behind the red brick apartments in L5 Aftermath. Before, the grass looks continuous up to the courier. The stone cap now marks the near edge of the blocked area and the exact corner where she can turn. The doorway in row five stays open between the jambs.

## Reproducing the passage

I started on batch253 (`2838ca188`) with Scene Lab, seed 1, the follow camera and a 1200 × 780 viewport. Begin L5, complete `emerge`, and advance into search. At approximately tick 843 near (−46, −23), the active church clue was “A voice, softly praying, from the church.” The green awning, black door, broken bricks and pavement across the grass identify the passage. The foreground building is `D-FAIR/bld.apartment-block-a:4`. Its collision extends from x −52.49 to −43.34 and z −21.535 to −9.465.

For the comparison, position the courier at (−45.50, −23.48) and the corgi one metre to her left and 0.2 m farther along z. At zoom 1 the camera is approximately (−34.631, 11.168, −12.611). The pair uses matching follow framing with the HUD hidden and the cellar transition finished. I reconstructed the location from the PO image without a save file, so the courier is more central than in the original.

| Sheet row | Requested x, z in metres | Zoom |
| --- | ---: | ---: |
| L5 passage | −45.50, −23.48 | 1 |
| L5 east corner | −43.82, −22.30 | 1.5 |
| L5 supermarket street corner | 0.82, −17.50 | 1 |
| L5 runners in the passage | −48.10, −23.18 | 0.67 |
| L10 farmhouse door | 704.83, 33.68 | 0.74 |
| L1 back garden | −21, −13.70 | 1 |
| L2 Main Road | −53, −26 | 1 |
| L4 Fairhaven after disembarking | −45.42, −22.51 | 1.5 |
| L7 town hall at night | −39, −29 | 0.5 |
| L10 duplex | 830, 83.50 | 1 |

The sheet uses WebGPU. The fight was staged by spawning two runners at (−46.8, −22.85) and (−50.7, −23.1) and advancing 24 ticks. The HIGH reel uses movement input through the passage from (−51.2, −23.25) to (−42.19, −18.34) at zoom 1.08. Each frame advances three simulation ticks. The 4.5 second H.264 clip is 1,649,690 bytes.

## Rendering

The existing sight tests select what opens. For those placements the renderer takes the contact slice from 0.10 to 1.35 m above the courier's feet. It uses oriented collision boxes when supplied, destructible part boxes for intact shells, and current prop or vehicle collision for moving obstacles. In each placement's local frame it merges overlapping boxes and emits only the exposed faces. Walkable supports, deck surfaces, hidden interiors, overhead lintels and navigation-only boxes contribute no wall.

The new foundation is a single depth-tested instanced mesh. Its dark sides and pale cap sit about 21 cm above the paving. The cap extends at most 23 cm **into** the obstacle. A late stencil test yields to living figures without changing the order in which the courier and infected draw. The foundation has no shadow pass. The existing bounded cuts stay bounded. Where whole buildings dissolve, the building and shadow now transition over 0.18 seconds of continuous motion. The opening around the subject clears sooner. The placement stays selected through the return so its edge disappears behind the returning wall.

There are no level checks or simulation changes. First person, scripted shots, overview and the occlusion reference view suppress the added geometry.

## Collision check

The [teal overlay](overlay.jpg) shows movement collision projected at the top of the cap. I collected nearby boxes with `world.solids.visitSolids` and independently read back the Float32 instance matrices used for the rendered strips. For each selected building I sampled each contact edge including endpoints at intervals of at most 2.5 cm, skipping internal faces with a 0.01 mm outward probe. I measured the shortest horizontal distance from each exposed sample to a rendered strip perimeter.

| Building | Samples | Maximum offset (cm) |
| --- | ---: | ---: |
| L5 apartment | 1,704 | 0.000035 |
| L10 farmhouse, seven boxes | 2,300 | 0.001225 |
| L1 house behind pickets | 1,100 | 0.000054 |
| L2 Main Road house | 1,436 | 0.000166 |
| L7 town hall | 2,188 | 0.000168 |
| L10 duplex | 1,840 | 0.001455 |

The maximum across 10,568 samples was **0.00146 cm** rounded up. This measures plan geometry in world space. Perspective, pixel coverage, the courier's radius and the distance to decorative trim are outside this metric. All six field samples were axis aligned. A unit test covers rotated contact. The farmhouse doorway stays open across x 704.135 to 705.865 at z 34.5. Its chimney has its own small square base.

## Frame cost

L4 Fairhaven, dense apartment street after disembarking, (−43.55, −22.38), HIGH, zoom 1.5, headless WebGPU, 1200 × 780, DPR 1. I held the simulation still and rendered three runs per build. Each run discarded 30 warmup frames and measured 60. The table gives the median of the runs' medians.

| Build | Draws | Render passes | View CPU (ms) | GPU span (ms) |
| --- | ---: | ---: | ---: | ---: |
| Batch253 | 131 | 17 | 5.20 | 6.371 |
| With foundation | 132 | 17 | 5.80 | 7.020 |

CPU is the view update plus render submission. GPU is the interval from the earliest render pass start to the latest end using WebGPU timestamp queries. It includes gaps and avoids double counting overlapping passes. The matched builds differed by +0.60 ms CPU and +0.65 ms GPU. Load on the shared Mac varied considerably. An interleaved check in the updated build toggling only the foundation gave 8.70 / 8.62 ms CPU / GPU with the mesh off and 7.80 / 8.12 ms with it on. The extra draw was repeatable. These timings do not isolate a reliable incremental time cost.

## Verification and visual review

- [Backend, zoom, pickup and truck checks](checks.jpg) show the passage on WebGPU and WebGL2 at 0.5, 1 and 1.5 zoom on both tiers. The medkit, soda and energy drink were placed next to the wall in a separate HIGH shot. The L3 truck has a clear outside edge even where the entire cab disappears.
- In the walk, the edge remains fixed against the loose bricks. The apartment returns as the corgi clears the corner. I saw no flicker during that turn. In the fight, both runners and the courier are readable.
- The L3 highway ramp remained intact underfoot. In L6 I checked the first-person station and tunnel, including a WebGL2 check that no foundation instances were drawn. The farmhouse shows a usable interior with a gap at the threshold. Roof and story-camera coverage is limited to the existing rendering rules and focused checks. I did not play through every roof, scripted shot or level.
- The long straight cap at the L7 town hall looks unusually uniform against weathered surfaces. In the L1 garden and L4 flower bed, plants and trim obscure short sections. The old upper-wall stipple is still visible over characters at close zoom. The overlay measures geometry and cannot establish legibility behind every prop.

Focused Vitest coverage includes contact slices, joined edges, recesses, rotated walls, baked model anchors, depth and stencil policy, reversal mid-fade, foreground selection, deck exclusion and station walls. The existing combined render contract was split into smaller tests and gained assertions for the active placement set and deck flag. All original assertions and the warning baseline were retained.

Two single-worker runs passed **78 tests in 10 files**. Both TypeScript projects passed `npm run typecheck`. The focused suites can be repeated from the worktree root in zsh.

```sh
node_modules/.bin/vitest run --configLoader runner --project default --maxWorkers=1 tests/shared/render/{cutaway-walls,courier-depth}.test.ts tests/shared/render-contracts.test.ts tests/engine/l6-station-walls.test.ts
node_modules/.bin/vitest run --configLoader runner --project default --maxWorkers=1 tests/shared/render/{cellar,death-camera,follow-composition,height-step-edges,vehicle-occupancy}.test.ts tests/engine/l10-camera-framing.test.ts
```

The full `npm run lint:ratchet` scan passed across 2,624 files with zero errors and 118 warnings, exactly the existing allowance.
