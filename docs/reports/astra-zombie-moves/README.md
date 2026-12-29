# Infected attacks and pack behaviour

[Watch the reel](reel.mp4) · [Contact sheet](contacts.jpg) · [Body masks](masks.png) · [All IoU tables](silhouettes.md) · [Missing arm](one-arm.jpg)

## Standing attacks after the batch251 merge

The 41.25-second reel uses the game camera at zoom 1 on WebGPU HIGH. The first 11.25 seconds show the nine named standing techniques from the front, side and back. The next 30 seconds follow six live pursuers. The wide arrival shot switches to a centre crop after two seconds. The fight runs continuously and the camera zoom setting stays fixed. The gallery was sampled at 20 fps and the fight at 12 fps, with a 60 fps output time base.

The [standing pose keys](../../../src/render/characters/motion/strikeKeys.ts) control the pelvis, twist, bend, gaze, lead step and direction of each arm segment. The [rig solve](../../../src/render/characters/motion/standingStrike.ts) follows the normal foot contacts. It raises the shoulder on high swings, shortens weight transfer when a planted leg reaches its limit, and places the wrists against the courier or a nearby solid. A runner already taking a stride uses its existing footwork. A stationary attacker lifts, advances, plants and returns the lead foot. The pose mirrors onto the surviving arm. Idle injury and fire gestures yield during an attack so they cannot override the hand placement.

The wind-up peak falls on the nearest tick to 56% of the actual warning. The individual timing variation operates on either side of this peak. Contact remains at the gameplay deadline. LOW refreshes the key poses even when the previous crowd frame would otherwise be reused. This round changes rendering only. The merge took local main's `base.json` for the orchestrator to re-record.

| Move | What to watch for |
| --- | --- |
| Reach | Arms open high, then stretch above a long forward step. The hands close as the shoulders pitch down. |
| Rake | One shoulder winds back, the leading arm crosses the body and the hips turn past the target. |
| Overhead claw | Both hands rise above the shoulders with the back arched. Knees fold under the downward strike. |
| Shove | Elbows draw behind a squat. Hips and both palms drive forward together over a straightening rear leg. |
| Bite | The arms draw in, the head darts down and out, then pulls back to one side. |
| Stumble | Weight spills sideways over a catching step. One hand drops toward the ground as the other trails behind. |
| Flail | The arms trade the high position as the shoulders roll and the head shakes. |
| Howl | The chest opens, the head tips back and the arms spread low. |
| Shriek | The knees stay folded and the elbows spread with the hands beside the head. |

### Local visual review

**No pair failed the silhouette check.** Each renderer and tier had 36 pairs × 3 facings × 2 keys. The highest single IoU across all four captures was 0.778. The [tables](silhouettes.md) give the method and all 864 scores.

From behind, the claw and bite still share a round back at impact. The claw's two raised wrists are the earlier cue. From the front, the elbows make the shove and shriek wind-ups look alike until the shove steps out. From the side, the far arm sometimes disappears behind the head on reach and flail. Overlapping runners can hide these cues. I could see different attacks in the pack, with occasional simultaneous moves from different runners.

I reviewed the game-camera captures from both APIs and both tiers on this Mac, including WebGPU. The missing-arm fixture uses a left-arm cut and a matching loose piece. The right arm stays active, the detached arm keeps the infected tint and the cut is dark red. The shoulder still shows a narrow projecting sleeve edge in some views. The [examples](one-arm.jpg) show the claw wind-up, rake contact and flail contact on WebGPU HIGH. WebGL2 LOW also rendered the cut and piece.

### Local checks after the merge

