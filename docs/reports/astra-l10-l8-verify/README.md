# The Cure and The Zoo · HIGH real-input verification

21 December 2026 · PROD batch262 baseline `880503dc6` · local QA preview

> L10 is too long; I want you to make it overall shorter (like2x a normal level)

PO, 20 December 2026

**L10 averaged 673.5 s (11:13.5) from the crash to cure release.** The three releases took 10:52, 11:56 and 10:52, including 2, 6 and 4 deaths. Seed 1 took 18:18 with 15 deaths before the changes. The Mega objective fell from 560 s to 106 s on that seed. Four of the twelve deaths across the revised runs came during the Mega objective, the other eight during the console hold.

**L8 cleared in one continuous 6:06 run with zero deaths.** The APC departed with everyone aboard. The same browser session reached playable L9.

![Frames from HIGH WebGPU play](sheet.jpg)

## Comparison with ordinary levels

[Batch 261](../astra-qa-b261/README.md) records end states and deaths for HIGH WebGPU. Five of nine normal levels hit the sampling limit. Most HIGH runs had about 7.7 minutes of wall time. The report lacks individual finish times for the four clears, so I retimed those routes on batch 262 with matching renderer, quality, zoom and progression. L1 starts fresh. A dash means no new timing here.

| Level | Batch 261 endpoint / deaths | New completion seconds / deaths |
| --- | --- | ---: |
| L1 | End / 1 | 167.7 / 1 |
| L2 | bridge / 15 | — |
| L3 | End / 3 | 192.9 / 3 |
| L4 | key / 19 | — |
| L5 | look / 10 | — |
| L6 | retreat / 4 | — |
| L7 | End / 3 | 277.7 / 1 |
| L8 | escape / 1 | 366.0 / 0 |
| L9 | End / 0 | 127.8 / 0 |

The four retimed clears have a median of 180.3 s. Adding the new L8 clear brings the median to 192.9 s. L10 is **3.49×** this five-level sample and 1.84× the zoo. The sample favours short clears and leaves out L2, L4, L5 and L6. A full nine-level median is unknown. The real-input runs still exceed twice this sample median. The L7 comparison logged a recovery alert for Alpha #58 and a passive ally alert for grabbed civilian #43. The combat log recorded their deaths at ticks 589 and 809. Neither alert blocked the clear.

In batch 261 L10 reached the hold at 428.3 s and release at 705.5 s with eight deaths. The revised mean is 32 s quicker. On batch 262, comparing the original and revised seed 1 directly, release was 446 s quicker. Only seed 1 has a matched pre-change observation. Deaths and retry timing vary enough that the matched improvement should not be extrapolated to all seeds.

### Why the complete bot is faster

The [five-seed complete bot check](../astra-l10-shorter/measure.mts) passed at **430.7 s** against the 480 s ceiling. Seeds 1–5 took 427.5, 443.7, 414.0, 444.0 and 424.1 s, with one death on seed 4. The longest pre-installation stretch with no ordinary infected within 12 m was 19.7 s, excluding the hangar, story locks and death windows. Run it with `sh tools/sim-lock.sh node --import tsx/esm docs/reports/astra-l10-shorter/measure.mts`.

| Mean seconds | To hold | Hold | Mega | Release | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Real input, seeds 1–3 | 436.4 | 118.9 | 112.9 | 5.2 | 673.5 |
| Complete bot, seeds 1–5 | 349.5 | 65.9 | 12.9 | 2.4 | 430.7 |

The bot used the mounted gun for 36.3 s on average and often damaged the Mega while the console charged. The browser driver fought on the ground, with zero mounted samples in the one-second audit. Retries and the later boss kill account for most of the gap. These are different routes and combat choices. The measurements do not isolate the effect of gun use.

## Where L10 time went

Seconds at 60 ticks/s. Durations use successive first objective observations, including time lost to deaths. The timer starts at tick zero and stops when the epilogue becomes active. Rounding and the driver's sampling can move a boundary by about a second. Neither wall time spent loading nor the subsequent cinematics and credits count towards the target. [Observed ticks, save continuity and deaths](timings.json)

