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

## Texture memory and load time (round 3, Mac, shared pool, WebGPU, NOT a quiet window)
Decoded figure textures (`perf().figureTextures`, all loaders, incl. mips) after load + 6 s of play; main from round 2.
The crowd/civilian batch registries now drop the old embedded atlas of every rig whose skin LOD draws a fitted albedo
(`albedoFigures` option, `dropFigureAtlas` in registry.ts), so the albedos replace main's atlases instead of adding to them.

| Level | main HIGH | HIGH full maps | HIGH `.mid` (shipped) | main LOW | LOW `.low` | load HIGH mid / main |
|---|---|---|---|---|---|---|
| L1 | 51.1 | 125.7 (2.46x) | 31.4 (0.61x) | 22.6 | 7.3 (0.32x) | 1841 / 1775 ms |
| L2 | 28.6 | 78.3 (2.74x) | 19.6 (0.68x) | 13.0 | 4.5 (0.35x) | 2998 / 2923 |
| L3 | 16.6 | 38.3 (2.31x) | 9.6 (0.58x) | 9.6 | 2.1 (0.22x) | 2897 / 2840 |
| L4 | 102.2 | 228.0 (2.23x) | 57.0 (0.56x) | 41.8 | 9.4 (0.22x) | 3098 / 2956 |
| L5 | 56.0 | 121.7 (2.17x) | 30.4 (0.54x) | 26.8 | 8.6 (0.32x) | 2205 / 2206 |
| L6 | 68.5 | 159.0 (2.32x) | 39.8 (0.58x) | 28.5 | 9.3 (0.32x) | 2090 / 2040 |
| L7 | 52.9 | 127.3 (2.41x) | 31.8 (0.60x) | 24.1 | 7.6 (0.31x) | 3206 / 3057 |
| L8 | 56.1 | 128.7 (2.29x) | 32.2 (0.57x) | 33.0 | 8.0 (0.24x) | 3165 / 2990 |
| L9 | 39.5 | 99.3 (2.51x) | 24.8 (0.63x) | 17.5 | 4.9 (0.28x) | 3307 / 3157 |
| L10 | 48.9 | 115.0 (2.35x) | 28.7 (0.59x) | 35.5 | 7.0 (0.20x) | 4914 / 4657 |

Decision rule (coordinator): full maps only if HIGH stays <= 1.5x main with atlases stripped. Full maps are 2.2-2.7x, so
HIGH keeps `.mid`. Sharpness: `specs/scenes/fal-albedo-sharpness.json` (alpha-hoodie look, civilian woman-a, infected
man-b, zebra; HIGH WebGPU, zoom 1.5). Full vs mid crops differ by a mean of 0.19 levels per pixel; 357 of 155,400 pixels
differ by more than 8 levels (hair strands, zebra stripe edges); by eye the mid side is marginally softer on hair and
stripe edges, otherwise identical. Sheet (outside git, images in docs/reports are ignored):
`minorincident-evidence/fal-integration/fal-albedo-full-vs-mid.png` (+ the two raw shots).

Consumers checked for the atlas drop: crowd batches and corpse pages read the albedo when the skin LOD has one
(`crowdTexture(model)` only in the no-albedo branch); civilians the same; `assetTextureMode` stays set so textured
batches and `bakeInfected` keep their UV path. Registries that draw raw rigs keep the atlas: NpcView (escort humans,
pets), passengers (they use the albedo anyway), CharacterView rig parts (loaded as `rig`, never texture-prepared),
Scene Lab / Motion Lab / viewer registries. Outfit looks and dog coats were checked: no look whose model has an albedo
lacks its own.

## Checks of round 3
- Remote: tsc pass; fingerprints all levels 30/30 identical; default + batch 173/174 files, 711 passed: the one failure is
  `tests/engine/save-progression.test.ts` "L1-L10 starts clamp ..." timing out at 30 s on the runner (32 s; suite ran
  783 s vs 674 s in round 2). It imports no render code and passes locally in 7.7 s (26/26). Same result on a rerun.
- Local: `npm run gate -- --only lint,build,smoke` PASS; figure-albedo, actor-skins, render-contracts 59/59.

## Shader-compile probe (`tools/perf/first-draw-probe.ts`, WebGPU HIGH)
drawBuilds delta in the 3 s after the event, branch (main identical where checked):
- L1: idle 0, first textured corpses (blast kills 2 infected) 0, first infected dog 1 (`pal_picketWhite@inf.dog.cream`).
- L9: corpses 2 (`veh.military-apc` door shadow, from the blast hitting the APC, not the corpse), first infected dog 2
  (`pal_picketWhite@inf.dog.black`). Main: the same dog builds plus one crowd-accessory build.
- L10: corpses 0, dog 0.
The dog builds are pre-existing on main (not from the art). Adding the dog coats to L9 `loadingBatches` did not remove
them (the material is not the batch's warmed one); left for a perf lane.

## L2 market door
The L2 Grove Market placement draws a reviewed `flat` decay variant of the greengrocer (main's step-less model, copied
unchanged; manifest `decayVariants: ["flat"]` on bld.supermarket and bld.greengrocer). `bld.supermarket.hollow` bakes
from it (`collisionVariants` in tools/assets/building-collision.ts): the L2 collision is byte-identical to main, so the
door kit, its blocker and the rescue walk-in are unchanged (fingerprints 30/30 identical). Capture checked: door on
flat ground, no treads. All other greengrocers keep the steps.

## Checks of the follow-up round
- Remote: tsc pass; default + batch 174/174 files (712 passed, 1 skipped); fingerprints all levels 30/30 identical.
- Local: building-collision + asset-contract 11/11, figure-albedo 3/3, asset validator clean (incl. the flat variant),
  `npm run gate -- --only lint,build,smoke` PASS.

## Browser QA needed
- L2 market front (around -52, -42): flat threshold under the door kit, doors open/close, rescue walk-in.
- HIGH figure sharpness at zoom 1 and 1.5 with `.mid` albedos (faces, logos, hair) in real levels.
- Escort humans and pets (NpcView) still textured; Scene Lab figures textured.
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
