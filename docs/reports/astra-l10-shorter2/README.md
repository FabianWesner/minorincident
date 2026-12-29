# The Cure · HIGH route timing

21 December 2026 · baseline `4a0fc9ca0` · HIGH build `c62ad7740`

> L10 is too long; I want you to make it overall shorter (like2x a normal level)

PO, 20 December 2026

**8:21 mean to release, down from 11:13.** That is 2.15× the supplied 233-second production median. The three runs saved 172 seconds on average and cut total deaths from 12 to 8. **The mean misses the 8:00 limit by 21 seconds.** Seed 1 had one more death than before, seed 2 had five fewer and seed 3 was unchanged.

![Twelve HIGH frames from the second seed, including the convoy turn, crater warning, console and release](sheet.jpg)

## Real input

Seconds from successive objective observations at 60 ticks/s. The clock starts at tick zero, includes retries and stops on the first epilogue observation after release. Each row measures the time with that objective active. The delivery run to the plant appears under `dispersal-complex`. Seeds 1 and 2 killed the Mega before the charge completed, so they went straight to release. Their separate Mega interval is zero. [Raw observations, segment boundaries and bot receipts](timings.json)

| Seconds | Before 1 | Before 2 | Before 3 | Mean | After 1 | After 2 | After 3 | Mean | Change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| crash | 39.3 | 38.7 | 38.9 | 39.0 | 34.4 | 33.2 | 32.2 | 33.3 | -5.7 |
| farmstead | 122.1 | 121.3 | 124.4 | 122.6 | 78.4 | 83.7 | 78.8 | 80.3 | -42.3 |
| restricted-zone | 48.2 | 46.9 | 49.5 | 48.2 | 26.2 | 28.6 | 27.4 | 27.4 | -20.8 |
| research-hangar | 37.0 | 38.4 | 37.1 | 37.5 | 26.6 | 40.0 | 30.3 | 32.3 | -5.2 |
| research | 36.9 | 36.5 | 36.9 | 36.8 | 36.7 | 37.0 | 36.6 | 36.8 | +0.0 |
| cure | 3.1 | 3.4 | 1.8 | 2.8 | 6.4 | 3.4 | 5.8 | 5.2 | +2.5 |
| research-exit | 23.6 | 24.6 | 26.2 | 24.8 | 15.6 | 17.6 | 17.2 | 16.8 | -8.1 |
| delivery-corridor | 9.0 | 9.3 | 9.0 | 9.1 | 10.2 | 9.0 | 12.2 | 10.5 | +1.3 |
| dispersal-complex | 85.2 | 87.1 | 86.4 | 86.2 | 91.2 | 92.1 | 88.6 | 90.6 | +4.4 |
| install | 30.1 | 29.1 | 29.2 | 29.4 | 28.5 | 28.7 | 30.5 | 29.2 | -0.2 |
| hold | 108.0 | 124.5 | 124.3 | 118.9 | 134.2 | 78.2 | 118.5 | 110.3 | -8.6 |
| mega | 106.4 | 148.2 | 84.3 | 112.9 | 0.0 | 0.0 | 79.8 | 26.6 | -86.4 |
| release | 2.9 | 8.3 | 4.5 | 5.2 | 1.4 | 2.2 | 2.3 | 2.0 | -3.2 |
| **To hold** | 434.6 | 435.2 | 439.3 | 436.4 | 354.1 | 373.2 | 359.6 | 362.3 | -74.1 |
| **To release** | 651.9 | 716.2 | 652.4 | 673.5 | 489.8 | 453.6 | 560.2 | 501.2 | -172.3 |
| Deaths | 2 | 6 | 4 | 4 | 3 | 1 | 4 | 2.7 | -1.3 |

Fighting the Mega during the hold saved 86.4 seconds of separate boss time on average. The shorter approach saved another 74.1 seconds. That still leaves a long, variable finish on foot.

- **Seed 1** killed the Mega on the approach and faced the full defence. The courier died three times, the last at 59/60 s of charge. Release took 8:09.8.
- **Seed 2** lost one life, killed the Mega before the end of the hold and finished in 7:33.6.
- **Seed 3** died once at installation, twice by the panel and once after charging. The courier spent roughly 20 seconds against a tank during phase three. Finishing the Mega took another 79.8 seconds after the hold, pushing release out to 9:20.2. This was the largest remaining delay.