| Objective | Original 1 | Trial 2 | Final 1 | Final 2 | Final 3 | Final mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| crash | 38.0 | 34.2 | 39.3 | 38.7 | 38.9 | 39.0 |
| farmstead | 126.2 | 122.8 | 122.1 | 121.3 | 124.4 | 122.6 |
| restricted-zone | 43.6 | 43.7 | 48.2 | 46.9 | 49.5 | 48.2 |
| research-hangar | 38.3 | 38.3 | 37.0 | 38.4 | 37.1 | 37.5 |
| research | 36.6 | 36.5 | 36.9 | 36.5 | 36.9 | 36.8 |
| cure | 3.3 | 3.2 | 3.1 | 3.4 | 1.8 | 2.8 |
| research-exit | 26.1 | 22.2 | 23.6 | 24.6 | 26.2 | 24.8 |
| delivery-corridor | 9.6 | 10.0 | 9.0 | 9.3 | 9.0 | 9.1 |
| dispersal-complex | 85.9 | 84.8 | 85.2 | 87.1 | 86.4 | 86.2 |
| install | 29.9 | 29.2 | 30.1 | 29.1 | 29.2 | 29.4 |
| hold | 96.0 | 124.4 | 108.0 | 124.5 | 124.3 | 118.9 |
| mega | 560.3 | 81.5 | 106.4 | 148.2 | 84.3 | 112.9 |
| release | 4.5 | 24.1 | 2.9 | 8.3 | 4.5 | 5.2 |
| **To release** | **1098.2** | **655.0** | **651.9** | **716.2** | **652.4** | **673.5** |
| Deaths during hold | 3 | 3 | 2 | 3 | 3 | 2.7 |
| Deaths during Mega | 12 | 1 | 0 | 3 | 1 | 1.3 |

Original and trial runs are excluded from the final mean. The columns correspond to `a1`, `b2`, `c1`, `c2` and `c3` in the timing file. The trial spaced waves and the service entrance but still sent the full escort and continued admitting enemies after the Mega died. Release itself took 24 s. The final version ends reinforcement once both conditions are met. The trial is a separate observation. Real mouse and keyboard timing varies between runs even with the same world seed.

### What changed

- **Checkpoint order.** On the original seed 1 run the last hospital pack fell after installation. The checkpoint changed from `cure-disperse-ready` to `l10-field-hospital` at about 440 s, replacing the arena's 15 s regroup rule with the shorter road retry. The road can award checkpoints before the objective becomes active. It stops awarding them once the complex is reached. All three revised runs kept the console checkpoint through release. Existing IDs and saves remain valid.
- **Fight pacing.** On the original run the courier died three times before the charge completed. Phase two repeatedly reset to 2,093 HP after deaths. The four-second waves and a separate service entrance every 1.5 s kept feeding the fight. At full charge the wave clock froze inside its admission window. A retry could admit the same wave again. The driver fought the ordinary infected and Mega from the ground.
- **Revised assault.** The full opening surround remains. While the Mega is alive, every 16 seconds the next wave can bring an escort from three directions plus a dog, with a service arrival at most every six seconds. Killing the Mega early restores the fast defence. At full charge only the service entrance reinforces the living boss. Once the release prompt appears, existing enemies still fight. The 22-enemy cap, 3,600 eligible ticks within 40 m, phase checkpoints, weapons, movement and enemy stats are unchanged on both tiers.
- **Delivery.** Two outlying military wrecks now flank the northern road. The first is in frame during the convoy call. The reply comes at the bend, then the rim warning at the crater. The sheet compares the trial with final seed 1. The two central trucks and their gap stay in place. These are authored placements in the level's runtime layout source. No generated layout files changed. The overpass still briefly obscures the edge of the crater. The foot approach takes about 86 s and has room for the lines. This pass did not re-time the bike.
- **Remaining cost.** Reaching the console was consistent at 435–439 s. The hold still feels long when a death adds a regroup window. Seed 2 took 148 s on the Mega alone. The armoured phase still rewards positioning and can cost multiple attempts. No kick-only clear is claimed.

## L8 continuous run

A fresh L8-default Continue at HIGH 1.5× started at tick 1. There were no checkpoint jumps, restores, deaths, assists or skipped steps. The HUD reached 27/27 aboard at 351.5 s, the courier triggered departure at 358.1 s and the mission finished at tick 21,963 (366.03 s on the result clock, 370 s wall time). The result counts 26 rescued, excluding the courier and companion. L9 accepted play at tick 2. There were no driver alerts.

| First observed checkpoint | Seconds |
| --- | ---: |
| Breach / sealed | 21 / 75 |
| Flamingo / clear | 82 / 93 |
| Lion / clear | 110 / 122 |
| Monkey / clear | 139 / 175 |
| Zebra / clear | 190 / 226 |
| Gorilla / clear | 239 / 265 |
| Elephant / escape route | 285 / 344 |

