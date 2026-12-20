# Hit locations and four axe blows

[Watch the reel](reel.mp4) · [Open the full contact sheet](sheet.jpg) · Baseline `2838ca188` (batch253)

The largest difference is in **which way the body turns**. In the standing grid, pistol hits on opposite shoulders now turn the body +126° and −126°. Both previously turned about 12° in the same direction. At the knee, a runner carries on over the failed support. A stationary victim falls sideways. A close shotgun blast can still drive either body back.

The 50.33 s reel uses the game camera in headless WebGPU HIGH. The first 8.33 s cover both zooms. Four axe contacts follow in cropped views with holds at contact, mid-fall and rest. The last 30 s run continuously at real time, sampled at 12 fps. A scripted invulnerable courier targets the nearest live opponent and switches weapons every five seconds in Scene Lab. Chasing infected replenish around her. The simulation recorded 15 pistol, 20 axe, 7 shotgun, 19 bat and 30 rifle contacts. The fight uses ordinary inputs and damage. Only the comparison grids select outcomes.

## Hit distribution in play

Each cell gives the percentage **before → after**. L and R belong to the victim. The harness fires repeatedly for 720 ticks on each of 12 seeds, replacing each pursuing runner after a down. A runner starts 2–8 m away for guns and grenades or 1.4 m for melee. The player aims at its current position. Counts include positive damage to standing or moving targets and exclude hits on bodies already down. This measures the clear lane. Campaigns have different distances, cover and target mixes.

| Weapon | Hits | Head | Torso | Arm L | Arm R | Leg L | Leg R | Heads lost / lethal hits |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Pistol | 408 | 3.4 → 3.7 | 69.9 → 59.8 | 13.5 → 10.8 | 9.6 → 11.5 | 2.2 → 5.9 | 1.5 → 8.3 | 0/131 → 0/131 |
| Assault rifle | 720 | 5.1 → 5.3 | 66.4 → 62.8 | 10.7 → 7.8 | 11.5 → 8.2 | 2.9 → 6.7 | 3.3 → 9.3 | 0/240 → 0/240 |
| Shotgun | 216 | 5.6 → 6.0 | 71.8 → 63.9 | 10.6 → 9.3 | 9.7 → 8.8 | 1.9 → 6.9 | 0.5 → 5.1 | 2/216 → 3/216 |
| Bat | 215 | 5.6 → 14.9 | 65.6 → 37.2 | 10.7 → 22.3 | 8.4 → 25.6 | 4.2 → 0 | 5.6 → 0 | 0/66 → 0/66 |
| Fire axe | 288 | 28.8 → 37.5 | 54.5 → 16.3 | 8.7 → 7.6 | 8.0 → 13.5 | 0 → 15.6 | 0 → 9.4 | 25/144 → 26/144 |
| Grenade | 299 → 353 | 1.3 → 2.3 | 17.4 → 15.3 | 5.4 → 7.1 | 3.3 → 5.4 | 33.1 → 35.1 | 39.5 → 34.8 | 28/135 → 35/179 |

Most shots still hit the torso. Leg contacts account for 14.2% of pistol hits, up from 3.7%. The bat's two high arcs and overhead no longer pick a standing leg at random. Explosions retain the existing multi-part exception. Every lethal explosion is permanent regardless of head loss. The grenade run diverged in live targets and kills. Because each replacement depends on the preceding down, those totals cannot isolate damage or rate of fire.

## What changed in a fall

The old close-range control produced a mean absolute 8.48° heading deviation, 8.48° turn and 100% back landings for **each** weapon. Its head and limb offsets briefly moved a joint, but the fall followed the same planar push. The new simulation projects the incoming aim onto the victim, uses the centroid of connecting pellets, accounts for muzzle or strike height, distance, stride, approach side and prone orientation, and derives torque from the horizontal offset crossed with the blow. Private, contact-keyed variation includes extra vertical spread below the muzzle. A low support gives way according to speed and side. The body sweep, wall rebound, body bump, clearance correction and get-up still use the sim landing. The view interpolates the signed turn from the struck stance.

Each row below uses 4,000 paired lethal contacts on fresh 1 HP runners facing the source in open ground. Distances are 1–8 m for guns, 0.8–1.8 m for melee, and 0.5–2.5 m for blasts. Gun rays vary ±28 cm across the target. Melee cycles the available beats. This exercises Damage directly, without target selection, misses or pellet damage falloff. Heading is absolute deviation from the source-to-target axis. Turn is absolute change from the original facing. Travel is actual mean hip displacement. Back indicates the sim's supine flag, including the side clip for a low hit.

