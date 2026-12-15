# Campaign performance

The baseline is 7bf9a31e on the Apple silicon Mac. Measurements used the exclusive browser pool via tools/perf/quiet-run.sh with Metal, headless Chromium, 1440 × 900, QA production build, seed 1 and default progression. Each level loaded into a fresh page. Load measures the level request through screenshot readiness after initial application startup, with browser and OS caches available.

The complete bot advanced to three fixed moments per level. Each stop sampled live play first at 0.74 then 1, discarding the first six animation frames per zoom. Special cameras follow the normal game rules. These short intervals measure sampled gameplay and can miss stalls between stops. The display caps presentation near 60 Hz. Sub-frame timing jitter can place a small sample just above 60. The QA CPU timers and browser tracing have overhead.

Texture estimates track createTexture and explicit destruction on WebGPU, and texStorage2D and deletion on WebGL2. They approximate format size, samples and mip levels. They exclude unobserved allocations, swapchain and driver overhead. They are not resident VRAM measurements.

## Results

[Ten matched HIGH WebGPU comparisons](perf.jpg) show each pair before and after the foliage change at zoom 0.74. The render change in 94ac9dbd caches world bounds for fixed planting, avoids resending unchanged plant matrices and restricts crown updates to the visible buffer prefix. No shadow or detail thresholds changed. All HIGH start ticks and player poses matched. LOW WebGPU L7 differed by up to 1.49 m at ticks 3950 and 6950. The other 118 of 120 stops matched exactly.

|Configuration|Mean fps before → after|Mean view ms|Mean submit ms|Mean of level 1% lows, fps|Slowest window after, fps|
|---|---:|---:|---:|---:|---:|
|WebGPU HIGH|59.85 → 59.92|5.84 → 5.37|2.95 → 2.69|40.35 → 42.83|53.65|
|WebGPU LOW|59.89 → 59.94|5.38 → 5.05|2.56 → 2.36|41.81 → 41.72|54.41|
|WebGL2 HIGH|59.84 → 59.91|5.50 → 5.32|2.83 → 2.72|39.27 → 43.23|54.48|
|WebGL2 LOW|59.93 → 59.90|5.13 → 4.91|2.56 → 2.40|42.50 → 42.25|54.42|

All measured windows cleared 50 fps. **The 60 fps and 33 ms targets remain open.** L8 at tick 26816 was the only stop with frames above 33 ms after the change. The isolated L1, L2 and L4 stalls did not repeat. This does not establish that the patch fixed those stalls. The two runs had different cache states and the second had additional profiling counters. Load times in particular include warm cache effects. Do not attribute the entire observed reduction to the patch. No renderer errors were reported across 23,040 retained frames.

## Before

The two zoom columns give mean fps at each zoom. Overall fps uses all 288 intervals. Low 1% uses the reciprocal of the mean of the three longest intervals. Slowest is the minimum 48-frame window average. Times are milliseconds except load in seconds. View includes submit. GC is the maximum traced MinorGC or MajorGC duration, including warmup and possibly other browser threads. Texture MiB is an allocation estimate and heap is the peak reported by Chromium.