The first run timed out at the gorilla with five deaths and 12 pound hits. The driver sidestepped inside the damage ring. Moving away from the centre and choosing an open flank cleared that pen without a pound hit. Two further runs reached the elephant and timed out with five and three deaths. The driver now keeps moving across visible charges and uses the carried shotgun within 8 m, with the MG for longer shots. The clear used 233 shotgun and 334 MG attacks. L8 gameplay and enemy stats did not change. At the elephant yard the fence and building still obscure part of the animal for a moment.

The original run summary recorded zero simulation seconds when it read the next level's clock. Both the progression frame and the outgoing completion event show tick 21,963. The reporting fix now uses the outgoing event for time and deaths. The subsequent L9 control logged 128 seconds for a 127.83 s result.

## Reproduction and limits

The headless preview used Chromium on Metal, WebGPU HIGH, female courier, physical keyboard and mouse, the standard mortal playtest policy and normal pickups. L10 used 1.5× and the unarmed L10-default campaign after L9. The preset's upgrade seed stays constant. Continue defaults to world seed 1, so the QA driver can now supply a world seed just to the menu load and logs the actual world seed at each level start. The first original segment used the existing default. Subsequent original segments reported 1. Each revised run logged its assigned seed on both sides of the production save. Saved and resumed ticks matched exactly.

Run `npm run build:qa` and serve the QA preview on localhost port 4854. For each fresh profile run the following from the worktree root. Playtest wraps every session in the browser lock.

```sh
out=test-results/verify-L10-s1
mkdir -p "$out"
E2E_UNITS=1 sh tools/e2e-lock.sh node --import tsx tools/playtest/seed.ts \
  http://127.0.0.1:4854 "$out/profile" female L10-default weapons
E2E_PORT=4854 PLAYTEST_BACKEND=webgpu PLAYTEST_WORLD_SEED=1 PLAYTEST_SHOT_SECONDS=9 \
  QA_BROWSER_ROUTE_AUDIT=1 node --import tsx tools/playtest/play.ts \
  --mode campaign --entry continue --keep-profile --levels L10 --quality high \
  --heroine female --zoom 1.5 --level-minutes 21 --session-seconds 420 --out "$out"
```

For L8, seed L8-default and run with `--mode continue --entry continue --keep-profile --levels L8 --quality high --heroine female --zoom 1.5 --level-minutes 9.35` and the same environment. There is no session deadline in the L8 run.

The original used 480 s segments and 45 s captures. The trial and final seeds 1–2 used 420 s segments. On final seed 2 the release and credits were observed, but the driver attempted a pause-menu save at the end of credits. That command exited with a timeout and has no completion receipt. It also reported a 20 s navigation alert during the Mega retry. The fight progressed. The driver now saves at the deadline only during gameplay. Seed 3 deliberately used 382 s segments to exercise completion after the deadline. The second segment finished at 445 s with credits complete and no issues. Seeds 1 and 3 passed the full ending check.

## Validation

Browser timings precede the final reservation refactor and the change to allow road clears ahead of their objective. The save regression caught the overly strict first guard. Both cases are covered by the original save test and the added late-hospital test. Neither test threshold changed. The single architecture pass started before the final guard adjustment. The five-seed simulation and threat audit ran on `4e6247a28` with that adjustment.

- `npm run typecheck` and ESLint on all 12 changed TypeScript files passed with zero errors. ESLint reported two function-length warnings for the existing long functions `enterSession` and `runSession`.
- All 186 focused tests passed across 48 files on the rerun with two workers, including the L8 and L10 levels, engine, save and checkpoint regressions and playtest policies.
- The architecture and architecture-fixtures projects passed 109 tests across 13 files with one worker and a 7 GB heap.
- `sh tools/sim-lock.sh npm run qa:threat -- --levels L8,L10 --maxWorkers=2` finished in 417.7 s with **0 flags**. Both skilled routes finished. Both passive windows reached their configured tick limits. L8 follower pace passed on seeds 1–3. During the retreat probes, L8 and L10 landed 6 and 12 hits per moving minute respectively.

| Threat window | Passive reachable | Passive windups/min against courier | First windup | Skilled reachable | Skilled windups/min against courier |
| --- | ---: | ---: | ---: | ---: | ---: |
| L8 escape | 2/2 | 53.05 | 7.98 s | 19/19 | 20.12 |
| L10 console | 20/20 | 408.87 | 3.40 s | 12/12 | 28.72 |

The stationary L10 policy stands on the ground with survival protection. Windups include interrupted attacks. The announced cohort's first attack came after 1.02 s, with 30 cumulative admissions over the window. The five complete runs peaked at 17 simultaneous living ordinary infected in the assault.
