# c2-l5follow — L5 follower pace (G-13) and formation band (L5-08)

Status: **ready to merge.** L5-08 and G-13 pass on both tiers natively. `threat-audit --levels L1,L4,L5,L8` reports 0 level flags (only `PARTIAL_LEVEL_SELECTION`). For this branch the dog-yield fix is gated to L5 (`f24c0122`); every other level behaves as main. The variant 4 update (orchestrator-authorised) is in the next section. The branch head keeps variant 3 plus 4a (the 4b combat catch-up was reverted because it moved the threat audit). The section after it is the original variant 3 report: commit `6647cb8c` holds variant 3 (the best of the first three). It passes the LOW 2–5 m band, which fails on main. It does not reach a both-tier pass, and the standalone L5 threat audit reports flags that main does not have. Targets, checkers, infected stats, the 1.05× catch-up cap and the 3.8 m/s combat run are unchanged.


## Merge gate (orchestrator, `f24c0122`)

The dog-yield / let-pass changes from `927eb400`, `ac18458c` and `258bf003` are gated to L5, so other levels behave exactly as main:
- AgentMotion: the contact count, spacing-ring hold and courier hold run only in L5.
- Npcs: `planYield` runs only in L5.
- Companion: the non-L5 sidestep branch is removed.
- `letPass` is only ever set in L5; the pair-exemption checks are no-ops elsewhere.

Extending the yield to all levels is deferred to the L8 follower work. The L8 passive slow-follower flags described below disappear with this gate.

Re-run on `f24c0122`:
- `qa:accept` L5, LOW and HIGH: identical to the final round. Band min 96.17 % (LOW) and 95.67 % (HIGH); G-13 passes on both tiers.
- `node --import tsx/esm tools/qa/threat-audit.ts --levels L1,L4,L5,L8`: 363 s; 0 level flags.
- L5 in that audit: skilled look 3.65/min; kiting 10 attacks, 6 landed (18/min).
- typecheck, lint and `tests/engine/npcs.test.ts` (3/3) pass.

## Final round: companion lock fix (orchestrator decision; commits `927eb400`, `ac18458c`, `258bf003`)

Fix (every level; no infected or follower speed change):
- `src/sim/locomotion/AgentMotion.ts`: the existing L5 contact count now runs everywhere. It counts when the companion's body holds the courier or a follower, i.e. rejects its committed step. It also counts a stalled follower inside the dog's 0.9 m spacing ring: on HIGH seed 2 there was no rejected commit, but the ring pushed Dale back into the storefront pocket every tick. The yield fires after ~1 s, or after the established 0.5 s in L5.
- `src/sim/npc/Npcs.ts` `planYield`: the dog picks a clear spot perpendicular to the held body's route (from its velocity), 1.5 / 1 / 2 m. If none is clear (the dog is wedged, as at the storefront: no direction is clear within 2 m), it sets `letPass` for 2 s.
- `src/sim/world/SolidRegistry.ts` and `src/sim/ai/CharacterSeparation.ts`: during `letPass`, that dog–follower pair is exempt from body contact and spacing, so the held body walks past.
- `src/sim/npc/Companion.ts`: outside L5 the dog only moves to the side spot (or lets pass). It never walks toward the courier as the yield. Doing that stalled the L8 APC boarding queue (skilled wait 17.9 %; 1.4 % with the restriction).

| Row / tier | main | v3+4a | final |
|---|---|---|---|
| L5-08 band LOW | FAIL (31 91.60 %, 28 89.85 %) | FAIL (28 87.29 %) | **PASS**, min 96.17 % (Dale), longest bad run 15 ticks |
| L5-08 band HIGH | PASS (min 96.86 %) | FAIL (31 85.03 %) | **PASS**, min 95.67 % (Sam), longest bad run 56 ticks |
| G-13 LOW | PASS | PASS | **PASS** (lowest ratio Dale look 0.942 in one seed; vote passes) |
| G-13 HIGH | FAIL | FAIL (Dale 0.594 / 0.309 storefront lock) | **PASS** (Dale look 0.893 / 0.984 / 0.977; one seed below, vote passes) |
| within 8 m | 100 % | ≥ 98.4 % | ≥ 99.4 % |
| L5 threat flags | 0 | 2 (kiting) | **0** |
| skilled look attacks/min, seed 1 | 4.69 | 3.12 | 3.65 |
| kiting (retreat, 20 s) | 1 attack / 1 landed | 0 / 0 | 10 / 6 (18/min) |

`qa:accept` now reports L5-08 and G-13 as NOT CHECKED rather than FAIL, because their non-native clauses (bar pixels, browser) remain open. The only fresh failing L5 row is L5-05 (bounded-path reachable share 87.5 vs 90). That row fails on main too (84.6).

Skilled-attack spread, LOW, seeds 1–6 (final): 3.65, 2.52, 2.08, 3.19, 2.47, 0.81; median 2.50. Main: 4.69, 1.31, 1.89, 8.51, 2.69, 1.78; median 2.29. Seed 3 ended `mission-failed` in this standalone observer run (the acceptance pace seed 3 completed); not investigated.

