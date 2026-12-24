# Render guidelines: visual work (scenery, figures, animation, FX, cameras, HUD)

For agents who change how the game looks. Every rule points at code on `main`. If a rule and the code
disagree, the code and the architecture guards win: report the gap and do not work around it.
Read first: `src/levels/README.md` ("Shared behavior and level data"), `specs/02-technical-architecture.md`
§4–7b, `docs/process/level-package-design.md` §2.4, `src/content/districts/README.md`, `tools/assets/README.md`,
`docs/qa/test-strategy.md`, and the last ~60 lines of `docs/process/lessons-learned.md`.

## 0. Rules you cannot break

1. **Render never changes the game.** The sim never reads render state (`specs/02` §4). Visual code may not
   change sim state, RNG draws, input commands, spawn/route/collider data or what the player can click or
   steer. "It only looks different" must be true for the fingerprints (`npm run sim:fingerprint`).
2. **Shared code never names a level, a district or a mission.** No `'L1'`, `scenario === …`, district ids, story
   beats, or world coordinates of one place in `src/render`, `src/ui`, `src/presentation`, `src/data`. Lint rules
   `level/*` and `no-restricted-syntax` (`eslint.config.js` ~584–615) enforce the obvious forms; the
   intent covers all forms (lessons 12-04..12-07: re-spelling a level branch so a guard stops seeing it is a MAJOR).
3. **One system per job.** Improve the existing system for every level, or add plain data it consumes.
   Never build a second material, crowd, figure, lighting, HUD or asset path next to the old one.
4. **No global "new look" switch.** A boolean like `look.someStyle` that branches dozens of shared files is a
   behaviour flag (README rule 1). New looks replace old ones (§3.5), or differ only through data.
5. **Generated outputs are never hand-edited** (layouts, bakes, packed GLBs). Change the generator and rebuild
   (`npm run layouts:check`, `npm run assets:validate`).
6. **Figures (people, infected, animals) go through the asset pipeline.** They may be modelled with TRELLIS.2 or with
   headless Blender scripts (PO 2026-12-12: "no constraints on technologies; also blender is allowed" for the art
   pass), but every figure is an `assets/<id>/` entry in `src/assets/manifest.json`, packed and checked by
   `npm run assets:validate` (triangle/texture budgets per LOD), and reaches the game through the crowd bake /
   `crowdModels.ts` / `CharacterView.ts`. No direct `fetch` of private GLBs and no second figure loader.

## 1. Module map: where each kind of visual code goes

