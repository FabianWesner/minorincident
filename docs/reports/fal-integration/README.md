# fal-integration: Astra's FAL/TRELLIS figure lane onto main (squash)

Branch `lane/fal-integration` from main 6693275b. One squash commit of `lane/astra-l1c` (62022ffb, 508 lane commits),
then the integration fixes below.

## What is in the squash
- ~82 figures replaced by TRELLIS.2 models with the UV-matched albedo path (`skinAlbedo` per LOD, `panicPanel`),
  render changes in crowd/civilian/NPC/passenger code; Scene-Lab-only candidates courier, courier-male, corgi.
- Art fixes: carriage-house garage door raised overhead, zoo booths/leaves turned along X, three greengrocer treads
  (0.163 / 0.327 / 0.490 m).
- Left out: the 179 raw review images under docs/reports/astra-l1c (49.5 MB). They are copied to
  `minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/` and PROGRESS.md links point there.
- No file was changed on both sides (main vs Astra since merge base d0b67478); the squash merged without conflicts.
- Sim-relevant inputs from the art: none apart from the collision sources (manifest `world` assets unchanged;
  `staticBakes.json`, `civilianBakes.json` and skin dimensions are render-only).
- Repo size added: 245 MB raw / ~209 MB compressed new blobs (GLB, webp, .bin.gz bakes).

## Integration fixes (commits after the squash)
1. `npm run assets:collision`: greengrocer (bld.supermarket, bld.supermarket.hollow) and carriage house
   (bld.garage-detached) rebaked from the changed render models. The garage keeps its authored opening; only a floor
   strip at the door changes.
2. Stair treads (`tools/assets/collision-raster.ts` `isStairTread`): a narrow raised strip (top 0.45..0.6 m) whose
   edge runs at least 0.5 m along a low support at most 0.2 m below it is a walkable support, not a ledge wall. Without
   it the 0.49 m top tread baked as a 0.5 m wall. Only the greengrocer bake changes (all other assets bake identically).
   Unit tests: `tests/shared/building-collision.test.ts` "entrance steps".
3. Zoo gate: its frozen collision GLB still carried closed iron bars across the east end of the passage Astra
   opened (bars at local x 4.12..4.19, gaps 0.25 m: an invisible wall). `bld.zoo-gate` is now a shell bake from the
   render model (`shellBakes`, catalogue source = render GLB); `assets/collision/bld.zoo-gate.glb` removed (no reader).
4. `tools/qa/entrance-walk.ts`: native walk (real move input, god mode) through every placement of the three entrances.
5. `perf().figureTextures`: decoded figure-texture bytes summed over all live AssetRegistry instances (diagnostic).
6. Fingerprints re-recorded for the cases the rebake moves; L8 determinism digest renewed.
7. Doc-comment placement fixes in `AssetDef` and `AssetRegistry`.

## Checks (Hetzner runner unless noted)
- tsc: pass. ESLint on the 37 changed source files: 0 errors (warnings only, pre-existing style). `npm run gate -- --only
  lint,build,smoke` (Mac): PASS (lint 45 s, build 11 s, smoke 132 s).
- Vitest default + batch: 173/173 files, 709 passed, 1 skipped. Architecture: 13/13 files, 109 tests.
- Nightly 4 (walk-through, contract, content-invariants, vehicle-scenes): 4/4 files, 20 tests.
- `assets:collision:check`: clean.
- Entrance walk (local): garage L1/L2 courier reaches the workbench side (floor 0.32 m); greengrocer L3/L5/L7 she ends on
  the top tread (floor 0.52 m) against the closed façade; zoo gate L8 she walks the whole passage x -7 -> +7. L2 market:
  she stops at local x 4.86 on the ground, blocked by the L2 `kit.market-doors` front door (blocker 900300), see open issues.
- Fingerprints (high, all levels) vs base: 22/30 identical; diverged L4 complete/retry (t2280), L7 retry (t7560),
  L8 empty/complete/retry (t1320), L9 complete/retry (t4080/t5040). Every diverging level has a rebaked placement
  (L4/L7 greengrocer, L8 zoo gate + greengrocers, L9 D-CROSSING carriage houses); L6 (none) is identical. All outcomes
  unchanged. 16 rows spliced (high rows reused for low).
- Determinism (seed 3 low complete), two runner runs identical: L1/L4/L9/L10 equal to the baseline, L8 renewed
  (eeaafcb8...).