- All 107 tests passed across 16 files, covering the infected and combat engine tests, standing keys, contacts, actor skins, infected albedo, loose parts and combat motion. Both TypeScript projects passed. The error-only lint ratchet found 0 errors and 119 warnings.
- The six-runner WebGPU HIGH fight used seed 1 and a stationary invulnerable courier. Each runner used six moves. The 360 video samples captured 169 starts, 26–30 per runner, with zero immediate repeats by an individual.
- The live foot check sampled all 1,800 ticks. Among 21,746 consecutive heel or toe pairs within 15 mm of the floor, one moved more than 15 mm horizontally. That 16.64 mm movement occurred on runner 3 during a fast turn into a shove at sample 96. I saw no sustained slide. The maximum height of the lowest sole during an attack was 6.10 cm, during the running reach. The smallest live wrist-centre distance to the courier's centre was 48.56 cm.
- The separate contact fixture places a thin rotated panel in front of one figure, the courier at ring distance in front of another and leaves the third clear. It samples both hands every tick on the first two figures. These measurements cover the wrist joints and sole probes. Fingers, hair, loose clothing and the courier's backpack can extend past those probes. At the edge of melee range a short rig can also show daylight between fingers and clothing.

| Contact fixture | Wrist samples | Minimum wrist gap to panel | Minimum wrist gap to courier radius | Near-floor pairs | Peak horizontal drift |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU HIGH | 2,696 | 16.10 cm | 14.00 cm | 6,378 | 0.034 mm |
| WebGL2 LOW | 2,696 | 16.10 cm | 14.00 cm | 6,366 | 0.035 mm |

The campaign, minute-long comparisons and original four-way pack matrix below are historical results from the accepted simulation work. Round two used local checks only.

## What changed in a fight

We ran the same minute in the horde arena on batch249 (`f7310f8b7`) and with the new simulation (`37e3f8b86`). Six runners start four metres from a stationary invulnerable courier, seed 1. The probe counts telegraphs, and computes population variance within the pooled sample of each attacker's consecutive start intervals. There are 60 ticks per second.

| Measure | Batch249 | New |
| --- | ---: | ---: |
| Distinct moves per runner in one minute | 1 | 6 |
| Attack starts across the pack | 389 | 349 |
| Consecutive repeats by the same runner | 383 of 383 | 0 of 343 |
| Mean windup, ticks | 21.00 | 25.17 |
| Windup variance, ticks² | 0 | 9.31 |
| Mean start interval, ticks | 54.05 | 60.26 |
| Start interval variance, ticks² | 0.36 | 24.88 |
| Start interval standard deviation, ms | 10.0 | 83.1 |

The pack started 10.3% fewer attacks in this stationary test. Damage per contact stayed fixed. The scene does not measure campaign survival or kiting pressure.

## Move clocks

The common standing set goes to runner, sprinter, brute, riot, bloated, firefighter, hazmat, armored, butcher and nurse. Crawler and screamer have their own pair. The Alpha family and zoo animals retain their existing special move lists. The table gives base ticks from [motionTimings.ts](../../../src/data/motionTimings.ts) and base HP per hit before existing mitigation, status and guard rules.

| Move | Who uses it | Selection cue | Windup | Active cap | Recovery | Damage |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Reach | Standing | Moving victim or beyond 1.65 m | 21 | 30 | 33 | 10 |
| Rake | Standing | Behind victim or down to one hand | 21 | 30 | 36 | 10 |
| Overhead claw | Standing | Cover, counterattack or butcher | 29 | 16 | 34 | 10 |
| Shove | Standing, both hands | Shield, brute charge or swinging victim | 23 | 14 | 31 | 10 |
| Bite | Standing | Clear within 1.45 m, especially from behind or holding. Forced without hands | 24 | 18 | 32 | 10 |
| Stumble | Standing | Below half health or missing a part | 27 | 28 | 38 | 10 |
| Flail | Standing, usable hand | Burning | 22 | 26 | 35 | 10 |
| Ankle grab | Crawling, usable hand | Moving victim | 22 | 90 | 35 | 10 |
| Ground snap | Crawling | Injured or behind victim. Forced without hands | 26 | 82 | 39 | 10 |
| Howl | Screamer | First alarm and alternate calls | 48 | 1 | 300 | 0 |
| Shriek | Screamer | Alternates with howl | 55 | 1 | 300 | 0 |

