# Courier, companion and crowd motion

Branch `lane/astra-bike` rebased onto `64fa406e2`. Rendering, asset tooling and water footstep cues only.

## Findings and changes

- L3 transit bench speakers could turn backwards. A repeated mixer sample could leave the last head turn in place and the next draw rotated it again. The seated pose now reconstructs the local orientation from the seat, a small speech nod and a bounded glance. Targets behind the listener fade to neutral.
- The fitted face was raised in the mesh by 0.40–0.55 radians on residents and 0.29 on the couriers. The bind joint alone did not reveal the tilt. The resident atlas, escorts and seated models now account for the fitted angle. The crowd has a single skull pivot. Its authored turn has 40 degrees of travel either side and reserves 30 degrees for conversation. The courier uses its existing distributed look. A guard visible outside the departure bus exposed a second absolute head orientation in the aiming layer.
- Fleeing applied a large sideways look on each step. Removed the repeated shoulder check, opposed torso motion at the head, reduced the arm sweep and shortened leg reach. Reduced walking, fleeing and shamble stride distances and shortened the support phase of running. Existing distance accumulation, rig scaling and stance contacts still drive foot placement.
- [Pedestrian comparison](gait.jpg) and external escort.jpg use three seconds at 30 samples per second on HIGH at follow zoom 1 and 1.5. The escort sequence uses two survivor slots behind the courier, walking then running. The before rows restore the previous motion in the capture harness. The floral dress still hides part of the rear leg.
- Face coordinates come from the surface fit and head inverse bind. Regenerate the landmark table with the resident panel tool's `--bands` option. Near residents use their existing instance tint to carry a blink, glance and mouth shape. The overlay crosses UV islands without displacing atlas samples. Followers and escorts retain the animation at distance. Turned residents get a pulsing snarl and eye glow. Other textured human infected use the lower face window and dark albedo to restrict the snarl to the painted mouth. No added vertex attribute or texture. The close crop of the bearded man shows a readable blink. It did not reproduce a persistent smeared eye.
- Both live courier variants and the corgi load the fitted skins by default. Keep the existing fallback paths for registries without them. The seated courier now samples its albedo. The delivery and campaign variants use the same body. The authored fourth protection tier is a face mask.

## Evidence

Local archive `minorincident-evidence/astra-motion/` beside the repository.

- lady.jpg, man.jpg and dog.jpg cover the game camera at both zooms. The courier rows include turns, locomotion, gear tiers 0–4, carry, hit reactions, melee and ranged actions. The companion rows cover locomotion, following and sitting.
- courier-rig.jpg, courier-male-rig.jpg and corgi-rig.jpg sample the underlying clips separately. These are isolated rig renders. They do not prove contacts with vehicles, props or terrain.
- seated.jpg covers L3, L2 and L6. face.jpg shows calm, running, fleeing, grabbed and infected states at follow zoom 1.5. detail.jpg adds front and side views. The attacker partly obscures the grabbed face.
- metal.jpg, gpulow-sheet.jpg and highlow-sheet.jpg sample HIGH WebGPU, LOW WebGPU and LOW WebGL2 respectively. The L6 first-person crop shows the platform and reticle. It cannot verify the hands.

## Verification

