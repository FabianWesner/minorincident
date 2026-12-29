# L4 combat stalls

The two captured stalls both followed first use of a detached-limb material. One was an Alpha, the other a turned pedestrian. The new Alpha damage added an opportunity for this to happen. The runner trigger predates batch266. The partial-fix replay isolated the two paths. The scenery replacement builds were small in comparison.

**Timing verdict remains open.** The functional checks pass on both backends. Only the original WebGPU build obtained a quiet timing window. The patched p95 and 100 ms ceiling and the frame-time comparison with batch265 are unverified.

## Reproduction

The debug panel identifies L4, D-FAIR, seed 1, checkpoint `line-break`, objective `key`. I used the checkpoint's own rack and the normal 60 Hz simulation under the game's live RAF loop. [The probe](../../../tools/qa/acceptance/levels/L4/scenery-hit.ts) sends movement, aim, attack pulses and rack selections through Game's per-tick input driver. It walks to (−17.87, 50.68), fires west into scenery and at nearby infected, then cycles through army MG, handgun and fire axe every 20 seconds. The path has no teleports, scripted kills or manufactured bodies. QA invulnerability keeps the courier alive after she died and respawned at (−25, 4) in rehearsal. Ordinary hits can still move her. In the first trace she reached (−17.87, 50.57) and was pushed to about (−13, 52). The fresh checkpoint starts with zero downed, unlike a continuous campaign.

All runs used a 10-core Mac16,10 with 16 GB, HIGH, 1280 × 720, DPR 1, follow camera, zoom 1 and muted audio. The timing trace used headless native Chrome. The functional checks used the headless Chromium pool. Timed runs use `tools/perf/quiet-run.sh`, uncapped cadence and minified production QA bundles. I built batch265 by substituting the changed source files from `git show 6ecae19f7:<path>` at Vite load time, using the same installed dependencies and public files. The same tick policy runs on each version. Combat and the camera-dependent director can produce different encounters across builds.

The ticker's RAF timestamp delta is the frame metric. I also measured callback start-to-start gaps and individual phases with performance.now(), tracked Three node builds and backend pipeline creation by owner, and sampled the renderer main thread with CDP Profiler at 1.5 ms. Samples were aligned by NavigationStart. A long sample in a native call records wall time at that call and can include waiting for the GPU process. CDP doesn't directly measure Metal compiler time.

## Timed frames

| Version | Backend | Frames | Peak downed | p95 ms | Max ms | Over 100 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 593d7f9a8 before | WebGPU | 18,357 | 116 | 13.9 | 451.8 | 2 |
| 593d7f9a8 before | WebGL2 | Unmeasured | — | — | — | — |
| 6ecae19f7 | Both | Unmeasured | — | — | — | — |
| With patch | Both | Unmeasured | — | — | — | — |

The original WebGPU run passed exclusive quiet admission (load below 3). Other host work increased during the run, with one-minute load 5.29 at level start and 7.79 at the end. I saw no full one-second pause. The captured pauses were long enough to show the same pause and catch-up sequence.

Further timing attempts stalled at admission. The host needed load below 3 and no competing test processes. During the other lanes’ audits, load often exceeded 10 and sometimes 30. The final 355-second attempt timed out with load 10.81. I did not bypass the timing reservation or treat functional replays as frame-time measurements.

## Every recorded frame above 100 ms

In 195 simulation seconds on 593d7f9a8, WebGPU saw 1,345 MG, 93 handgun and 54 axe attack events. The mark pool received 463 MG, 11 handgun and four axe contacts plus explosion marks. The first 12 replacement builds included a storefront, apartment block and lamps. The longest build took 6.6 ms, the entire scenery pass at most 9.4 ms. The fixed mark buffer crossed its 512-slot capacity without a matching spike. Neither long frame was rebuilding a facade. No changes were made to damage, AI, recovery, corpse lifetime, the fixed-step clock or the quality policy.

| Tick before frame | RAF ms | Callback gap ms | Sim ms | Render ms | Profile and preceding event |
| --- | ---: | ---: | ---: | ---: | --- |
| [3809](268-webgpu-3809.cpuprofile) | 402.8 | 413.5 | 3.3 | 405.6 | About 400 ms in writeBuffer after a loose-parts pipeline at tick 3798 |
| [7170](268-webgpu-7170.cpuprofile) | 451.8 | 456.0 | 2.8 | 446.2 | About 440 ms in writeBuffer after another loose-parts pipeline at tick 7159 |

