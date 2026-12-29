# One route start cell

## What changed

`NavGrid.startCell(position, radius)` now delegates to the radius-aware `nearestCell`. It searches up to six cells each way and requires a straight, body-clear segment to the cell. The walk-out guard, queued and immediate searches, flow entry, player routes and level reachability queries use the same answer. The queue no longer repeats the same lookup after a failed escape. It backs off as before when neither a start nor an exit exists.

The archetype brain releases an active pursuit assignment when its target is turning or has turned. This leaves ordinary living targets, including temporarily grabbed defenders, eligible for the existing pursuit policy. No changes to levels, actor stats, collision rules or test thresholds.

## Why the perimeter replay failed

I traced the seed 1 L4 outside-wire test with the complete bot and god mode. The test measures travel near the perimeter over 301 ticks, checks connectivity to the courier, and exempts repeated barricade damage and certain crowds with a path. A crawler attacking a soldier can satisfy the test's definition of stopped.

* With six cells everywhere and the old targeting code, the first changed walk-out was actor 265 at tick 10815. At (−13.182, −16.391), its escape to (−14.25, −14.75) was obstructed. The old guard returned −1 and sent it straight toward the exit. The new guard and queue both found cell 33118. It waited one tick and steered toward (−15.75, −16.25). Restoring only the old guard with six-cell planning made the replay pass. The earlier movement changes which encounters occur later.
* Actor 201 itself had no active escape. At tick 13650 both queries gave 32092 and the crawler had a clear line to soldier 89, about 0.725 m away. Steering stopped in melee range between grabs. The crawler stayed at (−18.609, −17.549) and made zero-damage grabs against 89 at ticks 13625, 13706, 13787 and 13868. The test reported ticks 13598–13899.
* Perception had cleared the heard target, but `victimOf` still preferred the assignment until tick 15177. A turning soldier retains the same id and positive HP. Infected hits against a turning body do no damage. The assignment could even outlive conversion. A trial that cleared every target missing from perception also cleared temporarily grabbed soldiers and failed the replay on actor 415. The final change checks the target's infection state directly.
* In the fixed replay, 89 had entered the stagger phase with 95 HP by tick 13516. Actor 201 lost both references at 13517, acquired a different heard target and travelled 13.96 m in the original window. There were no further grabs against 89 in that window.

## Regression coverage

Both new tests failed on the original code and passed after the change. The narrow passage in `navigation.test.ts` has a closer cell across a wall and a visible cell four steps away. The guard allows the queue to route from that visible cell. The crawler in `infected-ai.test.ts` loses its pressure target both at the start of infection and after immediate conversion.

## Fingerprints

I traced the seed 1 high-quality bot with the original and new queries side by side. These are the first changed decisions and the next differing 120-tick state samples.

| Level and input | Decision | First differing sample |
| --- | --- | --- |
| L3 complete | Tick 7075, actor 453 at (63.45, 4.81) can queue from 85306 instead of walking straight | 7080 |
| L3 retry | Tick 6847, actor 447 at the same passage finds 85306 | 6960 |
| L4 complete | Tick 6583, actors 366 and 372 release turning soldier 84. The first changed guard follows at 8206 for actor 239 | 6600 |
| L4 retry | Tick 4650, actor 332 at (−34.89, 13.52) finds 55521 | 4680 |

The full Hetzner comparison against `a4fe5318` matched 52/60 cases exactly. High and low first diverged at the same samples above, for both core and full hashes. Only the eight L3/L4 complete and retry records were replaced from the Linux run. The updated fixture matches all 60 recorded cases. A second Hetzner compare restricted to L3 and L4 matched 12/12. Every empty input and every case on L1, L2 and L5–L10 stayed identical. Outcomes stayed identical too. The last L3 samples moved from 12360 (complete) and 11760 (retry) to 11520 for both. L4 still ran to the 14400-tick comparison limit.

## Validation and open items

The Hetzner focused run passed the 11 L4 contact tests, four existing navigation tests and three steering tests. Both added tests also passed locally with one worker. Type checking passed on Hetzner.

L3 native acceptance had zero FAIL rows across 29 global and 16 level checks. Both tiers completed the bot route, passed 21 fixture clauses and matched the checkpoint control with six checkpoint clauses. Eleven level review rows remain open. Exit 1 came from the separate `L3-02 stream` threat flag. A focused passive seed 1 replay on the original code and the fix gave the same tick 4201 state hash (`8da93e1f`). Both admitted 14 of 15 opening actors within 18 seconds and all 15 eventually. The other waves admitted 25/25 and 35/35 in time. That admission timing remains open.

L4 native acceptance had zero FAIL rows across 29 global and 18 level checks. Both tiers completed the bot route, passed 11 fixture clauses and matched the checkpoint control with six checkpoint clauses. Fourteen level review rows remain open. Exit 1 came from the separate passive wave flag for `war-0@1971`. Its first attack was at 21.35 s against a 20 s limit. The original code and the fix both produced 21.35 s and the same tick 4201 state hash (`50b8e06c`) in a focused seed 1 replay.

The final Hetzner run of `npx vitest run --maxWorkers=1 --project default --project architecture` passed 113 files with 546 tests passed and one skipped. ESLint finished with zero errors and 118 warnings. I used a 4096 MB Node heap for both after an architecture worker exit and a lint heap exhaustion. The slim checkout needed the tracked flamingo skin, river terrain and crossing crash GLBs for existing tests. No assets changed.

I counted active work toward the three-hour box. Queueing and waiting for serial checks brought elapsed time to about eight hours. Both native runs used `--skip-browser --maxWorkers 1`. The two threat flags above remain open independently of the acceptance rows.

## Browser QA needed

No browser was started in this lane. Use seed 1 on high and low quality, at 0.5× for the approach and 1.5× for contact.

* L3 complete, ticks 7000–7300 near (63.45, 4.81). Watch the walker leave the narrow passage toward (61.25, 4.75) without pushing through the wall or oscillating.
* L4 retry, ticks 4600–4900 near (−34.89, 13.52). Check the turn along the wire toward (−34.25, 16.75) and clearance around the posts.
* L4 complete with god mode, ticks 10810–10935 near (−13.18, −16.39), then 13500–13900 near (−19, −17.4). Check the detour around the blocked exit and that the crawler breaks away from the turning soldier without repeated grabs.
