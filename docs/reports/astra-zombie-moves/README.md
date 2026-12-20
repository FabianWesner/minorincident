# Infected attacks and pack behaviour

[Watch the 42-second reel](reel.mp4) · [Open the contact sheet](contacts.jpg)

The first 11.7 seconds show staged moves across the twelve ordinary humanoid rigs. The last 30 seconds follow a live, seeded six-runner fight. The preview changes tier or zoom every ten seconds of combat. The full-resolution local `inspection.mp4` shows all four captures together, HIGH over LOW, zoom 1 on the left and 1.5 on the right. Regenerate it with the commands below.

The contact sheet reads left to right within each group of three, from warning through contact to recovery. For tighter comparisons use the full reel. The contact sheet is sampled at 12 fps, so the closest frame can fall a few ticks after contact.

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

## Scene Lab and bench

Headless WebGL2 on Metal, seed 1. All four 360-frame pack histories matched byte for byte, including positions, states, attack IDs and choices. Each runner showed six moves, with 26–30 starts per actor, 169 total and zero immediate repeats. Different actors can still choose the same move. The gallery forces poses for comparison, including burning motions on rigs that normally resist fire.

Across 25,304 consecutive heel or toe sample pairs within 15 mm of the floor in the stationary gallery, peak horizontal displacement was 0.72 mm on HIGH and 1.51 mm on LOW. The lowest sole was 1.81 mm below the plane. This checks planted poses on level ground. The moving pack requires visual review.

The supplied screenshot hides part of the zombie's feet behind the bench back. A single projection cannot determine penetration. Two 180-tick pursuits past a solid `prop.bench` reproduced the occlusion. The bench stayed fixed. None of the 1,440 rendered heel and toe samples entered its navigation hull.

| Approach | Closest body edge | Closest heel or toe | Attack ticks |
| --- | ---: | ---: | ---: |
| Across | 5.0 cm | 23.8 cm | 87 |
| Along | 7.5 cm | 31.3 cm | 66 |

## Campaign and regression checks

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

Run from the worktree root. The capture commands reserve one headless browser at a time. The encoder uses FFmpeg, ImageMagick and the macOS Arial font.

```sh
npx tsx tools/qa/zombie-moves/probe.ts
export SCENE_PORT=37231 E2E_UNITS=1
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/bench.ts
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/reel.ts high
sh tools/e2e-lock.sh npx tsx tools/qa/zombie-moves/reel.ts low
npx tsx tools/qa/zombie-moves/check.ts
sh tools/qa/zombie-moves/encode.sh
```

For the supplemental route, run `npx tsx tools/qa/acceptance/levels/L6/unarmed-column.ts high` and repeat with `low` on the remote runner.

## Browser QA needed

- Check WebGPU manually on both tiers and zooms. Compare fast-moving civilian conversions and regular crowd rigs during a turn, a shove and an interrupted reach.
- Watch foot plants and shoulder clearance along walls, over uneven ground and near the exact production bench. The bench replay used the same prop in an isolated scene.
- Play a moving melee encounter with a crawler, a butcher and a shield bearer. Check warning readability in the pack, especially the overhead claw versus a shove and the two screamer gathers.
- Replay the L6 abandonment checkpoint unarmed. Compare waiting at the bend to crossing in front of the leader. Also check follower spacing on the L8 escape.
