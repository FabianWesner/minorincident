# Astra visual P2 sweep

Branch `lane/astra-p2-sweep` started at `c385351f6`. The L7 WebGPU volley stayed below 50 ms on three runs. All six levels in the threat audit finished with zero flags. The historical black L10 runner remains the one uncertain diagnosis.

I inspected the before and after frames at HIGH in headless Chromium on Metal. Each sheet runs left to right through WebGPU 1× and 1.5×, then WebGL2 1× and 1.5×. These are crops or reductions of 1280 × 720 game-camera captures. L6 uses its own first-person lens. I hid the HUD for inspection. Raw frames, bot saves, logs and timing traces stayed in `test-results/p2/`.

## L4 plaza and L10 drums

![Civilian silhouettes, natural shotgun fall and controlled invalid portrait comparison](shading.jpg)

At L4 arrival, complete the quartermaster objective and watch the plaza from (−13.84, 4.28) around tick 603. Actors 19, 21 and 68 had 100 HP against a new 80 HP cap after arming. Raising the negative health deficit to 1.5 gave NaN in the pain channel. The packed portrait shares the body shader's instance attribute. Re-uploading the texture left the figures black. Replacing just the invalid portrait code in the same frame restored their colours.

`de8e59973` bounds health in the expression model and rejects non-finite samples before storing a held face for either crowd. The walker at the left of the plaza insignia and the group next to the van now show clothing and skin tones. The WebGL2 baseline lost almost the whole scene except the health bar. The plaza is visible again at both zooms. HP and combat rules are unchanged.

The old (1367, −65) shot predates the shorter road. I knocked down runners at both current stacks, (951, −65) and (1008, −65), in a multi-level replay. At +96 ticks the runner was lit in the original and updated builds. The nearer drums now cut away to reveal the fallen body. The last pair of rows deliberately supplies an invalid portrait to the runner at the first stack. It reproduced a black body on WebGPU and black scene on WebGL2. Both stayed lit after the guard. This proves containment of the shared failure mode. I could not establish that the intermittent historical L10 frame had the same input.

## L10 quarantine road

![Current open gantry and closed encounter fixture](gate.jpg)

The former (3010, 95) gate is now the warning gantry at (1480, 95). The current route has no mandatory stop there. `bf7906d99` paints the clear lane with forward chevrons and marks the solid post and effigy bases in yellow and black. A 110-tick eastward walk from x 1477 ended at x 1485.24 with z unchanged at 95. Aiming at z 91, 93.25, 96.75 or 99 deflected the courier by about 0.59 m.

The lower comparison stages a closed encounter using the save regression's gate and blocking face. `01ca1214f` replaces its little blue panel with a continuous red and white rail sized to the authored blocker. The rail disappears on opening. Hints measure distance to the face, so riders get the dismount action and walkers get the instruction to take down the infected along the whole span. The encounter still owns clearance. The live route gained no new blocker.

## L7 fallen runner and followers

![Near-side wall before and after the reveal](wall.jpg)

From (14.31, 9.16), the runner fell at (16.63, 8.50). Two collapsed-facade fragments blocked the camera ray ahead of the storefront. They were dressing, outside the regular building cut. The old subject also skipped zero-HP actors. `cf73901cd` includes wall-attached dressing in foreground tests and projects a wider, lower box for nearby fallen runners and followers. The reveal stays inside the 3.2 m melee neighbourhood for prone bodies and skips hidden actors. At both zooms the near pillar and framing clear, exposing the red figure on the dark road to the courier's right. The low kerb and rubble remain.

## L6 exit platform

![Rearward first-person view on the exit platform](exit.jpg)

The shortcut placed the walkers behind the courier but left their moving target back at (6, 3.5). They immediately walked away. `b4dcd6b01` restores the column target at the checkpoint along the tunnel centreline. Looking back after 150 ticks, the front walker moved from x 228.50 in the baseline to x 244.08 beside the leader at x 245.50. The distant group between the rails now passes close along the right side. The regression covers six retreat shortcuts and checkpoint restore.

## L5 lost survivor

