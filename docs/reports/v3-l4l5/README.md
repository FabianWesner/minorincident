# v3-l4l5: acceptance review sweep L4 and L5, 2026-11-30

Head: main 0aa45644 (PROD batch214 plus the playtest-driver fix eyes.ts/session.ts). No game code, evaluator or target changed. Tools added: `tools/qa/accept/v3-write-reviews-l4l5.ts`, `v3-collect-l4l5.sh`. Method: `tools/playtest/play.ts` mortal real keyboard/mouse input, HIGH first then LOW, zoom 1.5 (captures at 1 and 1.5), one browser at a time through the pool, port 5425, plus `--checkpoints` segments (L4 line-1, nests, armor, line-break; L5 survivor-1..5). Raw captures stay in `test-results/playtest/v3-*`; cited frames (720 px) and summaries are in this folder, all opened. 22 reviews written via `writeReview`.

Driver note: runs `v3-L4-high`, `v3-L4-low`, `v3-L5-*`, `v3-L4-cp-*`, `v3-L5-cp-high` ran BEFORE merging the driver fix; only `v3-L4-fix-high/low` use the fixed driver. Visual verdicts do not depend on it.

## Fairness (deaths, mortal real input)

| Run | Tier | Deaths | Result |
| --- | --- | --- | --- |
| L4 full | high | 9 | finished 275 s wall (old driver); all 9 in the hold, ticks 4112..12749 |
| L4 full | low | 16 | finished 327 s wall (old driver) |
| L4 line-1 + line-break segments, old driver | high | 9 / 8 (per 120 s) | |
| L4 line-1 / line-break, FIXED driver, 200 s each | high | 14 / 13 | not finished |
| L4 line-1 / line-break, FIXED driver, 200 s each | low | 14 / 12 | not finished |
| L5 full | high | 9 | 0/5 survivors at the 8 min cap |
| L5 full | low | 8 | 0/5 at the 8 min cap |
| L5 survivor-1..5 segments | high | 1, 0, 0, 0, 0 | survivor-5 reaches the metro, L6 loads |

D1 (L4 hold, P2) is NOT explained by the driver bug: with the fixed driver deaths went from 9 to 14 in a hold segment. Death sources (low, `tools/playtest/death-sources.ts`): ordinary hazmat, firefighter, riot and armored infected land 10 HP melee hits about every 0.7 s from one or two attackers; a death is 6 to 12 consecutive hits (7 to 14 s) with y=0.7 (floor, no ledges), and the bot dies about every 13 s of game time. So the bot stands in melee while holding with the MG. Whether a human would be killed that often is not established (target 0 to 2 deaths); the rows L4-04/L4-07 native clauses are unchanged.

## Rows (verdict, numbers, evidence, P-note)

| Row | Verdict | Numbers | Evidence | P-note |
| --- | --- | --- | --- | --- |
| L4-02, 03 | P | calm walk and pickup tick not framed; native PASS | L4-arrival-high-t11 | |
| L4-05, 08, 10, 11 | P | breach frames show infected through wall gaps, brutes/armored; tank, helicopter, HMG fire not framed | L4-north-breach-high-t5424, L4-south-breach-high-t13543 | |
| L4-12 | PASS | riot, hazmat, firefighter, brute, ordinary clothes in one view | t5424, t13543, line-break | |
| L4-13 | P | hide step passed high 32 s, low 89 s; no route census | L4-escape-low-t16264 | |
| L4-14 | P | fires burning at the plaza edge; counts not taken | L4-linebreak-high-t5608 | |
| L4-15 | P | no top-down snap in 40+ frames; slab edge against bare green with dithered strips at line-break | L4-linebreak-high-t5608 | PO: intended edge or void? |
| L4-16 | P | bar then wait reached, L5 loads | summaries | |
| L4-17 | P | corpses flat and readable, player never under one; D3 hundreds of dropped gun models on the floor | L4-line1-weapons-high-t2769 | |
| L4-18 | P | huge mixed war reads; player partly hidden among bodies at 10 HP | t5424, t13543, t2769 | PO taste |
| L5-02, 03 | P | not measured in browser; frames show singles and pairs | L5-street-high-t2748 | |
| L5-05 | P | full runs 9/8 deaths and 0/5 at 8 min; segments 1,0,0,0,0 | summaries | D2 |
| L5-06 | P | no world ring/pin/arrow at hiding places (PASS for that clause); caption at the spot | t2748, t2775 | ping and ranges unmeasured |
| L5-07 | P | no muted run | L5 segments | |
| L5-10 | P | Sam lost his rifle, survivors unarmed in frame | t2781 | |
| L5-11 | P | heroine coloured in fog, high and low; bus not reached | t16295, t16261 | PO |
| L5-12, 14 | P | metro reached in 32 s, no occupant frame; same street kit as L4 | | PO |

## Defects

1. D1 (P2, L4 fairness, both tiers): see above; repro `sh tools/qa/accept/v3-run.sh v3-L4-fix-high --levels L4 --quality high --zoom 1.5 --checkpoints line-1,line-break --session-seconds 200`.
2. D2 (P2, L5 fairness): from the start the real-input bot never finds a survivor in 8 min and dies 8 to 9 times in the streets (fog frames: 62 HP and 3 HP, three or more attackers each); from survivor-N checkpoints 0 deaths.
3. D3 (P3, L4 visual): several hundred tiny rifle and pistol models strewn over the plaza floor around the courier at the line-1 checkpoint (t2769).
4. D4 (P3, L4 visual): plaza slab ends in a hard edge with dithered hatch and bare green ground at the line-break checkpoint (t5608, t8369).

## What is open

L4/L5 clauses that need counters (route contacts, tank/HMG, muted play, metro occupants, matched camera pairs) and a human-pace fairness check for D1/D2. The `qa:accept --skip-browser --reuse` result is appended below.
