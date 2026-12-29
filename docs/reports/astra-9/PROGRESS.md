# Prop review · 17 December

Each sheet pairs production LOD2 previews with a WebGL2 LOW Scene Lab capture at game zoom 1. Large assets fill or exceed the game frame. Close crops retain the same camera zoom.

1. [Distance models](1.jpg) · Restored the fence lattice, masonry, container hardware and corrugation, roof seams, van livery, wash arches, checkpoint markings, farm machinery and zoo fittings. The container uses the courier cut. Replaced the corn cards’ vanishing overhead profile with folded leaves. The first broad leaves read as yellow squares, so the final model uses pointed whorls. Nightly LOD fidelity passed without a baseline change. Raised selected authored tier caps for retained detail, including corn LOD2 from 200 to 800 triangles. The van stays below 6,000 / 2,000. Rebuilt affected static bakes after the game showed stale meshes. Offline baking now leaves canvas and procedural details to the runtime loader.

## 2 · Vehicle wrecks
[LOW and paired LOD2 views](2.jpg). The tracked wreck has a broken gun, exposed hatch and damaged armour. The patrol car loses the bright roof paint and lights. Checked both variants in Scene Lab at LOW zoom 1.

## 3 · Downed helicopter
[LOW and paired LOD2 views](3.jpg). Bake the articulated airframe in a rolled, nose-down landing with collapsed gear, cracked boom and shortened, folded blades. Checked ground contact in the LOW zoom 1 capture.

## 4 · Shelters
[LOW and paired LOD2 views](4.jpg). Skylight bays, trim and transit lettering on the bus stop, staggered cedar roof courses on the zoo shelter. Verified at LOW zoom 1.

The bus stop keeps the original walkable space and seating height. Roof, glazing and slats were recaptured after comparing all 19 shell boxes and support geometry with main.

## 5 · Street furniture, machinery and buildings
[Paired production previews and LOW zoom 1](5.jpg). Restored distinct distance tiers for the roadwork, wheel rack, crowd rail and flower. Barrier and screen now descend through 432 / 312 and 508 / 244 triangles. Kept enamel end caps, sign lettering behind the district atlas, dark timber, blossoms, fuel hoops, valve rim and stairs. Opened the barn roof over exposed rafters. Added rear window trim to the clinic, depot and town hall. The damaged engines retain dark panes and radiator bars, with exposed hardware on the near model.

Packed LOD0 now uses 51,058 triangles on the depot, 54,431 on the fire engine and 5,155 on the extinguisher. Roadwork drops from 11,892 to 4,067 and 3,004. The static bake transfer guard selects the source loader for the depot. The collision catalogue uses the original roadwork GLB from the parent of 50ad13b34, matching the recorded SHA-256. Static and physics table changes are limited to provenance, with all boxes and supports preserved.

## 6 · Cab visibility
[LOW driving comparison at zoom 1](6.jpg). Reproduced the bracket at 960 × 540 and the missing barrel at 390 × 844. Production packing strips the mesh names used by the cab mask. The mask now uses the pivot and elevation joints, leaving the barrel, muzzle and heat glow attached. The first revision left the assembly floating in landscape. The final placement projects the stock end to the windscreen edge and reduces swing in portrait. Checked both sizes at the crossing start. The exterior gun and steering are unchanged.

## Verification
Typecheck, changed-file ESLint, assets:validate (2,461 entries), assets:collision:check and 171 tests passed. These include the architecture guards, render, asset and building collision contracts and all five nightly content invariants. A combined Vitest thread exited, so the passing runs used separate single-worker fork invocations. Collision metadata generation still warns about the police sedan and red jeep axis conventions. The checked-in batch240 simulation fixture lacks LOW rows and differs in 17 HIGH cases.

Fresh strict comparison with 51999c9a2 passed 60/60 cases, including full state. The runner shares each simulation across the HIGH and LOW labels. Tick-budget outcomes also matched. No fixture changes.

[F1](F1.jpg) The breach cast filter made no difference in an A/B test. Removed the legacy eye and night masks on fitted civilian surfaces. Gate mission before, WebGL2 HIGH and LOW, WebGPU LOW and HIGH.