![Seed 4 at the storefront before and after regrouping](escort.jpg)

I ran the complete L5 bot for seeds 1–5. On seed 4, Mia fled an attacker near (−43.24, 17.55). By bot step 4160 that immediate threat was gone. Combat near the stationary courier kept the old flight order alive until step 4264. Mia ran into another group, was grabbed and turned. `d34528428` returns unarmed followers to formation when their own immediate threat clears. Armed defence and planned column movement keep their existing rules.

I replayed both native saves at step 4320 in the game camera. Mia's gap fell from 8.30 m to 2.06 m. Her green bar and figure return close to the courier below the storefront. All five runs reached progression in each build. Real bites can still cost survivors, including on seeds 1 and 3.

| Survivors sheltered | Seed 1 | Seed 2 | Seed 3 | Seed 4 | Seed 5 |
|---|---:|---:|---:|---:|---:|
| Before | 5 | 4 | 4 | 2 | 4 |
| After | 4 | 4 | 3 | 5 | 5 |

## L7 rocket volley

![Game camera during the volley and after the flash clears](volley.jpg)

I timed `tools/destruction/perf.ts --collapse --webgpu --level=L7` at HIGH, seed 1. The standard measurement camera targets the apartment at (252, −5) with 600 MG shots and 20 rockets. The sheet separately shows the game camera during the volley and after 205 more ticks. The foreground vehicle, intense flash across the tracks and lingering fire remain on both backends.

The reported peak was 53 ms. My baseline reached 65.7 ms on the first rocket, two frames before collapse. In a separate instrumented pass, tracing the large road mesh alone took 15.9 ms on that frame. `f14cfd1c4` prepares an index for large static paving during district assembly and reuses the occlusion ray query with world-space hit conversion. Dynamic fragments still use their live mesh. The finite-ray test compares points, normals, finishes and short-range misses against the original raycast.

| WebGPU HIGH | Volley peak | Collapse window peak | Marks retained | Collapses |
|---|---:|---:|---:|---:|
| Original | 65.7 ms | 29.8 ms | 512 | 1 |
| Ground index | 43.5 ms | 14.3 ms | 512 | 1 |
| With rubble settling | 36.3 ms | 18.2 ms | 512 | 1 |
| Final rubble pass | 35.4 ms | 17.4 ms | 512 | 1 |

## Rubble at street level

![Street edge and vehicle clearance after collapse](rubble.jpg)

`a9e4efd35` checks the transformed debris footprint against walkable cells with a 0.4 m margin. Broken masonry that reaches a route settles on the local support under each end, including a change of height at a kerb. The collapsed shell also flattens at that edge. Chunks on movable furniture and wrecks stay inside the moving footprint. Collision and navigation stay unchanged.

After three rockets near (−12, −24.1), upright chunks at the edge of the storefront give way to low chips. The dark mound and fire behind them remain visible. At both zooms the courier's feet and the sedan's tyres sit on the pavement. With real vehicle physics and scripted throttle, the sedan travelled from x −17.10 to −12.27 at z −21.85. It followed the same path on both builds.

I transformed every detail and shell vertex of the nearby storefront to world space and compared the ones on walkable cells against paving height. In the baseline, 247 of 295 detail samples and all 310 shell samples stood over 5 cm high. After settling, 0 of 342 detail samples and 0 of 310 shell samples exceeded 5 cm. Maximum excess height was 2.3 cm for detail and 1.25 cm for the shell. These measurements cover the sampled street and the regression covers rotated, scaled placements with a raised kerb.

## Validation