- The weighted draw uses the stable agent key, world seed and attempt number. It excludes the last technique when another is eligible. A missing arm selects the surviving side. The existing two-leg loss rule switches the repertoire to ground moves. A healthy runner chasing a moving or distant courier uses reach and rake to retain the full closing window.
- Each type keeps its warning floor, including 48 ticks for a brute and 60 for a bloated zombie. Individuals add 0–3 ticks outside pursuit and calls. The telegraph and the rig share the actual deadline. The gather can vary in phase, but the strike reaches its contact pose at that deadline and holds through travel.
- Active time bounds a single attempt. A hit consumes it immediately. Runner lunges get at most 30 ticks, crawler grabs use the ground caps and brute charges keep a 120-tick travel budget. Stationary attacks resolve once. Reach, line of sight, solid props and height are checked at impact.
- The vision brain uses move recovery and a 54-tick minimum start interval. The archetype brain keeps its existing 60-tick cooldown after the motion, 300 for calls. A butcher can chain up to three attacks with both hands. The pose releases within 42 ticks even on a long scream cooldown. Signature charge knockback, grabs, toxic aura, death blast, nurse revival and prop strikes retain their rules.

## Pack rules

- Runners and sprinters use their recovery to walk around the courier toward an open flank. This needs another pursuer, clear navigation and body space, a slow courier and no focus order. The existing ring and chase steering handle longer distances.
- At the end of recovery a pursuer can hold 13 ticks for an approaching ally or feint for 9 ticks with a nearby ally. A frontal melee windup can draw a 10-tick backstep. A visible fall within 2.8 m can make an uncommitted pursuer recoil for 9 ticks. A 90-tick lockout limits repeated startles and evasions.
- A downed or rising courier cannot draw a fresh ordinary strike. Existing commitments still resolve under the original guard. Knockdown, get-up, stand protection, damage scaling and the original attacker's hold distance are unchanged.
- Stable gait variation changes drag and torso roll. Arm targets are solved from each rig's bones above the grounded locomotion layer. The same simulation drives both graphics tiers.

## Original matrix and updated bench replay

The first gallery used headless WebGL2 on Metal, seed 1. All four 360-frame pack histories matched byte for byte, including positions, states, attack IDs and choices. Each runner showed six moves, with 26–30 starts per actor, 169 total and zero immediate repeats. Different actors can still choose the same move. The gallery forces poses for comparison, including burning motions on rigs that normally resist fire.

Across 25,304 consecutive heel or toe sample pairs within 15 mm of the floor in the stationary gallery, peak horizontal displacement was 0.72 mm on HIGH and 1.51 mm on LOW. The lowest sole was 1.81 mm below the plane. This checks planted poses on level ground. The current moving pack measurements are above.

The supplied screenshot hides part of the zombie's feet behind the bench back. A single projection cannot determine penetration. After the merge, two 180-tick pursuits past a solid `prop.bench` reproduced the occlusion. The bench stayed fixed. None of the 1,440 rendered heel and toe samples entered its navigation hull.

| Approach | Closest body edge | Closest heel or toe | Attack ticks |
| --- | ---: | ---: | ---: |
| Across | 5.0 cm | 23.5 cm | 87 |
| Along | 7.5 cm | 20.8 cm | 66 |

## Original campaign and regression checks

The shared runner used Linux x64 and Node v26.0.0. The simulation checks used seed 1 unless a multi-seed audit is specified.

| Check | Result |
| --- | --- |
| TypeScript and lint | Both TypeScript projects passed. The error-only ratchet counted 0 errors and 118 existing warnings across 2,607 files. The warning ratchet passed. |
| Default and batch | Before the trail fix, 248 files yielded 1,095 passes, 1 skip and 5 timeouts. All five timed-out files passed with one worker and the original limits. Save progression needed a separate run (26/26). This gives 1,100 passes with 1 skipped across runs. After the fix, 26/26 focused tests passed in group walk, follower join, L8 retry placement and infected moves. |
| Architecture and fixtures | 13 files, 109/109 passed with one worker, both before and after the trail fix. |
| E07 wrapper | Typecheck and lint passed. The budgeted default test command stopped after 240.5 s against its 240 s limit. The full suite above ran separately. |
| Simulation fingerprints | Recorded the raw HIGH fixture on Linux, 30 cases and 1,962 rows. On final source, `--strict-full` matched 30/30 and the newly recorded JSON matched the committed fixture byte for byte. |
| Complete bot | 10/10 levels completed, including L6 in 183.70 s without a death. Three deaths across the campaign, zero collision failures. L8 also finished on the final trail rule in 438.40 s with two deaths and zero collision failures. |
| Threat audit | Zero audit fail flags across the original L1–L7 and L9–L10 runs and the L8 rerun. L5-05 averaged 3.025 starts/min over its ten seeds against a floor of 3. |