| Kind of work | Goes in | Extension point to use (on main) |
| --- | --- | --- |
| Shared render systems (materials, instancing, crowd, characters, lighting, post, VFX, camera rig) | `src/render/**` (by concern: `characters/`, `crowd/`, `npc/`, `district/`, `vfx/`, `lighting/`, `vehicles/`, `assets/`, `game/`) | Edit the owning system. No level identity, no new parallel folder per art pass |
| One level's set pieces, story staging, camera behaviour, level HUD widget | `src/levels/LN/views/` | `LevelView` / `LevelViews` in `src/render/levelView.ts`, registered in `src/levels/LN/views/index.ts` → `src/levels/views.ts` |
| One level's static view switches and numbers | `src/levels/LN/presentation.ts` (`config`) | `LevelViewConfig` groups in `src/presentation/levelViewConfig.ts` (crowd, district, lighting, camera, hud, actor, effects…); neutral defaults in `defaultViewConfig` |
| Level questions shared views ask while running (indoor grade, occlusion exceptions, HUD panels, vehicle readouts) | `src/levels/LN/presentation.ts` | `LevelPresentation` groups in `src/presentation/levelPresentation.ts` (`camera`, `lighting`, `story`, `hud`, `vehicle`, `actor`…). Each group member is a method; a one-level method must be declared in `src/render/levelViewSeams.ts` with owner and reason |
| Render-only dressing for a district a level owns (decals, aprons, accents, baked-layout fixes) | `src/levels/LN/views/art.ts` etc. | `DistrictArt` registry `src/render/districtArt.ts` (`registerDistrictArt`, hooks `bakedLayout`, `build`, `keep`/`artParts`); example `src/levels/L1/views/art.ts` |
| Static world geometry, placements, surfaces, anchors | `layouts/<district>/layout.py` → committed layout JSON | `tools/blender/sslib/layout.py`, `npm run layouts:build -- <ID>` (`src/content/districts/README.md`). Gameplay positions in `src/content/districts/<id>.ts`. Never edit the JSON |
| Props, buildings, vehicles (models + LODs) | `assets/<id>/build.py` + `src/assets/manifest.json` entry | `npm run assets:build -- <id>`, `assets:pack`, `assets:validate`; loaded through the asset registry and `src/render/EntityAssets.ts` / `src/render/assets/DistrictAssets.ts`; repeated props through `src/render/InstancedGroup.ts` |
| Figures (people, infected, animals) | TRELLIS.2 or headless Blender → `assets/<id>/` + manifest (`category`, `crowdSkin`, `textureMode`) | Crowd bake `npm run assets:bake-civilians` (`tools/assets/bake-civilians.ts` → `src/assets/civilianBakes.json`); crowd selection `src/render/crowdModels.ts`; batches `src/render/crowd/CrowdBatches.ts`; heroes `src/render/characters/CharacterView.ts` |
| How a crowd figure falls, lies, rises, crawls or stands (pose passes over its clip rows) | `src/render/characters/fitFigure.ts` | The only place where passes and their order are written; game, bake worker, build and figure workbench all call it. Nothing to regenerate or commit: `npm run build` fits every figure (`tools/build/fitted-figures.ts`, cached by content), the dev server fits in the bake worker |
| How far the arms of a standing or walking crowd figure hang | `src/render/characters/motion/hangingArms.ts` | Last pass on the rows; measures the clothes by itself. Figures that keep raised claws set `wideArms` in `figureTraits.ts` |
| Figure variants (outfits, colours, hats, accessories) | data | `src/data/crowdAppearance.ts`, `src/data/dogAppearance.ts`, `src/data/alphaLooks.ts`, `src/render/characters/CrowdAppearance.ts`, `CrowdAccessories.ts`; per-level cast via `LevelViewConfig.crowd.castLooks` |
| Animations (clips) | clip library data | `src/render/characters/library.json` / `library.skin.json`, `clips.ts`, `KeyframeAnimator.ts`, `NpcAnimator.ts`, `QuadrupedAnimator.ts`, `InfectedMoves.ts`, `AnimalMoves.ts`; authoring tools `tools/motionlab`, `tools/playeranim`. New motion = new/changed clip rows or a new layer inside the owning animator, never a parallel animator |
| Ground contact, feet, paws | existing solvers | `src/render/characters/GroundContacts.ts`, `CourierGroundContacts.ts`, `PawContacts.ts`, `footSoles.ts`, `LimbIK.ts`; height from `src/render/GroundField.ts` / district `groundHeight` |
| Palette, materials, surfaces | `src/data/palette.ts`, `src/assets/palette.json` | `src/render/Materials.ts`, `PaletteMaterial.ts`, `SurfaceDetail.ts`, `MeshGridMaterial.ts`, `src/render/Grass.ts`, `Foliage.ts` |
| Lighting, sky, grade, time of day, weather | data | presets in `src/data/timeOfDay.ts` (per preset `look` patch over `src/data/worldLook.ts`, `lookPatch.ts`), weather `src/data/weather.ts`, lights `src/data/lights.ts`, `placedLights.ts`, `lightAnchors.json`; consumed by `src/render/Lighting.ts`, `LightField.ts`, `PostFx.ts`, `src/render/lighting/*`. A level picks a preset via `src/content/compositions.ts` (`timeOfDay`) or `LevelViewConfig.lighting` |
| VFX (blasts, gore, ballistics, telegraphs, trails) | `src/render/vfx/**` | `Vfx.ts` + `effects/*`, pooled via `FxPool.ts` / `GibPool.ts`; blast presets `src/data/explosions.ts` (sim part `ExplosionDef`, view part `BlastFxPreset`, `specs/02` §7b) |
| Signs and facade lettering | data | `src/data/facadeSigns.ts` → `src/render/district/DistrictSigns.ts` |
| Camera framing and viewpoints | shared rig `src/render/View.ts`, framing data `src/data/cameraFraming.ts` | per-level behaviour through `LevelView.camera(frame)` / `rideFocus`, story shots via `LevelPresentation.camera`, photo spots `presentation.reviewSpots` (declared seam) |
| HUD and menus | `src/ui/**` (`Hud.ts`, `ui/hud/*`, `MissionUI.ts`, CSS in `ui.css`/`mission.css`) | `HudViewConfig` + `HudPresentation`; read `src/ui/README.md`. Minimap exists in `Hud.ts` (do not add a second one). Keys go through `src/input` bindings (`src/data/bindings.ts`), never a raw `window` keydown listener |
| Blender/asset scripts and build tools | `tools/blender`, `tools/assets`, `tools/layouts` | extend these. No new top-level tool tree per art pass |
| Evidence (captures, contact sheets, notes) | `docs/reports/<lane>/` | only JSON/README + at most one small sheet per fix in git (PO 11-05). Never under `tests/` or `src/` |

