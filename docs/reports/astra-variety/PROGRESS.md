# Resident artwork and crowd variety

Based on lane/fal-integration at 6646e360. All work is render-only. No fal requests. Earlier sheets are archived under `/Users/wesner/Workspace/minorincident-evidence/astra-variety/`. The current two comparisons are linked below.

## INFECTED LOOK DONE

All 31 NPC skins with an infected bake now have a turned row in each of the three LOD maps at both tiers. The scan landmarks drive the eyes, brow, open jaw, teeth and sick skin. Cloth tears and stains use rest coordinates to cross UV seams. The original upper-body slouch hid the jaw under the cap, so the idle and pursuit clips now lift the head. I narrowed the skin mask after checking the flat cap.

The existing infected and living geometry bakes share UVs. Both materials select the turned row without the pallor overlay. Frozen bodies retain the row and lose eye emission. Calm and frightened expressions share the upper row. This halves vertical resolution per state. Individual teeth are less distinct at the farther camera. The two rows keep every tier map at its original dimensions and use alpha for iris emission. All 186 changed files matched the integration dimensions, with no change to the set of paths or GPU allocations. The tier check passed for 255 source maps.

Run `tools/assets/resident_panels.py` from the repository root with the 3dpipeline Python and the permanent matched meshes available. The full WebPs are the input. Check siblings with `tools/assets/albedo-low.py --check`.

Scene Lab rendered 124 game-camera comparisons with no browser errors. Each cell has the living figure on the left and the same model infected on the right. Columns show HIGH 1, HIGH 1.5, LOW 1 and LOW 1.5. Scene Lab multiplies camera distance by zoom.

Brother, adults, elderly and kid (`turned-1.jpg`) · Civilian outfits (`turned-2.jpg`) · Women, Dale, clerk and firefighter (`turned-3.jpg`) · Pilot, lab staff and Marcus (`turned-4.jpg`) · Mia, neighbours, guard and paramedic (`turned-5.jpg`) · Police, Rosa, Sam and shelter (`turned-6.jpg`) · Seated survivor model (`turned-7.jpg`)

## VARIETY DONE

The entity ID selects skin or pallor, hair and trim in the existing instance tint. The same code goes to the living batch, infected batch and frozen bodies. Region masks come from rest positions and colour in the tier generator. The mask shares alpha with eye emission. Fire helmets keep 23 or use stencils for 17 and 41. Freckles and digits lose definition in the smaller views. The 48 living tier maps for the eight fixed story identities all had neutral masks.

Six instances per row, HIGH and LOW at game camera 1 and 1.5. I used the native sprinter because outbreak dressing assigned residents to the runner fixture. I checked the six sprinter model IDs in Scene Lab.

Firefighters (`variety-firefighter-alive.jpg`) · Civilians (`variety-civilian-man-a.jpg`) · Infected sprinters (`variety-sprinter.jpg`) · Police (`variety-police-officer.jpg`)

- 31 resident and 31 native infected human skins. The 372 changed tier files retain the integration dimensions and texture paths. The sibling check passed for all 255 source maps. No extra textures or streams. This checks allocation sizes against the integration base, without a new per-level memory profile.
- WebGL2 and WebGPU crowd limits passed. Both peaked at 12 crowd attributes and 10 varyings. WebGPU peaked at 5 crowd buffers. All 16 Scene Lab shots logged zero additional draw builds over three frames after readiness and no browser errors.
- Typecheck, changed TypeScript lint and 168 tests across 16 files including architecture passed.
- Strict full-state comparison against a fresh run of 6646e360 passed all 60 cases. The committed fixture matches all 60 core hashes but differs in 38 full-state cases on the integration base as well. Left that fixture untouched. Run parity includes existing tick-budget outcomes.

## QA7 follow-up on 00a5796e

I reproduced the scrambled figures in the supplied mixed WebGPU scenes. A trace at draw submission showed Mia requesting her own LOD0 map while both the sampled node and GPU binding held the pilot map. Woman-a similarly received man-b. The same assets looked correct in WebGL2.

Three r186 resets the texture node update mode during setup when explicit UVs need no texture matrix or flip. The shared graph could therefore retain a different batch's atlas. I moved selection to the per-object before phase for the atlas and pose, including fitted infected surfaces. The regression check now dispatches via NodeFrame on alternating live and frozen meshes. I removed the temporary trace after verifying the corrected bindings.

I ran all 14 QA7 specifications at HIGH and LOW on WebGPU. The infected bodies retain the living meshes and use the painted row and infected clips from 1cf5bf0f. I reduced the upward idle glance after seeing the side view and reran the civilian, elderly, role and special infected scenes. The elderly mesh has its own cap even in the fixture without an accessory. The infected flamingo now has a dark eye ring, an emissive iris and torn wing markings. Its distant silhouette remains angular on LOW.

