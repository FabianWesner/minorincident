# c2-l5follow — L5 follower pace (G-13) and formation band (L5-08)

Status: **open, not mergeable as is**. Branch commit `6647cb8c` holds variant 3 (the best of three). It passes the LOW 2–5 m band, which fails on main. It does not reach a both-tier pass, and the standalone L5 threat audit reports flags that main does not have. Targets, checkers, infected stats, the 1.05× catch-up cap and the 3.8 m/s combat run are unchanged.

## Numbers (fresh `qa:accept --level L5 --skip-browser`, seeds 1–3)

| Row / tier | main `a0df2e53` | variant 3 `6647cb8c` |
|---|---|---|
| L5-08 band, LOW | **FAIL**: Okafor (31) 91.60 %, Dale (28) 89.85 % | **PASS**: min 97.34 % (Dale), longest bad run 42 ticks |
| L5-08 band, HIGH | PASS: min 96.86 % | **FAIL**: Sam (32) 93.97 % (62/1029 ticks, all "too far", longest run 38) |
| G-13 pace, LOW | PASS | **FAIL**: Okafor metro 1.058 / 0.939 / 0.919 |
| G-13 pace, HIGH | **FAIL**: Dale look 0.882 / 0.959 / 0.864; follower 29 metro 0.936 / 0.909 / 1.000 | **FAIL**: Dale look 0.915 / 0.961 / 0.896 (29 metro now passes) |
| within 8 m | 100 % every follower | 100 % every follower |
| Threat audit L5 (`tools/qa/threat-audit.ts --levels L5`) | 0 L5 flags; skilled look 4.30 + 0.39 attacks/min | 5 L5 flags: `step/look:SKILLED_BELOW_ATTACKS_PER_MINUTE_3` (2.46/min), passive `STUCK_CHASER_OVER_30_SECONDS` (look/search), `SLOW_FOLLOWER:31` metro |

Variant 1 (separation change only) and variant 2 (plus the fallback catch-up change) also missed: v1 LOW pace and band failed, HIGH band failed (Sam 84.75 %); v2 LOW pace and band failed (Dale 88.16 %), HIGH band failed (Sam 92.58 %).

### The skilled-attack floor depends on the seed, on main too

The threat audit judges the L5 skilled floor (≥ 3 attacks/min in `look`) on seed 1 only. I measured the same native skilled route and observer, LOW tier, on seeds 1–6 (scratch script; it reproduces main's seed-1 value of 4.69 exactly):

| seed | 1 | 2 | 3 | 4 | 5 | 6 | median |
|---|---|---|---|---|---|---|---|
| main | 4.69 | **1.31** | **1.89** | 8.51 | **2.69** | **1.78** | 2.29 |
| variant 3 | **2.46** | **2.42** | **2.77** | **2.96** | **1.25** | **1.63** | 2.44 |

Main passes only because of seed 1: 4 of its 6 seeds are below 3/min. The two medians match. Seed 4 was the only large drop: 22 attacks before, 7 after. I cannot tell a systematic effect from route chaos here. Any L5 follower change moves seed 1 to a different point in this spread. The floor needs a multi-seed vote like G-13's before follower work can be judged against it. This is a checker question for the orchestrator. I did not change the checker.

## Causes found (per-tick traces, scratch probes; same predicates as the observers)

1. **Courier bulldozes a follower that is in front of her.** When the bot turns back (LOW seed 1, tick 6928), Dale is left 0.7 m in front of the courier, directly in her lane. He asks for 0.9 m/s, gets pushed at 4.5 m/s for about 1.6 s, then stands still until she has passed. This caused the whole 62-tick near-band run (behind < 2 m) and several slow samples.
2. **Losing ground at corners.** Calm followers accelerated at 12 m/s². The courier accelerates at 36 m/s². At a corner Sam asked for 4.73 m/s but resolved 3.2–3.7 m/s. He fell from 2.7 m to 5.6 m behind, and the 1.05× catch-up takes about 4 s to win back 0.6 m.
3. **Hovering on the 5 m edge.** In the fallback (non-calm) branch, a follower only caught up at 1.05× once it was more than 5 m behind. Below that it walked at exactly the courier's speed, so it sat on the band edge (LOW Sam, 158 ticks at 5.00 m).
4. **Followers shoving each other backwards** (from f7-l5follow): the rear follower lost ground to follower–follower separation.
5. **Remaining after variant 3:**
   - Combat. The authored 3.8 m/s run loses about 0.7 m/s against a 4.5 m/s courier. After combat a follower can be 5.9 m behind, and at 1.05× that takes over 2 s to recover. This is what HIGH Sam's far runs are.
   - The pace median is a cliff. About half of each follower's 30-tick samples are at full pace. Combat samples are exactly 3.8 m/s and slot drop-backs are 0.2–3 m/s. A follower below about 55 % fast samples has its median drop from ~4.3 to ≤ 3.8. Dale joins late and walks only the hardest street section (high seed 3: 49 % fast samples against 54–68 % for the others: 18 % combat, 21 % calm drop-back, 12 % requested fast but resolved slower).

## Changes in variant 3 (`6647cb8c`)

- `src/sim/ai/CharacterSeparation.ts`: in the moving calm L5 column (both followers in calm travel this tick, courier faster than 0.8 m/s), follower–follower separation never pushes a follower backwards along the courier's heading. The rear one only sidesteps; the front one takes the forward share.
- `src/sim/outbreak/Survivors.ts`:
  - In the calm branch, a follower in the courier's lane (less than 1.2 m behind her, less than 0.9 m to the side) steps out on its own side at full lateral speed.
  - In the fallback branch, a calm follower catches up at 1.05× once it is more than `formationBack(slot) + 0.8` behind, instead of only past 5 m.
- `src/sim/locomotion/AgentMotion.ts`: L5 calm-follower response acceleration goes from 12 to 24 m/s² (the courier's is 36).

## Proposal (not built; 3-variant limit reached)

The biggest remaining controllable cause is the calm drop-back. A follower that is ahead of its slot but still well inside the band (more than about 2.2 m behind the courier) brakes to 0.2–3 m/s because the gain is doubled (`2 * slotGain`). Inside the band it could keep at least about 0.95× pace and leave the strong drop-back for the near edge and the in-lane case. Stops and turns do not count as straight-walk ticks, so the near-edge transients should stay out of the band check. The earlier 0.75× floor failed because it applied everywhere, including in front of the courier. The orchestrator should also decide whether the L5 skilled floor gets a seed vote before any follower change is judged against it.

## Checks on `6647cb8c`

- `npm run typecheck`: pass. `npm run lint`: pass. `npx vitest run tests/engine/npcs.test.ts`: 3/3 pass.
- `npm run qa:accept -- --level L5 --skip-browser --tier high` / `--tier low`: rows as in the table above; checkpoints controls identical; 0 errors. The generated `docs/reports/fix51-verify` and `docs/qa/acceptance-status.md` receipts were restored and not committed.
- `node --import tsx/esm tools/qa/threat-audit.ts --levels L5`: main 0 L5 flags (only `PARTIAL_LEVEL_SELECTION`); variant 3 has 5 L5 flags (above).