The browser runs used the ground route. No mount was observed in the one-second samples. The automated complete policy spent about 27 seconds on the gun. Real-input timing varies even for a fixed seed. The two runs immediately before the final approach and breach changes took 533.1 and 518.3 seconds on seeds 1 and 2. That second pilot logged a page error reading `move` near the workshop at tick 5,888, without a stack. It reached release and was stopped in the epilogue. All three measured runs finished credits and logged zero playtest issues. Pilot times are excluded.

**Build coverage.** The HIGH sample and sheet use `c62ad7740`. The focused tests then caught one missing regular in the 18-member crash and farm roster. `4f426cbc7` restores that runner at the paddock after the rifle find. The final bot and threat measurements on `86a4ec129` include the runner. The three HIGH runs predate that correction, the save refactor and a fix that keeps a fresh finale checkpoint from inheriting the crash crowd limit. The final roster has no separate HIGH timing within this time box.

## What changed

- **Approach.** The console is 975 m east of the crash, down from 1,275 m. I removed 300 m of road between the farm, workshop, military checkpoint and hangar. The generator and route source now place the joins, scenery, borders and objectives together. The complete bot follows the relocated landmarks. Its input policy and the browser driver are unchanged.
- **Opening.** In one pilot nine different attackers hit the courier before the first rifle. A lone crawler now leads into the road fights with first aid on the crash road. The extra runner joins the paddock instead. All 24 encounter sites remain, distributed 4 / 3 / 3 / 2 / 2 / 8 / 2. The same pursuer starts offscreen 38 seconds into the run. The machete, hunting rifle, Molotov, nail gun and assault rifle still precede the safe hangar. The nail gun sits by the workshop and the canister is near Voss.
- **Delivery.** The quarantine gate, billboard, scarecrows, convoy, crater detour and field hospital retain their spacing. On seed 2 the convoy truck is at the edge of the frame at 4:43. Voss warns of the collapse at the turn at 4:49, then calls out the rim at 5:01. The path is readable, though at 1.5× the truck and crater bowl are easy to miss. The military crossing feels quick. Voss's roughly 37-second speech is still the longest stationary stretch.
- **On foot at the console.** The browser driver previously fought the Mega and overlapping reinforcements without mounting the gun. I split the same ten opening enemies into groups of three, three and four, ten seconds apart. During the duel the next escort arrives at 32 seconds. The halfway service breach sends one butcher only if the Mega has fallen. In a pilot the two fights overlapped and the driver spent about 37 seconds shooting at the butcher during phase three. Reinforcements follow every nine seconds during the duel. In a pilot an early kill triggered a full surround every four seconds and three deaths. The full roster now attacks every 12 seconds after a kill, with a service arrival every 4.5 seconds. The cap remains 22.
- **Counterplay.** Installing the cure powers the ground trap without starting the hold. The courier can lure the Mega within 10 m of the console while staying inside that circle herself. An electrical discharge deals 800 damage and uses the gate's stagger once per phase. It stays armed after full charge. Every five seconds of earned charge, the panel deals 150 damage to ordinary attackers within 7 m if the courier also holds that ground. The mounted gun and manual gate remain separate options. No change to zombie stats, player speed, motion timings or corpse persistence.
- **Retry and release.** Phase checkpoints now put the courier by the console, clear of the exploding tanks. A kill is saved before the walk back. A pilot reached the release objective but got stuck against the cabinet 2.2 m from its centre. The panel now accepts interaction within the existing 2.5 m acceptance limit. The hold still requires 3,600 eligible ticks within 40 m, and release still requires installation, full charge, a dead Mega and explicit input. Both earlier route generations migrate the live save and retry checkpoint, including stored bodies.

## Complete bot and combat pressure

The [complete policy](../astra-l10-shorter/measure.mts) runs from a fresh start through release. Mounted time, first widest-frame sighting and longest quiet gap are in seconds. A 0.0 Mega split means the kill happened during the hold.

All five seeds completed with no deaths in **363.0 seconds on average**, down from 430.7 seconds and one death. Each run was within the existing 360–480 second band.

