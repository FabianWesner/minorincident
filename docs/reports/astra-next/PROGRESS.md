# Astra next

Based on local main e95f7809c. The previous branch already shipped the articulated long-john, lagoon effects, scenery and civilian motion.

## 1. Cargo bike

[Four sides and L1 parked and mounted pairs](dispatch.jpg). Paired teal canvas panniers clear the pedal sweep. Orange straps, brass clasps, rear reflectors and the backed medical emblem carry the design around the bike. HIGH WebGL2 and LOW WebGPU, zoom 1 and 1.5. The pedal bike has no corgi trailer. Both IDs resolve to the same packed GLBs. No new texture, draw, rider, collision or rig changes. Packed triangles are 12,960 / 4,396 / 1,756 against 30,000 / 6,000 / 2,000. The three courier-bike tier validations and all four bicycle-rider-contract checks pass.

## 2. Shallow water

[L8 lagoon frame strip](lagoon.jpg) from the paused game, moving the courier in 10.2 cm increments every two ticks. HIGH shows the waterline and splashes. LOW uses rings only. This isolates the effects from locomotion. Retained the existing water audio hook, animated surface and pools. Four tests pass including the 40-actor stress case. Actors 1 and 257 could lose step progress when the first track dried. The lookup now checks the full occupied chain before reusing a slot. The three-second drying mask follows sub-cell motion and has a smaller radius at the same texture cost. Wetness is still spatial and can affect a dry figure standing very close.

## 3. Remaining scenery

Reviewed the [district sheet](../astra-motion/districts.jpg) and merged sources. The shortened acacia sprays, tunnel trim and lighting, treatment mats with separate folding cots, crop cards, coach roof, ribbed tent, cellar shutter and roadworks were already present. The picnic plank variation still resolved to woodWarm on every board. Added contrasting boards and recessed brass fastening detail on the existing material path. [Scene Lab comparison](trestles.jpg).

### GAMEPLAY FOR ORCHESTRATOR

L8 at load still uses the [presentation relocation](../astra-motion/parking.jpg) for sedan 428. Its original solid remains inside the tunnel at (104, 32). The visible car is outside the closed boundary at (120, 43). Moving the actual solid would change the layout and is outside this render pass.

## 4. Civilians

[Walk and run comparison](motion.jpg). Recorded two three-second Scene Lab sequences per version at 30 samples/s on HIGH WebGL2. A pedestrian and survivor share the view at zoom 1 and 1.5. The walk changes to a run command at frame 90 of 180 simulation ticks. The follower has a separate catch-up pace. The difference is subtle at 1.5. Reduced free leg reach and arm swing, compensated ankle pitch and delayed the shoulder twist. The existing distance cadence and plant solver remain in place. These frames do not establish zero sliding on every rig.

A speaker now releases a sideways look by 90 degrees, and rewinding resets the held target. Escorts previously forced fear and hit inputs off. They now gasp during the first 18 ticks of attack recovery and breathe fearfully through cover and recovery. [Existing expression strips](../astra-motion/faces.jpg) show the shared facial states. The new walk capture does not exercise a live escort hit.

## 5. Recorded market and lagoon runs

[Replay pairs and lawn frames](recordings.jpg). The two completed seed 1 recordings on 6cfd8e02 drifted on the new simulation. L2 reached only calm and L8 only sanctuary. Served archived 6cfd8e02 sources and matching assets locally, using the existing replay tool. Both reached progression on the original code. The first L2 pass logged a missing layout resource during archive setup. The repeat with the routes present and the aligned comparison had no browser errors.

L2 reached the doors at tick 4,271. Reviewed the 66–74 s window at 6 fps and compared individual shots. At ticks 4,100–4,250 the nearby firefighters were real crew IDs 19–21. The east glass centre was at x −51.35 while the placed door was at −52.05. Crew 19 and 21 stood at approximately −51.3 and −51.4, intersecting the display. The store moved west 0.7 m but its window dressing did not. Applied the existing market shift to both facades and paving, derived the chains and effects from the same centres and cleared the produce case from the approach. Replayed with only these view changes on the original build. The crew are visible outside, both runs reached progression at 8,550 ticks, and a new test compares both fronts with the actual door placements. No evidence that shoppers were assigned helmets.