| Weapon | Heading now | Turn now | Back now | Travel m, before → after | Heads lost / 4,000 | All permanent / 4,000 |
|---|---:|---:|---:|---:|---:|---:|
| Pistol | 35.7° | 56.0° | 61.1% | 0.10 → 0.15 | 0 → 0 | 0 → 0 |
| Assault rifle | 26.6° | 58.2° | 66.3% | 0.30 → 0.31 | 28 → 23 | 28 → 23 |
| Shotgun | 13.0° | 68.3° | 66.3% | 1.80 → 1.79 | 15 → 14 | 15 → 14 |
| Bat | 26.9° | 65.4° | 79.5% | 0.72 → 0.55 | 0 → 0 | 0 → 0 |
| Fire axe | 33.8° | 62.1° | 88.4% | 0.75 → 0.53 | 810 → 765 | 810 → 765 |
| Grenade | 34.9° | 57.1° | 96.2% | 1.16 → 0.77 | 909 → 909 | 4,000 → 4,000 |

Across the five non-explosive weapons, 95.74% → 95.99% of paired runners were eligible to rise. The largest individual shift was the axe, 79.75% → 80.88%, while ordinary axe inputs went from 82.64% → 81.94%. The samples disagree on direction and show no consistent increase in permanent kills. Sever chances and recovery rules are unchanged. Eligibility counts scheduled returns. The test does not follow each body through crowd admission and actual resurrection.

### Which joint moves

| Contact | First response | Follow-through and rest |
|---|---|---|
| Head | Neck snaps with the ray or to the side | Delayed torso motion and a shorter drop under a light blow |
| Shoulder or arm | Struck arm recoils, trunk twists | Signed turn toward the impact, with a large turn on a fall. An intact wounded arm hangs afterwards |
| Leg | Hip bends, same-side knee folds, opposite arm balances | Weight falls to that side or pitches forward with speed. An intact wounded leg is favoured during the stride |
| Torso | Trunk folds around contact | Follows the incoming shove, particularly at shotgun range |

Crawling and grounded contacts project along a low body and keep the turn smaller. Limb cuts use existing body state, with blood and separated parts following the resolved direction. Ordinary wound offsets are visual. The existing effects of lost limbs still apply. The landing changes where an actor can rise, which can change subsequent encounters. There is no new hit multiplier, health, zombie speed, AI, weapon damage or cooldown adjustment. The 4.18 s natural knockdown, 2.73 s get-up, planted rise, courier guard and persistent corpses remain in place. Quality changes the presentation budget only.

## Pose measurements

For each pair, subtract each actor's own hip position, then compute the RMS 3D distance across the head and both upper arms, forearms, hands, shins and feet. Average the 15 pair distances across six zones, or six pairs across four axe contacts. Results are in cm. This retains yaw while excluding translation. Severed joints collapse to the cut pivot and contribute to the measurement. Different animation phases and the two nearest full physics rigs also contribute.

The living replay feeds six otherwise comparable medium impacts into the actual presentation, with matched direction, distance, side and contact moment for each weapon profile. This isolates the reaction, including hypothetical contacts such as an old axe leg hit. No health is removed. Values at tick 31 returned to the same 0.5–5.3 cm range in both builds.

| Profile | Living +4 ticks, before → after | Living +9 ticks, before → after |
|---|---:|---:|
| Pistol | 2.6 → 12.1 | 2.3 → 17.7 |
| Assault rifle | 4.8 → 14.2 | 4.1 → 20.5 |
| Shotgun | 5.8 → 20.3 | 5.2 → 29.5 |
| Bat | 11.7 → 19.9 | 9.4 → 28.1 |
| Fire axe | 4.7 → 18.6 | 3.3 → 26.8 |
| Grenade | 7.1 → 21.3 | 5.5 → 31.0 |

The lethal grid stages one model facing the camera, with a standing row and a row given 1.15 m/s forward velocity and 12 ticks of stride. It selects a valid ray and contact seed per column at 3 m, then runs the real damage and view code. The revised grid leaves more space for the last column. Gun samples are +3, +18 and +42 ticks. The axe samples start on the actual impact tick, then +18 and +42. The fall reaches ground at +39.