- `npm run typecheck` passed, including the simulation configuration.
- ESLint on all 31 changed TypeScript files reported zero errors. Four existing function-length warnings remain in `tests/engine/save-progression.test.ts` at lines 309, 617, 958 and 1359.
- `npm run test:changed -- --base c385351f6` passed all 186 tests in 23 files on the final source. Focused emotion, face-life and infected-face tests passed 34 checks. Combat, fire geometry and blast-surface tests passed 11 checks. The L10 release test covered both quality tiers.
- The requested single combined architecture run passed 107 of 109 tests. Both failures were present in the starting sources. Combat imported facade damage while destruction imported combat for the fire cap. The shorter L10 road migration wrote three undeclared checkpoint fields. `87e1d4d87` moves the unchanged cap of 24 into explosion data. `e83c5ec38` declares the existing L10 owners of the entity list, field fire and vegetation fire. I then ran the package graph and typed runtime ownership scanners directly. They reported no package cycles and exactly L10 for all three fields, with no declaration mismatches. I ran the full architecture projects only once.
- `tools/qa/threat-audit.ts --levels=L4,L5,L6,L7,L8,L10 --maxWorkers=2` returned zero fail flags. All six skilled routes completed. The audit started at `d34528428` with both movement fixes. The later simulation edits expose the existing barrier bounds, record ownership and relocate the unchanged fire cap. No zombie stats, generation inputs, layouts or gameplay targets changed.
- The historical Mac headroom script was absent. I used local load and memory checks, one Vitest worker, and at most two headless GPU browsers. No pushes or deployment.

## For the TEST phase

Expect possible L5 follower position, combat and rescue outcome changes. Check other shared escort consumers, especially L8. L6 shortcut and restore coordinates change for debug starts. Normal L6 play and the presentation fixes should preserve the usual gameplay fingerprints. Run the central integration checks from the final commit, including the two corrected architecture guards.

```text
For the TEST phase (from `npm run test:changed -- --plan`):
- Vitest deferred: tests/shared/architecture/view-seams.test.ts, tests/shared/architecture/entity-fields.test.ts, tests/nightly/mission-interactions.test.ts, tests/shared/architecture/runtime-field-owners.test.ts, tests/shared/architecture/sim-seams.test.ts, tests/engine/tick-fields.test.ts, tests/levels/L10/retry-keeps.test.ts, tests/levels/L10/road-cutaway.test.ts, tests/levels/L10/road-joins.test.ts, tests/levels/seated-anchors.test.ts, tests/qa/invariants/waves.test.ts, tests/shared/render/face-life.test.ts, tests/shared/render/ground-cover.test.ts, tests/shared/render/infected-face.test.ts, tests/engine/l10-camera-framing.test.ts, tests/engine/world-systems.test.ts, tests/engine/combat.test.ts, tests/engine/missions.test.ts, tests/engine/ally-recovery-data.test.ts, tests/engine/civilian-fear.test.ts, tests/engine/figure-ai.test.ts, tests/engine/flashlight.test.ts, tests/engine/l6-gate-sequence.test.ts, tests/engine/l6-station-walls.test.ts, tests/engine/result-attribution.test.ts, tests/levels/l6-retreat-retry.test.ts, tests/shared/render/actor-skins.test.ts, tests/shared/render/blast-surface.test.ts, tests/shared/render/contacts.test.ts, tests/shared/render/courier-depth.test.ts, tests/engine/infected-ai.test.ts, tests/shared/architecture/level-owned-reads.test.ts, tests/engine/vehicles.test.ts, tests/engine/l4-contact.test.ts, tests/shared/architecture/level-rules-sentinels.test.ts, tests/engine/save-deferred.test.ts, tests/levels/checkpoint-walk.test.ts, tests/shared/render/vehicle-occupancy.test.ts, tests/shared/architecture/packages-and-cycles.test.ts, tests/engine/level-start-weapon.test.ts, tests/tools/playtest-marker-ring.test.ts
- Full suite needed: yes (src/sim/npc/defence.ts is imported by 156 tests; the 5 nearest run now)
- Architecture guards: yes (an import/export-from line changed (architecture guards read the import graph))
- Fingerprint levels: L1,L2,L3,L4,L5,L6,L7,L8,L9,L10
- Acceptance: levels among L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 whose fingerprints change
```

## Browser QA needed

Repeat the long, mixed-level L10 knockback sequence on the integrated build. If the intermittent silhouette returns, record the runner's packed variant, model, LOD and backend at impact and at +96 ticks. Verify a live mounted approach and release if a legacy save has an active roadblock. The closed comparison here used a staged encounter. Check the L7 volley on a second GPU under the same 50 ms budget.
