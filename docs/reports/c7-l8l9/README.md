# c7-l8l9: real-input QA sweep L8-L9 (head 056624f1, PROD batch203, 2026-11-29)

Method: `tools/playtest/play.ts --levels L8|L9 --quality high|low --zoom 1.5 --capture-zooms 1,1.5 --no-skip --level-minutes 8`, mortal, one browser at a time through the pool, ports 5461/5462. L9 was also run once per authored route (`--l9-route road|countryside|dry-shortcut`) at both tiers (8 L9 runs plus the 2 default runs). The L8-to-L9 handover was timed and driven by `tools/qa/accept/c7-l9-handover.mjs` from this head's own L8 completion save. Raw captures stay in `test-results/playtest/c7-*` and `test-results/c7/`; every cited frame was opened. The old fixture scripts (sweep-c5/c6, fix51-r10c saves) assert a source hash of an older head and were not re-run. The driver is a generic bot, so deaths are a fairness signal. One run per tier and route.

## Numbers

| Run | Deaths | Sim s | Finished | Notes |
| --- | --- | --- | --- | --- |
| L8 high | 4 | 476 | no, stuck at the gorilla arena | 3 of 4 deaths in the gorilla arena; P2 stuck-at-ring 20 s (tick 27212), noProgress 42.8 s |
| L8 low | 1 | 475 | yes, APC 25/25 aboard, handover to L9 | gorilla arena took 124 s; P2 enemy-frozen gorilla #398 (tick 17903) |
| L9 high / low (default) | 0 / 0 | 193 / 189 | yes | P1 ally-passive (low, bot) |
| L9 road high / low | 0 / 1 | 183 / 210 | yes | low death in "Engine stalled - hold out" at tick ~5917, respawn restarts the 0:19 hold |
| L9 countryside high / low | 0 / 0 | 199 / 198 | yes | school bus ram warning at the bridge (high) |
| L9 shortcut high / low | 0 / 0 | 256 / 193 | yes | |

Handover (fixture, not a quiet window): low 4617 ms, high 4481 ms, same APC id 425, 1000/1000, 25 passengers. The driver's own frame log shows 1283 ms for the L9 load.

## Rows

Status key: PASS / FAIL / P (taste or not reached, exact frames given). Reviews are in `docs/qa/reviews/*.json`; sheets in `sheets/`, run receipts in `runs/`.

| Row | Verdict | Numbers | Evidence | P-note |
| --- | --- | --- | --- | --- |
| L8-01 | P | start rack has 6 weapons incl. assault rifle (criterion: 5); entry was debug, not a carried L7 save | sheets/L8-01, runs/c7-L8-high-summary | needs a carried L7 save; assault rifle in rack is an open point |
| L8-02 | FAIL | ring + pin drawn on the plaza during the 30 s hold (summary: pinVisible true at tick 1200); native ledger says marker null | sheets/L8-02 (high t2716) | taste: the ring may be the intended "stay here" cue; criterion says no marker |
| L8-03 | P | native census PASS; calm now 20 s, healthy animals not framed | sheets/L8-03 | tour route capture needed |
| L8-04 | P | not reached | sheets/L8-04 | entrance strips needed |
| L8-05 | P | 0 Alphas seen; Hale line seen; Mega at boarding hold not seen | sheets/L8-05 | |
| L8-07 | P | six arenas + per-leg HUD text walked in the low run (ticks 4651-25019); widths/second path not measured | sheets/L8-07 | |
| L8-08 | P | flamingo, zebra, elephant, gorilla read infected; live lion never framed | sheets/L8-08 | frames: high t13563, low t13565, low t24386, high t16270 |
| L8-09 | P | 25/25 boarded, no APC gun; late-member guidance not exercised | sheets/L8-09 | |
| L8-10 | P | 4.48 s high / 4.62 s low (limit 6 s), id 425, 1000 HP kept | runs/handover-*.json | not a quiet window; damaged hull not tested |
| L8-11 | P | 7/10 | sheets/L8-11 | frames: high t12 (good), high t13563 (good), high t27106 and t21686 (gorilla arena almost black) |
| L9-01 | PASS | control at tick 1 after key; 4.49 m/s at 0.5 s; 25 passengers, 1000 HP; corgi hidden; legs in cab | sheets/L9-01, L9-01b, runs/handover-high | |
| L9-02 | P | not reached | | detour fixture needed |
| L9-03 | PASS | drawn hostile in every 60 s driving window of 8 route runs (sparsest 17/57 samples) | sheets/L9-03 | |
| L9-04 | P | 1000 to 760 to 150 in 90 s on the default route; not separable from boarders | sheets/L9-04 | |
| L9-05 | P | lowest 150/200 CRITICAL, 0 HP not reached | sheets/L9-05 | |
| L9-06 | P | HUD bar matches in every frame; no arrow over the APC; wedge not tried | sheets/L9-06 | |
| L9-07 | P | crash once in 10/10 runs; wreck whole; flat orange fire sprite | sheets/L9-07 | high road t10836, low t10834 |
| L9-09 | P | 3 hitches (max 383 ms) in 10 runs, no freeze | runs/c7-L9-high-summary | seams/chunks native only |
| L9-10 | P | not measured | sheets/L9-11 | |
| L9-11 | P | boarders on every route; climb/damage/shake-off not measured | sheets/L9-11 | |
| L9-12 | P | 6/6 route runs reach the bridgehead; obstacles not individually checked | sheets/L9-12 | |
| L9-13 | P | pit-stop not reached | | fixture needed |
| L9-14 | P | bus at the gate, "lining up a ram" text once; ram/spill/end not seen | sheets/L9-14 | |
| L9-15 | P | countdown, 3/4 at trucks at defence complete, sprint to trucks seen | sheets/L9-15 | |
| L9-16 | P | span collapse not captured | sheets/L9-16 | bridge burst fixture needed |
| L9-17 | P | axe-only hot bar after crash; fall not captured | sheets/L9-17 | |
| L9-18 | P | all runs end at reach-outskirts; handover to L10 not played | sheets/L9-07 | |

