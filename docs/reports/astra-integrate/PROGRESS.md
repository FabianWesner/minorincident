# Astra integration progress

## Full-size courier shotgun · 2026-12-19

The previous fit reduced the shotgun to 0.66. Restored `courierScale: 1` as the sole third-person scale. The courier now turns farther side-on, moves the shoulders along the clavicles and wraps the trigger hand around the grip. The opposite palm follows the wooden pump. The rig restores both shoulder positions and the trigger socket before the next animation. Only the courier's third-person shotgun uses this fit.

- [PROD and revised hold](shotgun-hold.jpg) includes the PO capture at top left. The other before views reproduce the original hold from 3a050e8d6 in Scene Lab. The three side views use matched cameras.
- WebGPU HIGH and LOW at zoom 0.5 and 1 plus close views. All 64 sampled frames held scale 1.0 and palm error below 1 mm through idle, walking, aim, recoil and cycling. Carry points down 18.4 degrees and aim is level. The HIGH shoulder joint to pad centre distance fell from 24.3 to 14.0 cm in aim and 24.2 to 16.2 cm in carry. No visible torso or bag clipping. Sampled torso vertices stayed at least 22 mm outside the weapon’s cross-section bounds on HIGH and 31 mm on LOW.
- Rechecked L6 first-person fire and survivor pickup and fire on both tiers. The existing HIGH follower pose issue after the target falls remains open. No changes to NPC or first-person grips, other weapons, simulation or timing.
- Added regression checks for scale, actual low ready and rig reset across both TRELLIS variants and LODs. Typecheck and changed-file ESLint passed. All 206 render and contract tests passed. L1 HIGH empty, complete and retry fingerprints matched the pre-fix worktree 3/3.

## Courier shotgun · 2026-12-19

Compared po-shotgun-hold.webp with matched Scene Lab frames. The original support socket landed 0.247 m ahead of the trigger in asset space. The wooden fore-end starts at 0.345 m. Fitted the third-person shotgun to the TRELLIS arm span at 0.66 scale. The palm now sits 70 mm into the fore-end and follows its slide. Both LODs merge the wooden slide into static geometry, so only the held clone gets private buffers for those vertices. Retained the recoil, pump timing and shot deadlines. The earlier 0.66 comparison is in commit 9b1de725b.

- WebGPU HIGH and LOW at zoom 0.5 and 1, plus close side and rear views. Low ready points down 22.45 degrees walking and idle. Aim is level. On HIGH the distance from the right shoulder joint to the pad centre fell from 24.3 to 7.4 cm in aim and 24.2 to 11.9 cm in carry. Sampled palm error below 1 mm during carry, aim, recoil and cycling.
- Checked L6 first-person firing at both zooms and a survivor picking up and shooting the shotgun on both tiers. Their existing fits are unchanged. Separate issue on HIGH in the survivor fixture, also reproduced from archived 3a050e8d6. After downing the target at tick 52 the shooter tips over visually with a floating gun despite 100 HP, calm state and no knockdown. Left this NPC issue outside the courier-only change.
- Typecheck and changed-file ESLint clean. Render suite and contracts passed 206 tests in 26 files, including both new LOD checks. L1 HIGH empty, complete and retry fingerprints matched 3/3 against the pre-change worktree. No simulation edits.

## Final verification · 2026-12-19

Eight presentation phases integrated on lane/astra-integrate. The two merges used the published combat-body schema commits bc2a98ca9 and 66ee4bebc. No deployment from this worktree. The 18-shot reel is at /private/tmp/claude-501/s/703325048040/scratchpad/astra-int-reel.mp4.

