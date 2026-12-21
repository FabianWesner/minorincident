# Astra · batch 261 visual and feel QA

**Fixed** — Two progression faults and 17 P2 findings, including test-driver and reporting faults. The Northgate route now moves on from the approach marker. Stranded monkeys can climb over the primate house. The other player-facing fixes cover moving impact marks, the fire axe prompt, platform and boss ranges, music overlap and L10 radio continuity and timing.

**Open** — No confirmed P1 or P2 remains from the reviewed cases. Twenty of 40 baseline samples hit their time limits. L8 still needs a start-to-finish confirmation in one run, and the 7½ minute L10 clear remains unverified. The most useful polish work is the L8 cutaway, L9 bay visibility and L10's northern approach. L1, L3, L6, L7 and L9 made the strongest visual impression.

The baseline is the local QA build of PROD commit `a6a328f67`. The 40 baseline runs use headless Chromium and the repository's real keyboard and mouse driver. Headless Metal ran at most two browser contexts. Raw frames, logs, save inputs and temporary probes are local under `test-results/b261/`. References below are relative to that directory. The checked-in images are small contact sheets.

## Sampling and interpretation

HIGH ran first on both backends. HIGH WebGPU used the female courier at 1.5× and the campaign progression presets. HIGH WebGL2 used the male courier at 1× from fresh level select. LOW swapped the zooms and save conditions while retaining the characters on each renderer. L1 starts fresh in all cases. L2–L10 progressed runs used the game's per-level presets through campaign restore and Continue, with gear tiers 0, 1, 2, 3 and then 4. These were separate mortal samples. Every level has 1× and 1.5× frames on each renderer and quality. The driver also paused to compare zooms. In 45 of 1,132 comparison records the camera retained its previous zoom. I excluded those from zoom coverage. Each of the 40 runs still has confirmed frames at both zooms in its assigned quality.

The driver used the displayed objectives, the repository's street, search and escort routes, and keyboard and mouse controls. Routes evolved as driver faults were found. Results across columns therefore measure coverage, not relative difficulty or frame rate. A cap records the last step reached before the local sampling deadline. No goal or test limit changed. The matrix shows the last step or End, followed by deaths.

| Level | HIGH GPU | HIGH GL | LOW GPU | LOW GL |
| --- | --- | --- | --- | --- |
| L1 | End / 1 | End / 1 | End / 1 | End / 0 |
| L2 | bridge / 15 | bridge / 10 | End / 5 | bridge / 8 |
| L3 | End / 3 | End / 2 | End / 4 | End / 3 |
| L4 | key / 19 | End / 4 | hide / 9 | End / 5 |
| L5 | look / 10 | End / 4 | End / 0 | look / 5 |
| L6 | retreat / 4 | exit / 8 | exit / 7 | exit / 7 |
| L7 | End / 3 | corridor / 4 | corridor / 6 | End / 3 |
| L8 | escape / 1 | escape / 10 | escape / 9 | escape / 7 |
| L9 | End / 0 | End / 0 | End / 0 | End / 0 |
| L10 | End / 8 | mega / 19 | release / 11 | mega / 11 |

Of 40 full-start runs, 20 reached the end and 20 hit their sampling limits. Most HIGH samples allowed 7.7 minutes and LOW 6.6 minutes per level. L10 continued across 460 s sessions. The full route with the Northgate fixes and the later zoo checkpoints are separate from this baseline table. No baseline L8 run reached the APC from the start. L10 LOW GPU got to release twice and timed out on the second attempt.

The local baseline contains 2,979 JPEGs. Review used contact sheets plus selected full frames and sidecar traces. The 12,962 music samples had zero playback errors and none had three audible recordings. Of 6,124 LOW samples with a clock trace, 86 caught two decks above 0.01 gain, all within the scheduled transitions. The driver pressed G 246 times in the instrumented runs. I saw no burning actor still in the lured state. The independent weapon tests below exercised actual simultaneous ignition and luring.

### Alerts checked against playback

The automatic baseline logs raised 23 P2 alerts across 12 navigation pauses, eight ring pauses and three apparent freezes. Several repeat the same finding. Severity in the fixes table reflects the impact after review. The logs also recorded eight P3 external stalls. There were occasional frame spikes, including a 317 ms HIGH GL frame at L7 t3780 with a shader build. This capture pass cannot establish a frame-time budget.

