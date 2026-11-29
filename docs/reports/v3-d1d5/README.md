# v3-d1d5: L8 gorilla fairness (D1) and L9 APC review defects (D5), 2026-11-29

Base: main be1293a6. Review: docs/reports/v3-l8l10/README.md (batch210). Runs use real keyboard/mouse input through the browser pool (headless, one browser, ports 5451/5452), plus native probes.

## D1: L8 gorilla arena (P2, fairness)

### What kills the courier
Native probe `tools/qa/diag/l8-gorilla-standshoot.ts` hands over to a courier that holds the army MG on the gorilla from the gorilla engagement on (`STAND` m away, no dodging, like the playtest ranged loop; `DODGE=1` sidesteps telegraphs). Seed 1808, 6 min cap.

Every hit on the courier came from the gorilla. No arena infected or other source damaged her:

| Variant (low) | Deaths | Cleared | Damage by move |
| --- | --- | --- | --- |
| before, stand 4 m | 7 | no (best attempt: gorilla 384 HP) | grab-slam 470, pound 330, grab-throw 312 |
| before, dodge | 4 | 306 s | grab-slam 343, pound 270, throw 180 |
| before, stand 9 m | 8 | no (757 HP every time) | throw 500, pound 282, grab-slam 211 |

The real-input browser run on the old build (`test-results/playtest/d1-L8-low-before`) matches this: 5 deaths in the gorilla house (ticks 15024 to 26521). The courier stood on the "Kill gorilla" ring at the arena centre (60, -32) at 2 to 30 HP. Each retry restored the gorilla to about 1198 HP. In 233 s of fighting the best it reached was 693 HP.

### Why the gorilla "stands in chase beside the ring"
Between its moves the gorilla circles the courier at 2 m (`orbit()` radius 2, run while `readyAt` is pending and between cycles). Its state stays `chase`, so it looks like it is standing beside her without engaging. Every cycle that began with her inside 3.8 m was therefore a grab-slam: 54 HP (72 when enraged), 2.5 s knocked down, 3.5 m knockback. Pounds come in with a 1.5 s knockdown. While she is down she cannot fire. Hit timeline: pound 30 HP at +1.5 s after engagement, then grab-slam 54 HP at +8 s.

Second cause: every death restored the `arena-gorilla` checkpoint with the gorilla at full 1200 HP. A courier who deals 400 to 800 HP per attempt never finishes.

Also found, not changed: from its rock shelf (69, 3.7, -25) the gorilla can barely be hurt. Probe `tools/qa/diag/l8-gorilla-ledge-shot.ts`: 3 s of MG fire from four floor spots dealt 0, 6, 0 and 0 HP, and the playtest eyes cannot target it (nav-ground visibility). The ledge barrage (3 throws) is the dodge-only part of the fight.

### Fix (no stat changed; zombie and animal stats stay identical)
1. `src/sim/missions/L8BossArenas.ts` `orbit()`: the gorilla prowls 6 m around the courier between moves (it still circles 2 m around its own centre before the fight). It closes in only with its telegraphed charge-and-pound. The grab-slam now punishes a courier who walks into it.
2. `src/sim/missions/Mission.ts` `restore()`: when the courier dies in the gorilla house, the retry keeps the gorilla's wounds (HP = min(checkpoint, live)). The first attempt is still the full boss. Restoring any other checkpoint brings the gorilla back whole.
3. Follow-up `src/sim/missions/LevelEightZoo.ts` `releaseGate()` index 3: the post-seal east leg cohort now walks in at (107, 73), west of the elephant yard's inner fence. Cause: the faster native route reached the yard entry while east-gate runner #507 paced in the dead-end strip between the fence (x 110, z 38 to 66) and the perimeter wall. L8-06 high scored 0 % bounded reach at tick 18960. The opening breach cohort keeps (115, 80); moving it too added threat flags KITING_LANDED_HITS_BELOW_2 and G-13 SLOW_FOLLOWER, so that variant was dropped.

### Numbers after
| Variant | Deaths | Cleared |
| --- | --- | --- |
| native stand 4 m, low | 7 -> 1 | never -> 95 s |
| native stand 4 m, high | - -> 3 | -> 111 s |
| native dodge, low | 4 -> 1 to 2 | 306 s -> 104 to 121 s |
| native stand 9 m, low | 8 -> 2 | never -> 105 s |
| native stand 9 m, high | - -> 4 | -> 117 s |
| native complete bot (threat/accept route) | 0 -> 0 | complete |

Real-input browser, 8 min cap, mortal:

| Run | Gorilla-house deaths | Gorilla cleared | Whole-run deaths | Furthest |
| --- | --- | --- | --- | --- |
| review high (batch210) | 3 | no | 5 | gorilla |
| review low (batch210) | 5 region / P2 stuck-at-ring | no | 5 | gorilla |
| low before (this head, old build) | 5 | no (best 693 HP in 233 s) | 6 | gorilla |
| low after | 2 | yes, 111 s after engagement | 6 (3 at the lion, 1 at the elephant) | elephant arena |
| high after | 1 | no: entered at 30 HP with 75 s left before the cap; 1171 -> 571 HP, retry kept the wounds (854 after the death) | 5 (3 at the zebras, 1 monkey) | gorilla |