## Per level

- L8 glitches: gorilla stuck (D1), plaza ring during the hold (D2), alternating hold text (D3). Stunning? Yes in the lit parts (plaza, flamingo pond, zebra paddock, elephant yard) and no in the gorilla and monkey arenas, which are nearly black with an empty floor; missing: light and props in those arenas, and the escorted group is absent from arenas. Deaths on a mortal run: 4 (high, never past the gorilla) and 1 (low, finished).
- L9 glitches: wreck fire is a flat sprite (D4), generic bot flags (D5). Stunning? Yes: rain, headlights, smoke trail, rail crossing, evacuation gate with bus and barricades, and the burning wreck with the Mega are strong at zoom 1.5; the dark paved bridge approach and the dark boxy wreck are the weak spot. Deaths: 0 on 7 runs, 1 on the low road route.

## Defect list with repros

1. D1 (P2, fairness/AI): the gorilla (#398) stands still in state `chase` 7-14 m from the courier at the arena's south structure while she stands on the "Kill gorilla 0/1 - 0 m" ring (the ring is at her feet, no marker to the gorilla). High: noProgress 42.8 s, P2 stuck-at-ring (tick 27212); low: enemy-frozen (tick 17903). Frames: high 28577-sample-cap, low 17903-enemy-frozen. High never kills it in 6.5 min (3 deaths); low needs 124 s. Repro: L8 high, play to the gorilla arena (checkpoint arena-gorilla, tick ~15800), die once, respawn on the ring and wait.
2. D2 (L8-02 FAIL): plaza ring and pin drawn during the "Protect the group!" hold. Repro: L8 from the start, wait 20 s, look at the courier's feet until tick ~3000.
3. D3 (P3): tracker flips between "Stay with the group" and "Protect the group!" every 5-7 s during the hold (high ticks 1244, 1568, 1978, 2320, 2871, 2941).
4. D4 (P, taste): L9 wreck fire is a flat orange egg sprite at the front; crawl pose beside the corgi reads upside down (low t10834); wreck tail meets the bridge abutment (high road t10836).
5. D5 (generic-bot flags, unconfirmed): L9 P1 ally-passive (APC #667 stands with boarders, low default tick 4219, APC 410/1000) and P2 enemy-frozen infected at the stalled APC in every run (ticks 5987-9438). The stalled-engine hold-out restarts at 0:19 after a respawn (low road, tick 6050).
6. D6 (open point): L8 start rack includes `weapon.assault-rifle`; criterion lists axe, handgun, MG, shotgun, rocket.

## Files

`tools/qa/accept/c7-l9-handover.mjs` (handover fixture), `tools/qa/accept/c7-write-reviews.ts` (review writer), `sheets/` (one 720 px frame per row), `runs/` (summaries, issues, handover receipts).