- L5 LOW GPU t7496 (−39.1, 40.1) shows a fence between the player and the search target. The column rounded it by t7923 and reached the metro with no death. L6's rest is longer than the 20 s alert. Both LOW runs reproduced the old exit marker at t17636 (243.5, 14.7) and t19402 (243.4, 14.6).
- L7 LOW GL t382 (272.5, 14.9), `*-enemy-frozen.jpg`, showed #58 waiting on a ground slam. The extended recovery matched the knockdown guard through t433. It charged and had moved 5.6 m by t658. L8 `latezoo` t16291 (38.7, 41.4) showed zebra #49 recovering, losing health and moving by t16307. The same animal moved after t14624 in `monkey`. No permanent stall in these cases.
- L8 LOW GPU t13283 (−46.7, −27.2), `*-stuck-navigating.jpg`, shows a live lion fight. The courier advanced into the pen and died in combat. Separate mortal checkpoint runs covered the zebra, gorilla, elephant and APC. The elephant yard cutaway in `latezoo/captures/*-t23569.jpg` disappears when the camera clears the roof. Full-resolution captures stay local.
- The host was muted. Music checks use playing media, playback clocks, bus gains and transitions, supplemented by the deterministic audio tests. They cannot establish subjective mix quality. The fixed L6 replay `fade6` sampled 60 times with one two-deck crossfade. In the full fixed replay `northgate2`, four of 209 samples caught a fade, all inside a scheduled window. The finale's `tension-L7` is the registered Metalmania recording.

## Visual verdicts and play feel

An issue tick is the observation. A saved JPEG can follow several ticks later, as shown by its JSON sidecar. In the table, H and L identify the HIGH and LOW run folders. GPU means WebGPU, GL means WebGL2. For example H GPU L1 t952 is `high-webgpu-L1/captures/*-t952-high-z1-5.jpg`. The two columns of the contact sheets show separate moments.

| Level | Is it stunning? | What I saw and what is missing |
| --- | --- | --- |
| L1 | Yes | At H GPU t952 (−38, −37.6), the flowers and raking shadows frame the depot. The clinic at t4423 (66, −12.6) reads instantly on both tiers. The face is tiny at 1×. The swinging door left marks suspended in space, fixed below. |
| L2 | Yes on the ride | H GPU t2246 (−34.3, 30.4) and t3130 (−43.6, −30.1 at the market) show a convincing scale change from street to fire engine. LOW keeps the red reflections. The dispatch cue and missing panel impacts are fixed below. The crowd on Elm still makes a very sharp difficulty spike after the ride. |
| L3 | Yes | H GPU t791 (−138.4, −8.7) and t9173 (126.6, −12.7) show the police lights and the approach opening up. At t11758 the army ring survives the camera pullback. Repeated stretches of road between landmarks feel long. No visual blocker found. |
| L4 | Yes at the turn | H GPU t11910 (−3.5, 24.8) shows the street filling. H GL t9041 captures the escape around the truck. The wave has real weight, but when the horde closes the courier can vanish among the heads. The stationary pursuit was a driver fault. |
| L5 | Close | H GL t9599 shows a burning wreck and the chase in the same frame. The first rescue reads well. Once the guidance goes away by design, a second voice can be hard to place. H GPU t5105 (−57.6, −16.8) and t9678 (−20, 46.4) show trouble keeping survivors in sight. The false ring distance was a reporting fault. |
| L6 | Yes in the tunnel | The lamp and wet tracks carry the scene. The axe at `metro` t8435 (142.6, 16.3) has weight. Faces get very close in a crowd. The first turn, rear-guard text, music transition and exit marker are covered below. |
| L7 | Yes | H GPU t8079 and t8324 (−25.2, 52.9 at the bus) show burning pavement, scattered parts and a legible boarding circle. Tracking the last walker among the flames is difficult at 1×. The apparent freezes were checked against attack and movement traces. |
| L8 | Yes in the habitats | H GL t8458, t15659 and `latezoo` t16394 show distinct pond, lion and zebra fights. The monkey stall was real. The elephant yard cutaway leaves a dark rectangle at t23569. The building returns at t24186. This is a visible shadow under the hidden roof, a polish issue. The APC queue in `board8` t26289 cleared and departure finished in 19 s from the escape-route checkpoint. |
| L9 | Yes | The windshield against the evening skyline, cracked glass and cut to the bridge at H GL t6373 (483.5, 1.7) work on both renderers. The round red splats look like dots at speed. LOW GPU circled the bay longer. At t10380 (454.8, 0.3) a close obstruction fills the windshield for one sample. The gate is visible again by t10750. The vehicle crossed at t12178. Cause unconfirmed. |
| L10 | Yes in the finale | The warning rings remain visible at H GL t32858 and the release at H GPU t42668 (1802.3, −27.7) gives the fight a clear ending. On the north road the convoy is out of sight. The spoken cues now arrive in order, but the ride is still fast. On foot the empty stretch is more obvious. The caption, NPC and range findings are below. |

