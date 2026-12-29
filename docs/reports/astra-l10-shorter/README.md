# L10 · The Cure · 20 December 2026

> L10 is too long; I want you to make it overall shorter (like 2x a normal level)

**449.5 s mean from start to cure release**, down from 1,123.0 s in the paired runs. That saves about 11 min 14 s (60%). Seed 2 took 489.5 s after a retry. The requested 480 s ceiling applies to the five-seed mean. Epilogue and credits follow the timed section.

[Route comparison](route.png) · [HIGH camera sheet](sheet.jpg) · [Full run at 18×](reel.mp4)

![Same-scale routes with the complete courier's track, weapon finds and console](route.png)

## What stayed and what went

The console moved from x 4,002 to 1,802. The crossing handover starts near x 527, giving 1,275 m of eastward progress. The road centre lines run farther because they turn and double back. The gold trace shows how the courier actually crosses the fields. Her movement, the existing bike's speed and the infected and Alpha stats are unchanged.

| Region | Groups before → after | Decision |
| --- | ---: | --- |
| Crash | 4 → 4 | Keep the wreck, livestock, corn, creek bend and first pursuit. The unarmed opening already hit its time budget. |
| Farmstead | 6 → 3 | Keep the farmhouse defence, yard stragglers and broken paddock. Cut the second fence, open field and shed fights that repeated those approaches. |
| Workshops | 8 → 3 | Keep the service yard flank, depot Alpha and workshop group. Cut the road pairs and duplicate fence ambushes. The yard gives room to use the nail gun. |
| Military | 6 → 2 | Keep the breach, tower rifle, fence escape and defenders at the exit. Drop the verge patrol and approach pairs. |
| Research | 3 → 2 | Keep the campus perimeter and quarantine guards. Replace the two road pairs with one approach. Keep the sealed room, cast, 37 s briefing and handoff. The exit no longer spawns an Alpha on the bike. |
| Delivery | 12 → 8 | Keep the quarantine line, falling sign, scarecrows, fuel convoy, overpass throw, crater rim and hospital, with patrols at either end. Remove four road pairs and the four compulsory stop, dismount and clear cycles. The remaining passage between the trucks is physical. |
| Complex | 4 → 2 | Keep one approach pack and the recurring console assault. Cut the two approach pairs. Keep the stairs, mounted gun, electrical switch and full charge. |

The five weapons enter the rack at roughly 1, 48, 87, 113 and 148 s. The machete, hunting rifle, Molotov, nail gun and assault rifle each have encounters before the next pickup or the hangar at 203 s. The first Mega sighting is at 55 s. The chase passes the farm gap, returns at the hangar exit around 242 s and the staged throw happens around 288 s. Short glimpses through the workshops and military fences vary by seed. The three beats are spaced by place. The briefing makes the first interval longer.

Each region retains its checkpoint. Old saves migrate both the live and retry snapshots. The hangar and plant translate as units. Removed sections resume at a nearby station on their leg. Inventory, mission progress and the pursuer survive. The new layout rebuilds scenery, drops obsolete barrier IDs and retires ordinary slots whose actors belonged to the old bake.

## Why the Mega took so long

The supplied estimate was 253 s. The comparable local baseline averaged 155.0 s on the Mega objective. In those runs the stalker was **519–560 m away at installation** and still 286–305 m away at charge completion. It took another 72.5–110 s to come within 30 m. The gun saw 1.5–56.5 s of use during the hold, then the bot abandoned it. Half-second HP samples showed no regrowth during the old hold or Mega step. The lost time came mainly from travel.

Even on the shorter route the stalker could turn back to a stale waypoint at the convoy and spend minutes circling the crater. The loaded section now uses its clearance grid to pursue the live target. It also walks around the lab to the sealed door. A console retry uses the same offscreen 75 m hunting gap as a road retry. The bot finishes its burst, prioritises the Mega, clears climbers and uses the rifle it actually carries when off the gun.

The Mega came within 30 m of the courier 23–27 s into the hold and became visible at close range **26–30 s into the hold**. Time from first close contact at the plant to the end of the fight was roughly 40–113 s including retries. The bot died in four of five fights. Death can still restore phase HP and pause charge during regroup. No phase, armour, attack or heat rule changed. Seed 3 completed the Mega objective in one tick because the fight overlapped charging. Every release still requires 3,600 eligible ticks within 40 m, a dead Mega and interaction at the console.

## Timings and pressure

Seconds at 60 ticks/s. Each seed starts fresh. The baseline uses the long route at `2838ca188`. The shorter route at `5c0d4ff85` includes the main merge at `c766040fc`. This measures the lane as delivered, including upstream changes. Both use `HeadlessGame.load({level: 'L10', seed})` with the follow frustum at zoom 1, then `bot(30, 'complete')` until the epilogue. Durations use successive `objective.completed` event ticks, including retry time. Repeated completions are summed. The tables use unrounded totals.

### Before

| Step | 1 | 2 | 3 | 4 | 5 | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| crash | 34.2 | 33.9 | 34.4 | 34.0 | 34.2 | 34.1 |
| farmstead | 297.8 | 297.8 | 297.8 | 297.8 | 297.8 | 297.8 |
| restricted-zone | 148.0 | 148.0 | 148.0 | 148.0 | 148.0 | 148.0 |
| research-hangar | 57.4 | 57.4 | 57.4 | 57.4 | 57.4 | 57.4 |
| research | 37.0 | 37.0 | 37.0 | 37.0 | 37.0 | 37.0 |
| cure | 0.9 | 0.9 | 0.9 | 0.9 | 0.9 | 0.9 |
| research-exit | 25.2 | 25.5 | 25.5 | 25.4 | 25.2 | 25.3 |
| delivery-corridor | 16.8 | 51.8 | 16.9 | 16.8 | 16.8 | 23.8 |
| dispersal-complex | 198.2 | 171.4 | 181.9 | 181.8 | 176.2 | 181.9 |
| install | 95.5 | 96.5 | 96.5 | 95.9 | 94.5 | 95.8 |
| hold | 62.4 | 62.4 | 62.4 | 62.5 | 62.5 | 62.4 |
| mega | 151.1 | 173.7 | 149.3 | 136.4 | 164.3 | 155.0 |
| release | 2.2 | 2.7 | 2.5 | 7.6 | 2.2 | 3.5 |
| **Release time** | 1126.7 | 1159.0 | 1110.5 | 1101.5 | 1117.0 | 1123.0 |
| Deaths | 1 | 3 | 0 | 0 | 0 | 0.8 |

### After

| Step | 1 | 2 | 3 | 4 | 5 | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| crash | 34.1 | 34.0 | 34.1 | 34.1 | 34.1 | 34.1 |
| farmstead | 105.8 | 105.8 | 105.8 | 105.8 | 105.8 | 105.8 |
| restricted-zone | 37.3 | 37.3 | 37.3 | 37.3 | 37.3 | 37.3 |
| research-hangar | 25.9 | 25.9 | 25.9 | 25.9 | 25.9 | 25.9 |
| research | 37.0 | 37.0 | 37.0 | 37.0 | 37.0 | 37.0 |
| cure | 0.9 | 0.9 | 0.9 | 0.9 | 0.9 | 0.9 |
| research-exit | 18.6 | 18.6 | 18.6 | 18.6 | 18.6 | 18.6 |
| delivery-corridor | 4.3 | 4.3 | 4.3 | 4.3 | 4.3 | 4.3 |
| dispersal-complex | 61.5 | 61.5 | 61.5 | 61.5 | 61.5 | 61.5 |
| install | 24.3 | 24.3 | 24.3 | 24.3 | 24.3 | 24.3 |
| hold | 62.5 | 79.4 | 79.5 | 62.5 | 65.1 | 69.8 |
| mega | 33.2 | 57.3 | 0.0 | 1.1 | 43.7 | 27.1 |
| release | 2.1 | 3.2 | 3.2 | 5.0 | 2.1 | 3.1 |
| **Release time** | 447.4 | 489.5 | 432.2 | 418.0 | 460.4 | 449.5 |
| Deaths | 1 | 1 | 1 | 0 | 1 | 0.8 |

| Seed | Metres | First Mega (s) | Quiet (s) | Route peak | Assault peak | Mounted (s) | Damage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1892 | 54.6 | 16.6 | 11 | 20 | 32.8 | 260 |
| 2 | 1881 | 54.6 | 15.5 | 12 | 20 | 56.1 | 260 |
| 3 | 1879 | 54.6 | 17.6 | 12 | 21 | 32.1 | 251 |
| 4 | 1809 | 54.6 | 19.7 | 12 | 14 | 38.9 | 205 |
| 5 | 1906 | 54.6 | 15.2 | 12 | 20 | 33.5 | 296 |

### Pressure by region

| Region | Mean s | 1 | 2 | 3 | 4 | 5 | Attacks/min |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| crash-outskirts | 69.1 | 11 | 11 | 15 | 11 | 17 | 11.3 |
| residential-fringe | 26.8 | 4 | 3 | 4 | 4 | 3 | 8.1 |
| industrial-area | 39.9 | 6 | 6 | 3 | 4 | 5 | 7.2 |
| military-zone | 43.4 | 10 | 10 | 13 | 10 | 10 | 14.7 |
| research-campus | 86.4 | 0 | 2 | 0 | 2 | 2 | 0.8 |
| destroyed-corridor | 60.7 | 7 | 7 | 7 | 8 | 7 | 7.1 |
| dispersal-complex | 123.2 | 57 | 57 | 69 | 46 | 35 | 25.7 |


Regions use the L10 acceptance probe's ordered envelopes. Counts are enemy attacks directed at the player, pooled per minute across all five complete runs. The campus denominator includes the safe briefing. Quiet time is the longest travel interval through installation without a living ordinary infected within 12 m. The existing probe excludes the hangar, story locks and death windows. There were no idle first entries.

The separate [threat audit](audit.json) used seed 1 and the native LOW skilled and passive policies. It returned **0 flags**. The skilled bot completed the level. The stationary policy reached its tick budget during the hold, with 21/21 reachable, 427.15 windups/min and a first windup at 3.40 s. Skilled reach was 19/19 with 29.48 windups/min. The announced assault's first attack began after 1.02 s, inside the 20 s limit. Its 30 admissions are cumulative across waves.

## Camera review

The sheet and reel show the gameplay at `d1e24867d`, before the corgi and offscreen alley corrections, in a separate seed 1 HIGH run in headless Chromium with Metal WebGL2. The camera follows the game at 960 × 540. The sheet covers the six joins and all seven regions at zoom 1, plus four pairs at 0.5 and 1.5. Capturing once per simulated second gives 544 frames, played at 18 fps. The reel is silent. The browser reached release at about 470 s, the title at 535 s and the skippable credits at 540 s. Differences in camera sampling and combat make this a separate run from the timing table.

The transition from the warm fields into the lit checkpoint and then the dark campus reads well. The workshop approach still looks quite rural. The stretch from the convoy through the fence throw to the crater feels rushed. The warning, attack and steering choice come almost together, and the hospital goes by quickly. The 37 s briefing is the longest visual pause. At the plant, regrouping after a death can still feel long. The close 0.5 view at the gun can put the deck in front of the courier. Some sampled bike frames show the rider trailing the bike. The one-second sampling is too coarse to judge smooth animation. I saw no open road seam at the six joins.

## Verification

Run the following separately from the worktree root. [The timing script](measure.mts) prints one [receipt per seed and the mean](measurements.jsonl). The first-close field uses distance alone. The visible sighting times above also require an unobstructed view.

```sh
npm run layouts:build -- D-CURE
sh tools/sim-lock.sh node --import tsx/esm docs/reports/astra-l10-shorter/measure.mts
sh tools/sim-lock.sh npm run qa:threat -- --levels L10 --maxWorkers=2
sh tools/sim-lock.sh node --import tsx/esm tools/sim-runner/fingerprint.ts --levels L10 --inputs complete --tiers high,low --each-tier --tiers-equal --seconds 660 --every 120 --jobs 1
sh tools/sim-lock.sh npm test -- --maxWorkers=2 tests/levels/L10 tests/engine/l10-*.test.ts tests/engine/save*.test.ts tests/engine/checkpoint*.test.ts tests/engine/world-systems.test.ts tests/engine/shelter-placement.test.ts tests/levels/placement-sweep.test.ts tests/engine/npcs.test.ts tests/engine/infected-ai.test.ts tests/engine/level-audio.test.ts
sh tools/sim-lock.sh node_modules/.bin/vitest run --maxWorkers=2 tests/levels/guaranteed-weapons.test.ts -t L10
sh tools/sim-lock.sh node_modules/.bin/vitest run --maxWorkers=2 tests/qa/invariants/waves.test.ts -t 'authored wave census'
npm run typecheck
npm run lint:ratchet
```

- The D-CURE source rebuild reproduced the baked assets. All 126 tests in the focused suite passed. They cover road surfaces and joins, farm, hangar, assault, save and retry, credits skip, placement and every authored pursuit link. The static check found two turns through buildings. The revised path passes between the paddock and the houses, then uses the alley before the burnt shops.
- All three L10 weapon tests passed, including a forced death at every checkpoint reached. Both wave censuses passed. Another 188 tests passed across 24 files covering objective rings, set-piece lanes, navigation, weapons, campaign transitions, presentation and tools.
- HIGH and LOW completed separately with all 312 sampled gameplay hashes equal through tick 37,440.
- Typecheck and ESLint passed. Lint-ratchet reported 0 errors and 117 warnings.
- Both attempts at `npm run verify -- E32` reached the repository-wide test command's 240 s limit. The first exposed a siren fixture still positioned on the old road. The corrected fixture passed with its sound assertions intact. The second reported no failed assertions before timing out. The 319 passing tests above cover the smaller runs. The full suite remains unverified.