|Level/API/tier|0.74|1|Overall|Low 1%|Slowest|Worst ms|Tick|Sim|View|Submit|Draws|k triangles|Texture MiB|Heap MiB|GC|Load s|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|L1-webgl-high|59.57|60.01|59.79|32.86|58.84|48.40|5593|1.40|5.31|2.91|151|581|214|1112|1.24|8.66|
|L1-webgl-low|60.02|59.80|59.91|45.39|59.74|24.10|5648|1.44|4.70|2.32|127|261|154|780|1.93|2.44|
|L1-webgpu-high|60.00|60.01|60.01|46.08|59.93|23.30|5562|1.50|5.62|3.09|151|581|357|1133|0.81|5.78|
|L1-webgpu-low|60.02|59.98|60.00|46.22|59.93|21.70|564|1.42|4.81|2.41|127|261|297|681|1.60|2.30|
|L2-webgl-high|58.80|60.02|59.41|23.40|56.65|85.70|4813|1.77|5.72|3.14|169|584|162|874|1.22|10.11|
|L2-webgl-low|59.97|59.97|59.97|47.32|59.79|21.40|7497|1.60|4.96|2.62|143|274|126|629|1.25|3.05|
|L2-webgpu-high|60.11|59.99|60.05|43.86|59.97|23.10|7557|1.79|6.66|3.77|169|585|306|1080|7.51|6.49|
|L2-webgpu-low|60.03|59.87|59.95|46.44|59.78|21.70|7491|1.66|5.29|2.68|144|274|269|858|0.85|2.90|
|L3-webgl-high|60.05|59.93|59.99|49.26|59.91|20.60|4869|1.25|6.35|3.33|205|615|178|899|2.33|9.69|
|L3-webgl-low|60.09|60.04|60.06|45.94|59.91|22.50|9186|1.18|5.87|3.02|172|298|109|612|1.24|3.05|
|L3-webgpu-high|59.91|59.96|59.94|45.94|59.72|22.30|9241|1.34|6.87|3.54|205|614|321|862|1.50|6.23|
|L3-webgpu-low|60.02|59.99|60.00|45.52|59.84|22.20|9234|1.39|6.67|3.32|172|298|253|744|1.30|2.99|
|L4-webgl-high|60.08|60.06|60.07|39.84|59.90|26.10|5300|2.88|6.61|3.26|209|610|308|1153|1.44|11.13|
|L4-webgl-low|59.86|60.04|59.95|41.15|59.69|26.10|10251|2.89|6.17|3.00|188|347|173|1081|1.29|3.17|
|L4-webgpu-high|58.87|59.92|59.39|22.56|56.46|79.00|5234|2.97|6.81|3.30|209|611|451|1437|1.03|6.64|
|L4-webgpu-low|60.17|59.93|60.05|39.01|59.54|26.20|5282|2.81|6.42|2.98|188|347|316|988|1.05|2.93|
|L5-webgl-high|60.07|59.95|60.01|49.34|59.75|20.40|10493|1.47|4.56|2.41|111|306|223|998|1.48|3.75|
|L5-webgl-low|60.05|59.90|59.97|46.95|59.80|22.80|5948|1.41|4.28|2.10|95|145|132|837|1.40|2.42|
|L5-webgpu-high|60.08|60.10|60.09|49.50|60.02|20.60|10409|1.46|4.84|2.57|111|306|367|969|1.13|2.77|
|L5-webgpu-low|60.07|60.13|60.10|44.44|60.05|22.90|10479|1.62|4.76|2.31|95|145|276|847|0.88|2.25|
|L6-webgl-high|60.06|60.00|60.03|49.26|59.95|20.30|3692|0.72|4.65|2.56|135|416|245|810|2.46|6.00|
|L6-webgl-low|60.04|60.08|60.06|50.34|59.92|20.40|8448|0.75|4.15|2.19|103|168|179|738|4.15|2.25|
|L6-webgpu-high|60.28|59.91|60.09|46.95|59.80|22.70|3692|0.77|4.75|2.56|132|412|389|807|2.22|4.00|
|L6-webgpu-low|60.08|60.04|60.06|46.66|59.97|23.60|3693|0.77|4.17|2.10|103|168|323|763|2.03|2.03|
|L7-webgl-high|60.09|60.09|60.09|40.82|59.99|25.60|6965|2.88|5.78|2.60|135|489|246|759|3.57|11.98|
|L7-webgl-low|59.96|60.00|59.98|38.66|59.73|27.50|1591|2.76|5.41|2.52|128|261|118|847|4.71|3.78|
|L7-webgpu-high|60.12|59.52|59.82|38.91|59.00|26.70|3959|2.88|5.86|2.53|136|494|390|890|3.02|7.20|
|L7-webgpu-low|60.07|59.50|59.78|38.81|58.91|26.00|3998|3.17|5.88|2.52|128|261|262|803|4.50|3.20|
|L8-webgl-high|57.84|59.93|58.86|17.84|53.40|114.90|26816|2.96|5.62|2.24|102|367|362|1496|2.05|9.84|
|L8-webgl-low|58.04|60.13|59.06|17.85|54.21|112.40|26816|2.93|5.32|2.10|92|273|220|1420|1.88|2.97|
|L8-webgpu-high|57.56|60.27|58.88|16.24|53.22|120.30|26816|3.23|6.05|2.29|102|365|506|1584|1.54|6.30|
|L8-webgpu-low|57.92|60.06|58.97|17.10|54.19|116.10|26816|3.10|5.52|1.99|92|273|363|1327|1.45|2.86|
|L9-webgl-high|60.35|59.94|60.14|38.66|59.61|32.10|4766|1.73|5.66|3.17|149|351|281|1671|3.39|14.56|
|L9-webgl-low|60.48|60.21|60.34|40.60|59.93|26.20|4766|1.82|5.51|2.94|138|203|170|1792|3.90|7.30|
|L9-webgpu-high|60.40|60.09|60.24|41.49|59.99|26.80|4766|1.98|6.56|3.57|149|351|426|1579|2.83|13.00|
|L9-webgpu-low|60.25|59.78|60.01|42.25|59.63|25.90|4766|2.00|6.22|3.24|138|203|315|1627|2.57|7.09|
|L10-webgl-high|59.97|59.98|59.98|51.46|59.92|19.60|20150|0.65|4.72|2.67|87|351|335|1389|2.54|12.78|
|L10-webgl-low|60.03|59.90|59.96|50.76|59.78|19.80|8472|0.68|4.91|2.76|76|218|181|1355|2.43|5.17|
|L10-webgpu-high|60.05|60.01|60.03|51.99|59.95|20.00|8520|0.62|4.38|2.26|87|351|478|1473|1.57|5.20|
|L10-webgpu-low|60.00|60.03|60.01|51.64|59.79|20.10|20107|0.65|4.08|2.09|76|218|324|1367|2.46|4.95|