![L1 to L5, HIGH on the left and LOW on the right](streets.jpg)

![L6 to L10, HIGH on the left and LOW on the right](escape.jpg)

## Reproductions and fixes

| Priority | Observed on batch 261 | Cause and check |
| --- | --- | --- |
| P2 | L1 depot t4, three hits around (−37.1, −39.46), `before-webgpu-high-3.jpg`. The open doorway still carried the chips. | `af6f9d228` tracks the struck leaf's transform through swings, slides and level of detail changes. For loose objects, drop the mark when the mesh disappears. Repeated the 65° sweep on both renderers and qualities. The left mark moved from (−37.47, 1.22, −39.46) to (−36.84, 1.22, −38.56). |
| P2 | L2 t61, engine at (−68.8, 36.7), `before-truck-1.jpg`. Four straight panel hits produced zero marks. | `07affce0e` registers the live shell before adding riders and prompts, excluding the active vehicle from hatch fire. Four marks remain on the panels at t1831 and t1873 after turning to (−66.84, 32.17). Hidden or replaced shells discard their decals. |
| P2 | L2 t199 at (−74.29, 47.10), `rack/captures/campaign-L2-t199.jpg`. “Take the fire axe” persisted after pickup. | `6d7c10752` uses the existing dispatch timer once equipped. `dispatch/captures/campaign-L2-t768.jpg` shows the countdown. No change to alarm or ride timing. |
| P2 driver | L2 t1219 (−72.4, 45.2), `high-webgpu-L2/captures/campaign-L2-1219-stuck-navigating.jpg`. The driver waited for a map pin beside the rack. | `bb638d3b0` uses the visible axe cue. Repeat reached it by t119. Separate copy correction `ccba02b35` names the market doors on retry, found by inspection. |
| P2 driver | L5 t10799 (−8.4, 47.9), `campaign-L5-10799-stuck-at-ring.jpg`. The report claimed “undefined m” at a ring during street exploration. | `b6a531d7e` reports the distance used to classify the stop and distinguishes a navigation target from a displayed ring. Same alert thresholds and severity. |
| P2 | L10 t42410 (1801.16, −28.70), `high-webgl2-L10/captures/campaign-2-L10-t42410.jpg`. “Kill the Mega Alpha · 2 m” measured the console. | `a1b4cf878` suppresses range for the kill objective only. The console ring stays. Staged hold → kill → release at the same point showed 2 m → no distance → 2 m. The older v2 fixture failed restore, so the HUD check used staged mission flags. |
| P2 | L10 t15601 near (1400, 45) and t17065 (1547.4, 95), `ride/ride-t17065.jpg` and `ride.log`. Sam spoke after Reyes took over at the hangar. | `cf8b79036` uses the registered Reyes alternatives, including both road calls. Replayed with Sam absent and tested both rosters. |
| P2 | L10 t17401 (1596, 91), `ride/ride-t17401.jpg`. Convoy dialogue played after the road warning. The northern route also showed the line away from the convoy at t22032 (1535.3, 41.2), `high-webgl2-L10/captures/campaign-L10-t22032.jpg`. | `7a0dc18a5` and `ce0b430cb` retime the approach, clarify the courier's reply and play the field log over radio. See the controlled replay below. |
| P2 driver | L4 t11910 (−3.5, 24.8), `high-webgpu-L4/captures/campaign-L4-key-t11910-high-z1-5.jpg`. The driver planted its feet to fight during the siren pursuit and lost 19 attempts. | `1fdbfe18f` keeps moving for the key. HIGH WebGL2 reached the truck, ran for cover at t9041 and finished after four deaths. |
| P2 driver | L6 t8123 (−14.2, −16.7), `high-webgpu-L6/captures/campaign-L6-8123-stuck-navigating.jpg`. The camera looked straight into a corner. | `d68b13013` picks up the lamp and uses the first-person heading for movement. Repeat reached x200.8 by t10126. The earlier 20 s alert at t1215 (3.8, −0.3) records the scripted shelter rest. |
| P2 | L6 t11371 (161.3, 17.1), `metro/captures/campaign-L6-t11371.jpg`. Covering the rear showed the 81 m distance to the exit. | `459df48b4` hides the exit range during temporary rescue and rear-guard tasks. Staged `hud6-rear.jpg` and `hud6-continue.jpg` confirmed it returns on resuming the route. |
| P1 | L6 t23524 (244.1, 15), `high-webgl2-L6/captures/campaign-L6-23524-stuck-at-ring.jpg`. The marker stayed at the bottom of the stairs, “1/1 out · 0 m”, to the end of the run. | `844a33b42` advances the fixed landmark once the courier lines up after an off-centre approach. Physical input from the exit-platform checkpoint finished in 14 s with no flags. |
| P2 | L6 t2002–2191 (3.8, −0.3), `high-webgl2-L6/captures/campaign-L6-t2191.jpg` and the matching deck trace in `log-campaign.jsonl`. Tension and calm were both audible for over three seconds at the breach. | `e9ac41037` reverses a crossfade within the original time window. A reversal held both tracks at partial gain while awaiting the next bar. The new clock test heard both tracks after the old deadline before the fix and only calm afterwards. |
| P2 audit | L7 t3390 (203.1, 15.6) and t4291 (272.1, 15), HIGH WebGL2 `*-enemy-frozen.jpg`. The audit accumulated samples through gaps and reported inaccurate durations. | `539d8c87a` counts consecutive observations with a tick floor and records attack phase. #58 moved by t3484. #59 took damage at t4042 and died by t4414. In `alpha/captures/campaign-L7-4371-enemy-frozen.jpg`, #108 had moved nine metres across a sampling gap, roared and resumed by t4396. |
| P1 | L8 t14438 (−12.8, 24.4) and t18088 (−6, 20.2), HIGH WebGPU `*-stuck-*.jpg`. Kill monkeys 5/7 stayed at 0 m with the courier at full health until the cap at t27402. | `6a3bd3b77` recovers the two flankers behind the primate house. Slots 0 and 4 had landed at (−19.31, 14.43) and (−19.31, 13.48). They kept grabbing through cover. When stalled and out of sight, they can now climb to the roof and take the existing drop into the yard. |
| P2 driver | L2 main road retries, H GPU t14716 (2.8, 30) and 15 deaths without a crossing. | `88d25aa89` uses the existing complete bot's Maple curb on repeated deaths and swings at a lone pursuer in axe range. LOW GPU t16972 and t17132 show the south gate and crossing after five deaths. |
| P2 driver | L6 unarmed route at t54000 (4, 14.2), `maneuver.log`. Both tiers timed out at 900 s, 22 deaths. The ordinary fighting and evasion policies timed out too. | `596fbf388` stops backing away beyond melee range, takes the inside bend and covers the front of the column. Both reruns reached the result in 408.72 s with 17 deaths and one rescue, only fists used. Same 900 s limit and mortal rules. The separate kick-only column diagnostic still failed at 900 s. |
| P2 driver | In the full L6 replay, `northgate/captures/campaign-L6-17958-stuck-at-ring.jpg` at (249.2, 14.9), the marker had advanced, but the driver stopped 0.87 m short. | `dd5314644` brings the exit stop inside the 0.6 m threshold. The LOW `stairs` checkpoint finished in 14 s. The full LOW `northgate2` replay finished in 234 s with only the shelter wait flagged. |
| P2 | After retiming the events, L10 t17179 (1570.4, 51.9), `road10/captures/*road-t17179.jpg`, still showed the fields instead of the convoy. | `6d236a120` trims five road captions to fit the real reading queue. Tested the HUD schedule with and without Sam, then repeated the ride from cure-corridor. |

