# L4 combat stalls

## Reproduction

The debug panel identifies L4, D-FAIR, seed 1, checkpoint `line-break`, objective `key`. I used the checkpoint's own rack and the normal 60 Hz simulation under the game's live RAF loop. [The probe](../../../tools/qa/acceptance/levels/L4/scenery-hit.ts) sends movement, aim, attack pulses and rack selections through Game's per-tick input driver. It walks to (−17.87, 50.68), fires west into scenery and at nearby infected, then cycles through army MG, handgun and fire axe every 20 seconds. The path has no teleports, scripted kills or manufactured bodies. QA invulnerability keeps the courier alive after a mortal rehearsal respawned at (−25, 4). Ordinary hits can still move her. In the first trace she reached (−17.87, 50.57) and was pushed to about (−13, 52). The fresh checkpoint starts with zero downed, unlike a continuous campaign.

Headless native Chrome on a 10-core Mac16,10 with 16 GB, HIGH, 1280 × 720, DPR 1, follow camera, zoom 1, muted audio. Timed runs use `tools/perf/quiet-run.sh`, uncapped cadence and minified production QA bundles. I built batch265 by substituting the changed source files from `git show 6ecae19f7:<path>` at Vite load time, using the same installed dependencies and public files. The same tick policy runs on each version. Combat and the camera-dependent director can produce different encounters across builds.

The ticker's RAF timestamp delta is the frame metric. I also measured callback start-to-start gaps and individual phases with performance.now(), tracked Three node builds and backend pipeline creation by owner, and sampled the renderer main thread with CDP Profiler at 1.5 ms. Samples were aligned by NavigationStart. A long sample in a native call records wall time at that call and can include waiting for the GPU process. CDP doesn't directly measure Metal compiler time.

## First trace

In 195 simulation seconds on 593d7f9a8, WebGPU saw 1,345 MG, 93 handgun and 54 axe attack events. The mark pool received 463 MG, 11 handgun and four axe contacts plus explosion marks. The first 12 replacement builds included a storefront, apartment block and lamps. The longest build took 6.6 ms, the entire scenery pass at most 9.4 ms. The fixed mark buffer crossed its 512-slot capacity without a matching spike. Neither long frame was rebuilding a facade. No changes were made to damage, AI, recovery, corpse lifetime, the fixed-step clock or the quality policy.

| Tick before frame | RAF ms | Callback gap ms | Sim ms | Render ms | Profile and preceding event |
| --- | ---: | ---: | ---: | ---: | --- |
| 3809 | 402.8 | 413.5 | 3.3 | 405.6 | About 401 ms in writeBuffer after a loose-parts pipeline at tick 3798 |
| 7170 | 451.8 | 456.0 | 2.8 | 446.2 | About 441 ms in writeBuffer after another loose-parts pipeline at tick 7159 |

Pipeline creation returned in 0.3–0.4 ms. The delay appeared eleven ticks later in both cases, as the renderer uploaded vertex attributes. The following frames spent 65.7 and 50.8 ms respectively on catch-up simulation. No GC, navigation or infected update accounted for either stall. The first cutaway foundation also created a pipeline at tick 636, independently of the two stalls.

## What changed

I traced the donor objects separately in a functional replay. At tick 3798 an MG hit detached the right shin of an Alpha. At tick 7159 the axe detached the right shin of a runner that retained a civilian mesh. Preparing only the standard infected batches removed the first cold draw, but the live guard still failed on that runner. Preparing the civilian batch as well covered the second source.

Each eligible crowd palette now keeps a hidden triangle using the same frozen material, vertex layout, instance bindings and shadow settings as the game pieces. The loading draw or existing streamed batch preparation sees it before combat. The pieces retain their own pose, texture binding, tint, overlay, geometry and physics. The donor material owns the representative and releases it on disposal. Restoring a checkpoint can empty the active piece pool without losing the prepared graph. The foundation also keeps its initial, empty instance batch in the scene during loading.

A separate accelerated input replay on 6ecae19f7 reached 135 downed and created a loose-piece pipeline for the runner, with no Alpha cut. This establishes that the runner path was already cold before batch266. The additional Alpha trigger is new. The accelerated run is excluded from all timing figures.

## Regression guard

Run either backend through the browser lock. The short check exercises the actual scenery, then the optional longer check reaches the detached parts. The probe requires draw submissions for marks, replacement geometry and the cutaway foundation. It fails on new node graphs and backend pipelines owned by these objects or loose pieces. The original WebGPU build fails at tick 636 on both the foundation graph and pipeline.

```sh
SCENE_PORT=4869 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/qa/acceptance/levels/L4/scenery-hit.ts webgpu 270
SCENE_PORT=4869 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/qa/acceptance/levels/L4/scenery-hit.ts webgl2 270
```

The final 270-second functional runs both reached the checkpoint fight's natural population without spawned test enemies. Each run drew all four layers. The 512-slot mark buffer wrapped during play.

| HIGH backend | End tick | Downed | Marks issued | New graphs on guarded layers | New pipelines on guarded layers |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 16,201 | 144 | 894 | 0 | 0 |
| WebGL2 | 16,201 | 144 | 894 | 0 | 0 |