- Direct timing wrapped SceneActors.presentCourier and added the presentation physics counter for the same frame. HIGH, six levels, zoom 1 and 1.5, 180 frames per case. WebGPU and WebGL2 each measured 0.5 ms p95 over 2,160 samples. Individual ranges were 0.3–0.5 and 0.3–0.6 ms. WebGL2 L4 zoom 1.5 exceeded budget at 0.6 during concurrent bot runs. Repeated L4 alone at 360 frames per zoom after those jobs finished, measuring 0.4 and 0.5 ms. The concurrent outlier remains a load sensitivity.
- All six HIGH L1 and L7 fingerprint cases matched the archived simulation at 66ee4bebc. No changes relative to that commit under src/sim or src/data. The requested base.json check matched 6/6 before integration of gameplay changes and 1/6 after. First differences remain L1 complete and retry tick 5,160 and L7 all three tick 120. Left the baseline intact.
- Typecheck, lint, QA build and diff checks passed. The single npm test and npm run verify -- E07 commands exceeded the 240 s test limit. To check the entire default set I ran smaller groups under the same budgets, including the 10 guaranteed-weapon data checks and all 14 individual run and checkpoint replay cases. Verified coverage of 235 files with 970 passes across groups. Rechecked the affected render and combat-body files after the follow-up, 226 passes. No limits, test assertions or existing fixtures changed.

## 1, 7 · Follow the recorded fall, obstacle contact and recovery clock

Merged the published combat-body follow-up through 66ee4bebc. Reviewed its timing table, fall model, Player animation split and the two crowd pose paths. The view reconstructs the hip pivot by reversing the reflected travel, accents contact, and returns control at landing. Supine and prone corpse rows follow the persisted orientation. Sim-resolved rest transforms bypass the old random corpse layout. Kept the airborne blast path and legacy poses. No sim or data differences against the merged lane. The published simulation now allows 39 ticks to fall, 48 at rest and 164 to rise. Attack clocks unchanged.

The new standing hit-zone rule changed the outcome of some old seeds. Seed 106 now loses the left arm only, recovers at tick 1,040 and retains 1,968 loose vertices. Seed 30363 loses both shins, recovers at 980 as a crawler and retains 1,944. Inspected the recovery frames. Both tiers and both backends kept the full body record and vertex count over all 56 samples per case. A second runner in the shotgun scene shortened travel on contact at tick 47, with a 0.276 m rebound and landing on tick 67. Checked the wall path and unblocked path in the new test.

Rebuilt QA and repeated 48 short controlled campaign encounters on the six requested levels at zoom 1 and 1.5, including L4 after the bus ride and L6 first person. All 12 groups matched across quality and renderer on the sampled event fields and target body, including one case with no body record. Zero browser errors. Focused tests passed 226 across 27 files. Typecheck passed, full lint 0 errors and 118 warnings, none in presentation changes. The short concurrent HIGH samples were over budget at 0.6 ms p95 on both backends. Direct timing repeat pending.

Replaced the earlier reel with 18 in-game clips including matched shotgun shots with and without contact, plus updated recoveries. Inspected the decoded H.264 frames, 960×608, 747 frames at 15 fps, 49.8 s, 8,115,177 bytes, silent. Local path /private/tmp/claude-501/s/703325048040/scratchpad/astra-int-reel.mp4.

## 7 QA · Blend a recovering crawler directly onto surviving supports

The first recovery capture showed an upright get-up overriding the crawl for several frames. Gave the crawl priority in regular and turned civilian poses. Lower the pose until the closest remaining palm, elbow, knee or hip reaches its ground support. Rebuilt and inspected the correction. The render and combat-body subset passed 217 tests across 27 files, including six presentation tests. Typecheck and changed-file ESLint passed.

Scene Lab, seed 80, two machete strikes. Both shins gone at tick 125, recovery at 1,170, attacking as a crawler at 1,306. All 36 post-collapse samples in each of HIGH and LOW on WebGPU and WebGL2 retained the exact body JSON and 3,558 loose vertices. Seed 106 lost the left arm and right shin. Recovery at 1,040, chasing at 1,176. Both tiers retained the body and 3,993 vertices. Inspected WebGL2 LOW Alpha living-missile lift and release, machete and charred death. Their scene checks passed.

Campaign checks used the headless pool at 960×540. Initial real input probes and a second pass with controlled loadouts, god mode and a nearby runner covered L1, L4, L6 first person, L7, L8 and L10 at both 1 and 1.5. L4 began in the bus and had no player attacks. Repeated all eight L4 cases after advancing the ride and quartermaster objectives to the plaza. Across the 48 combat probes, all 12 level/zoom groups matched between tiers and renderers on sampled attack, hit, loss and target body data. No browser errors. These were short encounters, not full level playthroughs.