| Victim | Zoom | Impact cm | Mid-fall cm | Landing cm |
|---|---:|---:|---:|---:|
| Pistol, standing | 1 and 1.5 | 8.3 → 16.1 | 9.5 → 34.3 | 9.0 → 57.0 |
| Pistol, walking | 1 and 1.5 | 10.2 → 14.6 | 3.2 → 34.6 | 11.2 → 54.0 |
| Shotgun, standing | 1 and 1.5 | 15.5 → 28.5 | 11.3 → 35.9 | 11.0 → 55.3 |
| Shotgun, walking | 1 | 19.5 → 26.4 | 16.5 → 33.8 | 16.1 → 61.1 |
| Shotgun, walking | 1.5 | 19.5 → 26.2 | 16.5 → 33.8 | 16.1 → 61.1 |
| Four axe victims | 1 and 1.5 | 43.9 | 48.0 | 63.1 |

### Axe contact

Ordinary clicks cycle four beats even when spaced apart. Each takes 6 ticks of windup, 6 active and 18 recovery, keeping 56 damage every 0.5 s. The existing crowd roundhouse still takes precedence with three or more nearby. The bat and seven unarmed beats also use their own strike heights and sweeps. No new key or dedicated finisher was added.

Axe comparisons stage preceding beats out of reach, place one runner at 1.30 m and select a seed that demonstrates a matching cut. The measured gap is from the actual weapon tip to the contact adjusted for a 1.454 m runner mesh on the 1.8 m gameplay capsule. Both zooms gave the same result.

| Beat | Selected result | Tip gap | Hip span | Right hand span |
|---|---|---:|---:|---:|
| High left cut | Left arm | 3.04 cm | 16.0 cm | 116.6 cm |
| Overhead split | Head | <0.01 cm | 15.1 cm | 110.4 cm |
| Right cut | Right forearm | <0.01 cm | 15.5 cm | 95.6 cm |
| Low sweep | Left shin | <0.01 cm | 16.1 cm | 119.3 cm |

A second pass at zoom 1 sampled the courier's drawn joints on all 30 ticks of each stationary swing using Scene Lab's staging character. Span is the greatest distance between any two world positions of a joint within that swing. Both foot joints stayed within 0.01 cm throughout each blow. Across the four swings, mean hip-relative pose difference for the courier was 30.5 cm three ticks before contact, 11.8 cm at contact and 41.7 cm six ticks after it.

**What still looks alike.** I reviewed both zooms and the encoded reel. Head and torso can finish in the same back pose, or both crumple in the walking pistol row. At zoom 1 their final separation is only 12–15 cm. The two high cuts can look similar right at contact. Their windup and follow-through read better in the reel. The walking shotgun leg falls converge, with the feet nearly touching at zoom 1. Haze and smaller figures at 1.5 make the initial knee bend harder to see. These contacts approximate the body with a capsule. The rigid tool and arm have limited reach, and one blade cannot line up with several simultaneous contacts. The measurements cover a single fitted runner at a representative distance.

## Cost and checks

| Local measurement | Before | After |
|---|---:|---:|
| Completed levels, seed 1 | 10/10 | 10/10 |
| Player deaths | 6 | 6 |
| Resolved events / falls | 15,439 / 2,212 | 16,064 / 2,339 |
| Wall / body contacts | 243 / 219 | 289 / 218 |
| Downed records / heads lost | 2,000 / 57 | 2,083 / 67 |
| Sim update ms per simulated tick | 2.127 | 3.506 |
| Body path ms per simulated tick | 0.0136 | 0.0180 |
| Body path share of update | 0.638% | 0.514% |
| Living replay frame ms, median / p95 | 2.3 / 5.5 | 2.1 / 4.9 |

The bot cost divides total measured update and body time by the sum of simulated seconds × 60. Routes and machine load varied. The after run shared the Mac with the threat audit. The measured total tick cost rose substantially, so this run cannot establish a frame-time improvement. Scene Lab timed 192 frame submissions per build after 32 warmup ticks, six visible actors at 1280×720 WebGPU HIGH. It excludes readback and screenshot encoding and does not measure GPU completion.

### Verification and open issues