### Three sampled locations per level

Each cell gives the exact start tick and player (x, z) before the zoom pair, then the worst frame tick and duration across configurations at that stop. Ranked within the sampled route only.

|Level|Longest stall|Second|Third|
|---|---|---|---|
|L1|5550 (1.8, 33.0) → 5593 · 48.4 ms webgl high ×0.74|550 (-57.8, -28.8) → 564 · 21.7 ms webgpu low ×0.74|3410 (65.6, -11.6) → 3480 · 20.4 ms webgl low ×1|
|L2|4800 (-66.3, -10.1) → 4813 · 85.7 ms webgl high ×0.74|7470 (19.1, 36.5) → 7557 · 23.1 ms webgpu high ×1|1100 (-73.2, 45.2) → 1175 · 19.2 ms webgpu high ×1|
|L3|9150 (-56.4, 23.3) → 9186 · 22.5 ms webgl low ×0.74|4830 (-103.1, 4.2) → 4848 · 20.8 ms webgpu high ×0.74|1180 (-134.9, 0.6) → 1246 · 20.3 ms webgl high ×1|
|L4|5200 (-20.8, 1.7) → 5234 · 79.0 ms webgpu high ×0.74|10200 (-14.6, -13.0) → 10251 · 27.3 ms webgpu high ×0.74|1300 (12.8, -22.6) → 1340 · 20.4 ms webgpu low ×0.74|
|L5|10400 (40.8, 42.0) → 10479 · 22.9 ms webgpu low ×1|5900 (-31.3, 48.9) → 5948 · 22.8 ms webgl low ×0.74|390 (-79.3, -44.3) → 474 · 20.6 ms webgl low ×1|
|L6|3660 (-8.6, -3.7) → 3693 · 23.6 ms webgpu low ×0.74|8430 (149.9, 15.1) → 8448 · 20.4 ms webgl low ×0.74|950 (0.3, 3.6) → 1013 · 19.3 ms webgpu high ×1|
|L7|1560 (170.2, 16.0) → 1591 · 27.5 ms webgl low ×0.74|3950 (154.9, 15.1) → 3959 · 26.7 ms webgpu high ×0.74|6950 (-39.8, 41.9) → 6965 · 25.6 ms webgl high ×0.74|
|L8|26800 (88.0, 62.4) → 26816 · 120.3 ms webgpu high ×0.74|1900 (0.0, 70.0) → 1996 · 26.4 ms webgpu low ×1|14500 (66.8, 27.1) → 14518 · 22.4 ms webgl low ×0.74|
|L9|4720 (191.2, -299.9) → 4766 · 32.1 ms webgl high ×0.74|8080 (448.7, -6.8) → 8131 · 24.5 ms webgl low ×0.74|1310 (-381.1, -171.2) → 1334 · 23.3 ms webgpu high ×0.74|
|L10|20100 (1934.2, 18.0) → 20107 · 20.1 ms webgpu low ×0.74|8430 (1122.7, 44.2) → 8520 · 20.0 ms webgpu high ×1|1906 (673.7, 7.8) → 1942 · 19.7 ms webgl low ×0.74|


## CPU and GPU diagnosis