L8 reached escape at tick 50,593 and progression at 51,073. Reviewed 26 original-build stills and the 139–153 s lawn window at 5 fps. Tick 8,324 has six nearby runners using civilian looks. The crowd, blood and fading bodies overlap heavily. I could not isolate the reported blocky green corpse pile or confirm that this was the exact screenshot window. Left the roster unchanged.

## Validation

Typecheck, changed-file ESLint, targeted asset validation and 248 tests across 26 files passed, including architecture. The strict simulation comparison matched all 60 cases byte for byte against the previous merged tree's saved run. L3 retry and L8 and L10 complete and retry still hit 14,400 ticks on both tiers, as in the baseline. This verifies unchanged outcomes, including the timeouts.

## Batch 239 A — first-person hands

[L6 shelter, five equipped views](sleeves.jpg). The cropped TRELLIS hand had a solid fist and its own painted wrist. The field uniform shares the courier arm bind and has curled fingers. The eye camera now uses its detailed sleeve geometry on the live skeleton at both tiers, with teal cloth shading and a slightly lower, closer framing to keep the open elbow outside the view. Checked female HIGH WebGL2 and LOW WebGPU. The two extra rifle slots were supplied by the capture harness.

## Batch 239 B — dispersal boss

[QA 047 alongside the scripted actor and native finale](dispersal.jpg). The frame shows a charging dog while the HUD points to a target 34 m away. The assault cohort explicitly spawns dogs. Seed 1 HIGH WebGPU recorded dogs 147–150 and Mega 20 separately. CrowdFigures selected inf.mega-alpha at LOD1 at tick 72481, LOD0 at 72601, 72841 and 72901, still LOD0 at death at 75661. The upright vest and fists are visible. No animal swap reproduced. Kept the shared L9/L10 rendering and added a variant regression test. All 14 actor skin tests pass, including the 1.5× standing-height check.

## Batch 239 A2 — late Alpha arrivals

[Five Alpha looks per backend and quality tier](alphas.jpg). The playtest logged ERR_CONNECTION_REFUSED at tick 349 before the two page errors. The URL was absent so the specific failed requests remain unconfirmed. L7 registered future Alphas with a zero background budget and left first use dependent on network access. Added the regular Alpha family to openingModels. Instrumented L7 startup completed all 15 batches per run (five models × three LODs) on HIGH and LOW WebGL2 and WebGPU with no placeholder errors. Scene Lab shows the resulting looks.

## Batch 239 C — terrace shadows

[Real-time L7 pairs and L10 road checks](terraces.jpg). At x 211 the active fire projected from y 1.2 under a 3.6 m road deck. The shadow map aimed across the deck, stretching texels across both the road and neighbouring tiles. Fire pools now sample terrain at creation, place the source 1.2 m above it and aim down. Directional headlamps keep their aim. The L7 comparison shows ticks 865 and 867 with an active fire in both. Checked the second spill near x 146 and evening route surfaces in L10 at x 1848, 3988 and 4022 on HIGH WebGPU. No UV edits.

## Batch 239 validation

The final sleeve sheet includes both couriers, five slots each on HIGH WebGL2 and LOW WebGPU. The detailed field skin matches the joint order on both tiers (58 female, 55 male). The second capture exposed a low male wrist, corrected by using the same eye-relative shoulder height. Typecheck, changed-file ESLint (five existing function-length warnings), architecture and render tests, and targeted asset validation passed. Strict fingerprints matched all 60 cases byte for byte against the saved main run before the last male framing adjustment. The same tick budgets were reached for L3 retry and L8/L10 complete and retry. No simulation edits.
