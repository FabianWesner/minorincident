# Astra 5 · campaign art review

Baseline d8646aef9. Each sheet pairs the same seed 1 complete-bot ticks in headless Chromium on Metal WebGL2 at HIGH, 960 × 540. The left column shows main, the right the candidate. Each pair of rows requests zoom 1 then 1.5. Scripted and first-person lenses retain their own framing. The HUD is hidden for comparison. No changes to camera, simulation, layout, mesh counts, texture sizes or light counts.

I used the clear silhouettes and warm pavement against cool shadow in L1 and the zoo entrance’s large painted seal, foliage and colour separation in L8 as benchmarks. Reference names below refer to initial-drafts. The WebGL figures are the largest sampled draw count and approximate triangles submitted across the six views per side, including extra passes. They vary with warm-up and streaming. These are workload checks, not sustained FPS measurements.

## [L2 · Bring out the Station 3 crest and separate the rescue route from shade](L2.jpg)

The firehouse apron lost its emblem under the reflected bay light. I enlarged the roundel, painted mirrored safety shoulders below the tyre marks and reduced the spill. A higher cross light separates the road fight and fenced escape path from the tree shadows. I used the emergency services and fire FX sheets for the amber key and dark shoulder paint.

Peak draws / triangles went from 229 / 811,162 to 228 / 811,162.