- TypeScript and ESLint on changed files passed. Architecture, actor skins, motion and pose support passed 127 tests with one worker. All 52 tests in the render contract and contact suites also passed. The face band generator reproduced the resident table, then added 31 entries for native infected.
- Strict full fingerprint replay matched the local main replay from 6cfd8e02 in all 60 cases. Some baseline cases end at the tick budget. Equality verifies simulation parity only.
- L7 departure required a wider inspection area to include the first street encounter. seat-departure.jpg shows the bus from the side as followers board. L8 transport and companion fixtures still sent passengers to the cab. The capture harness used the authored rear entry at (−3.35, 0) instead. seat-transport.jpg and seat-companion.jpg show entry and exit. seat-push.jpg covers an APC exterior. seat-qa-handover-depot.jpg shows parcel delivery. seat-qa-l2-truck-drive-full.jpg shows the convoy from above.
- [Expression close-ups](faces.jpg) show the five states after switching the infected pulse to the shared render clock. seat-cast0.jpg through seat-cast3.jpg sample walking and running across 28 upright resident models. seat-cast4.jpg covers the frail chase with native and turned infected. The later check-departure.jpg includes the guard after correcting the absolute gaze.
- seat-L6.jpg and seat-L9.jpg show the actual first-person hands and cab with the inspection camera disabled. The dark upper-right rectangle is the hidden HUD capture area. The isolated L10 fixture discarded the roads even when expanded. For check-qa-courier-m-l10-canister-back.jpg the browser harness used the source layout roads. No fixture or level changes ship.

## Follow-up contact checks

- The corgi's tongue separated from the muzzle at full gallop. Moved its attachment inside the shorter lower lip. The warning glance now releases as the target crosses behind and restores the animation before resampling. Fetch dips the head toward the item. A drop in courage produces a short recoil and tail tuck. The first loaded courage value establishes the baseline.
- companion.jpg compares pickup and contact with an infected at HIGH zoom 1 and 1.5. The pickup event occurs around tick 72. At tick 91 courage falls from 100 to 90. Scene Lab reported zero joint gap over the 426 samples. The companion simulation gives the item to the courier on pickup, so there is no return walk with the item in the dog's mouth.
- The 160-frame walk-to-run trace found no floor contact for Mr Okafor. His donor shoe bounds extended 19 cm below the bind floor and lifted his shoes about 18 cm in play. Dropping the bounds entirely increased sliding on two turned residents. The final correction retains heel and toe roll and clips the box at the fitted rig's floor. okafor.jpg shows the same step before and after. Mr Okafor now has 17 contacts and 0.1 cm maximum slide.
- contacts.csv records before and after for 28 walking and running residents and seven infected chases at HIGH. All 35 registered contact. The largest per-actor 95th percentile was 0.3 cm and the largest single slide was 1.9 cm on the lab guard. No sink was measured. These are Scene Lab heel and toe measurements on flat ground.

## Scale and first-person framing

[Standing lineup](lineup.jpg) measures 85 packed LOD0 bodies from the sole plane to the highest point including hair, integral hats and ears. The orthographic camera and pixels per metre are fixed across rows. The archive has the full resolution lineup and heights.csv. The figures are in bind pose, with the courier fit applied, without external equipment.

- Both courier fits measure 1.454 m. Adult NPCs span 1.382–1.585 m including headwear. Marcus measures 1.523 m and the floral dress civilian 1.480 m. Brother and the civilian child measure 1.220 and 1.255 m. The existing adults already match the player class. The subsequent infected height pass below supersedes the earlier runner and special heights.
- L6 placed the camera at 1.78 m. Set standing eye height to the fitted eye socket at 1.17 m. Retained the stair and escort adjustments. Moved the first-person sleeve and held prop together to clear more of the view. Archive scale.jpg pairs two Lakeshore positions with the inspection camera off, both companion zooms and a pickup sequence.
- The 0.980 m companion towered above knee height. The build scales the entire mesh, pack, tongue and skeleton to 60% at every LOD. Ears now reach 0.588 m and the pack socket sits at 0.346 m against knee pivots of 0.316 and 0.312 m. Added a three-LOD regression test. The packed LODs use 6,048 / 675 / 300 triangles.
- Resizing exposed excessive stride and body travel. Scaled clip translations and stance limits, shortened recovery steps and released unreachable plants. A sharp turn previously slid 22.3 cm. The final HIGH follow, sit, warning and catch-up sequences total 2,040 ticks with zero recorded sink and maximum slides of 0, 0, 1.9 and 0 cm respectively.
- A separate start from sitting revealed up to 1.7 cm penetration despite positive contact markers. Traced the lowest skinned vertices to the rear thigh and tail influence on the heel. Restricted the tail and firmed the pads after weight diffusion. HIGH still folded the haunch into the ground, so reduced the seated drop for this body. Both HIGH WebGL2 and LOW WebGPU now measure zero sink, 0.5 cm maximum slide and zero 95th percentile slide over 488 ticks per zoom.
- Archive companion-scale-motion.jpg supersedes dog.jpg at HIGH 1 and 1.5. size-dog.jpg shows the resized pickup and recoil. The corgi-rig.jpg sheet uses the scaled clip library.