The linked Chrome CPU profiles include roughly 245 ms before each frame and 120 ms after it. They retain the original samples and stack ancestry with local URLs shortened to bundle names. Both waits are in `writeBuffer → updateAttribute → updateAttributes → updateForRender`.

Pipeline creation returned in 0.3–0.4 ms. The delay appeared eleven ticks later in both cases, as the renderer uploaded vertex attributes. The following frames spent 65.7 and 50.8 ms respectively on 20 catch-up ticks each. The QA test clock permits 20 ticks, production permits five. The trace establishes what blocked rendering, but the amount of fast-forward can differ in production. No GC, navigation or infected update accounted for either stall. The first cutaway foundation also created a pipeline at tick 636, independently of the two stalls.

## What changed

I traced the donor objects separately in a functional replay. At tick 3798 an MG hit detached the right shin of an Alpha. At tick 7159 the axe detached the right shin of a runner that retained a civilian mesh. Preparing only the standard infected batches removed the first cold draw, but the live guard still failed on that runner. Preparing the civilian batch as well covered the second source.

Each eligible crowd palette now keeps a hidden triangle using the same frozen material, vertex layout, instance bindings and shadow settings as the game pieces. The loading draw or existing streamed batch preparation sees it before combat. The pieces retain their own pose, texture binding, tint, overlay, geometry and physics. The donor material owns the representative and releases it on disposal. Restoring a checkpoint can empty the active piece pool without losing the prepared graph. The foundation also keeps its initial, empty instance batch in the scene during loading.

## Batch comparison

Normal-speed, headless functional runs on the same camera and input policy. Each baseline received 1,848 MG, 130 handgun and 78 axe attack events over 270 seconds. Counts below are restricted to scenery marks, replacements, foundations and loose pieces. Other pipelines, including streamed vehicles and dogs, are outside this guard. The two early builds use the original QA bundles. The patch rows isolate the rendering changes on the same source base before the later knockback rebase.

| Build | HIGH backend | Downed in last sample | Marks issued | New graphs | New pipelines | Pipeline creation ticks |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 6ecae19f7 batch265 | WebGPU | 136 | 684 | 2 | 2 | 636, 7159 |
| 6ecae19f7 batch265 | WebGL2 | 135 | 681 | 2 | 2 | 636, 7159 |
| 593d7f9a8 batch268 + first-person fix | WebGPU | 144 | 894 | 4 | 4 | 637, 3798, 7159, 16023 |
| 593d7f9a8 batch268 + first-person fix | WebGL2 | 144 | 894 | 4 | 4 | 636, 3798, 7159, 16023 |
| With patch | WebGPU | 144 | 894 | 0 | 0 | None |
| With patch | WebGL2 | 144 | 894 | 0 | 0 | None |

The foundation and the runner were already cold on batch265. The Alpha cut was added after that build. In the longer batch268 run a sprinter with the elderly civilian model also needed a new loose-piece graph at tick 16,023. The earlier CPU profile ends before that third cut. These functional runs establish which pipelines were created, without measuring wait times. None of the observed replacement shells or marks triggered a pipeline on any build. The baseline population was sampled once per simulation second and the patch was read at tick 16,201.

## Regression guard

Run either backend through the browser lock. The short check exercises the actual scenery, then the optional longer check reaches the detached parts. The probe requires draw submissions for marks, replacement geometry and the cutaway foundation. It fails on new node graphs and backend pipelines owned by these objects or loose pieces. The original WebGPU build fails at tick 636 on both the foundation graph and pipeline.

```sh
SCENE_PORT=4869 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/qa/acceptance/levels/L4/scenery-hit.ts webgpu 270
SCENE_PORT=4869 E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/qa/acceptance/levels/L4/scenery-hit.ts webgl2 270
```

Both patched runs drew all four layers and wrapped the 512-slot mark buffer. Neither changed any weapon or zombie stat, or removed any downed body or corpse to manage frame costs.

## Integration and checks

After rebasing onto the continuous knockback change at `a17f7c0d3`, I repeated the 130-second guard on both backends. Each reached tick 7,801 with 82 downed, 318 marks and visible fragments. All four layers drew without a new graph or pipeline. The different body and mark counts came after the simulation rebase, so the 270-second comparisons above keep the original gameplay code fixed.

- Typecheck and changed-file ESLint passed with zero warnings after the final rebase on local main 95b1536cf.
- All 49 focused tests passed in scenery, cutaway walls, cutaway damage, combat motion and loose parts.
- Architecture and architecture fixtures passed once, 109 tests in 13 files, with a 7 GB heap and one worker. This run preceded the unrelated knockback rebase.