### L8 escape

The original full audit flagged followers 7, 29 and 34 once each in the escape step and again in the breached phase. The failed passive samples measured about 4.50–4.55 m/s against group medians around 4.77–4.80 m/s. Skilled play had no follower flags. An isolated experiment matching the courier's speed abruptly once in formation moved six failures to the skilled route. That experiment was discarded.

The [shared controller](../../../src/sim/followers/controller.ts) now matches the moving trail inside the formation and adds the existing catch-up ramp continuously as the gap widens. The authored speed limit still applies. Only a moving trail with a courier speed rule and a catch-up ramp uses this branch. Among the current plans only the zoo escape combines them. No level data, combat stats or audit thresholds changed.

The six-stage L8 rerun on the change in `20b364317` had **zero follower flags** on both routes across seeds 1–3 and **zero audit fail flags**. The raw skilled trace still lists a tunnel-breach wave with no attack in 20 s, also present before the fix. The audit scores the passive wave, whose first attack arrived in 9.88 s. The full campaign suite and ten-level audit were not repeated from scratch after this change.

### L6 unarmed

The existing L6-13 fixture did **not** finish within 900 seconds. Fighting, evasion and local avoidance timed out with 46, 30 and 21 deaths respectively. In the local-avoidance trace, 423 of 450 two-second samples were in retreat. At tick 3,600 the courier was at (5.3, 14.7) and the leader remained at (6, −2). She was just west of the leader and outside the protection radius while the column was under attack. Each death took her back to the abandonment checkpoint.

A [supplemental playthrough](../../../tools/qa/acceptance/levels/L6/unarmed-column.ts) takes the inside of that bend, moves a few metres ahead of the leader and kicks at pursuers. On both HIGH and LOW it finished in **208.42 s** with two deaths, nine knockdowns and zero rescued. It used the mortal seed-1 campaign, ordinary inputs, the same time limit, only fists and kick offered, and only kicks used. No health writes, warps or objective skips. This demonstrates a playable unarmed route. It leaves the original acceptance result open.

## Reproduce

From the worktree root, run the commands sequentially. The encoder uses FFmpeg, ImageMagick and the macOS Arial Bold font. The actual renderer and tier are checked at load. The gallery throws on a renderer fallback. Raw frames, joint samples and machine-generated tables stay under `test-results/astra/`.

```sh
export SCENE_PORT=37231 E2E_UNITS=1
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/poses.ts high webgpu --full
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/poses.ts low webgpu
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/poses.ts high webgl2
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/poses.ts low webgl2
for run in webgpu-high webgpu-low webgl2-high webgl2-low; do
  npx tsx tools/qa/zombie-moves/masks.ts "$run"
done
for mode in --contact --cut; do
  sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/poses.ts high webgpu "$mode"
  sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/poses.ts low webgl2 "$mode"
done
npx tsx tools/qa/zombie-moves/contacts.ts webgpu-high
npx tsx tools/qa/zombie-moves/contacts.ts webgl2-low
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/reel.ts high --webgpu --pack --z1
npx tsx tools/qa/zombie-moves/check.ts --webgpu
sh tools/qa/zombie-moves/encode.sh
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/bench.ts
```

For the original twelve-rig matrix run `reel.ts high` and `reel.ts low` through the same browser lock, followed by `npx tsx tools/qa/zombie-moves/check.ts`. The one-minute fight probe is `npx tsx tools/qa/zombie-moves/probe.ts`.

## Browser QA needed

- Check recognition on converted civilians, the butcher and shield bearer at zoom 1.5, especially from behind during interruptions. The objective gallery controls for rig and zoom.
- Check slopes, narrow doorways, the production bench location and a moving courier with a backpack. Watch the toe pivot and the sleeve seam. The current wall and bench fixtures use level ground.
- The original L6-13 unarmed fixture timeout remains distinct from the successful supplemental route. The orchestrator owns the post-merge fingerprint recording.
