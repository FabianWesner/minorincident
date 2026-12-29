# v3-l1l3 - fresh-head acceptance review of L1, L2, L3

Head reviewed: `8e75b41a` (batch210). No game code changed (src/, public/, layouts untouched). QA tooling added only: capture/producer scripts `tools/qa/v3-*.ts`, `tools/qa/v3-sheet.py`, `tools/qa/accept/v3-write-reviews.ts`. All reviews are written through `writeReview` (sha256 evidence + concrete observation) so the tracker shows them FRESH. `npm run qa:accept -- --level L1|L2|L3 --skip-browser --reuse` was re-run at the end; the native receipts matched this source hash (`e6ca2c6e...`), i.e. the sim receipts of the earlier sweeps are current and only the render-side clauses had gone stale (21 files in src/render, src/ui, src/assets, public, data changed since the old reviews: GroundField, HealthBars, RoutineProps, CrowdAccessories, GameView, Hud, VehicleView, l3 smoke size).

Method: real-input playtests (`tools/playtest/play.ts`, HIGH then LOW, zoom 1.5, one browser at a time through the pool, ports 5421/5422) for the fairness numbers, plus Scene Lab producers (complete bot, god mode only where stated, fixed-tick photographs) for each row. Every cited capture was opened; contact sheets under `test-results/v3/` (git-ignored, hashes in the review JSON), small receipts under this directory.

Tracker after the final `qa:accept` run (L1 / L2 / L3): PASS 10 / 10 / 10 (was 5 / 4 / 5 at the start of the lane), FAIL 0 / 1 / 2, NOT CHECKED 7 / 5 / 4. Fresh reviews written: 16 PASS, 7 P, 5 FAIL (reviews of rows the tracker cannot close, see D8, count as FRESH but the row stays NOT CHECKED).

## Row verdicts (tracker after the final qa:accept run)

PASS = native clauses PASS on this source and the exact-clause review FRESH PASS. P = needs the PO (exact frames named in the review JSON note). FAIL = fresh numbers + repro. "stale" = not re-reviewed in this lane.