| Local check | Result |
|---|---|
| TypeScript | Both projects passed |
| Lint, errors only | 0 errors across 2,627 files. All 29 changed TypeScript files had 0 warnings |
| Additional warning ratchet | Failed on 118 long functions against a baseline of 117. All 74 files with warnings are unchanged from batch253. I left the targets untouched |
| Engine, combat motion and loose parts | 513 tests in 113 files passed on the final single-worker run. The first run with concurrent jobs had three timeouts. All three passed on retry with unchanged time limits |
| Focused tests | Five cases cover sides, height, missing limbs, knee and shoulder direction, speed, walls, click order, paused combos, bat and fist planes and a crawling victim |
| WebGPU HIGH / LOW | At zoom 1, all 24 full resolved gun records matched exactly. All four axe contact ticks, zones, points and cut lists matched |
| Combat body bot | 10/10 levels completed, exit 0 |
| Threat audit, L3 / L5 / L7 / L8 | All four skilled runs completed. One G-13 flag on L7, exit 1. No flags on L3, L5 or L8 |

**L7 waiting worsened.** The audit's `FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT` appears in the passive flag list, but `tools/qa/threat/verdict.ts` checks the skilled route's follower wait. I reran the same seed-1 stage on an isolated archive of batch253 using the original harness. Both runs saved 24/24 survivors and recorded zero deaths. The earlier run was already over the 10% limit. The increase is concentrated at the bus. The measurement shows where the route changed, without isolating a single hit or follower as its cause.

| Skilled L7 window | Batch253 stationary-far / escort ticks | Lane stationary-far / escort ticks |
|---|---:|---:|
| Pickup | 0 / 14 | 0 / 14 |
| Corridor encounters | 0 / 4,384 | 37 / 4,471 |
| Departure encounters | 232 / 1,053 | 114 / 830 |
| Boarding | 404 / 511 | 1,660 / 1,944 |
| **Total** | **636 / 5,962 (10.67%)** | **1,811 / 7,259 (24.95%)** |
| Completion time | 108.45 s | 130.02 s |

A separate seed-1 passive replay reached the tick budget in both builds. Passive waiting was 85/35,859 ticks (0.24%) on batch253 and 159/35,769 (0.44%) on this lane.

No level-specific logic, follower rules, thresholds, existing tests or fingerprint baselines changed. The campaign bot and audit ran against the implemented simulation before the behavior-preserving lint refactor. The orchestrator owns the full suite and fingerprint refresh.

### Reproduction

The scripts are under [tools/qa/hit-locations](../../../tools/qa/hit-locations). `inputs.ts` and `probe.ts` write one JSON row per weapon. The gallery writes JPEGs, joint coordinates and resolved hit records under `test-results/hitloc`. Run the following sequentially from the repository root.

```sh
npx tsx tools/qa/hit-locations/inputs.ts
npx tsx tools/qa/hit-locations/probe.ts
export SCENE_PORT=3765
sh tools/e2e-lock.sh npx tsx tools/qa/hit-locations/flinch.ts after
sh tools/e2e-lock.sh npx tsx tools/qa/hit-locations/gallery.ts after
sh tools/e2e-lock.sh npx tsx tools/qa/hit-locations/gallery.ts after --axe
sh tools/e2e-lock.sh npx tsx tools/qa/hit-locations/gallery.ts after --fight
npx tsx tools/qa/hit-locations/measure.ts after
```

The first probe commit `726193609` contains the unmodified batch253 game with the initial harness. For the original grid use `gallery.ts before --pilot` there. The living replay takes an optional source directory after the output label, so `flinch.ts before <baseline-directory>` serves the old game to the same test. Place both sets of results under the same test-results directory for `measure.ts before`. The two text probes reproduced their after values byte for byte following the final catalog and pellet refactor.

The local validation commands were as follows.

```sh
npm run typecheck
npx tsx tools/qa/lint-ratchet.ts --errors-only
npx tsx tools/qa/lint-ratchet.ts --input test-results/gate/eslint.json
npx vitest run tests/engine tests/shared/render/combat-motion.test.ts tests/shared/render/loose-parts.test.ts --maxWorkers=1
node --import tsx/esm tools/qa/threat-audit.ts --levels L3,L5,L7,L8 --maxWorkers 3 --out test-results/hitloc/threat
npx tsx tools/qa/combat-body-run.ts --out test-results/hitloc/bots.json
```