Measured direct presentCourier plus motion time after two short probes exceeded budget. The L4 WebGPU capture had repeated the exact same 1.6 ms character counter every frame. Fresh direct L4 samples returned 0.4 / 0.5 ms p95 at the two zooms on both backends (180 samples each WebGPU, 360 WebGL2). L7 WebGL2 1.5 measured 0.6 ms in the short sample and 0.4 ms on the 360-frame repeat. No limits changed. Six HIGH action clips gave 0.3 ms p95 over 272 samples.

The 17-shot silent H.264 reel is 43.87 s, 658 frames, 7,382,502 bytes at /private/tmp/claude-501/s/703325048040/scratchpad/astra-int-reel.mp4. It includes the L4 battle and first-person L6. Checked the decoded frames and final hold. Full E07 verify passed typecheck and lint, then the suite exceeded the 240 s budget. Retesting the default files in smaller groups without changing any test limit.

## 7 · Keep wounds and cut limbs through collapse, recovery and restore

Merged the committed combat-body schema bc2a98ca9. Read the report, Damage contact order, versioned body state and action deadlines. No presentation changes in simulation or saves. The impact adapter uses the joint, victim side, 3D direction, strength, outcome, landing orientation and recovery deadline. Transform interpolation and knockback stay authoritative. The slide now returns around the shotgun pump sound at tick 27. Infected throws retain the sim-held object and add a release accent.

Reused the frozen TRELLIS geometry extractor to build a single loose-piece buffer. Detailed pieces have budgets of 64/16, bounded by 72,000 vertices. Gravity and a damped bounce run on 8/2 active pieces. Overflow sleeps early. Draw selection uses courier distance. Pieces use shaded vertex colours, not the live portrait atlas. Wounds, nail and cut caps share one instanced draw with a reserved active-fight budget. Frozen pages and recovering actors read the same body record. Missing segments collapse into their cut joint before palette publication. The last displayed downed pose and layout blend into the get-up. Restored pieces reconstruct flight by record age. No extra per-actor mesh.

Inspected WebGPU HIGH close-ups. The machete removed a left shin on tick 27. The same 2,013 loose vertices remained at tick 1,157 after recovery on 1,047. Shotgun seed 2 gave permanent head loss and 5,430 vertices. The charred runner remained after the fire stopped. Verified allied pistol, hunting-rifle and army fire events. All five new presentation tests passed. Typecheck passed, full lint reported 0 errors. All 48 initial campaign samples completed with correct backend, quality, zoom target and L6 lens and no browser errors. HIGH p95 was 0.4 ms per backend, 780 samples each. A war-phase L4 sample repeated an unchanged 1.6 ms counter. Investigating with direct timing.

The exact old-baseline comparison matched 6/6 before merge and 1/6 after it. First divergence was L1 complete/retry tick 5,160 and L7 all three tick 120. Repeated the six cases against an archive of bc2a98ca9 and all six matched. No baseline edits. Open checks include the controlled campaign pass, verify gate, NPC throw and final reel.

## QA · Move weapon choices into presentation tables and split effect helpers

Retested throw-click with an edge-triggered input. HIGH WebGL2 shows the bottle in flight on frames 25–45 and ignition at 60. All six pre-merge HIGH fingerprints matched again. Typecheck and changed-file ESLint passed after splitting kill effects, stride interpolation and riding contacts. The initial full unit command exceeded the 240 s test budget. Retrying with four workers. The other lane is still changing action deadlines.

## 8 · Bank through courier turns and settle the arriving shoe

Took this independent phase before the body merge. Reviewed travel4 and the existing distance-based gait, heel roll and brake solver. The courier leans into acceleration and turns, counter-rotates the head, and uses the existing world-space landing approach through running bends. Disabled momentum on rides, strafes, guard, carry and attacks. Inspected the LOW WebGL2 courier-turns scene over 540 frames. Scene gates and all 7 contacts tests passed.