| Row | Verdict | Numbers | Evidence | P-note |
|---|---|---|---|---|
| L1-01 | PASS | native (unchanged) | fix51-verify | |
| L1-02 | PASS | 58 high / 51 low civilians, 0 infected, 0 combat, longest unfaced idle 2.22 s | v3-L1-02 ledger, playtest t12 frames | |
| L1-03 | PASS | same clerk 155/148, carry>give>wave>walk>re-enter, 321 ticks per tier | L1-03 receipt, 22 frames | |
| L1-04 | P | technician 154/147 walks, signs, takes box (tick 505), re-enters (646) | L1-04 receipt, sheets | "PROD quality or better" needs the PO; frames high/low 0120, 0177, 0505, 0600, 0706 |
| L1-05 | P | delivered 3371 > flicker 3610 (4.0 s) > blast 3700 > ringing 3712 > smoke 3784 > screams 3820 (3.5 s after flicker) | L1-05 receipt, 14 frames | blast frame <= 50 ms is a perf-window clause, not measured; the objective box still shows the delivered checkmark in the quiet window |
| L1-06 | PASS | 5 exits, technician first, headings 105/109 deg etc., burst frames | L1-06 receipt | |
| L1-07/08/09/13 | PASS | native, unchanged | | |
| L1-10 | PASS | warning before first appearance 10/10 high, 9/10 low (>= 80 %), 7 controls reject | L1-10 measurement | |
| L1-11 | stale (PASS 11-28) | one fresh data point: W held reaches 7.5 m/s (31 cruise ticks) on both tiers before the bike meets the mailbox; steering and fence-dismount runs were not completed (assisted ride from the depot never left the depot yard, 1500 ticks) | v3-L1-11 (stdin harness), cmds in test-results | needs a hand-routed run like the earlier lane |
| L1-12 | stale (PASS 11-28) | not re-run | | |
| L1-14 | P | 10 residents, first visible 0.3-0.9 m from the door; within 20 m of an idle courier: 0,0,1,1,3,3,4,4,5,7 at +4.5..+28 s | L1-14 receipt, sheet | the +90 s settled 16 m-wait window was not re-measured (no producer retained) |
| L1-15 | PASS | Get-in calls 6408/6648/6888, live infected 50-57 high / 25-30 low until entry, gate closes at 7107, corgi 1.6 m inside; zoom 1 and 1.5, both tiers | L1-15 z1/z15 receipts, sheets | |
| L1-16 | stale (FAIL 11-07) | playtest driver finished L1 on both tiers in 151-163 s, max stall 14.6 s - not the screenshot-only Luna run the row needs | | needs the Luna lane |
| L1-17 | P | morning/outbreak frames both tiers | L1-17 sheet | inhabited but sparse (2-4 figures), outbreak reads on the minimap more than in the main view |
| L2-01 | PASS | bench ids 127-130 calm, 12 opening frames, alarm 23.15 s | opening receipt, sheet | |
| L2-02 | PASS | rack ring clear of sign and bollard at 3 zooms, both tiers/backends | opening sheet | |
| L2-03 | PASS | ride 24.32 s, crew exit 0.8 s after arrival; cab cutaway shows 6 firefighters + courier; arrival frames no longer opaque | L2 tour, a1 sheet, ride crop | courier is a translucent outline at the arrival tick |
| L2-04/07/08/10 | PASS | native, regenerated | | |
| L2-05 | PASS | 30/20 trapped, first out +0 s, pressing crowd frames | tour crops | |
| L2-06 | PASS | 24 ambush (3 x 8), first drawn infected on screen at +15 ticks (0.25 s), 4 cells | L2-doors receipt | |
| L2-09 | stale (PASS 11-07) | native: aggressive axe lesson dies at 86 s low / 92 s high; mortal +10/+90 s census still NOT CHECKED in the fixtures | | |
| L2-11 | PASS review, tracker NOT CHECKED | low 28 at radio / 27 escape area / 3 groups / 7 % chase / 6 singles; high 55 / 33 / 4 / 3.6 % / 6 | native fixture + escape frames | tooling gap D8 |
| L2-12 | FAIL | high/complete attack rate 31.38/min > 30 (low 13.68) | native receipt | repro below |
| L2-13/14 | stale (PASS 11-07) | L2-14 native side approach PASS (13 cluster, 6 killed = 46 % low), alarm approach NOT qualified in both tiers (high bot killed 49) | | |
| L2-15 | PASS | 4 officers (shot sources 131-134), 8 civilians, 3 lit police vehicles, gate closes 0.6 s after crossing, 4 cells | L2-checkpoint receipt | crossing latency D3 |
| L2-16 | P | matched-zoom L1 vs L2 sheet | L2-16 sheet | harder/higher sun reads; "wounded streets" is mostly the scene, not the facades |
| L3-01 | PASS | handgun at tick 267 (4.45 s) at the armory (0.46 m), native 2-hit specimen PASS; handgun magazine 0 / reload 0 in the catalog, HUD prints counts only for magazine weapons | armory-location.json, tour | the 600-shot browser trial was attempted and failed (scripted input never fired the weapon), so "no ammo UI over 600 shots" rests on the data definition + frames |
| L3-02 | PASS review, tracker NOT CHECKED | 5.0 s after pickup, waves 15/25/35, 20 % police, opening wave 5/15 on screen within 2 s, 5 directions | tour receipt | tooling gap D8 |
| L3-03/04/08/09/11 | PASS | native, regenerated | | |
| L3-05 | PASS | camera 19.0 > 28.4-28.5 (x 1.5) during the yard attack, both tiers | tour | |
| L3-06 | FAIL | low following distance maxima 6.513/6.001/6.029/6.305 m (> 6); high not measured | native fixture | |
| L3-07 | PASS | officer hits 220/190/169 low, 308/186/193 high; player damage <= 20 | native + frames | |
| L3-10 | PASS | 53/50 admissions per 10 s, 28-32 m behind the line, offscreen, stops on advance | native fixture | |
| L3-12 | PASS review, tracker NOT CHECKED | HUD distance equals straight-line distance to (225,0) in 26 of 26 frames; ring fixed | tour | tooling gap D8 |
| L3-13 | P | continuous deck, both tiers; hairlines near ramp 1 (x 144-156) | L3-13 sheets | frames high-x144/x150-z0.5, low-x150/x156-z0.5 |
| L3-14 | PASS | 9 soldiers, rest ledger 301 ticks clean, evacuation 900 ticks = 15 s, ring in pull-back (62.7) | native-rest ledger, tour | |
| L3-15 | P | courier visible at the edge of ~39 infected (high x75) and in front of 58 in view on the ramp (high x150); no extra outline; literal 80-in-view not reached (peak 58 high / 19 low) | tour frames | high-t8580-route-x75.png, high-t9630-route-x150.png |
| L3-16 | FAIL | alley stretch x -15: <= 1 smoke column in 4 of 4 cells | smoke sheets | repro below |

## Fairness (mortal real-input driver, same driver as the previous sweep)

| Level | HIGH | LOW | Previous sweep (233eab9) |
|---|---|---|---|
| L1 | 1 death, 1 assist, finished 163 s | 1 death, 1 assist, finished 151 s | 1 / 0 |
| L2 | 5 deaths, 1 assist, finished | 1 death, 1 assist, finished | 5 / 2 |
| L3 | 8 deaths, 0 assists, finished | 1 death, 0 assists, finished | 4 / 5 |

