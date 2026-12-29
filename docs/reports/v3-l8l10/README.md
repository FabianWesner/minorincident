# v3-l8l10: acceptance review sweep L8-L10 on batch210 (8e75b41a), 2026-11-29

Method: `tools/playtest/play.ts --levels L8|L9|L10 --quality high|low --zoom 1.5 --capture-zooms 1,1.5 --no-skip --level-minutes 8`, mortal, real keyboard/mouse input, one browser at a time through the pool wrapper (ports 5431), via `tools/qa/accept/v3-run.sh`. Fresh `npm run build:qa` of this head. Raw captures stay in `test-results/playtest/v3-*`; the cited frames (720 px) and run summaries are in this folder. Every cited frame was opened. Reviews are written by `tools/qa/accept/v3-write-reviews.ts` (37 rows FRESH; 7 stale rows are rows the native tracker already scores PASS: L8-06, L9-08, L10-04, 10, 13, 14, 15). `qa:accept --skip-browser --reuse` re-run for L8, L9, L10.

Freshness note: the L8/L9/L10 review-relevant source changed since the c7 sweep (056624f1) only by perf commits (shared node builds in CrowdView, GroundField, HealthBars, RoutineProps, CrowdAccessories, PaletteMaterial, staticBatch; data/l5). The earlier c7 verdicts were therefore re-issued on this head with fresh frames where a run touched the clause; clauses no run reached stay P.

## Runs

| Run | Deaths | Sim s | Finished | Notes |
| --- | --- | --- | --- | --- |
| L8 high | 5 | 477 | no (8 min cap, gorilla arena) | 3 deaths in the gorilla arena region |
| L8 low | 5 | 477 | no | P2 stuck-at-ring tick 23299 (gorilla next to the ring) |
| L9 high | 0 | 189 | yes | 0 issues |
| L9 low | 0 | 303 | yes | P1 ally-passive tick 4579; P2 stuck-navigating tick 13876 (APC among wrecks, "barely functional") |
| L10 high | 0 | 264 | no (bot abort) | P2 tick 11635, P0 cannot-finish tick 15839 in the farmstead |
| L10 low | 0 | 306 | no (bot abort) | P2 tick 14161, P0 cannot-finish tick 18370 |

## Rows (before = tracker NOT CHECKED unless noted)

| Row | Verdict | Numbers | Evidence | P-note |
| --- | --- | --- | --- | --- |
| L8-01 | P | start rack 6 weapons incl. assault rifle (criterion 5); debug entry | v3-L8-*-summary | needs carried L7 save |
| L8-02 | FAIL | ring + pin drawn at t12 and t2721, pinVisible true at ticks 12 and 1212 on both tiers | L8-hold-ring-high-t2721.jpg | ring may be the intended stay-here cue |
| L8-03/04/05 | P | no tour/entrance/Alpha frames; no Alpha seen | summaries | |
| L8-07 | P | per-leg text through flamingo, lion, primate, zebra, gorilla house both tiers; second path not walked | L8-zebra-high-t13564.jpg | |
| L8-08 | P | flamingo, zebra, gorilla read infected; live lion not framed | L8-zebra-high-t13564.jpg, L8-gorilla-low-t23299.jpg | zebra splayed legs: frame high t13564 |
| L8-09 | P | boarding not reached (both runs died at the gorilla); c7 low had 25/25 | | |
| L8-10 | P | not re-run; fixture 4.5 s / 4.6 s | | |
| L8-11 | P | sanctuary strong, paddock good, gorilla arena lit orange; 5 deaths per tier | frames above | PO taste |
| L9-01 | PASS | control at t9, 1000/1000, corgi hiding, rider in cab | v3-L9-high-summary | |
| L9-03 | PASS | hostile drawn in driving frames, both tiers | summaries | |
| L9-02/04/05/09-18 | P | 0 deaths both tiers; clause fixtures not run | summaries | |
| L9-06 | P | HUD bar 280/1000 matches hull; 20 s wedge among wrecks on low | | |
| L9-07 | P | crash once, wreck whole; flame is a flat orange egg sprite | L9-wreck-high-t10820.jpg | taste |
| L10-01 | P | unarmed fists start, Reyes radio, machete before t2717, no dogs/Alphas seen | L10-pickup-high-t2717.jpg | night road dark |
| L10-02/03/06/07/08/09/11/12 | P | not reached: real-input runs stop in the farmstead (D7); old v1 FAILs were native clauses since fixed | L10-farm-low-t14161.jpg | needs checkpoint-preset run |
| L10-05 | P | a weapon is picked up by real input before t2717; distance not measured | | |

## Defects

1. D1 (P2, L8 fairness, both tiers): the gorilla (#398) stands in chase state beside the "Kill gorilla" ring; the courier dies 3 to 5 times and the run does not finish in 8 min. Repro: L8 high or low, play to the gorilla arena (checkpoint arena-gorilla, tick ~15800 to 23300). c7 low once finished with 1 death, so it is run-dependent.
2. D2 (L8-02 FAIL): ring + pin drawn during the plaza hold. Repro: L8 start, frames t12 and t2721.
3. D3 (P3): tracker flips between "Stay with the group" and "Protect the group!" during the hold (c7 ticks 1244 to 2941; not re-measured).
4. D4 (P, taste): L9 wreck fire is a flat egg sprite.
5. D5 (P2, L9 low): APC wedges among wrecks at the bridge approach, 20 s with no progress (tick 13876, "APC barely functional"). Also P1 ally-passive tick 4579 (ally vehicle 667 stands with an infected attacking it).
6. D7 (P2 for guidance, bot P0): L10 farmstead. During the farm step the ring/arrow/minimap point at the next unclaimed weapon pickup (markerAnchor farm branch, `cureWeaponPickups`), so after the player passes a pickup, HUD distance rises (19 m at tick 9192, 464 m at tick 15839) while the playtest observer marker stays at cure-military (1857,25). The bot follows its own marker, walks 600 m past the pickup, and the generic cannot-finish P0 fires on both tiers (ticks 15839, 18370). A human following the arrow turns back; whether leaving the pickup behind is a design gate or a soft-lock was not established. Repro: L10 start, walk east past the second pickup without taking it. Frames: L10-farm-low-t14161.jpg.
7. D8 (open point): L8 start rack includes weapon.assault-rifle.

## What is open

L8 completion and boarding, L10 beyond the farmstead (preset-based runs needed), all fixture-only L9 rows, perf rows (quiet window). No game code, evaluator or target changed. Tools added: `tools/qa/accept/v3-run.sh`, `v3-collect.sh`, `v3-write-reviews.ts`, `v3-fresh.ts`.