Separate HIGH WebGPU runs used zoom 0.74, 120 live intervals per level, Chrome CPU sampling at 500 µs, timeline tracing and pass timestamp queries. Each replay went straight to one stop. Earlier live windows can change bot progress, so use these timings for attribution only. The profile build restores the timers for actors and districts after their owners moved. Times are mean milliseconds per frame, with overlapping scopes. NPC and infected presentation include accessories and corpse selection. Physics and timed navigation are within simulation. View includes submit. Navigation sums calls into the initial base, admission and wide grids for flow, searches, paths, flood and blocker changes. It excludes other AI and uninstrumented grids.

GPU column gives the mean longest timestamped render pass per complete observed frame before query saturation. Metal pass intervals overlap, so adding them would overstate GPU cost. This lower bound excludes presentation and is not end-to-end GPU time. No valid WebGL2 GPU timer sample.

|Level|Start tick|Frame|Sim|Physics|Nav|Crowd + NPC|Corpse detail|Accessory finish|Foliage|Submit|View|UI|GPU longest|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|L1|5550|16.632|1.883|0.072|0.291|1.028|0.000|0.008|0.599|3.441|6.556|0.198|7.715|
|L2|4800|16.643|1.666|0.061|0.036|0.934|0.000|0.002|0.313|3.032|6.032|0.210|5.417|
|L3|4830|16.650|0.845|0.040|0.086|0.650|0.000|0.001|0.487|3.119|5.983|0.423|5.378|
|L4|5200|16.669|3.618|0.042|0.323|2.233|0.005|0.008|0.209|3.412|7.547|0.692|5.238|
|L5|5900|16.671|1.243|0.031|0.019|0.920|0.000|0.002|0.168|2.761|5.117|0.456|5.817|
|L6|3660|16.651|0.992|0.044|0.021|1.113|0.000|0.002|0.033|2.569|4.844|0.642|4.963|
|L7|3950|16.657|2.892|0.026|0.017|1.408|0.002|0.002|0.091|2.404|5.448|0.716|5.958|
|L8|26800|16.817|3.443|0.041|0.911|0.919|0.003|0.002|0.263|2.623|5.702|0.366|4.145|
|L9|4720|16.593|1.473|0.112|0.000|0.793|0.001|0.001|0.453|4.078|7.040|0.276|3.219|
|L10|1906|16.663|0.433|0.037|0.000|0.177|0.000|0.000|0.433|2.262|4.302|0.223|3.389|
|Mean| |16.665|1.849|0.050|0.170|1.018|0.001|0.003|0.305|2.970|5.857|0.420|5.124|

### Cost ranking and handoff

1. The render path is the largest recurring CPU cost. Three.js submission averages 2.97 ms and the rest of the view takes 2.89 ms. The longest single GPU pass averages 5.12 ms. These timings overlap. CPU samples include object projection, world matrices, draw dispatch, binding updates and buffer writes. The trace cannot cleanly separate shadow cost, shader compilation, fill rate and overdraw. None of those explains the measured simulation spikes.
2. Simulation averages 1.85 ms with a long tail. At L8 tick 26834, position at window start (104.88, 65.50), SimWorld.update took 36.6 ms, infected update 34 ms and 19 NavGrid.path calls 32 ms. Chrome samples concentrated in expand under path from arenaCarriers. This is a separate route from the repeated tick 26816 baseline stall. Investigate redundant path requests and admission work in gameplay before changing languages.
3. Actor presentation averages 1.02 ms, rising to 2.23 ms in the L4 plaza. Static corpse detail selection and accessory finalization together average under 0.01 ms. This does not isolate drawing their meshes. Preserving all bodies and the existing detail policy is appropriate.
4. Foliage costs up to 0.60 ms on average, with CPU samples in updateCover transforming fixed spheres. It also uploads unchanged matrices. This is a bounded opportunity to reduce both CPU and buffer traffic without changing geometry. GC events are occasional and shorter than the major stalls. On L8 HIGH the longest recorded GC event was 1.54 ms.

## Port assessment

**Keep the game in TypeScript.** A full C++ rewrite would leave the largest recurring cost in Three.js, WebGPU and the browser. At 60 Hz a reduction in CPU time creates headroom. It cannot raise the displayed rate past refresh. These are engineering estimates for one agent-day of focused work, including parity tests, with no measured native prototype. The savings assume a 2× speedup of the entire measured scope, no marshalling overhead and no GPU bottleneck. They are optimistic scenarios, not additive. Navigation and physics are inside simulation.