![A door sweep and the moving engine before and after the fixes](impacts.jpg)

![Subway steering, lamp, axe, stalled marker and the replay through to the street](metro.jpg)

In a separate arena-monkey checkpoint replay I set up the two remaining enemies west of the house and stood still at the centre. Before the fix they remained at x−19.37 for the entire 960 ticks. In the repeat at t11558 they were at (−4.99, 17.42) and (−12.53, 22.8), both taking damage and throwing debris. The unguided checkpoint replay had also got through when the flankers landed clear of the house.

![Primate yard, original stall and controlled replay at identical ticks](zoo.jpg)

### Convoy to crater

The trucks and the warning are about 21 m apart. On a motorbike there are only about 2½ seconds to connect them. The handset started before the gate turn and repeated as soon as the bike arrived, pushing the queued lines back. It now starts at the handset. The two short replies reserve 105 and 150 ticks. The herding observation comes after the warning. No braking, forced camera change, pause or map edit.

The step-controlled complete bot repeated the same ride. The convoy event moved from t17397 at x1595.85 to t17069 at x1548.02. The warning stayed at t17217, x1571.15. The first rim call landed at x1600.03. Both runs arrived at x1673.23, z95.42 at t18673. Those are event times. In the first physical replay the reading queue still held the earlier field call on screen at t17179. The convoy caption was visible at t17647, well past the trucks.

