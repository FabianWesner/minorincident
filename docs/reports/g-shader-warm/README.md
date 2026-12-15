# g-shader-warm: shader/pipeline builds during play (Opus lane, performance)

PO: "Overall performance is pretty bad." Steady state is ~60 fps in every level on this Mac (Astra's PERF.md), and the
multi-second frames were GPU sharing in the browser pool (g-l10-mega-hitch). This lane looked for the remaining real
cause: graphs (node builds → WGSL/GLSL → pipelines/programs) that are first built during play, after the loading card.

## Method

Probe (outside git: `/private/tmp/claude-501/s/703325048040/scratchpad/shader-warm/probe.mts`): QA build, one pool context,
HIGH, 1280×720, `?test=poses` (production loading and prewarm paths, as the playtest driver uses). Per level and backend:

1. load the level from a fresh page (timed until the loading card hides),
2. play with the native complete bot (god mode, time scale 3) for 45 s, with one forced death + Retry through the real UI,
3. restore two later checkpoints (in-place restore, as a death retry does) and play 45 s after each.

Every renderer node build is recorded with its object path, asset, material, render context and cache keys. A build is
**sync** when it starts inside `renderer.render()` (the frame waits for it: node build JS plus, on a cold cache, the
pipeline/program); **async** when it comes from a hidden `compileAsync` (the streamed crowd/corpse batches, ~one per
frame, which never produced a frame > 50 ms in any run). The table counts builds after the loading card only.

"Worst frame" is the longest rAF gap during play at time scale 3 (3 sim ticks per frame), so it is a stress number, not a
player number. It is only a timing verdict where the pool column says `none`: the predeploy QA (`pd4-*`,
`predeploy-qa4*`) and Astra (`astra-l1c`) used the pool during most of the before runs.

## Results

Main table: one sweep per backend before (main at 0253d7dd) and after the fixes. "Sync" = graphs built inside a frame
after the loading card (incl. after the forced death and the two restores). L9 "after" is the final run with the monitor
fix (809e803c); the sweep row before that fix read 74 / 74. Worst frame: longest frame during play at time scale 3; `*`
= another pool context was open during that run, so not a valid timing verdict. Load: alternating A/B on a quiet pool,
mean of two repetitions (rep 1 before-first, rep 2 after-first; the second load of a pair benefits from Chrome's shader
cache, so single pairs swing ±40 %).

| Level | sync builds WebGPU | sync builds WebGL2 | worst frame WebGPU (ms) | worst frame WebGL2 (ms) | first load WebGPU (A/B mean) | first load WebGL2 (A/B mean) |
|---|---|---|---|---|---|---|
| L1 | 6 → 4 | 6 → 4 | 0* → 0 | 167* → 0 | 2017 → 2099 ms (+4 %) | 2722 → 2688 ms (−1 %) |
| L2 | 16 → 1 | 16 → 1 | 100* → 0 | 133* → 200* | 6375 → 4656 ms | 8603 → 5207 ms |
| L3 | 0 → 2 | 2 → 2 | 233* → 0 | 150* → 0 | 9223 → 7887 ms | 4957 → 4927 ms (−1 %) |
| L4 | 20 → 0 | 20 → 0 | 250* → 50 | 183 → 150 | 8157 → 6087 ms | 4937 → 5002 ms (+1 %) |
| L5 | 2 → 2 | 2 → 2 | 0* → 0 | 117 → 233 | 6107 → 4507 ms | 4393 → 4384 ms (0 %) |
| L6 | 60 → 0 | 60 → 0 | 133* → 50* | 0* → 117 | 5249 → 5566 ms (+6 %) | 4126 → 4159 ms (+1 %) |
| L7 | 4 → 4 | 3 → 5 | 400* → 133* | 900* → 133 | 6059 → 5638 ms | 5201 → 5293 ms (+2 %) |
| L8 | 0 → 0 | 0 → 0 | 183* → 83 | 100* → 83 | 6652 → 5295 ms | 4949 → 5328 ms (+8 %) |
| L9 | 79 → 51 | 83 → 49 | 350* → 317 | 217 → 117 | 6470 → 5437 ms | 5604 → 5685 ms (+1 %) |
| L10 | 7 → 7 | 5 → 6 | 183* → 150 | 167 → 150 | 7974 → 7030 ms | 6714 → 6996 ms (+4 %) |

Totals: sync builds in play **194 → 71 (WebGPU)** and **197 → 69 (WebGL2)**; L2, L4 and L6 are at 0 or 1, the targeted
classes are at 0 everywhere except the three L1 window graphs (see below). Loading node builds rose by 14–31 per level
(+3–6 %: mainly the ground weapon models; measured before the lab-window clones were dropped again). Load time: WebGL2 per level −1 % to +8 %, all
levels +2 % without the L2 outlier (rep 1 before = 12.0 s); WebGPU no level slower beyond noise (+4 % L1, +6 % L6, the
rest faster, cache-order effects). Within the ~10 % budget.

Restore (in-place checkpoint load, the same path as a death retry): unchanged except where cars are re-created, because
their graphs are now built behind the restore card instead of in play: L4 185–199 ms → 395–399 ms (final build), L2
+0–20 ms.

L9 at the APC + school bus arrival: before, 14–27 APC graphs were built inside the frames (133 ms WebGL2). After the
hidden compile they still landed in one frame (24 hidden graphs, 117 ms), because `compileAsync` builds node graphs
synchronously while it collects; `hiddenNow` now compiles one car at a time, two meshes per played frame (b315c8a8). The
final L9 run still has one 117 ms frame there (9 builds in it, mostly the APC's interior/transport meshes and shadow
graphs at boarding), so L9's worst frame is not fixed. The 317 ms WebGPU frame is at tick 392 with no build and no long
task (not a compile).

Per class (WebGPU sweep before → after; L9 here is the sweep before the monitor fix; WebGL2 is the same within ±2 per cell):


| Level | vehicle | gate | parcel | lab-window | passenger | weapon | corpse-page | crowd | shadow | other | total |
|---|---|---|---|---|---|---|---|---|---|---|---|
| L1 |  |  | 1 → 0 | 3 → 3 |  |  |  |  | 1 → 0 | 1 → 1 | 6 → 4 |
| L2 | 15 → 0 |  |  |  |  |  |  |  | 1 → 1 |  | 16 → 1 |
| L3 |  |  |  |  |  |  |  |  | 0 → 2 |  | 0 → 2 |
| L4 | 19 → 0 |  |  |  |  |  | 1 → 0 |  |  |  | 20 → 0 |
| L5 |  |  |  |  |  |  |  |  | 2 → 2 |  | 2 → 2 |
| L6 |  | 60 → 0 |  |  |  |  |  |  |  |  | 60 → 0 |
| L7 |  |  |  |  | 1 → 0 |  | 1 → 2 |  | 2 → 2 |  | 4 → 4 |
| L8 |  |  |  |  |  |  |  |  |  |  | 0 → 0 |
| L9 | 14 → 6 |  |  |  |  |  | 2 → 3 | 20 → 23 | 29 → 27 | 14 → 15 | 79 → 74 |
| L10 |  |  |  |  |  | 2 → 0 |  |  | 1 → 1 | 4 → 6 | 7 → 7 |


## Causes found and fixes

| Class | Where (before, WebGPU sync builds) | Cause | Fix |
|---|---|---|---|
| Cars entering during play | L2 fire engine (15 in one frame, 100–133 ms), L4 cars after a restore (19), L9 APC (27) | `VehicleView.addCar` gives every car its own paint copies; a car spawned by the story, re-created by a restore or swapping LOD built all its graphs in its first drawn frame | The new variant is compiled hidden first (`SceneWarmup.hiddenNow`, not queued behind the crowd stream). A car with nothing drawn yet compiles in one slice and is shown when compiled (measured, both backends: L2 fire engine drawn the next frame; L9 APC + school bus spawned together drawn after 2 frames on WebGL2, 2 and 5 frames on WebGPU, with 2 vehicle builds left in a frame). LOD/damage swaps keep the previous variant drawn and compile two meshes per played frame |
| L6 service gate | 60 (every LOD swap and restore) | `serviceGateLeaf.prepare` made fresh frozen copies for every model, so every swap rebuilt all four leaf graphs; the prewarmed copies were never used again | One frozen copy per source material and key in `SharedMaterialCopies`, owned by InteractionView, passed to `prepare`/`prewarm` and disposed with the view (R12-m1). InteractionView's generic gate/door see-through copies use the same cache |
| Carried parcel (L1 depot) | 2 at the pickup | `setForeground` installs the courier depth graph on the first played frame; the parcel was created without it (the body gets it in `initVariant`) | `makeParcel` installs it at creation, before the warm-up |
| L1 lab windows | 3 (accident and restores past it) | The flicker/fire/blown materials were warmed on a clone of the first window mesh only. three keys an instanced draw's graph by the object's **uuid** (the cached graph binds that object's instance buffers), so a clone never warms the real mesh's node graph; it only warms the pipeline (shared WGSL) | Not fixed. Warming clones of every LOD mesh gave no measured gain and was dropped; a same-uuid copy was tried and reverted (the real mesh would draw through the copy's buffers) |
| Coach passengers after a restore (L7) | 2 | Restores re-create the seated copies (new skinned objects) | Compiled hidden before they join the coach (`EntityAssets` → `warmNow`) |
| L9 cab monitor | APC body 6 and crowd looks in pairs | The rear-camera monitor renders the scene into its own target: a second render context. Hidden compiles covered the main pass only | `LevelView.captureTarget` (L9 `RearView`); `compileHidden` also compiles each batch for that pass, through the same `intoCaptureTarget` setup the capture pass draws with |
| Rifle torch housing (L10) | 1 per restore with the rifle in hand | The housing/mount used the ground swatch; the held clone kept it and the foreground pass modified the shared ground material | Held swatch counterparts like the rifle's own (`ActionView.swatch`) |
| Ground weapons (L10 hunting rifle) | 1 | Only the opening pickup's ground model was warmed | Ground models of every loaded weapon join the loading warm-up |
| First Alpha corpse page (L4) | 1 | `warmCorpsePages` was on only in L7/L8/L10 | On in every level (pages of streamed batches compile hidden; no effect on loading) |

## Left open (not fixed here)

- **Shadow-map graphs on WebGPU** (1–2 per level after restores, ~25 in L9): an object that first casts a shadow during
  play (a LOD tier, a restored building tier, a new crowd batch) builds its `ShadowMaterial` graph in that frame.
  `compileShadowMaps` warms shadows on WebGL only, and `compileHidden` compiles the main pass only. Each is one small
  graph (the WGSL is shared, so no new pipeline in the usual case). Next step if wanted: a root-limited variant of
  `compileShadowMaps` called from `compileHidden`.
- **Corpse cell pages** (L7 2, L9 3): `StaticCorpses` makes one InstancedMesh per 40 m cell, and three keys an instanced
  graph by the object's uuid, so the first corpse in a new cell builds one graph. Structural (documented in
  StaticCorpses); one build each, never a long frame in these runs.
- **L9 cab monitor at level start** (most of L9's remaining ~45): the monitor pass is a second render context; objects
  present at load meet it in the first cab frames. This lane compiles *hidden batches* (crowd looks, cars appearing
  later) for that pass too, but not the whole loaded scene: that roughly doubles L9's loading node builds (~550), far
  over the 10 % load budget. Cheaper alternatives: render the monitor at a later point, or warm only the monitor's
  first frustum behind the card.
- **L9 crowd looks demanded in the first 5 s** (before the background stream starts): not warmed by design
  (`preStreamWarmBudget` 0 outside L10, so a demanded infected is never hidden while its graph compiles). Raising the
  budget moves them to hidden compiles but can delay a figure's first frames; needs a visual check before changing.
- **L4 / L2 restores take longer** (car re-creation): a restore releases every car with its paint copies (restore
  epoch), so the cars' graphs are built again; they are now compiled behind the restore card instead of in play
  (L4 restore 185–199 ms → 395–399 ms, L2 +0–20 ms). Pooling the paint copies per asset across restores would remove
  that cost; not done (per-car blood/char state would need resetting).
- **L9 APC boarding frame** (117 ms, see above) and **L2 a 200 ms WebGL2 frame at tick 1031** with no build in it (192 ms
  of page work, not a compile; not investigated here).
- Async (hidden) builds rose in most levels: corpse pages now warm in every level, and cars/passengers compile hidden.
  They run one at a time between frames and produced no frame over 50 ms in the quiet runs.

## Guard

- `Renderer.drawBuilds` / `drawBuildLog` (in `perf()`): node builds started inside `render()`, with material, object path
  and asset. A rise after the loading card is a graph built in a frame.
- `tests/e2e/shader-warm.spec.ts` (`@smoke`, WebGPU high, ~10 s): spawns L2's fire engine after loading and plays 3 s;
  fails if any vehicle graph is built inside a frame, and checks the hidden-compiled truck is drawn. Verified both ways:
  with the VehicleView fix reverted it fails with the 15 fire-engine builds; with it, it passes.
- `tests/shared/level-gate-leaf.test.ts`: every gate model of a source material shares one frozen copy, and the view's
  teardown disposes each copy exactly once.

## Tests run

- `npx tsc --noEmit -p .`: clean (runner, then locally after every later commit; the runner had no healthy slot for the
  last ones, and the Mac sampler was RED only on disk while load was ~3).
- eslint on every changed file (`git diff --name-only 0253d7dd HEAD` + the new spec): 0 errors, 0 warnings.
- Vitest: `tests/shared/level-gate-leaf.test.ts`, `render-contracts`, `level-views`, `architecture/view-seams`: 56/56;
  view-seams + level-views again after the `captureTarget` seam: 10/10.
- Architecture project (`--project architecture --project architecture-fixtures`, runner): 109/109. That was at
  94953016..88c31b73. Later commits add the `LevelView.captureTarget` seam (registered, view-seams test green) and a small
  ActionView helper, so it should be rerun in the TEST phase.
- Guard spec `tests/e2e/shader-warm.spec.ts`: passes on the final build (10–21 s); fails with the vehicle fix reverted.
- Smoke (`SMOKE_WORKERS=1 npm run test:smoke`): shader-warm ✓, "L1 handover + outbreak: no shader builds after warm-up"
  ✓, "L1 start: pedestrians are drawn (webgl)" ✓. The run then hit the 240 s budget with one worker, after both
  crowd-gpu-limits cases failed in 0 ms (the pool signature in docs/qa/deploy-gate.md). A rerun of the remaining
  @smoke specs passed 3 and failed 2, both with `Fixture "browser"` / `context` setup timeouts of 60 s in the pool (no
  game assertion ran). **Smoke is not fully green from this lane: rerun it with the default 2 workers in the TEST phase.**
- Browser probes (one pool context, HIGH, both backends): 2 × 10-level sweeps before and after, final L1/L9 runs, L2/L4/L9
  pacing checks, 2 × 2 × 10 alternating load A/B. Raw data outside git:
  `/private/tmp/claude-501/s/703325048040/scratchpad/shader-warm/runs/`.

## Review round (orchestrator)

P2-1 gate copies now view-owned and disposed (c21bc73c). P2-2 first-appearing cars compile in one slice (a6de8376,
frames above). P3: capture compile shares `intoCaptureTarget`; the lab-window clone change was reverted (35fbfb26). L4
restore 190 → ~400 ms accepted by the orchestrator. After this round: tsc clean, eslint 0 on changed files, focused
Vitest 56/56, architecture 108/109 with one 90 s timeout (tool-private-casts, a fixture scanner), which passes alone with a longer timeout (3/3). Smoke not rerun here (orchestrator's TEST gate).

## For the TEST phase (from `npm run test:changed -- --plan`)

- Vitest deferred: the architecture project (109/109 on the runner before the capture-seam commit; rerun), plus the
  name-matched level tests (l1-lab-exit, missions, player, world-systems, infected-ai, save-progression, nightly
  mission-interactions / campaign / invariants). None touch the sim.
- Full suite needed: yes per the plan (`levelViewConfig.ts` is imported by 90 tests); expect no change.
- Fingerprint levels: the plan lists L1–L10 because `src/presentation/levelViewConfig.ts` is reached by the fingerprint
  tool. The only change there is `warmCorpsePages` (a render-only crowd flag read by `CrowdBatches`). Expect all
  fingerprints identical; no sim file changed.
- Acceptance: none expected to change.
- Smoke: the new `@smoke` spec adds ~10 s.

## Browser QA needed

- L2 HIGH, zoom 1 and 1.5, WebGPU and WebGL: the fire engine arrives at the rescue (story spawn): it must appear normally
  (it is now compiled hidden first; measured: drawn within 3 s of the spawn, in practice a few frames).
- L4 HIGH: restore `line-break` and watch the parked convoy cars after the card: no missing car for more than a moment.
- L9 HIGH: the APC arrival (tick ~3900 on the bot route) and its LOD changes: no missing APC.
- L7 HIGH: restore `rocket` with passengers on the coach: passengers appear seated.
- L6 HIGH: walk to the service gate and away (LOD swaps): gate leaves look unchanged (shared frozen copies, see-through off).
- L1 HIGH: depot pickup (parcel in hands looks unchanged); the lab accident window flicker/fire/blown states on the
  clinic annex.
- L10 HIGH: assault rifle with torch in hand: housing colour unchanged; the hunting rifle on the farm looks unchanged.