- Turned residents and special infected (`qa7-infected.jpg`)
- Mixed civilian and responder batches (`qa7-living.jpg`)
- Healthy and infected animals (`qa7-zoo.jpg`)
- Seated passengers (`qa7-passengers.jpg`) from the actual VehicleOccupant loader in an isolated WebGPU scene. All 13 seats per tier sampled their own map and the living UV row. The two rows include the aftermath cast, paramedic, Mrs Alvarez and pilot. LOW uses the original LOD2 budget and loses face detail this close. This checks seated bodies outside the vehicle shell, without playing the L9 mission.

No new geometry, texture slots, vertex streams or fal requests. The six flamingo maps have the same tier dimensions. All 255 source maps passed the tier check. The WebGL2 and WebGPU crowd gates passed with at most 12 attributes, 10 varyings and 5 WebGPU buffers. Typecheck and 59 render tests passed. ESLint reported no errors and five existing long-function warnings in the contract tests.

All 109 architecture tests passed in four single-worker fork runs after the threaded worker exited unexpectedly. The strict comparison to the integration run at 6646e360 matched 60/60 cases, including existing tick-budget outcomes. Raw captures removed.

## Variety review

The review sheets are archived under `astra-variety/review/turning.jpg` and `astra-variety/review/passengers.jpg`.

The infection sequence uses the Scene Lab infect action for two civilians and a paramedic. Frame 100 catches their collapse at 48%, 59% and 63% infection. At frame 150 the woman and paramedic start rising. The vein value drains colour from exposed skin and the existing dirt signal darkens the outfit. The turned row keeps its own paint. After the first capture showed grey hair during the rise, I excluded hair and trim labels from the skin estimate and repeated the sequence.

The passenger sheet uses the seated VehicleOccupant loader in isolation. HIGH is above LOW. Each tier repeats a paramedic, firefighter, civilian and lab guard three times. Body meshes carry their actor’s portrait code, read by an object uniform on the shared material. On-foot escort clones get the same code. LOW passenger faces and helmet digits remain softer at LOD2.

Separate appearance hashes select tone, hair, badge and freckles. The five additional scripted roles retain their original colours. I checked the alpha labels across 378 files, including all 13 fixed identities and the four generic responder roles. The generator uses nearest-neighbour label reduction. The material reads the base texel centre through the shared crowd sampler while RGB retains filtering. Only the firefighter helmet trait enables the patch and thread colours.

I ran all 14 QA7 scenes on WebGPU at both tiers. The 28 captures showed no scrambled atlases or white veils. The four comparison sheets are in the archive’s `review/` folder. Raw captures were deleted.

### Downloads and load time

WebP quality 85, method 6, with lossless alpha. Source RGB and map dimensions are unchanged. Among the 189 changed maps per tier, MID went from 9,607,328 to 9,650,488 bytes (+0.45%) and LOW from 3,343,220 to 3,434,658 (+2.74%). The MID paramedic LOD0 is 169,664 bytes. The two changed sets together grew 1.04%.

Each row compares 6646e360 with the review revision on local Vite servers, headless WebGPU at 1600 × 900. I timed the level click to the loading card closing, once per tier and revision with fresh browser contexts. Odd levels loaded the base first and even levels loaded the candidate first. Every HIGH pair favoured the second launch. The reversed HIGH run below checks this order effect. These end-to-end times include browser and game initialization and are sensitive to shared caches.

The map counts cover the union of tier URLs observed by readiness in the first two runs for each level and tier. Some requests finish after the card closes. I used the same URL set on both revisions for the byte comparison and isolated timing. Fetch and decode is the median of six local, cache-disabled batches per revision, alternating which revision went first. This includes WebP decoding to ImageBitmap and excludes GPU upload.

#### HIGH

| Level | Menu to ready, ms (Δ) | Maps | Δ kB | Fetch and decode, ms (Δ) |
|---|---:|---:|---:|---:|
| L1 | 5916 → 2216 (-3700) | 7 | +31.1 | 11 → 11 (+0) |
| L2 | 3256 → 6655 (+3399) | 9 | +43.4 | 12.5 → 13 (+0.5) |
| L3 | 6149 → 3241 (-2908) | 9 | +10.4 | 6 → 6 (+0) |
| L4 | 3249 → 6631 (+3382) | 15 | +46.3 | 15 → 16 (+1) |
| L5 | 5346 → 2315 (-3031) | 4 | +6.0 | 5 → 5 (+0) |
| L6 | 2281 → 4080 (+1799) | 21 | +35.8 | 18 → 19 (+1) |
| L7 | 4632 → 3449 (-1183) | 31 | +87.3 | 23.5 → 24.5 (+1) |
| L8 | 3499 → 6432 (+2933) | 19 | +56.6 | 15 → 16 (+1) |
| L9 | 7532 → 3327 (-4205) | 12 | -11.0 | 7 → 7 (+0) |
| L10 | 4827 → 7128 (+2301) | 74 | -21.9 | 27.5 → 27.5 (+0) |

#### LOW