Other corgi levels (`threat-audit --levels ...`):
- L1, L4: 0 flags.
- L8: 7 flags. All come from the single-seed **passive** route: `SLOW_FOLLOWER` 356 / 357 / 396 (and 354 in `phase/breached`) in `step/escape` and `phase/breached`. Main has 0 there.
  - The slow ones still walk 4.27–4.35 m/s against a 4.64 group median (ratio ≈ 0.92–0.94). Before the boarding restriction this round also had `FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT`; that is gone.
  - The passive escape group is different: 24 followers walk it instead of main's 13 (followers 355–363 now reach the escape). The flag comes from the composition of a larger surviving group, not from a held follower.
  - The skilled L8 route has the same informational flag set as main.
  - I did not change L8 further (last round).

Checks on the head: `npm run typecheck` pass, `npm run lint` pass, `tests/engine/npcs.test.ts` 3/3. The remote engine set (navigation, missions, vehicles, collision, combat, l4-contact, save-progression, input) passed 35/36. The one failure was a 30 s timeout in `save-progression` on the runner; it passes locally (7/7).

## Variant 4 (orchestrator decision; on top of `6647cb8c`)

- **4a** (`2ae57939`, kept): a calm follower ahead of its slot, more than 2.2 m behind the courier and not in her lane, keeps at least 0.95x her pace. The double-strength drop-back applies only within 2.2 m of her or in her lane.
- **4b** (`f55b4e30`, reverted in `0ca9b489`): in combat, a follower more than 5 m behind, with no infected within 1.5 m, runs at max(3.8, 1.05x the courier's speed). It is reverted because the threat audit moved: it added `FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT`, and the skilled route took 267 s instead of 217 s.

| Row / tier | main | v3 | v3+4a (branch head) | v3+4a+4b |
|---|---|---|---|---|
| L5-08 band LOW | FAIL 31 91.60 %, 28 89.85 % | PASS min 97.34 % | **FAIL** 28 87.29 % (run 68) | PASS min 96.48 % |
| L5-08 band HIGH | PASS min 96.86 % | FAIL 32 93.97 % | **FAIL** 31 85.03 % (run 118) | FAIL 32 94.59 %, 30 94.96 % |
| G-13 LOW | PASS | FAIL 31 metro | **PASS** | PASS |
| G-13 HIGH | FAIL 28 look, 29 metro | FAIL 28 look | **FAIL** 28 look 0.927 / 0.594 / 0.309 | FAIL 28 look 0.997 / 0.927 / 0.309 |
| within 8 m | 100 % | 100 % | ≥ 98.4 % | ≥ 94.2 % |
| threat audit L5 flags | 0 | 5 | **2**: `KITING_BELOW_ATTACKS_PER_MINUTE_2:0.00`, `KITING_LANDED_HITS_BELOW_2:0.00` | 3: the same 2 + `FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT` |
| skilled look attacks/min (seed 1) | 4.69 | 2.46 | 3.12 (passes ≥ 3) | 7.49 |
| kiting probe (retreat, ~18–20 s) | 1 attack / 1 landed (3.00/min) | 9 / 5 | 0 / 0 | 0 / 0 |

Skilled-attack spread, LOW, seeds 1–6 (same native route and observer):

| seed | 1 | 2 | 3 | 4 | 5 | 6 | median |
|---|---|---|---|---|---|---|---|
| main | 4.69 | 1.31 | 1.89 | 8.51 | 2.69 | 1.78 | 2.29 |
| v3 | 2.46 | 2.42 | 2.77 | 2.96 | 1.25 | 1.63 | 2.44 |
| v3+4a | 3.12 | 1.72 | 1.96 | 3.51 | 2.33 | 1.62 | 2.15 |

The kiting probe is similarly thin. Main passes it on one landed hit in 20 s (3.00/min against a floor of 2).

**New blocker: a follower and the corgi lock each other at the storefront pocket.** On HIGH seed 3 (under both 4a and 4a+4b), Dale (28) stands at (18.47, 30.61) from tick ~8400 until the end of `look` while the courier walks away (lagging distance 6–24 m). That gives him a pace median of 1.20 m/s (ratio 0.309), and the metro phase loses several followers' samples.
- Dale is against the small `bld.storefront-row:56` wall (AABB z ≥ 30.96). His navigation route points back west to waypoint (17.75, 30.25).
- The corgi (18) stands still at (17.89, 29.98), right on that waypoint, 0.85 m from Dale.
- Every tick Dale's navigation step (~0.077 m) is rejected by the solid commit with `bodyRejections[28] = 18`, so he is restored to the same pose. The corgi does not move either.
- This is the same pocket f7-l5follow traced on main seed 1 (tick 8250), where it was transient.

Pace and band on HIGH will stay a lottery until this mutual lock is broken: for example, the companion yields to a follower whose commit it has blocked for over 1 s, or the follower takes the clear east side of that small wall. I did not build this (not authorised).

Answer to the explicit question: band and pace do **not** both pass with only the seed-1 skilled floor failing. With 4a the seed-1 skilled floor passes (3.12/min), but the band (LOW and HIGH), HIGH pace and the kiting probe fail.

Checks on the branch head (`0ca9b489`, source identical to `2ae57939`): `npm run typecheck` pass, `npm run lint` pass, `tests/engine/npcs.test.ts` 3/3. The generated `fix51-verify` / `acceptance-status.md` receipts were restored, not committed.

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
