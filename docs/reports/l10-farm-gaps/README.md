# l10-farm-gaps (L10-04, L10-03), 2026-11-30

PO on PROD (L10): "Between the place where I got the sniper and this place, there was no zombie. I did not do any relevant fight here. What happened? Where are all the enemies gone? This is super boring now." Then: "I'm stopping level ten at this place because there's just no zombies, it's just walking, so totally boring. This was better before." (dump: farmstead, 1355,-9, 235 s, 7 alive on the map).

## Measurement
`node --import tsx/esm tools/qa/diag/l10-encounter-timeline.ts <low|high> [census]` (env SEED, WHO=1, FROM, EVERY). Native complete policy, same as qa:accept. A contact = a living ordinary infected (not the Mega) within 12 m of the courier; the hangar, story locks and death windows count as contact; stops at cure installation. Lists every gap > 30 s.

### Longest empty gaps (seconds), seed 1
| Stretch | low before | low after | high before | high after |
|---|---:|---:|---:|---:|
| crash -> corn (662 -> 805) | 33.8 | - | 34.6 | 33.9 |
| corn/farmhouse rifle -> shed molotov (820/942 -> 1205) | 67.5 | 66.8 | **100.7** | 51.9 |
| shed -> depot (1213 -> 1349) | - | - | 30.5 | - |
| depot -> workshop (1352 -> 1644) | 70.6 | 65.2 | 68.8 | 61.7 |
| workshop -> perimeter (1644 -> 1830) | 40.6 | 33.4 / 31.1 | 36.1 | 36.8 / 31.0 |
| restricted zone (2007 -> 2307) | 69.5 | 74.9 | 76.9 | 74.6 |
| research -> corridor (2856 -> 3493) | 48.2 | - | 93.2 | - |
| corridor -> complex (3192 -> 3409 / 3575 -> 3823) | 41.3 / 72.2 | 33.1 | 34.3 / 71.3 | 58.2 |
| **longest** | **72.2** | **74.9** | **100.7** | **74.6** |

Seeds 2/3 longest before -> after: low 100.1 / 110.2 -> 68.8 / 72.5; high 116.2 / 98.0 -> 74.4 / 75.1.
Route: all six (3 seeds x 2 tiers) complete; deaths before 0-1, after 0-3 (spots: dark underpass 3380,75; research-quarantine 2816-2849; console 4000,-31).

## Cause
Not placement: the farmstead cohorts (corn-field-horde 14, farmhouse-defense 11, shed-field-crossing 12, depot-alpha 9) all release on her path. The 11-29 route budget (13 for cohorts, 10 for pressure, `ordinaryAlive`) counted every living body on the map. High census at the farmstead: 7-10 alive, nearest 50-100 m, and 5-10 of them 110-270 m BEHIND her in `wander`/`attracted` (survivors of the crash and corn fights that had lost her). They filled the budget, so the next cohorts deferred: shed-field-crossing admitted 3 of its 12 members, pressure never fired. 100.7 s from the farmhouse rifle to the shed molotov without a contact.

## Fix (src/sim/missions/LevelTenEncounters.ts)
- `releaseLostStragglers()` (every second, before the cure installation): a living ordinary hunter more than 110 m from her, behind her (x < hers - 40) and outside the widest frame is released (it wandered off). Its authored slot retires, so no cohort re-spawns it. No corpse is touched; zombies unchanged.
- `ordinaryAlive()` no longer counts recovering bodies farther than 110 m.
- Replacement pressure tops up to 6 (was 10), so the freed budget goes to the authored cohorts. With 10 the extra sprinter rows killed the bot repeatedly (seed 1 low/high pb8: 2-11 deaths, one death loop at 2847,42).
- Pressure never stages a row past a shut roadblock (four sprinters stood 8 m behind the closed quarantine gate).
- Roadblock members admit only on her side of the barrier, and a member that six presses (30 s) could not bring within 25 m, out of frame, retires (counts as cleared). Seed 2 low held the quarantine gate shut with a runner wedged at 2979,55 until the tick budget; high seed 1 died 27 times at that gate (Mega) before this.

## Checker
L10-04 gains `longest gap between encounters on the complete route` (<= 120 s, complete policy) in tools/qa/accept/observer.ts + evaluate.ts (no new test()).

## Results (qa:accept `--level L10 --skip-browser`, QA_ACCEPT_ROOT=scratchpad, source f603572b)
| Clause | low | high |
|---|---|---|
| L10-03 route duration (start -> cure release) | 1056.7 s PASS (1 death) | 1085.3 s PASS (0 deaths) |
| L10-04 ordinary route concurrent bound (complete / stationary) | 13 / 13 PASS | 13 / 13 PASS |
| L10-04 longest gap between encounters (new) | 74.9 s PASS | 74.6 s PASS |
| L10-04 infected move before first entry | PASS | PASS |
| L10-01 first minute 8 regular / 0 dogs / 0 Alphas | PASS | PASS |
| L10-02 Mega sighting / close sections | 94.7 s; sections 1,6,7,8 | 71.9 s; sections 1,5,6,7,8 |
| L10-07 continuous Mega maximum step | **1.046 FAIL** (receipt 0.33) | PASS |
| L10-11 complete-policy hold windups | 0 FAIL (receipt 1, known open in l10-gate-stall) | PASS |
| Checkpoints | 33 clauses, 0 errors | 30 clauses, 0 errors |

- Threat: `node --import tsx/esm tools/qa/threat-audit.ts --levels L10`: skilled complete 1121.65 s, 0 L10 flags (the 1 fail flag is the unselected L8-04, partial selection).
- L10-07 low: one 1.046 m Mega step at s 706.78 in mode `recover` at (3200, 86) (diag: `MEGA=1 ... l10-encounter-timeline.ts low`). The Mega code is unchanged; the new fight timing puts the Mega into that recover tick. Removing the motion re-arm in MegaPursuit's coarse->recover switch (line ~435) did not change it, so the double move comes from elsewhere; reverted. Needs a Mega-movement follow-up.

## Open
- Restricted zone 2007 -> 2307 stays ~75 s (military-breach -> military-exit), inside the 120 s bound.
- Dark underpass (3380,75) and research-quarantine (2816-2849, bike approach into the Alpha group) are the new death spots for the bot.
- Browser real-input segment not run (see report).

## Follow-up: L10-07 Mega 1.046 m step (low)
- Writer trace (`MEGA=1 MEGATRACE=42407 DEPTH=14 ... l10-encounter-timeline.ts low`): in `coarse` mode (ticks 42402-42406) the Mega walked inside `blocker:1368620348` at (3200,84.7), 1.04-1.08 m deep, because the coarse grid lacks that blocker. On the switch to `recover` the commit's static repair (`SolidRegistry.commit` -> `projectStatics`) pushed it out in one tick: z 84.83 -> 85.81 plus the 0.09 m walk = 1.046 m.
- Fix (src/sim/world/SolidRegistry.ts): the pursuit body's repair is spread at 0.3 m per tick from its committed pose (or this tick's proposal when it re-enters after hidden travel); barrier crossing is still refused.
- qa:accept both tiers after the fix: L10-07 low 0.400 PASS, high 0.382 PASS; L10-03 low 1056.7 s, high 1156.0 s (was 1085.3; still <= 1200); L10-04 13/13, gap 74.9 / 74.6 s; L10-01/02 PASS. Remaining low FAIL: L10-11 complete-policy hold windups 0 (open since l10-gate-stall).
- Steps > 100 m in the diag are death-restore relocations; the observer skips them.