Scale verification passed typecheck, changed-file ESLint, 128 tests across 16 files with one worker and 2,459 asset validation entries. The strict replay matched all 60 cases against the local 6cfd8e02 reference. That includes unchanged tick-budget exits and does not imply all runs completed the level. Contact traces are summarized in scale-contacts.txt.

## Follow-up on the split step

The planted-foot report missed a midair discontinuity. In the [side comparison](flight.jpg), the dress flares and a shoe jumps forward as the trailing foot leaves the ground. The crowd solver forced a 150 ms landing whenever both feet were airborne. That recovery is useful for a walk but interrupts the normal flight phase of a run. It now applies only when each foot supports at least half the cycle. A constant-speed rig test reproduces a 47.6 cm jump before the change and measures 11.8 cm after it.

- The matched HIGH escort capture uses the real Scene Lab survivor slots, 90 frames at 30 fps for each of zoom 1 and 1.5. The local archive has escorts-before-left-after-right.mp4, flight-escort.jpg and escort-contacts.csv. Before uses the previous landing condition with the same fitted figures, inputs and camera. Maximum heel spacing in the woman's run fell from 106.2 to 78.3 cm and maximum heel movement in one simulation tick fell from 65.6 to 18.3 cm. The man's run went from 88.7 to 76.4 cm spacing and 52.7 to 18.4 cm per tick. The initial formation turn still has a wide step. Trying a different walking recovery increased the woman's peak walking spread from 75 to 81 cm so I discarded that change.
- flight.csv compares 240 ticks for each of 28 residents and seven infected. Across residents the worst single-tick heel movement dropped from 61.5 to 15.5 cm and the largest planted slide dropped from 2 to 0.5 cm. The seven frail chases retained the same contact results. No measured sink. Heel spacing is three-dimensional and includes stance width and lift.
- turns-f.jpg and turns-m.jpg cover both zooms in 960-tick HIGH runs including reversals, turns in place and stops. Both couriers measured 4 mm maximum planted slide and zero sink. 129 architecture, skin, motion and support tests and 46 render contract tests passed, as did typecheck and changed-file ESLint. The strict replay matched all 60 cases against the 6cfd8e02 branch reference, including its tick-budget exits.

## Final branch checks

- [Mounted comparison](../astra-bike/ridden.jpg) follows the merge of the bike hotfix into main at 43055ef6a. All four hotfix contract checks passed against this bike. Each of the eight redesigned follow runs has 476 seated samples within 0.001 mm of the five contact targets. Keep the redesigned alias and retain main’s missing-node diagnostic and tests at integration.
- gear-profile.jpg shows both couriers in tiers 0 through 4 and a close side view. The tier 4 filters project well forward. The mask meets the lower face on both bodies. The gear is part of the skinned mesh and the loose attachment counter does not measure it.
- Both couriers and the companion are active on lane/astra-bike. Checked the available actions through Scene Lab, isolated clips and gameplay samples. The library has no separate swim, ladder, dig, fetch or pet clips. Fetch transfers the item directly to the player. No independent corgi jump or sustained item carry was verified. The sheets do not cover every gear, grip and terrain combination. Residual slide and the wide first turn are quantified above. No merge or deployment.

## 16 December follow-up

