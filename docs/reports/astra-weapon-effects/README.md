# Weapon effects in the campaign

[Watch the 78-second reel](reel.mp4) · [Open the impact sheet](sheet.jpg)

The [Scene Lab recording](../../../tools/qa/weapon-effects/film.ts) uses the game camera at zoom 1, WebGPU HIGH. All 16 actions use real inputs, including the mounted rotary gun. The reel samples at 10 fps, with half-speed replays for short strikes and the burning crowd. The nail segment runs for six seconds to show release, and the final fight uses live shotgun fire. The sheet crops the impact, effect and aftermath around the actors. No raw captures are tracked. The optional `nail-cover` capture supplies the wall half of the split screen. The shotgun sheet row follows one head and shin cut from the closing fight.

## Inventory and design before implementation

Checked against the start racks and pickup declarations in [L1–L10](../../../src/levels), [the L10 finds](../../../src/levels/L10/data/story.ts), [Ruiz's issue](../../../src/levels/L10/mission.ts), [L9 APC](../../../src/levels/L9/LevelNineCrash.ts) and [L10 mount](../../../src/levels/L10/index.ts). The L2 ownership unlock and L4 explosives unlock do not give playable slots. The L5 dropped rifles are for survivors. The launcher is surrendered before L8. Both mounts use the same rotary gun. Ally pistols and model-only variants are excluded.

The observation column records the original seed-1 six-runner probe on batch255 and a review of the original motion and wound paths. Counts are contacts through the sixth first down or 30 seconds. The signature column is the plan for this lane.

| Weapon and first source | What the player sees before | Intended signature |
|---|---|---|
| Fists, L1 / L10 unarmed | 60 hits, alternating techniques, blunt marks | Short boxing recoil and guard raised on the struck side, then a stooped recovery |
| Kick, unarmed off hand | 23 contacts, five downs, no cuts | A low shove rocks the hips, feet lift and arms reach forward to catch balance |
| Bat, L1 garage | 54 contacts, no cuts | Broad jaw turn with pale tooth flecks and a spreading bruise |
| Fire axe, L2 station, L3 rack | Four arcs, four parts | Deep checked chop, downward wrench or sweeping limb cut with a heavy fan of drops |
| Handgun, L3 armory | 18 hits, no cuts | Precise local snap and narrow entry spray, short drop on a head finish |
| Army MG, L4 issue | 30 hits from 20 rounds, piercing pairs | Sustained shoulder recoil and repeated backward rocking in a line |
| Shotgun, L5 basement | Six hits, one arm, no heads | Close shell hits multiple anatomical sites with separate ejections and a wide spray, falling off rapidly at distance |
| Rocket launcher, L7 truck, L10 issue | One armed rocket, seven parts | Outward launch with high lift and a stunned edge, keeping the five-metre safety |
| Rotary minigun, L9 APC and L10 deck | 24 contacts, one arm | Rapid alternating shoulder and chest jolts, bright horizontal streaks along the sweep |
| Machete, L10 barn | 12 contacts, three arm pieces | Fast diagonal slashes, thin cut trails and wrist-height loss |
| Hunting rifle, L10 farmhouse | Six through-hits from two shots | One heavy straight recoil with a long exit jet continuing into the next victim |
| Molotov, L10 shed | Six permanent deaths, six detached pieces from the blast | A burning floor ring drives a scattered escape, leaving charred bodies instead of blast cuts |
| Nail gun, L10 workshop | 30 hits, five-second immobilisation and a small grey mark | Bright fixed metal spike at a foot or adjacent surface, tug, recoil on release, embedded metal remains |
| Assault rifle, L10 guard tower | 18 hits, one arm piece | Sharp successive upper-body kicks with elbows thrown wide and a short exit spray |
| Flamethrower, L10 hangar | 24 hits, six permanent deaths, burning targets can attack | Directed stream, hands beating overhead, erratic escape and short chains of contact fire |
| Pipe bomb, L10 hangar | Six permanent deaths after the fuse, two arm pieces and a head | Radial fragmentation, tumbling bodies, hands to ears at the periphery |

## What changed

**Shotgun.** The health calculation already used the connected fraction of a shell. The problem was averaging its rays into one hit, very often at chest height. Even the original 2 m and 4 m samples passed the 40% tissue threshold on all 192 contacts. The shot now retains the horizontal rays that actually reached each victim. Each gets a private vertical spread around the aim pitch and a separate anatomical intersection. Only a lethal head contact can take the head. One shell can take up to two distinct sites, and the head cut takes priority for the fall, then the first successful cut. Each piece leaves its own site. Damage is still applied once. The existing per-contact chances remain. Full pattern density ends at 3 m, with a quadratic fade to zero at 8 m. A direct simulation hit with no pellet list uses the catalog count along the supplied aim.

**Landing.** Head finishes roll the shoulders over the loaded hip. The sim tests that yaw against the same solids as any other fall. Supine head finishes open the limbs in the repaired asymmetric pose while chest finishes land flat on the back. Face-down finishes retain the shared prone clip. For a centred ray with at most 0.01 mm of leverage, the initial lean chooses the shoulder. This keeps roundoff in the world coordinates from reversing the roll. The heavy reaction, knockdown and planted rise clocks are unchanged.

I repeated the batch255 [pistol grid](../../../tools/qa/hit-locations) with a standing row and a walking row. At 42 ticks after contact I subtracted each hip position, then measured RMS world-space separation across the head and paired upper arms, forearms, hands, shins and feet. This includes the orientation of the body. The two zooms also change the spacing between actors in the lab.

| Head vs chest, cm | Zoom 1 before → after | Zoom 1.5 before → after |
|---|---:|---:|
| Standing | 12.2 → 38.6 | 12.2 → 38.6 |
| Walking | 14.5 → 39.1 | 14.5 → 39.1 |

**Fire.** Ignition interrupts an ordinary infected's windup, attack, bite or hold immediately. The flail is now a visual gesture during escape. Direction combines the line away from the courier, avoidance of the nearby party including the corgi and a private staggered swerve. The normal motor handles collisions, steering, limps and pins. A short stumble interrupts each run. Knocked bodies keep their fall and rise. Water ends the burn and a living victim can attack again. Firefighters keep their quarter damage and Alphas including the Mega keep their existing fight behavior. They swat at the fire while retaining their attack. The vulnerable butcher panics. A direct ignition can light two infected within one metre and line of sight. A transferred burn has no further transfers. Refreshing duration never refills this allowance. The stream, a persistent patch, or an ignited field can still light multiple victims directly. No new human or dog ignition path was added. Lethal Molotov splash now chars the corpse without fragmentation.

The old burning-strike test required the attack that the PO explicitly retired. It now checks immediate attack cancellation, escape, no damage to the courier, water and removal of the attack choice. A motion test separately requires the flail gesture. The existing fire-patch test exposed a clock issue when a victim escaped before the first pulse. Status updates previously stopped without weapon input. They now continue during unarmed, vehicle, mounted and struggle ticks. A combat-created hazard counts the step that ignites the infected as its first exposure tick, including it in the same four seconds of damage. This also allows other existing statuses to expire or deal scheduled damage in those states.

**Nails.** A rearward cover test along the shot looks for a solid within 87 cm. The visible fastener runs through a shoulder into cover, or through the foot to the ground in the open. The victim pulls and releases over the existing pin timer. The embedded metal mark stays on the body. The separate active fastener is also drawn with gore off. The restraint uses the existing movement lock and leaves enemy attack rules intact. Moving or destroyed cover can leave a stale fastening point until release.

**Other contacts.** The hunting rifle already went through three aligned runners, the MG through two. The kick already swept the next victim and blasts already applied radial displacement and stagger. The new upper-body response and directional spray layer onto those rules. Fast hits can finish their visual recoil even during attack poise. There is no extra stun, deafness debuff or damage. The old broad red entry puff is now a tight ballistic backspray. Smaller, rounder wound patches sit on the moving bone. Exit speed, spread and trail length follow the weapon, with occasional ivory flecks on blunt head contacts.

## Measured effects

The [six-runner probe](../../../tools/qa/weapon-effects/bench.ts) uses six seeds, real inputs, two columns of pursuing runners starting at 4 m (11 m for rocket arming), god mode for the courier and a 30 s limit. The clock stops at the sixth distinct first down. Permanent share uses those first downs. Parts count all detached roots during the wave, including hits on a fallen body. Arm includes hands and forearms, leg includes shins. The rotary trial starts at firing speed using the common round function. The film uses the real mount with spin-up.

Both versions cleared all six waves except kick, which cleared four waves and downed 34 of 36 runners. Times average successful clears. An unchanged value appears once for both builds.

| Action | Six runners, seconds | Permanent / first downs, before → after | Head / arm / leg, before → after |
|---|---:|---:|---:|
| Fists | 14.43 | 0/36 | 0 / 0 / 0 |
| Kick | 26.13 | 0/34 | 0 / 0 / 0 |
| Bat | 8.55 | 0/36 | 0 / 0 / 0 |
| Fire axe | 4.63 | 6/36 | 6 / 14 / 5 |
| Machete | 2.84 | 1/36 | 1 / 15 / 0 → 1 / 16 / 0 |
| Handgun | 6.08 | 0/36 | 0 / 0 / 0 |
| Army MG | 2.05 | 0/36 | 0 / 0 / 0 |
| Shotgun | 2.65 | 1/36 → 10/36 | 1 / 3 / 2 → 10 / 21 / 19 |
| Hunting rifle | 1.18 | 0/36 | 0 / 3 / 1 |
| Assault rifle | 2.68 | 1/36 | 1 / 5 / 3 |
| Nail gun | 6.80 | 0/36 | 0 / 0 / 0 |
| Flamethrower | 0.65 | 36/36 | 0 / 0 / 0 |
| Molotov | 0.38 | 36/36 | 4 / 19 / 23 → 0 / 0 / 0 |
| Pipe bomb | 2.03 | 36/36 | 3 / 10 / 4 |
| Rocket launcher | 0.68 | 36/36 | 8 / 14 / 17 |
| Rotary minigun | 1.18 | 0/36 | 0 / 8 / 2 |

### Shotgun distance

Each range uses 96 different seeds and one centred trigger pull against a fresh stationary runner. All 96 shots at each distance landed. Each cell gives the original and new count.

| Range | Lethal | Heads | Arm pieces | Leg pieces | Multi-site cuts |
|---|---:|---:|---:|---:|---:|
| 2 m | 96 | 0 → 32 | 12 → 44 | 3 → 53 | 0 → 51 |
| 4 m | 96 | 4 → 38 | 12 → 24 | 5 → 47 | 0 → 37 |
| 6 m | 96 | 0 → 13 | 0 → 14 | 0 → 13 | 0 → 5 |
| 9 m | 96 | 0 | 0 | 0 | 0 |
| 12 m | 0 | 0 | 0 | 0 | 0 |

The previous [live input probe](../../../tools/qa/hit-locations/inputs.ts) uses repeated clicks and approaching runners over 12 seeds. Head losses rose from 3/216 (1.4%) to 50/216 (23.1%). The [controlled finishing probe](../../../tools/qa/hit-locations/probe.ts) rose from 14/4,000 on batch255 (15 before the hit-location lane) to 773/4,000 (19.3%). More permanent deaths are intentional here. The first-down times above do not measure pressure from later revivals.

### First downs per magazine or fuel budget

The [fixed-budget probe](../../../tools/qa/weapon-effects/magazine.ts) maintains six active runners by replenishing each first down, leaves fallen bodies in play and allows 15 ticks after the last shot. Means cover six seeds. It uses the catalog sizes in an isolated arena. Campaign [progression](../../../src/sim/progression/apply.ts) makes the shotgun bottomless and also removes magazines for L10 non-fuel ranged weapons. The other actions in the inventory have no magazine. The deck gun heats up. Fuel recharges while idle.

| Weapon | Round budget | Before | After |
|---|---:|---:|---:|
| Shotgun | 6 | 6 | 6 |
| Hunting rifle | 5 | 10 | 10 |
| Assault rifle | 30 | 9.17 | 9.17 |
| Nail gun | 24 | 4 | 4 |
| Flamethrower | 90 | 106.67 | 114.33 |

The flame number is a sustained crowd stress case. It includes multiple targets per pulse, contact fire and replacements running into the same burning ground. It rose by 7.2% in this arrangement. It is not a prediction for spaced enemies in a level.

### Campaign

The two parallel local audit shards completed all 64 stages. All ten skilled runs completed and the merged audit returned **zero acceptance flags**. Passive runs completed L1, L2, L6 and L9. The rest hit the passive tick limit. Skilled and passive follower checks passed. Elapsed wall time was 879.7 seconds on this shared Mac, above the harness's 600-second runtime budget. Targets and level data were left alone. Local receipts are under `test-results/effects/roll-merged`.

An intermediate run missed L5-05 with 2.981 attacks per minute over ten skilled routes. The head roll fallback had treated offsets up to 1 cm as centred, changing corpse placement and later encounters. Preserving small real moments and using the fallback only at numerical centre restored **3.305 attacks/min** against the unchanged minimum of 3. Both shards ran again on the final simulation.

Typecheck passed. The lint ratchet found 0 errors and 118 warnings. The engine suite and focused render checks passed 518 tests in 114 files with two workers. The tests cover the range and multi-cut rules, panic and recovery, transfer limits, ignition without a loadout, thermal kills, nail anchors and release, head landings, fire visibility and distinct recoil and spray profiles.

#### Combat bots

[Combat-body-run](../../../tools/qa/combat-body-run.ts) completed all ten levels in both builds. These are aggregate mission events across all weapons and actors. Contacts count combat resolutions. Parts count sever events, heads and charred count the corresponding resolution flags, and walls and bodies count falls with those contacts. Deaths are courier deaths. The routes diverge, including one fewer death in L8. These runs cannot isolate the effect of one weapon. L5 and L10 both have more sever events.

| Level | Complete | Deaths | Contacts | Parts | Heads | Charred | Walls | Bodies | Body ms | % update |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| L1 | Yes | 0 | 62 | 0 | 0 | 0 | 3 | 0 | 96.7 → 12.8 | 0.26 → 0.17 |
| L2 | Yes | 0 | 118 | 13 | 2 | 0 | 12 | 10 | 121.4 → 45.1 | 0.31 → 0.34 |
| L3 | Yes | 0 | 840 → 835 | 14 | 8 | 0 | 28 → 19 | 14 → 13 | 294.4 → 168.9 | 0.86 → 0.94 |
| L4 | Yes | 3 | 5072 → 4806 | 63 → 48 | 15 → 8 | 0 | 113 → 108 | 50 → 46 | 835.5 → 479.8 | 1.52 → 1.55 |
| L5 | Yes | 0 | 547 → 445 | 12 → 23 | 1 → 4 | 0 | 21 → 12 | 5 | 274.9 → 136.1 | 0.49 → 0.6 |
| L6 | Yes | 0 | 603 → 561 | 1 → 3 | 0 | 0 | 5 → 6 | 4 | 47.9 → 24 | 0.41 → 0.42 |
| L7 | Yes | 0 | 1890 → 1564 | 172 → 164 | 37 → 40 | 9 → 5 | 47 → 36 | 81 → 69 | 373.2 → 157.2 | 0.6 → 0.76 |
| L8 | Yes | 3 → 2 | 5189 → 4882 | 1 → 12 | 0 → 5 | 0 | 44 → 26 | 15 → 7 | 497.6 → 248.2 | 0.36 → 0.39 |
| L9 | Yes | 0 | 577 | 0 | 0 | 0 | 1 | 0 | 51.4 → 18.4 | 0.26 → 0.19 |
| L10 | Yes | 0 | 1166 → 1346 | 33 → 74 | 4 → 14 | 6 → 5 | 15 → 10 | 39 | 138.2 → 101.7 | 0.28 → 0.34 |
| All | 10 | 6 → 5 | 16064 → 15196 | 309 → 351 | 67 → 81 | 15 → 10 | 289 → 233 | 218 → 193 | 2731.2 → 1392.2 | 0.54 → 0.63 |

Body work took 0.54% → 0.63% of total update time. The machine was much busier during the baseline. Use the share for comparison, since absolute update times also depend on load and route.

### Frame cost

The [frame probe](../../../tools/qa/weapon-effects/frames.ts) loaded L10 on the local Mac at 1280 × 720, WebGPU HIGH. All 60 staged runners were drawn in both versions, with 30 burning and 30 missing one arm. The renderer retains the normal 16-column actor fire budget. This is a fixed rendering workload over the starting street. The simulation clock advances manually to animate the poses without AI or damage changing the cohort. There are 40 warm-up frames and 120 measured frames per build.

| Milliseconds | Median before → after | p95 before → after |
|---|---:|---:|
| View and UI submission | 7.7 → 7.9 | 8.5 → 8.5 |
| Including GPU queue completion | 13.9 → 14.4 | 15.0 → 15.2 |

These are single local passes. Mean time through the GPU fence was 14.05 → 14.35 ms. The two intermediate runs before the final fire visibility fix averaged 14.03 and 14.18 ms. More runs would be needed to separate the cost of the new effects from system load.

## What reads at game distance

I inspected the sheet, the source frames and frames decoded from the finished reel. The footage predates the final centring tolerance adjustment. I repeated the two-zoom landing probe, magazine and six-runner probes and campaign runs with the final tolerance. The three-runner hunting shot, the blade cuts, the fixed spike and the contrast between a stream and a burning pool read well. In the horde clip four infected caught fire, two by contact. The others kept attacking. The last nine shell impacts included two head losses and seven double cuts. The flame now stays on the runner as it changes direction. The initial pass could cull an actor's fire because the visibility check used the centre of a tall smoke plume.

A handgun and the first assault-rifle round still look very similar on the same torso. The MG and mounted gun are easiest to distinguish by their bursts. The fireball hides some of the first tumbles for both explosives. At zoom 1.5 I could see small separate flecks from bat contacts without the broad red face overlay. Tooth colour, individual hand cuts, the metal remaining after release and the precise donor of a contact fire are hard to pick out at gameplay scale. The nail head and shank are deliberately exaggerated. The split view shows a right foot fixed to the floor and a left arm at a solid garden wall. I checked the anchor coordinates in both captures. A nearby dumpster in a separate trial yielded a floor pin, so proximity to scenery alone does not guarantee a high anchor. In very dense crowds only the first 16 visible burning actors on HIGH or eight on LOW receive individual fire columns.