L3 high doubled its deaths (4 > 8); low improved. One run per cell, so the spread is unknown. All six runs finished the level.

## Defect list

| # | Sev | Where | Finding | Repro |
|---|---|---|---|---|
| D1 | P2 | L3-16 | Backyard/alley stretch at x -15 (ticks 5400-5910) shows <= 1 faint smoke column in all four cells (high/low x zoom 1/1.5); the courier also walks behind a roof there. Same spot as the earlier FAIL. | `TOUR_ZOOM=1.5 L3_TOUR_OUT=test-results/v3/l3-smoke-z1.5 sh tools/e2e-lock.sh npx tsx tools/qa/v3-l3-smoke.ts`, open `*route-x-15*` |
| D2 | P2 | L2-12, L3-06 | L2 high attack rate 31.38/min (> 30); L3 low officer following distance up to 6.51 m (> 6), high distance unmeasured | `npm run qa:accept -- --level L2 --skip-browser --reuse` (resp. L3), inspect the named clauses |
| D3 | P2 | L2 checkpoint | Crossing registers only when the courier is inside the gate opening z 24.9-35.3; the bot waits at z 37.8, 2.5 m north of it, 1.7 s / 2.5 s (high) and 12 s (low zoom 1) after reaching the gate x; the low real-input playtest hovered at the ring ("Reach the police checkpoint at the bridge - 1 m", HP 78 to 100) for 34 s (ticks 9438-11496+) before the level continued. The ring is at (79.5, 30) with a "1 m" HUD, so a player standing on it for 34 s is the repro. | `CP_CELLS=low:1 L2_CP_OUT=test-results/v3/l2-checkpoint2 sh tools/e2e-lock.sh npx tsx tools/qa/v3-l2-checkpoint.ts`; playtest `--levels L2 --quality low --zoom 1.5` |
| D4 | P3 | L3-13 | Evade-only L3 bot (god mode, never fights) stops at x 161.5 on the first ramp top from tick 6952 to 36000; 5 deck infected within 1 m plus 5 chasers at ground level (y 0.83) directly under the deck, all in chase mode, never resolving. Complete bot passes. | `TIER=low TICKS=9500 npx tsx tools/qa/v3-l3-evade-probe.ts` |
| D5 | info | L2-11 | At the radio tick the high run has 54 living of which 22 in chase mode (41 %); the row's native metric (escape area only) is 3.6 %. Different measurements; noted for the orchestrator. | `L2_TOUR_OUT=... TOUR_ZOOM=1 npx tsx tools/qa/v3-l2-escape.ts` |
| D6 | info | L2 opening | Objective "Take the fire axe" has no marker/pin for the first 23 s; the playtest driver flags a 20 s stall (P2 stuck-navigating, ring visible in the frame). By design the calm phase is 23 s and the axe is optional. | playtest L2 |
| D7 | info | L3 deaths | L3 high 8 deaths with the playtest driver (4 before). | playtest L3 high |
| D8 | tooling | tracker | Rows with a FRESH PASS review that cannot reach PASS: L3-02 and L3-12 have no entry in `completeNativeRows` (evaluate.ts) so `automatedComplete` is false; L2-11 requires 'native axe-route bridge-start escape-area census...' which no fixture produces; L1-05/L2-16/L3-13 are P. Add the entries (L3-02: its 32 native clauses, L3-12: `[]`) or drop the requirement. Not changed here (evaluator edits are out of scope). | `node -e` on docs/reports/fix51-verify/L3.json |

## Not refreshed (still stale in the tracker)

L1-11 (steer/dismount), L1-12 (alley passage), L1-16 (Luna route), L2-09, L2-13, L2-14 (alarm approach not qualified natively). They need hand-routed physical-input harnesses, the Luna lane, or the older producers that were not retained. The 600-shot handgun/horde trial (`tools/qa/v3-l3-shots.ts`) is broken: the scripted input never fires the weapon (0 shots in 24000 ticks); not debugged further.

## Files

Added: `tools/qa/v3-*.ts` (producers copied/adapted from `sweep-a2-*`, `fix60-a-*`, `v1-l1l10` producers; new `v3-l2-tour/doors/checkpoint/escape`, `v3-l3-smoke/shots/evade-probe`), `tools/qa/accept/v3-write-reviews.ts`, receipts under this directory, review JSON `docs/qa/reviews/L1-02,03,04,05,06,10,14,15,17 / L2-01,02,03,05,06,11,12,15,16 / L3-02,05,06,07,10,12,13,14,16`. Regenerated by `qa:accept`: `docs/qa/acceptance-status.md`, `docs/reports/fix51-verify/*`.