Frame `d1-L8-low-after/captures/campaign-L8-t21680.jpg` (opened): the courier is at 55/100 on the "Kill gorilla" ring at the arena centre. The wounded gorilla is about 6 m south at the frame edge, not on top of her. No stuck-at-ring P2 in either after run (it was 1 P2 before).

## D5: L9 low

### P1 ally-passive (tick 4579 in the review): checker misread, fixed in the checker
Reproduced in real-input run `test-results/playtest/d5-L9-low`: "Ally vehicle#667 stands still with an infected attacking it", tick 4136, hp 430/1000. Over the same ticks the logged driving state is APC #667 at 9.3 m/s (x 220.0 -> 230.4). Vehicles carry no `motion` component, so `tools/playtest/eyes.ts` reported every vehicle as not moving. The "attacker" is the scripted leaper on the hull ("Leaper on the hull · swerve hard or handbrake (Space)"); the bot never swerves.

Fix: a vehicle counts as moving when `vehicle.speed > 0.5`. Run `d5-L9-low-2` used the fixed eyes on the same build: 0 issues (P1 0, P2 0), finished in 203 s with 0 deaths. Its leaper phase is present (17 samples). No game code changed for this point.

### P2 APC wedged among wrecks at the bridge approach (tick 13876): not reproduced
Two real-input low runs finished in 206 s and 203 s. Their maximum no-progress times were 7.2 s and 5.1 s (the review run: 26.2 s, 303 s total). Both runs still circle in the bay for about 16 s after "Drive onto the bridge" before reaching the deck. Run 1: (474.7, 12.6) -> (464.6, 12.5) -> (466.2, -11.5) -> (463.9, -14.1). Run 2: reversing at (467.7, -14.3) during the school-bus ram telegraph. Frame `d5-L9-low/captures/campaign-L9-t10816.jpg` (opened): the APC is smoking ("APC barely functional", the intended damage state) on the grass north of the road. It sits between burning camp wrecks, a trailer and truck wrecks, with jersey barriers to its west. The ring is south-east, under a burning wreck. The APC model looks intact; a thin white pole stands in front of it, probably a scenery pole.

Native checks: the bridge-gate wall (x 472) is the only static solid on the approach at load (`tools/qa/diag/l9-bridge-approach.ts`), and the native complete bot drives (453.7, -0.2) -> (486, 0.6) without stopping. The wedge needs the review's specific wreck/bus layout plus low hull. With no repro, nothing in the game was changed for it.

## Rows (QA_ACCEPT_ROOT=test-results/accept-after, `--skip-browser`, both tiers)
- L8: L8-02 FAIL -> FAIL (D2, not in scope); **L8-06 PASS -> FAIL (high/complete only; low PASS)**; the other 9 rows NOT CHECKED -> NOT CHECKED. Every clause other than this one sample passes on both tiers (low complete reach 100 %, windups 15.5/min; stationary first attack 8 s).
  - First after-run (D1 only): one high sample at tick 18960 scored 0 % bounded reach. East-gate runner #507 was pacing in the dead-end strip beside the elephant yard. The east-gate walk-in change fixed it (strip probe: 4 samples -> 0).
  - Final head: one high sample at tick 17640 scores 0 %. Infected #451 is at (37.4, -42.4), outside the gorilla house, while the courier fights inside it at (60.6, -33.8) with the entry gate shut behind her (by design). Before this change the native route never sampled such a moment. The route is now timed differently (the native bot spends longer in the gorilla house because the gorilla keeps 6 m away), so these single-sample cases surface. The threat audit already leaves out infected inside a closed pen. This mirror case, the courier inside a closed pen with an infected outside, is not left out by tools/qa/accept. That is an evaluator decision for the orchestrator; I did not change the evaluator.
- L9: 0 fresh failing rows; L9-08 PASS -> PASS; every other row NOT CHECKED -> NOT CHECKED (17 incomplete rows, unchanged).
- Threat audit `--levels L8,L9`: L8 skilled complete, passive tick-budget, 0 passive flags; L9 skilled complete, passive complete, 0 passive flags. Level flag lists are identical to the baseline (L8 step/escape UNREACHABLE and wave/tunnel-breach flags exist on main already). Only PARTIAL_LEVEL_SELECTION counts as a fail flag.

## Open
- The L8 zebra (high: 3 deaths) and lion (low: 3 deaths) arenas now take the deaths the gorilla used to take. In the high run the courier entered the gorilla house at 30 HP with 75 s left. Whole-run L8 deaths stay 5 to 6 against the 0 to 1 target. Next lane: the same stand-and-shoot probe per arena.
- The gorilla on its ledge can barely be hit (0 to 6 HP in 3 s of MG fire). Decide whether the ledge throw stays dodge-only.
- The L9 bridge wedge was not reproduced; the post-evacuation bay circling (about 16 s) is under the 20 s stuck threshold.
- Run 1 also flagged L9 P2 enemy-frozen at tick 6604, during the engine stall (infected 2.6 m away in chase, unmoved for 5 s). Run 2 did not flag it. Not investigated.
- The "Kill gorilla" ring sits on the arena centre, not on the gorilla (guidance taste).