| Seed | To hold | Hold | Mega | Release | Total | Deaths | Mounted | First sight | Gap | Route peak | Assault peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 300.0 | 62.3 | 0.0 | 0.7 | 363.0 | 0 | 20.8 | 54.2 | 18.9 | 13 | 12 |
| 2 | 298.3 | 62.3 | 0.0 | 3.4 | 364.0 | 0 | 41.7 | 54.2 | 18.9 | 13 | 11 |
| 3 | 298.0 | 62.3 | 0.0 | 0.7 | 361.1 | 0 | 18.7 | 54.2 | 19 | 13 | 10 |
| 4 | 300.0 | 62.3 | 0.0 | 0.8 | 363.1 | 0 | 20.3 | 53.5 | 18.9 | 13 | 11 |
| 5 | 298.3 | 62.3 | 0.0 | 3.1 | 363.8 | 0 | 33.9 | 54.2 | 18.9 | 13 | 12 |
| Mean | 298.9 | 62.3 | 0.0 | 1.8 | 363.0 | 0.0 | 27.1 | 54.1 | 18.9 | 13.0 | 11.2 |

The first minute peaked at six ordinary infected with no dogs or Alphas. All five seeds saw the Mega within 55 seconds and encountered it at close range in each of the three legs. The longest quiet stretch was 19.0 seconds outside the hangar. No idle first entries were observed. All five acquired the full hangar arsenal.

The region table uses the L10 acceptance probe. Attacks are windups against the courier across all five complete runs. Rates use total time in each region and peaks count living local infected, including the pursuer. Regional boundaries differ from the objective transitions above.

| Region | Mean seconds | Attacks | Attacks/min | Peak |
| --- | ---: | ---: | ---: | ---: |
| crash-outskirts | 59.7 | 34 | 6.8 | 6 |
| residential-fringe | 20.8 | 8 | 4.6 | 9 |
| industrial-area | 26.0 | 4 | 1.8 | 8 |
| military-zone | 28.4 | 10 | 4.2 | 10 |
| research-campus | 76.7 | 13 | 2.0 | 9 |
| destroyed-corridor | 64.1 | 49 | 9.2 | 14 |
| dispersal-complex | 87.3 | 70 | 9.6 | 13 |

## Method

The [previous HIGH sample](../astra-l10-l8-verify/README.md) used the same campaign preset, seed numbers, zoom and playtest policy. Both use a progressed save after L9, a fixed upgrade seed, an unarmed start and normal mortality. Headless Chromium on Metal ran WebGPU HIGH. The driver reads the objective and navigation map and sends keyboard and mouse input. Human route-finding times may differ. The browser lock yields between segments. Each Continue used the same world seed and exact saved tick. The driver logged one read-only navigation lookup on each of seeds 1 and 2, none on seed 3. No checkpoint jumps or skipped objectives.

With a local preview of `npm run build:qa` on port 4867, repeat for world seeds 1–3 using a fresh profile each time. The playtest tool locks each browser session internally.

```sh
seed=1
out="test-results/l10-shorter2-$seed"
mkdir -p "$out"
E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/playtest/seed.ts \
  http://127.0.0.1:4867 "$out/profile" female L10-default weapons
E2E_PORT=4867 PLAYTEST_BACKEND=webgpu PLAYTEST_WORLD_SEED="$seed" PLAYTEST_SHOT_SECONDS=6 \
  QA_BROWSER_ROUTE_AUDIT=1 node --import tsx tools/playtest/play.ts \
  --mode campaign --entry continue --keep-profile --levels L10 --quality high \
  --heroine female --zoom 1.5 --level-minutes 21 --session-seconds 420 --out "$out"
rm -rf "$out/profile"
```

## Checks

- Typecheck passed. ESLint on all 45 changed TypeScript files reported zero errors and 15 function-length warnings in tests.
- 137 focused tests across 26 files passed, including save migration, checkpoint retries, placement and world systems. All three L10 guaranteed-weapon tests passed.
- The L10 threat audit reported **zero fail flags**, 105.03 hold windups/min and 100% bounded-path reachability. Run `sh tools/sim-lock.sh npm run qa:threat -- --levels L10 --maxWorkers=2`.
- Reproduce the complete-bot measurements with `sh tools/sim-lock.sh node --import tsx/esm docs/reports/astra-l10-shorter/measure.mts`.
- HIGH and LOW passed the authored wave census. The test now waits for all ten original slot IDs within the same 3,600 ticks. It caught the crash limit blocking two arrivals on a freshly loaded plant checkpoint.
- The full architecture run used a 7 GB heap and one worker. It passed 108 of 109 tests. The field ownership test flagged two direct writes to the survivor checkpoint. After routing those coordinates through the existing migration helper, that test passed on its own. The full suite ran once.
