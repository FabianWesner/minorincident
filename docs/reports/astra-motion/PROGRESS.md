# Courier, companion and crowd motion

Branch `lane/astra-bike` is based on `c0ba616af`. The [latest validation and gameplay findings](#campaign-check-on-c0ba616af) supersede earlier runs.

## Review sheets

| Item | Main sheet | Supporting evidence |
| --- | --- | --- |
| 1. Mega | [Costume and pose](boss.jpg) | [APC sequence](boarding.jpg) and [frame analysis](#bridgehead-replay-and-mega-posture) |
| 2. Infected | [Gaze](level-gaze.jpg) | [Height lineup](lineup.jpg) |
| 3. Cast | [Model selection and corgi turns](cast-audit.jpg) | [Zoo breach](breach.jpg) and [market doors](market.jpg) |
| 4. Cure road | [Sunset to dusk](evening.jpg) | [Lighting and visibility measurements](#2105-review-4--evening-on-the-cure-road) |
| 5. Scenery | [Guard post](checkpoint.jpg) | [District details](districts.jpg) and [zoo parking](parking.jpg) |
| 6. Cargo bike | [Mounted review](ride-review.jpg) | [Four views](../astra-bike/bike.jpg) and [rider comparison](../astra-bike/ridden.jpg) |

The movement checks cover [gait](gait.jpg), [turns](turn.jpg), [expressions](faces.jpg), [clearance](clearance.jpg), [throwing](throw.jpg), [reactions](reactions.jpg), [respawn](respawn.jpg) and [wading](water.jpg).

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

## Bridgehead replay and Mega posture

[APC landing and Mega motion](boarding.jpg). Replay dc7eac8e-2ff3-46b3-a46f-6be2a7e4d2c1, seed 1. I checked the supplied 12 fps clip and rerendered 182–200 s at 24 fps with 2/3 tick sampling. The archive of build 6cfd8e02 diverged by the fight (193 already dead). The replay on a00fbf18d with the lane changes reproduces the supplied death snapshot, including the car and actor coordinates. Evidence archive astra-motion has rebased24.webm, clear24.webm, boarding.csv (every frame), and oldhigh/newhigh/newlow Mega strips. Times below are 24 fps frame indices starting at 182 s.

- 0–6, actor 193 crouches west of the APC. 7–18, a scripted Alpha in the suit look flies toward the predicted vehicle centre. 19, at (447.22, 2.41, −0.81), it vanishes behind the turret. 20, at (446.87, 1.10, 0.90), the sim assigns the side rail and the strike clip replaces the pounce. The intervening 1.71 m lateral change and 1.31 m drop put the body through the roof. The 24 fps trace never drops the clip across this switch. The renderer now clears the roof on approach, slides to the slot over 12 ticks, then settles outside the hull. The first attempt corrected only the attachment and still lost frame 19. The second keeps the attacker visible.
- 21–307, the same id clings and climbs. 308–355, courier dead, attacker still attached. 356 (tick 11814), retry restores health and moves 193 back to x 399.97. At the reported tick 11903 the replay is already after the reset. Entity 9, the separate scripted Mega, remains hidden during this encounter. No change to the reset or bridge collapse.
- Scene Lab failed to load Mega drills because an empty test map lacks a road edge. Guarded the road overlay. HIGH and LOW at 1.5 showed the Mega folding horizontally during charge. Bounded the hip-to-head angle during action as well as gait, removed the shoulder-based pitch override, and scaled the hip target with the body. The charge, pursuit, slam and damage/death strips use the existing albedo. No independent UV defect established. The L10 first reveal and D-CURE arrival drills use the live pursuit in Scene Lab. Overriding its start did not move the authored pursuit. I reran the original arrival with fast simulation steps between renders, then captured ticks 3578–3688 in close mode at zoom 1.5 on HIGH and LOW. See l10-high.jpg and l10-low.jpg in the evidence archive. These checks do not establish full campaign completion.

## District art review on a00fbf18d

[District contact sheet](districts.jpg). Additional sheets crossing.jpg, buildings.jpg and low-detail.jpg are in the astra-motion evidence archive. These are staged inspection stops. The route sheet covers the L9 start, road, countryside, shortcut and bridgehead at 13 positions. The dark corner overlay is from the inspection HUD.

- L8 thorn crowns now use folded leaf sprays with shorter reach inside the pens. The six tunnels share a ribbed roof, recessed entry, illuminated guides and trim. The elephant yard wash has an irregular edge.
- L6 treatment platforms now show marked non-slip mats. The cots have rails, braces, pillows and bedding. Walkable height and lamp anchors are unchanged.
- L10 corn panels became cutout leaves with curved profiles and grounded wind response. The roadside rows use arched leaves too. Removed the unused stalk-root stream. The isolation tent now has a sage canopy and raised ribs. The lookout has a fixture at the deck light.
- L3 and L5 school coaches gained vents, channels and roof seams. The L5 pallet drape now shares seams across folds. The L7 cellar square has a shutter, paving joints, markers and luggage. The first pass missed the maroon block next to the supermarket. A camera ray hit pal_brick at (84.11, 3, −50.23), the 3.48 × 10 m row-end solid. A roof with louvres and a shutter now covers that footprint. The retail roof finish shared with Grove Market has stronger seams.
- The edge roadworks have mirrors, stripes and a cab skylight. The picnic table has slats, bolted trestles and braces. Inspected police, hospital, school and gym facades in Scene Lab.

| Asset | Triangles used | Limits |
| --- | --- | --- |
| Tunnel | 1820 / 636 / 264 | 3000 / 1200 / 400 |
| Corn | 3500 / 1400 / 200 | 6000 / 1500 / 200 |
| Tent | 1396 / 828 / 292 | 4000 / 1500 / 500 |
| School coach | 10114 / 3594 / 1336 | 30000 / 6000 / 2000 |
| Roadwork, shipped tier | 11892 | 12000 |

### GAMEPLAY FOR ORCHESTRATOR

L8 at load. Solid veh.sedan-red:428 at (104, 32) sits inside solid kit.zoo-tunnel-mouth:417 at (104.5, 32). The first pass suppressed the car. The follow-up moves the rendered instance to (120, 43), parallel to the lane outside the closed east wall. Its placement comes from L8 presentation data. The existing vehicle batch handles ground contact and LOD. The second staff car at (104, 42) stays in place. [Parking comparison at HIGH and LOW](parking.jpg).

The relocated visual bounds span x 118.856–121.144 and z 40.683–45.317. No district placement overlaps that rectangle. The original collider is completely inside the tunnel collider on all three axes. The new spot is beyond the playable perimeter. The layout generator couples placement to collision, so the simulation still contains the original nested solid. A physical relocation would need a separate gameplay change.

### Verification

Strict comparison against a fresh a00fbf18d run matched all 60 cases byte for byte. L8 and L10 complete and retry, and L9 retry, hit the 14,400 tick budget on both trees. Typecheck, changed TypeScript lint and all 2,459 asset validation entries passed. The focused tests and architecture checks passed 219 of 223. The same four failures reproduce on a00fbf18d, covering civilian.dangerUntil, b.territory in targetChoice, runtime field ownership and infected.director.request. No allowlists or simulation fixtures changed.

The indoor L5 inspection stayed black. The street fixture l5-po-alpha-follow at (−29, −14) shows the hanging stripes and continuous folded top. The L2 roof and L7 annex shots use an inspection camera. The contact sheet includes the L7 corner before and after.

After the parking move, typecheck, changed-file ESLint and all 43 view seam, wheel contract and shelter placement tests passed. The strict replay matched all 60 cases and the output was byte-identical to the a00fbf18d reference. The same tick limits apply.

## Walking turn at escort departure

[Paired frame strip](turn.jpg) and local archive `escort-turn.mp4` show the male and female escort slots over three seconds at 30 fps. The left half of the video uses the old turn condition and the right half uses the corrected one. HIGH follow zoom 1 and 1.5 use the same camera target, actors and scripted walk to run transition. Scene Lab multiplies camera radius by zoom, so the third row also shows 1.5× magnification at radius 2/3 centred on the male follower.

- The earlier running fix left a walking hitch. At 0.333 s the trailing foot took a timed turn step immediately before normal toe-off, briefly planted behind the body and lifted again at 0.500 s. The heel moved 27.1 cm in tick 33. A planted slide check alone missed this because the foot was airborne.
- A walking crowd member now waits for normal toe-off when it falls within the next turn step. Larger twists still trigger the pivot safeguard. Over ticks 21–40, peak trailing heel travel per tick dropped from 27.1 to 11.5 cm. At tick 33 it measured 3.3 mm. Across the entire walk the peak dropped to 16.7 cm at tick 16. Maximum heel spacing fell from 64.4 to 62.5 cm. The female walk and both runs kept their previous peak spacing. Planted slide stayed at 1 mm for the man and 3 mm for the woman with zero measured sink on the flat test route.
- The regression test hands the solver a trailing shoe facing 45 degrees away one tick before release. It checks that the foot waits and lands once. The previous solver failed the first assertion.

Changed-file lint, typecheck and all 30 focused tests passed. The strict replay matched all 60 cases byte for byte against a00fbf18d, including the same tick-budget stops.

## Eye tracking at the edge of vision

The head eased to centre, but a separate eye direction test could snap from full lateral deflection to neutral in one frame. Crowd and individual portraits now fade the tracking component between 60° and 90°. The small independent eye darts and blink timing are unchanged.

Scene Lab HIGH, WebGL2, zoom 1 and 1.5, three seconds each. The courier walked from (3, 2) past a stationary cap-wearing pedestrian at the origin. At both zooms the last visible-side sample at 89.81° requested 0.00013 of full lateral tracking, then zero at 90.76°. The prior formula would have requested 0.99999 then zero. These are inputs to the expression shader, measured before quantization. The regression test sweeps both sides and the rear wrap in one-degree increments. Changed-file lint, typecheck and all 31 focused tests passed.
The strict rerun matched all 60 cases byte for byte against a00fbf18d, including the same tick-budget stops.

## Courier equipment and torso clearance

[Before and after](clearance.jpg) shows the female pair on the left and male pair on the right, with tier 4 gear. The evidence archive has equipment-female.jpg and equipment-male.jpg. Each sheet covers all 27 campaign slot entries, including the two unarmed actions. Columns show frames 10, 23, 36 and 49 in HIGH WebGL2 Scene Lab close-ups. The five throwables stayed in hand during these samples, so the strips demonstrate their carry poses only.

- The original poses triggered Scene Lab torso clearance warnings in 14 of 54 runs across six prop meshes. Both flamethrower poses also entered the head clearance volume. These are conservative capsule warnings, not confirmed skin penetration. The first adjustment left 2 mm of overlap with the heroine's chest volume in one pose.
- Adjusted the held art relative to the shoulders and moved the support palm closer to the body on the widest prop. The final reruns of all 14 affected combinations returned no head, torso or ground warnings. The largest measured gap between support socket and authored target was below 0.001 mm. The probe checks the palm target, not individual fingers or the outside of every pad.
- The new courier-fit test loads both player meshes at HIGH and LOW and checks the actual held triangles against Scene Lab torso and head volumes in the carry and raised poses. It also checks the support palm within 1 mm. Both HIGH tests failed against the previous fit and all four pass after adjustment. The shared pose data also feeds armed crowd props. This pass did not recapture every crowd pose or every combination of intermediate tier and terrain.

Typecheck, changed-file lint and 81 focused tests passed.
Strict simulation replay matched a00fbf18d byte for byte in all 60 cases, including the same tick-budget stops.

## Throw release and recovery

[Before and after](throw.jpg) shows the heroine and hero in tier 4 gear. The archive has throw-female.jpg and throw-male.jpg for all five campaign throwables and throw-follow.jpg for a three-metre throw at HIGH zoom 1 and 1.5. Captures used the headless WebGL2 Scene Lab. The earlier equipment script sent a held button, which never started a throw. The capture harness now sends one button press at frame 24. No input or simulation code changed.

- At tick 26 the simulation created the projectile. Previously the renderer drew a bright ball at the torso while the original model stayed in the hand through recovery. The hand and ball were both visible by tick 28.
- The held model now stays on the palm for the first tick of the toss. At the clip contact on tick 27 a pooled copy takes the palm transform. It blends onto the existing arc over at most six ticks and keeps the model through landing. Recovery restores the next equipped item on tick 39. The pool uses four copies per loaded throwable and falls back to the existing generic marker on overflow.
- All ten close-up sequences showed the held model at tick 26, the empty hand at ticks 27–38 and the equipped pose again at 39. The short throw passed through landing on both couriers at both follow zooms. The camera can see the item cross in front of the face for a few frames in the close angle. This pass did not repeat the full matrix on WebGPU or LOW.
- A render test checks release, a repeated frozen tick, the transition to the simulation path, recovery and clearing stale visuals. Changed-file lint, typecheck and all 82 focused tests passed.
- Strict simulation comparison matched all 60 cases byte for byte against a00fbf18d, including the same tick-budget stops.

### Throw checks across renderers

Reviewed 240 additional Scene Lab frames from fea3cf590. The local archive contains `throw-glLow.jpg` (WebGL2 LOW), `throw-gpuLow.jpg` and `throw-gpuHigh.jpg` (WebGPU). Each sheet shows five items per courier at gear tier 4. Scene metrics confirmed the active renderer and quality in each run.

All 30 runs logged one projectile every tick from 26 through 39. The held model was visible at 26, hidden for 27–38 and visible again at 39. No duplicate appeared in the sampled frames. Larger items briefly obscure the face from this side angle on both backends. Scene Lab reported no browser errors. These close-ups supplement the HIGH WebGL2 follow shots at zoom 1 and 1.5. The LOW and WebGPU close-ups do not cover those two follow distances.

## Hurt, knockdown, recovery and death

[Courier reaction strips](reactions.jpg) show tier 2 on HIGH WebGL2 at follow zoom 1 and 1.5. Numbers are world ticks. The archive has `fall.jpg` and `rise.jpg` with all 160 reviewed samples.

- The courier command in Scene Lab calls player damage directly. The heavy flag alone gave a brief flinch on both models. In the unmodified handler runs, both returned to idle by tick 33 after a small hit. A fatal hit at 143 produced the backward fall and a stable final pose through 241.
- To isolate recovery, the temporary browser fixture supplied a 72-tick survivor knockdown at tick 13. Both couriers lowered onto their backs, sat forward and stood up. At each zoom the sampled animation changed to get-up at 61 and idle at 85. No browser errors. This checks the renderer given a knockdown. It does not exercise a live enemy initiating that state or checkpoint respawn.

## Automatic respawn at the zoo entrance

[Death and checkpoint return](respawn.jpg) shows both courier variants and the corgi in L8 breach, HIGH WebGL2, follow zoom 1 and 1.5. Each row uses a fixed crop for that zoom. The local archive contains `respawn-full.jpg` and `respawn-ticks.log`.

Loaded the breach snapshot with each courier selection and used the saved current state as the retry snapshot. The test driver applied fatal damage at tick 1222. The campaign performed the automatic respawn without a manual retry or pose overrides.

In all four runs the courier had 0 HP at tick 1341 and 100 HP at 1342. The rendering blended from lying down through a seated angle to standing by 1352. The selected model stayed visible and the corgi remained in follow mode two metres away. No browser errors. This checks an in-place checkpoint return. The death and return positions coincide, so it does not test camera travel from another part of the level.

## Respawn away from the checkpoint

[Return to the entrance](return.jpg) covers the earlier camera gap. The archive has `distant.jpg` and `distant.log`. I used the L8 breach snapshot and the test driver to position both actors away from the checkpoint, then applied fatal damage. I left the follow camera and automatic respawn active. Both courier variants ran on HIGH WebGL2 at zoom 1 and 1.5.

At tick 1341 the courier lay at (0, 50.65) with 0 HP. At 1342 the courier returned to (0, 70) with 100 HP and the corgi to (0, 72). The camera cut directly to the entrance. The courier's projected centre stayed at (0, 0.14) at zoom 1 and (0, 0.09) at zoom 1.5 in normalized device coordinates, rounded to two decimals. The first restored frame retained the lying pose as the blend began. Both couriers were upright by 1352. All 56 samples kept both actors in frame and the correct courier selected. No browser errors or runtime changes.

## 21:05 review 1 — scripted Mega

[Costume bakes and Scene Lab](boss.jpg). The preview specified a model. The live variant went through the ID hash, which picks Ashen for L9 actor 9. Both are fitted TRELLIS assets. I pinned the scripted actor to the preview base across detail tiers and the corpse, kept explicit model overrides, bypassed crowd pallor for Mega albedos and tightened the added lean to 10–14 degrees in locomotion and 24 in attacks. The decoded base bakes measure 2.181, 2.161 and 2.159 m at LOD0–2 against a 1.454 m adult. At distance LOD2 loses facial detail. Red stained boots and hands are present on the source. HIGH and LOW at 1.5 cover pursuit, charge, slam, damage and death.

[Roof replay](boarding.jpg) and the 432-frame boarding.csv trace above distinguish the suit leaper from the hidden Mega. The previous render fix still bridges frames 19–20. The screenshot alone cannot establish the exact build or actor.

## 21:05 review 2 — adult height and gaze

[Eye-height check](level-gaze.jpg) compares two chase frames before and after the final hip correction. The atlas had levelled the head but straightening the torso after sampling could tip the face back again, most visible on the leftmost Mega. Clamp the final elevation against the painted face angle after procedural layers. Exclude death, heavy impacts, crawlers and animals. The existing [measured lineup](lineup.jpg) still gives 1.454 m for all 22 upright regular infected and 1.599 m for all five regular Alpha skins. Type differences only scale width and depth.

## 21:05 review 3 — turned residents, market and companion

[Checkpoint and yaw checks](cast-audit.jpg) combines the retained checkpoint sheets and archived joint samples. Reran breach and doors on HIGH and LOW. At doors tick 3943 the HIGH probe resolved all 30 trapped IDs to civilian models (including children), with none drawn inside the closed shop. The visible firefighters are separate responders. The breach repeat again showed textured bodies in deep shade. Temporary captures were cleared during the run, so the sheet uses the retained frames. The corgi warning trace peaks at 50.74 degrees absolute. Companion and cured cast both load their matching skin maps. No roster change warranted.

I also staged the release in a fresh seed 1 mission so I could inspect the actual civilian pose batches. After allowing the assets to load, I placed the player outside the market at (−48, −40) and sampled before release and after 6, 15 and 30 people passed through the release routine. All 30 entity IDs matched their assigned models in each sample on HIGH WebGL2 and LOW WebGPU, including children 55 and 63. The bottom row shows the final group. This accelerated check isolates costume selection. It skips the normal rescue timing and crew arrival.

Added a regression covering all 123 infected body sources (41 looks at three detail tiers), including the intact corpse sources. Both tier maps must exist and UVs must cover every position. All 11 actor skin tests passed.

## 21:05 review 4 — evening on the cure road

[Before and after, HIGH and LOW](evening.jpg). The west sun drops between x 547 and 4002. A warm orange key gives way to violet skylight, cooler haze, stronger edge light and lit roads. The ending stays at dusk even when the montage moves away from the route. Powered fixtures, pools and beams come on between 40% and 56%. The static dimmer leaves carried and vehicle lights independent. No clock or save field was added. Backtracking follows position.

The first version made shaded corn too dark. Raised late ambient and shadow colour, moving the HIGH crop mean from 48 to 58 on a 0–255 scale. The illuminated console remains deliberately brighter than the field. The seek and ending test and 46 shared render contracts passed. The sheet predates the final sync of static beam reflections to the lamp fade.

### 5. Cure checkpoint
[Checkpoint before and after](checkpoint.jpg) at (1848, 12) and in Scene Lab, HIGH and LOW. The booth is bld.cure-guard-post:136 at (1857, 10). The separate kit.guard-tower already resolves to kit.observation-deck. Rebuilt the booth with divided glass, metal hoods, brass rails, a standing seam roof and jointed concrete with drainage. Mounted both lamps under the deck after the first capture exposed a floating light at the slab edge. Corrected a coplanar rail and a first LOD1 pass of 3,076 triangles. Built and baked at 6,968 / 2,928 / 452 against 8,000 / 3,000 / 1,000, four materials, unchanged collision. The earlier [district review](districts.jpg) and [parking review](parking.jpg) cover the remaining art list. The zoo sedan adjustment remains visual only.

## 21:05 review 6 — cargo bike on the rebased branch

[Mount, ride, turn and dismount](ride-review.jpg), HIGH WebGL2 and LOW WebGPU, zoom 1 and 1.5. Rechecked the [redesign](../astra-bike/bike.jpg) and [ridden comparison](../astra-bike/ridden.jpg) with the live courier in qa-courier-bike. Each run reached frame 610 with 61 attachment samples, zero reported gap and zero collision failures. The frame 10 interaction prompt partially obscures the approaching rider. No new bike geometry or seat changes were needed. Both catalogue names passed asset validation at all tiers, 11,052 / 4,120 / 1,600 triangles against 30,000 / 6,000 / 2,000. Both checkpoint models passed as well.

Typecheck and changed TypeScript lint passed. Compared with a fresh archive of edba7cbdb, the local main revision used for the rebase. Strict full fingerprints matched all 60 cases and the JSON files were byte-identical. Later main merges are outside this comparison.

### GAMEPLAY FOR ORCHESTRATOR

Both runs reached tick 14,400 without completion in L8 and L10 on complete and retry, and L9 on retry, both tiers. The fingerprint rows record hashes and ticks only, so no position or cause can be inferred from this run.

### Final validation

231 tests passed, including the rider and wheel contracts. Four architecture checks failed on both this branch and the isolated edba7cbdb source. The reported differences from their expectations match after normalizing worktree paths (entity fields, level-owned reads, runtime field owners and simulation seams). Initial testing revealed two extra field owners in the dusk pass. The final change after the fingerprint run puts that same dimmer assignment behind a declared Lighting method. The evening test checks fixture and pool synchronization. Repeated typecheck, lint, asset validation and the 235 tests after that render-only change.

## Recheck against 043982007

Rebased the six review commits on local main including the new crossing and zoo arena changes. This section supersedes the earlier validation counts. No simulation, AI, layout or camera controls changed.

1. [Mega](boss.jpg). Delayed the LOD0 request by 350 ms in the browser harness. A distant batch could prepare an intact body before its texture binding was ready. The retained tier now owns the fitted geometry, material and pose together. It shares immutable arrays with the moving figure and no longer needs a second bake or pose cache. Each of the three Mega looks froze with all 7,990 UV entries on both HIGH WebGL2 and LOW WebGPU. The [roof incident](boarding.jpg) above documents the original replay, which predates the new crossing route.
2. [Heights and gaze](level-gaze.jpg). Measured 90 upright bakes. The 22 regular, five Alpha and three Mega close meshes measured 1.454, 1.5994 and 2.181 m respectively. The largest reduction was 2.36% on the distant construction worker. Regression checks use 0.5% for the close fit and 3% for reduced meshes.
3. [Cast and detail](cast-audit.jpg). In the new paired fixture actor 7 requested inf.jogger but drew npc.civilian-man-a from automatic outbreak dressing. The already dead actor 8 skipped dressing. Explicit native models now override that automatic assignment. A resident who actually turns retains the original identity. The next comparison exposed angular boots and lost fingers in the close inspection. Static detail followed the offscreen courier while live actors followed the camera. Both now use the same focus. The dog and firefighter each settled from a living LOD2 batch using the LOD0 body and its own material, with 6,291 and 6,875 UV entries respectively. These findings do not establish the cause of the original zoo screenshot. The earlier market and zoo checkpoint results still apply to the runs documented above.
4. [Evening](evening.jpg). Repeated both route captures with synchronized reflections. Switching districts midway could carry the dimmer across the shared rig. Applying a preset restores full fixture and light-pool brightness before the new power state uploads. Added a regression for that handover.
5. [Checkpoint](checkpoint.jpg). Rechecked the actual L10 approach on both tiers with the rebased placement data. Both show lamps under the deck and the jointed slab. The before images and model rotations are from the initial rebuild.
6. [Bike](ride-review.jpg). The new frame strips reproduced the committed sheet byte for byte. All four runs reached frame 610 with 61 samples each, zero reported attachment gap and no collision failures.

### GAMEPLAY FOR ORCHESTRATOR

Strict replay against a clean archive of 043982007 matched all 60 cases byte for byte. Both tiers reached tick 14,400 on L3 retry and L8 and L10 complete and retry, on both revisions. Both L9 routes completed. Fingerprints contain no positions. The subsequent changes only affect render selection, the lighting preset reset, tests and reports.

Typecheck, changed-file lint and targeted asset validation passed. Of 243 selected tests, 238 passed. All five architecture failures reproduced on isolated main with identical normalized findings. They concern entity fields, level-owned reads, runtime field owners, simulation seams and the combat / missions / progression import cycle. No baseline or guard changes.

## Campaign check on c0ba616af

The [Mega sheet](boss.jpg) now includes two staged campaign sequences on HIGH WebGL2 and LOW WebGPU. The stored saves failed validation. For L9 the harness started a fresh mission, set the evacuation flag and moved the APC onto the bridge to trigger the actual collapse. For L10 it called the pursuit introduction six metres behind the player and inspected the actor at the start of the route. These shots check costume and pose. They do not measure chase behaviour.

There are two distinct roof events. The PO replay above tracks leaper 193 at the bridgehead. In the later scripted collapse, the game deliberately hides Mega 9 on impact until it climbs out of the wreck. In the new 24-tick samples, it rode the roof at ticks 117 and 261, was hidden at 285 and returned by 573. The roar at 765 used inf.mega-alpha. L10 actor 15 used the same skin. Both were LOD0 on both tiers at the close inspection.

At the bridge the seated driver appeared through the door. She shared the walking material and its foreground depth override. Disabling only that override hid the driver behind the hull. The on-foot material now has a distinct cache key with the same atlas. A repeat showed the foreground effect still active, the seat unchanged at (0.71, 1.25, 0.46) and the driver using ordinary depth. Both courier variants have a material isolation test.

The [Alpha strip](level-gaze.jpg) adds five authored actions on both tiers. The fixture sampled the clips at fixed phases. Comparing with the original showed that the atlas already levels a full-body roar. A second solve on those frames was unnecessary. The remaining error was measuring the forward vector against world horizontal while rotating about the rolled local head axis. Preparation and the post-lurch correction now use the same local pitch. Across 18,000 upright samples from 30 looks and three detail tiers, fitted pitch went from −14.51° to +1.49° before to −11.46° to 0° after.

The [streaming strip](cast-audit.jpg) withholds both reduced tiers in Scene Lab. The left column emulates the old missing fallback. The middle shows the available LOD0 surfaces and the right restores the streamed models. The repeated LOD1 lookup missed LOD0, and a pending shared dog batch could also discard a loaded coat. Regression tests cover both paths. This test isolates a separate visibility defect and does not establish that it caused the original roof or zoo reports.

### Validation on c0ba616af

246 tests passed in 25 files including architecture, rider, vehicle wheels, seated materials, fitted gaze, streaming, wading and evening. Typecheck and the four targeted asset validations passed. Changed-file ESLint had zero errors and five existing long-function warnings in render-contracts.test.ts.

I repeated the strict comparison against a clean archive of c0ba616af after the final render fixes. All 60 cases matched byte for byte. The new main baseline also matched dfd49482e. Logs and both JSON files are in the external evidence archive under astra-motion/recheck.1QPjHnoE/validation. The L3 retry and both L8 and L10 completion and retry runs still reached tick 14,400 on both sides. No gameplay or baseline edits.
