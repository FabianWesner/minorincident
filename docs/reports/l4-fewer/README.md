# l4-fewer — PO 2026-11-30: fewer L4 camp-fight infected (−33 %) and fewer butchers

PO (PROD, L4 camp fight): "L4 initial fight, Reduce nr of Zombies by 33%. Also let's not have so many chefs (the white Zombies)".
Zombie stats unchanged; corpses persist.

## What changed (src/data/l4.ts, src/levels/L4/layout.ts, LevelFourWar.ts, L4Collapse.ts)

| Knob | Before | After | Note |
|---|---|---|---|
| alarm infected (high/low) | 36 / 36 | 32 / 32 | 24 (×0.67) made the opening cohort too thin: stationary first attack 18–26 s (L4-07 ≤ 10 s), low first breach 32 living (L4-06 ≥ 40) |
| war waveScale | 2.5 | 1.67 | waveSize[0] 6 → 9 so the opening wave keeps 8 per edge (it is the cohort that reaches a standing courier within 10 s) |
| perimeterPressure group / bodyField | [14,16] / 40, 8, 115 | [9,11] / 27, 5, 77 | ×0.67 |
| war caps infected (high/low) | 160 / 80 | 145 / 60 | see cap note |
| war caps characters | 230 / 120 | 215 / 100 | infected delta subtracted (human room unchanged) |
| director push / frontWave | 20/5, 30/15 | 13/3, 20/10 | ×0.67 |
| refugees / cutOff / tank swarm feed | 5/3, 6/3, 6/3 | 3/2, 4/2, 4/2 | ×0.67 |
| Alphas | 8 / 6 | 5 / 4 | dropped nw (line, 32 s), sw (line, 120 s), ne (armour, 148 s); west slot, both nest Alphas, east (high) and the armour Alpha stay |
| arrival heavy rotation | brute/armored/butcher (butcher 1/3 of heavy offers) | brute,armored,brute,armored,butcher; pair partner never a butcher (3/20 offers) | |
| street encounter roster | butcher every draw | butcher offered every third draw (`l4EncounterDraw`) | collapse street fights |

**Cap note (measured):** HIGH counts recoverable downed bodies in its cap (`downedExcluded.high = false`), and ~70–90 of them sit
in the cap during the hold whatever the cap is. A ×0.67 cap (107) left 12–25 living (−75 %), 120 → plaza floor 11, 135 → 17,
140 → 23–27, 145 → 30. 145 gives a living plaza mean of ~47 (was 60) and keeps the L4-06 floor.

## Numbers (seed 1)

Census of war identities (native complete bot, scratch counter):

| | high before | high after | low before | low after |
|---|---|---|---|---|
| peak living (war) | 82 | 63 | 80 | 60 |
| living plaza mean +45..190 s (idle hold) | 60 | ~47 | — | — |
| butcher identities in the war | 12 | 8* | 10 | 6* |
| butcher share of heavies | 0.39 | 0.27* | 0.30 | 0.21* |

*measured before the final pair-partner change (3/20 offers); the final roster thins it further.

Hold deaths, `tools/qa/diag/l4-hold-fair.ts 1` (complete, 200 s window from line-1): high 7 (war 6) → 5 (war 3); low 9 (war 8) → 8 (war 7).

qa:threat `--levels L4` (final): skilled complete, passive 0 flags (only PARTIAL_LEVEL_SELECTION). L4-06 high first breach 55 alive (≥ 40), sustained min 30 (≥ 27); L4-07 first attack 8.13 s, reach 100 %.

qa:accept L4 --skip-browser (final vs main, same machine):

| clause | main high | after high | after low |
|---|---|---|---|
| L4-04 caps (scaled) | PASS | PASS (70–74 living, 101–112 slots ≤ 145) | PASS (60 / 60) |
| L4-06 first breach living (≥ 40) | 64 | 55 | 43 |
| L4-06 plaza minimum (≥ 27) | 47 | 30 | 42 |
| L4-08 Alphas | 8 | 5 | 4 |
| G-22 war-0 stationary first attack | 7.9 s | 12.7 s PASS | 8.1 s |
| L4-07 stationary first attack (≤ 10 s) | 7.88 s | **10.2 s FAIL** | 8.1 s |
| L4-07 stationary reach (≥ 90 %) | 90.4 | **85.7 FAIL** | 93.9 |
| L4-07 complete reach (≥ 90 %, known FAIL) | 78.9 | 70.6 | 65.5 (main low 80.5) |

Vehicle campaign motion l4-parked PASS (max 3.4 cm), l4-tank PASS (max 11 cm).

## Open

- L4-07 high stationary first attack 10.2 s (one tick-chaotic run; earlier variants 17.8–20.8 s) and stationary reach 85.7 %.
- tests/engine/l4-contact.test.ts (remote): FAILS "real LOW perimeter actors keep routing through an available entrance":
  3 infected stood ≥ 5 s at the perimeter with a path and no rail damage: id 216 at (−5.4, 5.7) scripted (−5.8, 5.5), from tick 4660;
  id 242 at (−21.7, 23.1) scripted to the west mouth (−37.8, 5.4), from 4805; id 425 at (−26.7, −18.3), from 17299. Not loosened.
- Waves invariant (tests/qa/invariants/waves.test.ts, war-waves.test.ts) reads the counts from l4.ts; not run (remote nightly).

Frame: `l4-line1-high-t2772.jpg` (real input, line-1 checkpoint, HIGH, ~46 s in): still a dense fight, many bodies on the ground,
one standing butcher in the centre.