Naming: name a module after what it does game-wide (`CrowdAccessories`, `GroundContacts`), never after the district or
level it was first tried in. Level-owned files may use their level's place names; shared files may not.

## 2. Dependency rules

- `src/sim`, `src/physics`, `src/core`, `src/levels/**` (except `views/`) never import `render`, `ui`, `three/webgpu`,
  `three/tsl`, DOM globals or level views (`eslint.config.js` 548–582; `tests/shared/architecture/packages-and-cycles.test.ts`).
- `src/data` never imports sim and holds no level logic (eslint 728–736; "data to sim" edge in packages-and-cycles).
- Render reads sim snapshots and `GameEvents` only. It never writes `world.*`, never calls system commands, never
  draws from game `Rng` streams. Render randomness uses its own seeded `Rng(seed, 'label')`.
- Do not feed render state back into input or the sim through side channels (`camera.userData.*`, DOM classes,
  globals). Anything that changes what a click/steer resolves to is gameplay and needs a sim-side design + fingerprints.
- A level contributes visuals only through: its `views/` (LevelView), its `presentation.ts` (config + presentation
  methods), `DistrictArt`, content data and assets. Shared code calls those through `src/render/levelView.ts`,
  `levelViewSeams.ts`, `districtArt.ts` — it never imports `src/levels/**`. Only `src/game/Game.ts` imports
  `src/levels/views.ts`.
- One-level members (a presentation method, a `LevelViewHost` command, a `LevelView` slot, a one-level
  `LevelViewConfig` boolean) must be declared in `src/render/levelViewSeams.ts` (owner + one-line reason).
  `tests/shared/architecture/view-seams.test.ts` fails otherwise. Top-level `LevelPresentation` members must be
  group interfaces of methods; plain-data fields there break `presentationContractMethods()`
  (`tests/helpers/architecture/viewArchitectureSupport.ts`).
- A level never names its own id (`world.scenario === 'L9'` inside L9 fails `level-no-self-id.test.ts`); use the
  level's own accessors (`lNOf(world.systems.missions)`).
- View code reads view traits from data, not catalogue ids: `catalogIds/no-id-branch`, `no-id-match` (eslint 737–743);
  traits live in `src/assets/viewTraits.ts`, `InfectedDef.view`, `VehicleDef.view`, `ActionDef.view`.
- No import cycles between packages; `src` never imports `tests`.

## 3. Coding rules

### 3.1 Size and shape
- Files ≤ 1000 lines (`max-lines` error + `sourceSize/no-growth`), functions ≤ 100 lines (error in `src`).
  Aim far lower: a 600-line animator that gains 150 lines of special cases needs a split by concern.
- One concept per file; a file named after a place that holds unrelated meshes, motions and materials is a smell.
- No `if (lookFlag)` branches spread across shared systems. One code path, data differences only.

### 3.2 Constants and numbers
- Name every measured number: `const curbLipM = 0.1`, `const annexStepX = …` is still wrong in shared code — a
  world coordinate of one place belongs in the level's content data or `DistrictArt`, not in a contact solver.
- Units in names (`M`, `S`, `Deg`, `Px`), metres, Y up, +X forward (`specs/02` §3).
- Palette colours via tokens (`src/data/palette.ts`, `paletteTokens`), not hex literals in render code.

### 3.3 Reuse before build
Before writing a module, search for the system that already does it (table in §1, and `specs/08-bruno-reuse-map.md`).
Typical traps: a second GLB loader for figures (use the asset registry / civilian bake), a second rig class, a
second minimap, a lighting preset in TypeScript instead of `timeOfDay.ts`, canvas-painted signs instead of
`facadeSigns`, a second contact-shadow or ground-height sampler.

### 3.4 Determinism and tiers
- LOW and HIGH differ only in rendering, never in sim or gameplay (PO 11-30). Gate tier detail on `quality`, not on level.
- Render-side randomness: seeded `Rng` with a stable label; never `Math.random` in anything a capture compares.

### 3.5 Replacing a system (the only allowed way to change a look)
1. Change the existing system (or add the new one) so every level uses it.
2. Migrate every caller in the same lane.
3. Delete the old path, its assets and its tests in the same lane. No feature flag, URL parameter or menu entry
   keeps both alive. If the PO wants an A/B, use the QA env build (`BRANCH=qa`), not a code switch.
4. Cross-cutting render changes need an all-level A/B before merge (lessons 10-22).