The final physical replay shows “Convoy 7” at t17168 (1569.6, 49.5), the warning at t17371 (1578.7, 79.7) and the reply at t17496 (1579.1, 80.5). The HUD retains its minimum reading time. The northern approach still spends time turning at the barrier. This is the least convincing angle on the convoy.

At 60 ticks/s the HIGH GPU run reached the console hold at t25700 (7 min 8 s), released at t42328 (11 min 45 s) and reached credits at t46485 (12 min 55 s). With eight deaths, including seven in the second session, it does not demonstrate a 7½ minute clear. The closing fight accounts for most of the extra time. No encounter, enemy stats or camera speed were adjusted.

![First event fix above and final visible captions below](road.jpg)

### Hits, lure and debris

The isolated weapon scenes use scripted input frames and the real combat system. The first six tiles are HIGH WebGPU, male, followed by LOW WebGL2, female. Gear tiers 0 through 4 were assigned in weapon order. The axe took the left arm at t8 and landed a head blow at t38. Shotgun hits separated a leg at t8 and arms at t39 and t69. The nail pinned the runner to the wall. A rocket blackened the ground and threw debris without blanking the whole frame.

The lure ran from t3 to t303. Seven runners followed it before firing. At t55 five were burning and two were still lured. By t109 all seven were burning, four through spread, and none was lured. The corgi remained in follow. This causal check supplements physical G input during the campaign.

![Matching weapon sequences at both settings](effects.jpg)

At the L7 bakery (−12, −24.1), the HIGH GL street probe shows the intact storefront at frame 3, a breach at 56, a second impact at 70 and collapse at 124. These are render frames from `../scenery/street*.jpg` with the simulation paused. The scene uses the rocket explosion path with actor damage disabled.

For the stress pass I staged repeated rocket damage to roadside placements and ran the unmodified completion bot. The engine passed 29 collapsed placements in the L2 test area and reached the market doors at t3121. L7 had 23 collapsed placements. The evacuees passed the burning wrecks and reached departure by t5101, with detached parts visible in the road. No sampled navigation cell changed. The staged damage isolates path clearance and does not model a survivor standing in a live damaging blast.

![Fire engine and evacuation group crossing damaged streets](rubble.jpg)

## Validation