- Complete bot seed 1: L1 115 s 0 deaths, L2 163 s 0, L3 196 s 0, L4 304 s 7, L5 230 s 0, L7 144 s 1, L8 536 s 3, L9 172 s 0;
  all complete, 0 collision failures (same as the g-building-collision round-4 numbers).
- Recheck on the committed baseline: fingerprints L4/L7/L8/L9 12/12 identical.

## Texture memory and load time (Mac, shared browser pool, WebGPU HIGH, 3 samples, NOT a quiet window)
Decoded figure textures (`perf().figureTextures`, all registries, incl. mips) and cold load median (ms), main -> branch:

| Level | load main | load branch | delta | tex MB main | tex MB branch | textures |
|---|---|---|---|---|---|---|
| L1 | 1759 | 1908 | +149 | 51 | 170 | 36 -> 69 |
| L2 | 2940 | 3106 | +166 | 29 | 112 | 18 -> 39 |
| L3 | 2856 | 2992 | +136 | 17 | 66 | 12 -> 29 |
| L4 | 2937 | 3341 | +404 | 102 | 362 | 69 -> 153 |
| L5 | 2207 | 2224 | +17 | 56 | 180 | 35 -> 63 |
| L6 | 2072 | 2206 | +134 | 69 | 230 | 39 -> 84 |
| L7 | 3042 | 3491 | +449 | 53 | 188 | 30 -> 64 |
| L8 | 3008 | 3374 | +366 | 57 | 205 | 36 -> 77 |
| L9 | 3175 | 3375 | +200 | 40 | 152 | 24 -> 59 |
| L10 | 4673 | 5141 | +468 | 49 | 164 | 60 -> 134 |

Raw: `load-textures.txt`. Causes: human LOD0 albedos are 2048x1024 (11 MB decoded with mips), one map per LOD, and each
of the 8-10 AssetRegistry instances (CrowdView, NpcView, CivilianBatch, ...) loads its own copy of a shared path
(`skinAlbedo` caches per registry); LOW uses the same maps (`textureSize` 512 is not applied to `skinAlbedo`). Extra
pipeline builds by load end: `ShadowMaterial@civilian-crowd` x2..x14 per level (crowd material key now includes the
albedo path), plus passenger/aftermath skin shadow materials in L3/L8/L9; render errors 0 everywhere.

## Open issues
- P2 texture memory 3-4x (L4 362 MB). Suggested follow-up: one module-level albedo cache shared by all registries
  (ref-counted dispose), and a LOW-tier downscale for `skinAlbedo`.
- P2 load time +17..+468 ms (non-quiet measurement): perf pending for the orchestrator's quiet window.
- P2 L2 market front door: `kit.market-doors` stands at local x 4.08..4.42, ground level, i.e. inside the new 0.33/0.49 m
  treads (x 3.7..4.4). Likely the door leaves look sunk into the steps. Fix options: Astra drops the treads for the
  L2 hollow variant, or the L2 layout moves the door kit onto the top tread (sim change: the door blocker moves).
- In-play shader compile for the first textured corpse and a lazily loaded pet not probed (no in-play `drawBuilds`
  delta in this run); see Browser QA.
- Crowd accessories are dropped for textured civilians on purpose (`CivilianBatch`: "The textured body includes its own
  hair and headwear"); visual check below.

## Browser QA needed
- L2 market front (around -52, -42), HIGH then LOW, zoom 1.5 and 1: door kit vs the new steps, before and after the doors open.
- L3/L5/L7 greengrocer façades (e.g. L5 (1.8, -17.5)): courier climbs the steps, feet on the treads, no hover.
- L1/L2 Henderson garage (22.8, 40): door drawn open overhead, courier walks in to the bat; zoom 1.5.
- L8 zoo ticket gate (0, 78): walk the passage both ways, no invisible wall, leaves do not clip the courier.
- Textured civilians without accessories (L1 street crowd, L4 crowd) at zoom 1.5: no bald/hatless look regressions.
- Mrs Alvarez and the helicopter pilot as passengers (`campaign:passenger` material) at zoom 1.5.
- First textured corpse (any infected kill, L1) and the first hound/dog on screen: watch for a hitch; read
  `__SS__.perf().drawBuilds` before and after.
- Aftermath cast in L9 (Mia, Mr Okafor, Rosa, Dale, Sam) as passengers.

## For the TEST phase
- Full suite, architecture, nightly 4: done above (green).
- Fingerprints: L4, L7, L8, L9 re-recorded; others identical.
- Acceptance candidates: L2 market rescue (doors), L8 zoo gate area, L1 bat.