### 3.6 Performance budgets
- Per-asset budgets live in the manifest (`budget.triangles/materials/fileKB/drawCalls`) and are checked by
  `npm run assets:validate`: LOD1 ≤ 15.5 % / LOD2 ≤ 4.5 % of LOD0 triangles, LOD1 bytes ≤ 25 %, hero ≤ 1.5 MB,
  side ≤ 300 KB; authored caps 12,000/4,000 (buildings), 6,000/2,000 (vehicles); retained exceptions in
  `tools/assets/art-register-lod-budgets.md` (crowd infected ≈ 6,000 / 5,000 for LOD1/LOD2).
- LOD switching only through `src/render/lodPolicy.ts` (`lodPolicy`, `lowLodPolicy`, `crowdLodPixels`).
- Repeated objects: `InstancedGroup` / crowd batches (≈ 1 draw per archetype material, `specs/02` §6). Static
  merges via `src/render/assets/staticBatch.ts`. Never one mesh per instance.
- **WebGPU portable limit: 8 vertex buffers per draw.** Windows already use all eight (`InstancedGroup.ts:60`);
  crowd layouts are pinned in `tests/shared/render-contracts.test.ts` and `tests/e2e/crowd-gpu-limits.spec.ts`.
  Adding an attribute to a crowd/instanced material means packing it into an existing buffer.
- Crowd material variants are capped (`src/render/crowd/materialVariantBudget.ts`).
- Textures: power-of-two, KTX2/Basis through the pipeline; no large PNGs loaded ad hoc from `public/`.
- Every shader variant you add must be warmed (`SceneWarmup`, `LevelView.prewarm/warm`) or the first frame hitches.
- Building shader graphs is main-thread load time. Store a value that both sides of a `select` read (`.toVar()` inside an `Fn`),
  or it is written out in each. Put `If` blocks side by side instead of nesting them: each level doubles the setup work. Values
  that only differ per figure (`edgeLight`, `outline`, an atlas) are read per draw, never part of a graph key.
- Perf is measured only in orchestrator quiet windows (`npm run test:perf`), never inside a lane.

## 4. Tests for visual code

Rule (`docs/qa/test-strategy.md`): only engine logic or code used in more than one place gets a test.
- Shared render contracts (buffer layouts, LOD selection, pick bounds, ground contact math, pool reuse,
  "render leaves sim matrices identical") → `tests/shared/*.test.ts` (example `render-contracts.test.ts`).
- Asset contracts → `assets:validate`, `tests/shared/asset-contract.test.ts`, nightly content invariants.
- One level's look, one scene, one asset, one tuning value: **no unit test**. Use a Scene Lab spec
  (`specs/scenes`, `tests/scenes/catalog`, `npm run scene:catalog`) and the PO checklist (`docs/qa/po-checklist.md`).
- Not allowed: pixel/vertex-count goldens, numbers pinned without an engine reason, flower/sign placement trivia,
  lane receipts. Name tests after behaviour; one behaviour per case; keep `npm test` < 4 min.
- Visual evidence = captures the lane looked at, on HIGH and LOW, zoom 1 and 0.5 (close 1.5 for figures),
  WebGL2 and WebGPU (lessons 10-13). Coding lanes do not start browsers; list the needed checks under
  "Browser QA needed" in the lane README (PO 11-08).

## 5. Pre-merge checklist

```sh
npm run typecheck                                   # both tsconfigs (app + sim)
npx eslint --max-warnings 0 $(git diff --name-only main...HEAD -- src tests tools | grep -E '\.(ts|mjs|js)$')
node --import tsx tools/qa/lint-ratchet.ts          # no new ratcheted warnings
npx vitest run --project architecture --project architecture-fixtures --isolate --maxWorkers=1 --configLoader runner
                                                    # heavy (TS program): on a runner via tools/remote/run.sh
                                                    # --env NODE_OPTIONS=--max-old-space-size=4096
npm run test:changed                                # focused tests for what you touched
npm run layouts:check && npm run assets:validate    # when layouts or assets changed
npm run sim:fingerprint                             # any change near input, picking, contacts or presentation hooks: must be identical
```
Then in the README: what changed for every level, what was deleted (old path), "Browser QA needed" list.

Review questions a reviewer will ask:
- Does any shared file name a level, district, place or story beat, or hold one place's coordinates?
- Is there now a second way to do something the game already does? Was the old path deleted?
- Does a global flag/URL parameter/menu entry select between two looks?
- Did anything outside `src/render`/`src/ui`/assets change (input, sim, data rules)? Are fingerprints identical?
- Are new assets in the manifest with budgets, validated, LODs present, figures from the figure pipeline?
- Are new tests contracts of shared code, not snapshots of one level's art?