|Candidate|Share of 16.665 ms|Illustrative saving at 2×|Agent-days|Risks and recommendation|
|---|---:|---:|---:|---|
|Full game|View 35.1%, simulation 11.1%, UI 2.5%|Even doubling all simulation and actor presentation saves 1.43 ms|300–600+|Keep browser input, audio, DOM, Three.js and rendering in JS. Rebuilding the interfaces and tooling would dominate the work.|
|Simulation|11.1%|0.92 ms|120–240|Entity handles, events, save formats, floating point and iteration order affect deterministic replay. Retain the TS simulation.|
|Crowd and NPC presentation|6.1%|0.51 ms|25–60|Pose packing could use typed arrays. Per-actor calls and copying back into Three.js may consume the gain. Keep it in JS.|
|Measured navigation|1.0% overall, 5.4% in the zoo trace|0.085 ms overall, 16 ms in the 32 ms burst|10–20 prototype, 25–50 integrated|Only plausible experiment if the burst survives algorithmic work. Batch requests across one boundary, keep tie breaks and budgets exact.|
|Physics update|0.3%|0.025 ms|8–20 for a bridge|Rapier already runs in WASM. Another bridge adds memory and lifetime complexity for very little upside.|

For a future navigation experiment, compare dual-run path outputs, queue order and every strict fingerprint before replacing the TS path. Budget for an Emscripten build, reproducible toolchain, source maps, native debugging, memory ownership and synchronous CI initialization for the existing TS fixtures. Keep a single shipping implementation. A faster kernel that changes one admission tick fails parity.

## After

The two zoom columns give mean fps at each zoom. Overall fps uses all 288 intervals. Low 1% uses the reciprocal of the mean of the three longest intervals. Slowest is the minimum 48-frame window average. Times are milliseconds except load in seconds. View includes submit. GC is the maximum traced MinorGC or MajorGC duration, including warmup and possibly other browser threads. Texture MiB is an allocation estimate and heap is the peak reported by Chromium.