## 6 · Animate burning infected and retain the charred surface

The active status drives sleeve slaps, shielding, stagger and low ground beats. Reused bounded fire columns without allocating new lights. The charred bit reaches civilian materials and static pages, preserving the legacy ash path for old snapshots. The HIGH WebGPU flamethrower fixture passed 210 frames. Inspected ignition and collapse, with legacy ash still visible on the unmerged simulation.

Pre-merge fingerprints matched all 6 L1/L7 HIGH cases. A pooled HIGH WebGPU pilot of L1 and first-person L6 at both zooms reported no browser errors and 0.3–0.4 ms courier plus motion p95 over 36 frames per case. Long active-combat sampling remains open. Found combat-body commit 2bfd023c9. Waiting for the merge signal and schema report. The initial committed lodged item is a nail. Request support for a persistent lodged axe if the PO intends it to stay after the wrench animation.

## 5 · Unify impact motion, marks, particles and sound by weapon

Nine weapon families now share one response table. Effects use the existing accessibility, shield and hit-stop paths. A single instanced draw holds up to 64 HIGH or 16 LOW joint patches. Included the separate turned-pedestrian path discovered in CivilianBatch. Typecheck passed. WebGPU HIGH knockdown and close Molotov scenes passed the automated checks. The close sheet shows the lit bottle but does not establish a successful launch or ignition. Verify with a longer attack and a dedicated burn fixture. Zone-specific motion awaits the resolved record. Current patches are joint-local approximations, one per victim.

## 4 · Track each throw from its own palm into flight

Inspected throws5, Combat.launch, the existing handoff test and the Molotov GLB authoring script. Replaced shared launch memory with attack-specific sockets and added a flickering glow at light:wick. The existing zero-windup contract keeps one visible item at activeAt and presents the flight copy at the palm one tick later. Flight blends to the sim in at most six ticks. HIGH WebGL2 Molotov scene passed over 130 frames. The wide sheet is too distant to judge palm contact. Need a close shot, NPC preparation deadlines and an NPC launch fixture. Typecheck through phase 3 passed.

## 3 · Share gun recoil, cycling and reload grips across shooters

Inspected guns5, GunAim, ActionView, CivilianPose, ally cadence and VfxBallistics. Kept the fitted carry and muzzle flash. The shotgun slide travels 10.5 cm, peaks at tick 14 and resets by 24. Reload offsets follow actual loadout and ally pauses, including the rifle grip. No ammo or cooldown changes. WebGPU HIGH shotgun and handgun tracer scenes passed, inspected the shotgun sheet. LOW WebGL2 fists, bat and axe all passed. Still need mission footage and the all-actor action record.

## 2 · Shape melee follow-through and guide the second hand

Reviewed strikes5, meleeChains, the courier clip clock and allied swings. Existing combo timing drives the extra coil, checked hit, missed follow-through and axe extraction. Support IK uses the fitted left arm on two-handed weapons. Inspected WebGL2 LOW axe and bat sheets. A persistent embedded axe needs the body record. NPC swings currently use story start and strikeAt with a seven-tick fallback.

## 1 · Drive hit reactions on a separate fixed-step Rapier rig

Read the PO checklist, regression notes, E05–07, architecture, test plan and Motion Studio E7, R4 and R5. The six dynamic links are driven relative to the authored pelvis, so existing sim travel and ground contacts own landing. HIGH reserves one courier and two nearby slots. LOW uses the same event clock with procedural offsets. Additional pose work is capped at 24/12 actors and reuses the crowd palette. Restore clears native state.

The WebGPU HIGH Scene Lab knockdown scene passed on rerun after an interrupted dev reload. Inspected frames 0–420. An isolated Node solve with three puppets and joint writes measured 0.113 ms p95 over 1,200 warm samples. Full courier cost in levels remains open. Initial typecheck identified a Rapier quaternion adapter and an invalid status tag, both corrected pending rerun. Need the resolved hit, action deadlines and persistent body fields from combat-body. Current impacts use centre mass.