- [Market doors](market.jpg) shows HIGH and LOW at zoom 1 and 1.5 and a closer front view. All 30 trapped IDs 48–77 resolve to civilian appearances at tick 3943. Their probes were culled in the closed-shop frame. Crew 19–21 are on the pavement beyond the front plane at x −51.3 and 22–24 outside the loading entrance at z −37.6. I could not reproduce a trapped person with a fire helmet. No identity changes.
- [Breach](breach.jpg) uses the real checkpoint with four green-uniform keepers infected through the test harness. Grouped turned residents on the lawn and sampled the live and settled bodies at HIGH and LOW, zoom 1.5. The old green model did not reproduce. All 41 infected skin records resolve to the rebuilt cast. A separate defect allowed a late live batch to overwrite the permanent body's atlas. Bind only the source tier, retain the intact dog and firefighter UVs and freeze close turned residents at LOD0 on HIGH. The cured ending cast now samples the packed albedo.
- [Posture](stature.jpg) shows the former backward lean and the revised hoodie at HIGH. The second row uses a wider inspection radius to fit the Mega. Reduced the upward torso correction on the hoodie and firefighter. Level the head after chest motion and keep the original fall. Use the fixed-camera [lineup](lineup.jpg) and archive heights.csv for size comparisons. The shared render loader uses the asset build's LOD0 height for all tiers, stride and frozen bodies. Regular upright infected target 1.454 m, Alphas 1.599 m and Megas 2.181 m. Crawlers, children and animals keep their own proportions. Collision data is unchanged.
- Warning yaw was additive over the authored corgi head. Apply the limit to the combined angle and hold the target for half a second. Changes are limited to 180 degrees per second, including when a warning drops. The same turn limiter covers courier attention and dialogue glances. Animated crowd idles use bounded authored motion.

The Scene Lab warning stress test alternated two target IDs every tick, held one side and moved the target behind the running dog. The 234 samples peaked at 50.74 degrees absolute yaw and 180 degrees per second. The last rear-target samples are within one degree of forward. This is a staged warning test. The archive has fixation.jpg and yaws.json.

PLAYER MODELS LIVE

## Shallow water

The lagoon and five channels share their outlines with the painted bed, surface and audio handler. Decks stay dry. An early capture had no wakes because the water test used the capsule centre. It now subtracts the actor or companion centre offset. [Walking frames](water.jpg) use the same path on HIGH before and after and show the LOW rings. HIGH has a raised translucent surface, animated crests, alternating elliptical wakes and ballistic droplets. A 256-square single-channel field fades wet cloth over three seconds. It approximates wetness spatially, so a nearby dry leg may briefly darken. Existing footstep events use the water cue. No new audio events or simulation changes.

The limit is three added draws on HIGH and one on LOW with 256 rings and 256 droplets. A 35-civilian staged stress capture at zoom 1.5 settled at 22 cumulative draw builds, matching the solo HIGH capture. The 40-actor pool test also exercises fade and checkpoint reset.

WebGL2 and WebGPU HIGH and LOW captures at zoom 1.5 show rings and the HIGH surface. The default level inspector forces WebGL. I repeated the route with the direct WebGPU URL and confirmed the reported backend. The evidence archive has wading-webgpu.jpg and waders.jpg. Audio was muted for these captures, so the existing water cue was not auditioned.

## Verification after rebase

- Strict full-state replay comparison against the newly recorded base matched all 60 cases. The L8 and L10 complete and retry runs and L9 retry hit 14,400 ticks on both sides. No route completion claim for those cases. The later L8 arena gameplay changes on main are outside this comparison.
- Typecheck, changed-file ESLint and all 80 focused tests passed. The combined run passed 186 of 189. The same three architecture checks failed on an archive of `64fa406e2` with identical findings. These cover barricade.intact, the territory read in targetChoice and 16 existing public field owners. No allowlists or simulation fixtures were edited.