|Level/API/tier|0.74|1|Overall|Low 1%|Slowest|Worst ms|Tick|Sim|View|Submit|Draws|k triangles|Texture MiB|Heap MiB|GC|Load s|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|L1-webgl-high|60.03|60.04|60.04|47.47|59.98|21.10|5604|1.41|5.10|2.82|151|579|214|1113|1.28|2.19|
|L1-webgl-low|59.94|59.90|59.92|46.37|59.83|22.30|5567|1.42|4.45|2.23|127|262|154|772|1.99|2.17|
|L1-webgpu-high|60.16|59.97|60.06|48.08|59.90|20.90|5640|1.33|4.99|2.80|151|582|357|1134|0.77|2.06|
|L1-webgpu-low|59.95|59.95|59.95|44.31|59.90|22.70|5570|1.39|4.48|2.24|127|261|297|705|1.58|2.03|
|L2-webgl-high|60.00|60.03|60.01|46.87|59.85|21.50|7533|1.58|5.36|2.94|169|585|162|838|1.31|3.11|
|L2-webgl-low|60.01|60.00|60.00|46.80|59.90|21.40|7494|1.62|4.82|2.49|144|274|126|865|1.17|2.85|
|L2-webgpu-high|60.00|59.98|59.99|44.25|59.91|22.80|7518|1.58|5.53|3.11|169|585|306|851|0.90|3.04|
|L2-webgpu-low|60.13|60.02|60.07|42.67|59.90|25.20|7551|1.60|4.92|2.49|144|274|269|895|0.86|2.69|
|L3-webgl-high|60.04|59.91|59.98|47.85|59.84|21.30|4869|1.21|6.16|3.23|205|615|178|840|1.50|2.79|
|L3-webgl-low|59.96|59.91|59.94|44.38|59.86|23.20|9241|1.20|5.82|2.91|173|298|109|591|1.92|2.87|
|L3-webgpu-high|60.03|60.02|60.03|46.66|59.90|21.60|9236|1.16|6.16|3.11|205|615|321|897|4.22|2.83|
|L3-webgpu-low|60.05|59.98|60.01|44.18|59.81|24.10|9186|1.21|5.71|2.77|173|298|253|743|1.09|2.86|
|L4-webgl-high|59.99|59.92|59.95|41.44|59.72|24.40|5251|2.76|6.29|3.13|209|611|308|1285|1.39|2.96|
|L4-webgl-low|60.01|60.05|60.03|40.76|59.93|25.70|10251|2.76|5.84|2.85|188|347|173|1117|1.15|2.84|
|L4-webgpu-high|60.22|60.07|60.14|39.42|59.99|25.80|5297|2.72|6.36|3.09|209|611|451|1422|0.97|2.81|
|L4-webgpu-low|59.93|60.14|60.03|39.79|59.79|25.20|5273|2.72|5.95|2.76|188|347|316|979|0.94|2.67|
|L5-webgl-high|60.09|59.92|60.01|49.75|59.83|20.20|5921|1.45|4.43|2.29|111|306|223|1000|1.52|2.42|
|L5-webgl-low|59.89|59.84|59.86|47.54|59.80|21.60|5948|1.47|4.18|2.02|95|145|132|834|1.08|2.23|
|L5-webgpu-high|59.99|59.98|59.98|49.34|59.90|20.50|10464|1.39|4.57|2.39|111|306|367|979|1.10|2.13|
|L5-webgpu-low|60.03|60.03|60.03|45.32|59.88|22.60|10482|1.52|4.27|2.00|95|145|276|847|0.84|2.06|
|L6-webgl-high|60.02|59.98|60.00|50.08|59.94|20.20|3750|0.74|4.59|2.59|135|416|245|794|5.59|2.10|
|L6-webgl-low|59.97|59.96|59.96|46.66|59.87|24.40|3693|0.78|4.12|2.15|103|168|179|737|4.80|1.92|
|L6-webgpu-high|60.03|59.96|60.00|48.47|59.83|21.00|3692|0.70|4.56|2.46|135|416|389|785|3.75|2.11|
|L6-webgpu-low|59.98|60.01|59.99|49.59|59.95|20.70|3692|0.77|4.17|2.04|103|168|323|770|2.10|1.85|
|L7-webgl-high|60.18|60.12|60.15|40.82|59.99|25.20|1642|2.79|5.63|2.53|135|490|246|799|2.90|3.88|
|L7-webgl-low|60.10|59.95|60.03|40.00|59.78|26.50|1591|2.83|5.16|2.39|128|261|118|861|4.93|3.49|
|L7-webgpu-high|60.12|59.80|59.96|39.58|59.06|26.50|1591|2.82|5.71|2.48|135|492|390|880|2.93|3.71|
|L7-webgpu-low|60.01|60.24|60.12|39.37|59.93|25.90|1631|3.00|5.71|2.35|127|259|262|863|4.45|3.17|
|L8-webgl-high|57.87|60.00|58.91|17.52|54.48|115.20|26816|2.89|5.43|2.11|102|366|362|1459|1.39|2.86|
|L8-webgl-low|58.06|59.98|59.00|18.16|54.42|112.00|26816|2.91|5.14|2.00|92|273|220|1394|1.56|2.77|
|L8-webgpu-high|57.72|60.10|58.88|17.51|53.65|117.80|26816|2.93|5.57|2.10|102|366|506|1505|1.55|2.98|
|L8-webgpu-low|58.12|59.94|59.02|17.14|54.41|115.30|26816|2.93|5.28|1.92|92|273|363|1362|2.20|2.79|
|L9-webgl-high|60.27|59.97|60.12|41.61|59.92|25.60|4766|1.74|5.44|3.01|148|351|281|1640|2.87|7.46|
|L9-webgl-low|60.38|60.19|60.28|40.38|59.97|30.00|4766|1.75|5.02|2.59|137|203|170|1549|3.88|6.94|
|L9-webgpu-high|60.24|60.07|60.15|42.31|59.82|26.60|4766|1.71|5.72|3.05|149|351|426|1701|2.41|7.32|
|L9-webgpu-low|60.27|60.05|60.16|44.84|59.81|23.50|4766|1.73|5.28|2.62|138|203|315|1606|2.31|6.78|
|L10-webgl-high|60.01|59.95|59.98|48.86|59.84|21.30|8534|0.66|4.79|2.59|86|351|335|1390|2.09|5.16|
|L10-webgl-low|60.00|60.02|60.01|51.46|59.88|19.60|1994|0.68|4.54|2.40|76|218|181|1355|2.48|4.96|
|L10-webgpu-high|59.97|59.97|59.97|52.63|59.90|19.20|8438|0.61|4.49|2.34|87|351|478|1479|1.93|5.07|
|L10-webgpu-low|60.09|59.97|60.03|50.00|59.92|20.30|8499|0.66|4.74|2.35|76|218|324|1358|1.82|4.86|