| Check | Result |
| --- | --- |
| `npm run typecheck` | Both TypeScript projects passed. |
| ESLint on all 34 changed TypeScript files | Zero errors. Three function-length warnings in the L10 camera suite, `look` and `runSession`. The first lint pass also flagged size errors. `25768ebb4` and `c11df6771` extract the vehicle and monkey helpers. |
| Focused Vitest, default project, one worker | 66 passed in 10 files. Seven changed test files, the QA driver tests and the L8 landing and perched-drop tests. |
| Architecture project, once | 106 passed in 11 files with a 7 GB heap and one worker. |
| Threat audit, seed 1 with additional scheduled seeds | All 30 stages merged, zero fail flags on L2, L4, L6, L8 and L10. The combined job exceeded the 600 s command limit. Four sequential shards with two simulation workers each finished in 187, 251, 258 and 199 s. All skilled runs completed. L2 and L6 passive runs completed. L4, L8 and L10 passive runs reached their observation limits. Local receipt in `merged/audit.json`. The audit preceded the final two helper extractions. |

### Browser QA needed

Repeat a continuous L8 escape through APC departure, the L9 bay turn and the L10 northern route from the hangar on the integrated build. Check the L6 off-centre approach on both sides of the escalator. Listen to the score on speakers through the breach, pause, recovery and release. Browser audio evidence here was instrumented. No push or deployment.

### Integration handoff

The L2 export makes the plan conservative. I expect the L2 HUD and route observations, L6 guidance and unarmed path, L8 stalled pack recovery and L10 story counters or subtitle snapshots to be the most sensitive comparisons. Check changes against the original criteria. The full suite, fingerprints and native acceptance are deferred to integration. The following block is verbatim from the plan against `a6a328f67`.

```text
For the TEST phase (from `npm run test:changed -- --plan`):
- Vitest deferred: tests/levels/L2/nozzle-grip.test.ts, tests/levels/L2/truck-drive-smooth.test.ts, tests/levels/L8/arena-awareness.test.ts, tests/levels/L8/arena-landing.test.ts, tests/levels/L8/arena-open.test.ts, tests/levels/L8/arena-retry-reset.test.ts, tests/levels/L8/elephant-body.test.ts, tests/levels/L8/entry-straggler.test.ts, tests/levels/L8/flamingo-dive-lane.test.ts, tests/levels/L8/flamingo-flight-census.test.ts, tests/levels/L8/flamingo-reeds-clear.test.ts, tests/levels/L8/lion-pressure.test.ts, tests/qa/invariants/escape-waves.test.ts, tests/qa/invariants/waves.test.ts, tests/shared/render/contacts.test.ts, tests/tools/playtest-mount.test.ts, tests/engine/missions.test.ts, tests/shared/architecture/view-seams.test.ts, tests/shared/architecture/level-rules-sentinels.test.ts, tests/shared/architecture/entity-fields.test.ts, tests/engine/civilian-fear.test.ts, tests/engine/flashlight.test.ts, tests/engine/l6-station-walls.test.ts, tests/engine/save-deferred.test.ts, tests/engine/weapon-story.test.ts, tests/levels/l6-first-person.test.ts, tests/levels/l6-retreat-retry.test.ts, tests/levels/object-collision.test.ts, tests/shared/render/ground-cover.test.ts, tests/shared/architecture/runtime-field-owners.test.ts, tests/shared/architecture/sim-seams.test.ts, tests/shared/architecture/packages-and-cycles.test.ts, tests/engine/world-systems.test.ts, tests/engine/save-progression.test.ts, tests/shared/district-gameplay.test.ts, tests/engine/corpse-detour-hold.test.ts, tests/engine/sim-speed-equivalence.test.ts, tests/levels/checkpoint-walk.test.ts, tests/levels/L8/retry-placement.test.ts, tests/levels/optional-weapons-guaranteed.test.ts, tests/nightly/mission-interactions.test.ts, tests/tools/headless-controls.test.ts, tests/tools/headless-levels.test.ts, tests/tools/headless-session.test.ts, tests/engine/infected-ai.test.ts, tests/engine/l4-contact.test.ts, tests/engine/l8-uat-1212.test.ts, tests/engine/level-start-weapon.test.ts
- Full suite needed: yes (tools/qa/acceptance/levels/L6/fists-route.ts is imported by 108 tests; the 1 nearest run now)
- Architecture guards: yes (an import/export-from line changed (architecture guards read the import graph))
- Fingerprint levels: L1,L2,L3,L4,L5,L6,L7,L8,L9,L10
- Acceptance: levels among L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 whose fingerprints change
```
