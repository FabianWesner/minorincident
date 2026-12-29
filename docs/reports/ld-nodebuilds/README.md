# L10 cold load: fewer node builds (lane ld-nodebuilds, 2026-11-29)

Base 033a45af, code commit a24ac221. QA builds served on ports 4391 (base) / 4392 (new), headless Metal, `tools/perf/cold-load-time.ts`, 1 sample per run, paired and alternating. Final timing: perf pending (quiet window).

| L10 node builds (loadProfile) | base | new |
|---|---|---|
| WebGL2 high | 408 | 327 |
| WebGL2 low | 397 | 316 |

By family (WebGL2 high): routine props + crowd weapons 42 -> 6 (14 batches x 1 beauty + 2 shadow, now 2 layouts x 3); health bars 16 -> 4; crowd accessories 24 -> 1; terrain ground layers (pal_static-colors) 14 -> 4. Low: shadow 77 -> 53, pal/emi/char/veh 202 -> 157, health/static 16 -> 4.

| L10 load ms (unprofiled pairs) | base | new |
|---|---|---|
| WebGL2 high | 5822, 5790 | 5194, 5093 |
| WebGL2 low | 6042, 6289 | 6141, 5956 (profiled pair 6223 -> 5791; "Preparing the scene" 2.43 s -> 2.01 s) |
| WebGPU high | 5822, 5787 | 5406, 5355 |

First 10 s of movement (WebGL2 high): no node build after the card (327 before and after), top frames new 150/17 ms vs base 150/33 ms (the 150 ms frame exists in both).

Visual: paired Scene Lab A/B (L10 D-CURE night and L4 D-FAIR, high, zoom 1 and 1.5; courier shooting, 2 dogs + runners with health bars, 3 corpses incl. a dog, pedestrians with hats/hair and coffee/bag/phone/pistol/rifle props, APC, shadows), WebGL2 and WebGPU: every new frame is pixel-identical to one of two base runs. The only differing pixels (one pedestrian's head accessory, about 300 px) also differ between two base runs (accessory load order), so there is no visible change.

Files: src/render/npc/RoutineProps.ts, src/render/HealthBars.ts, src/render/characters/CrowdAccessories.ts, src/assets/staticBatch.ts, src/render/PaletteMaterial.ts, tools/perf/cold-load-time.ts (LOAD_EVAL diagnostic).

Open: 6 dog looks and 8 corpse pages (per-look materials), 17 MeshBasicNodeMaterial meshes and 6 coach-glazing copies, remaining per-object shadow builds (static 11, leaf-card crowns, e27 blasts); G-02 handover not measured.