### Three sampled locations per level

Each cell gives the exact start tick and player (x, z) before the zoom pair, then the worst frame tick and duration across configurations at that stop. Ranked within the sampled route only.

|Level|Longest stall|Second|Third|
|---|---|---|---|
|L1|5550 (1.8, 33.0) → 5570 · 22.7 ms webgpu low ×0.74|3410 (65.6, -11.6) → 3443 · 20.8 ms webgl low ×0.74|550 (-57.8, -28.8) → 589 · 20.4 ms webgl low ×0.74|
|L2|7470 (19.1, 36.5) → 7551 · 25.2 ms webgpu low ×1|4800 (-66.3, -10.1) → 4909 · 22.7 ms webgpu high ×1|1100 (-73.2, 45.2) → 1132 · 20.4 ms webgl low ×0.74|
|L3|9150 (-56.4, 23.3) → 9186 · 24.1 ms webgpu low ×0.74|4830 (-103.1, 4.2) → 4935 · 21.4 ms webgpu high ×1|1180 (-134.9, 0.6) → 1277 · 20.9 ms webgpu high ×1|
|L4|5200 (-20.8, 1.7) → 5297 · 25.8 ms webgpu high ×1|10200 (-14.6, -13.0) → 10251 · 25.7 ms webgl low ×0.74|1300 (12.8, -22.6) → 1316 · 21.6 ms webgl high ×0.74|
|L5|10400 (40.8, 42.0) → 10482 · 22.6 ms webgpu low ×1|5900 (-31.3, 48.9) → 5948 · 22.0 ms webgpu low ×0.74|390 (-79.3, -44.3) → 475 · 20.6 ms webgl low ×1|
|L6|3660 (-8.6, -3.7) → 3693 · 24.4 ms webgl low ×0.74|8430 (149.9, 15.1) → 8527 · 20.1 ms webgl low ×1|950 (0.3, 3.6) → 993 · 19.5 ms webgl high ×0.74|
|L7|1560 (170.2, 16.0) → 1591 · 26.5 ms webgl low ×0.74|6950 (-39.8, 41.9) → 6962 · 25.6 ms webgpu low ×0.74|3950 (153.7, 14.2) → 4027 · 24.5 ms webgpu low ×1|
|L8|26800 (88.0, 62.4) → 26816 · 117.8 ms webgpu high ×0.74|1900 (0.0, 70.0) → 1954 · 27.1 ms webgpu low ×0.74|14500 (66.8, 27.1) → 14518 · 21.8 ms webgpu high ×0.74|
|L9|4720 (191.2, -299.9) → 4766 · 30.0 ms webgl low ×0.74|8080 (448.7, -6.8) → 8131 · 23.1 ms webgl high ×0.74|1310 (-381.1, -171.2) → 1406 · 21.9 ms webgl low ×1|
|L10|8430 (1122.7, 44.2) → 8534 · 21.3 ms webgl high ×1|1906 (673.7, 7.8) → 1994 · 20.2 ms webgl high ×1|20100 (1934.2, 18.0) → 20173 · 19.8 ms webgl high ×1|

## Matched zoo replay

Repeating the full three-stop sequence with Chrome sampling and the opt-in counters reproduced the tick 26816 frame at the same approach position. This was **checkpoint restoration**, distinct from the direct-to-stop carrier search. On HIGH WebGPU the interval took 118 ms. A single simulation update cost 81.2 ms including 2,058 calls to NavGrid.setBlocker totalling 48.0 ms across instrumented grids and one NPC update at 16.9 ms. Chrome samples showed PropSystem.restore → clearNavigation → blocker change dispatch → setBlocker → updateBlockerCells. The view then took 25.7 ms including 11.4 ms submit, 9.3 ms actor refresh and 3.1 ms LOD work. The simulation alone exceeded the entire 33 ms budget.

Investigate preserving unchanged blocker footprints on restore or batching invalidation within the existing deterministic update order. Test displaced and broken furniture, navigation revisions and strict retry fingerprints. This belongs to gameplay. No simulation edits were made here. Keep restore outliers separate from normal movement when interpreting the averages, but retain them in the reported frame times.