| Level | Menu to ready, ms (Δ) | Maps | Δ kB | Fetch and decode, ms (Δ) |
|---|---:|---:|---:|---:|
| L1 | 1986 → 1883 (-103) | 7 | +12.0 | 4.5 → 4.5 (+0) |
| L2 | 2666 → 2683 (+17) | 10 | +6.4 | 5 → 5 (+0) |
| L3 | 3015 → 2962 (-53) | 12 | +3.0 | 4 → 4 (+0) |
| L4 | 2950 → 3133 (+183) | 16 | +6.9 | 7 → 7 (+0) |
| L5 | 2193 → 2166 (-27) | 4 | +2.2 | 2 → 2 (+0) |
| L6 | 1864 → 1875 (+11) | 12 | +1.0 | 6 → 6 (+0) |
| L7 | 2915 → 2965 (+50) | 30 | +36.2 | 12.5 → 12 (-0.5) |
| L8 | 2999 → 3016 (+17) | 23 | +23.6 | 8 → 8 (+0) |
| L9 | 3133 → 3133 (+0) | 12 | -2.2 | 3 → 3 (+0) |
| L10 | 4801 → 5116 (+315) | 74 | +29.4 | 20 → 20 (+0) |

#### Repeat HIGH with reversed order

| Level | Menu to ready, ms (Δ) |
|---|---:|
| L1 | 1849 → 1884 (+35) |
| L2 | 2988 → 3034 (+46) |
| L3 | 2949 → 2932 (-17) |
| L4 | 3115 → 3079 (-36) |
| L5 | 2233 → 2217 (-16) |
| L6 | 2082 → 2131 (+49) |
| L7 | 3249 → 3249 (+0) |
| L8 | 3134 → 3148 (+14) |
| L9 | 3327 → 3347 (+20) |
| L10 | 4798 → 4800 (+2) |

The repeat HIGH pairs ranged from −36 to +49 ms. LOW ranged from −103 to +315 ms. Isolated median map times changed by at most 1 ms. The full-load samples are too few to establish a performance trend. Raw timings and URL sets are in the evidence archive under `review/`.

## VARIETY REVIEW DONE

Typecheck passed. ESLint reported zero errors and five existing long-function warnings in render-contracts. All 169 tests across 16 render and architecture files passed with one worker. WebGL2 and WebGPU crowd limits passed with 12 attributes, 11 varyings and at most five WebGPU crowd buffers. All 255 source maps passed tier validation. Strict full-state simulation fingerprints matched the integration run at 6646e360 in 60/60 cases, including existing tick-budget outcomes. The checked-in simulation fixture remains untouched.

## QA8 crowd colours

[L7 evacuation compared with PROD](evac.jpg) · [L4 plaza](plaza.jpg)

The fitted material used only the portrait component of the instance tint. The crowd probe also relied on vertex tags that the fitted atlases lack. The asset tool now marks hair, tops, trousers and sewn-in caps on 14 civilian and shelter outfits. Light knit and fleece use a separate shading reference. The material uses the existing shirt tint, trouser and hair choices and accessory palette, including on seated copies and the turned panel. The probe reads the outfit trait. No extra texture, vertex stream or simulation change. All 13 scripted identities retain their neutral colour masks. Responders retain their uniforms.

- WebGPU, seed 1, same follow camera and player placement on local PROD sources (f4b80ff3) and this branch. At HIGH and LOW, zoom 1 and 1.5, all 24 evacuee IDs matched PROD for shirt, hair and trousers. I counted 24 distinct combinations, 14 shirt colours, seven hair colours and eight trouser colours. The rows now mix purple, blue, red, green and cream tops, with individually coloured caps. The sheet crops the HUD edges.
- HIGH checks at the zoo gate, plaza and café. The 12 zoo survivors have eight shirt colours, with the keeper retaining the assigned green. At zoom 1.5 the plaza probe reported eight shirt colours across 14 civilian figures and the café probe reported eight across nine. The plaza image is a zoom 1 crop from the turn checkpoint after 420 steps, clear of the coach.
- Bite pallor starts with the first infection frame and progresses through stagger until the vein ramp takes over. The standing subjects at frame 12 already lose warmth while their simulated veins are zero. The bite comparison and extra crowd shots are in `/Users/wesner/Workspace/minorincident-evidence/astra-variety/qa8/`.
- Rebuilt 84 maps at the existing dimensions and WebP quality. Decoded RGB differed from the previous encode by an average of 2.32 per channel on a 255 scale. Against 6646e360 the 189 changed maps per tier grew from 9,607,328 to 9,724,414 bytes on MID and 3,343,220 to 3,461,456 on LOW (+1.82% combined). Across all 255 maps per tier the combined increase is 1.45%.

Typecheck and 171 render and architecture tests passed. ESLint reported no errors and five existing function-length warnings in render-contracts. WebGL2 and WebGPU crowd gates passed with at most 12 attributes, 11 varyings and five WebGPU crowd buffers. Strict full-state fingerprints matched the direct 6646e360 run in 60/60 cases, including its existing tick-budget outcomes.

CROWD COLOURS DONE