[F4](F4.jpg) Fitted human crowds now receive the same neutral fill and rim as civilians in the practical lighting shader. Driven APC lineup, WebGL2 and WebGPU rows with HIGH then LOW.

[F7](F7.jpg) The hoodie uses the adult fit before its extra hair volume, for an estimated 1.63 m in the same pose (1.794 / 1.1). Before above, after below.

[F5](F5.jpg) L6 freezes civilian LOD0 on HIGH and LOD1 on LOW. The near human corpse range reaches 14 m, with both skaters retaining at least LOD1 even outside that band. Eye-level teen skater before and after.

[F6](F6.jpg) The walking yaw persisted into sitting. Blend to the authored facing before the hips land. Scene Lab bench-sitter, frames 177 and 300, 15 crossing samples before and zero after.

[F2](F2.jpg) Repacked 31 human infected LOD0 bakes with xatlas and 12 px gutters. Reprojected existing paint, so original fine-detail limits remain. One close HIGH atlas can promote to 2048 under a 128 MiB shared-map ceiling. LOW keeps compact maps. L6 and close Scene Lab probes, including a confirmed 2048 request.

[F3](F3.jpg) Recharted 22 paired survivor skins, including their turned bakes, with independent RGB and nearest region sampling. Reduced complexion transfer onto cool cloth and dark facial hair. WebGPU HIGH cast close and back views.

[Arms](Arms.jpg) Actual L6 abandon checkpoint, HIGH above LOW. Fire axe, handgun, shotgun, army MG, assault rifle, hunting rifle. Last two equipped by the capture harness. Sleeves and hand retained. No arm edits.

[F8](F8.jpg) Retouched worker face, skater cap and Alvarez nape. Dogs scale to approximately 0.69–0.75 m including ears. No static animal placeholders found placed in shipped layouts.

[7](7.jpg) LOW and HIGH at zoom 1. Added woven bedding and mats, enamel service returns at both bore ends, louvered counter and fares. Kept treatment decks walkable. Cab support cut at 2.4 m and rear bracing. A/B with the promoted spot disabled identified the dark slab as headlight shadow projection. Paired beams now retain fill and skip bumper-range casters. Cab probes used scripted APC poses.

### Figure and eye-level checks

The F2 sheet shows the five Alpha looks at eye height after the iris pass, followed by the mission lineup. The iris and catchlight use interpolated eye normals. F3 uses differences between filtered coverage and the exact label to soften garment edges without decoding intermediate labels. The 2048 map uses the original paint, so some fine hair, helmet and fabric boundaries remain rough under magnification. This changes neither the source triangle counts nor the underlying rigs.

After a full civilian bake, run `python tools/assets/portrait_atlas.py --shipped` in the asset environment. All 75 recharted LOD0 bakes resolve to the 53 portrait families and their compact siblings. HIGH can promote one close surface within 3 m. The 128 MiB threshold controls promotion of shared figure maps only. It is not a measurement of total GPU memory. The shared texture object releases its previous GPU allocation on a size change.

Validation on the figure and eye-level pass passed typecheck, changed-file ESLint, 57 render and asset tests, 109 architecture tests, asset validation and the fresh 60/60 strict comparison with 51999c9a2. On both revisions L3 and L5 complete, plus L8 and L10 complete and retry, reached the 14,400-tick ceiling. No gameplay changes.

[F9](F9.jpg) LOW zoom 1, WebGL2 Scene Lab, matching placement scales. The rail baseline shows the catalogue crowd fence, while the live zoo had a keeper-rail override. Both use the new enclosure model at 2.4×. The flood tower and pole extend only the shaft between fittings. The sealed wall, motor hangar and crater use metre-sized geometry. The hangar retains the roof cut and centre aisle. The bowl shades over the road surface without cutting terrain. Asset view traits select the variants at load and during LOD streaming. Placement IDs, layouts and colliders stay unchanged. Typecheck, changed-file ESLint, 59 render and asset tests, 109 architecture tests, asset validation and the strict 60/60 comparison with 51999c9a2 passed.
