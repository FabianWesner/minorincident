# g-l9-rails — L9 rail stall: tense but fair (Opus, 2026-12-14)

PO, verbatim: "This stop at the railway situaiton in L9 is not fun. Far too hard, maybe you fixed it already"
(screenshot: APC on the level crossing, HUD "Engine stalled — hold out (0:20) … shoot boarders · E climb out", infected on the hull).

## What was wrong (measured first)
- The ambush **leaper Alpha** (300 HP) landed on the hull *already climbed* (`startedAt: tick - 180` in `leaperLand`) and bit the
  courier for 10 HP every second from 1 s after landing. That breaks L9-11 ("hull boarders use a 3 s climb") and was the main
  damage source: one Alpha on the hull killed a passive courier from 100 HP in 9 s (seeds 2, 4, 5 died at 16.2–16.3 s), and a
  pistol needs about 6 s to kill it.
- Everything else was chance: regular infected stop ~1 m from a stopped hull (attack reach) and almost never touch it, so they
  only board when the bus spill crowds them in. Meanwhile 8 infected spawned every 6 s 105 m out, plus a brute/armored rush at
  14 s — none of them reached the hatch during the stall; they only piled up for the restart.
- The HUD said "shoot boarders" for 20 s with no hint where they come from.

## Design decisions (for the orchestrator to record)
1. **Stall 20 s → 15 s** (`l9SetPieceTuning.stall.seconds`); Sam: "Fifteen seconds! Hold the hatch — shoot anything that climbs on!"
2. **Every hull boarder climbs 3 s before it bites, the leaper too** (L9-11 kept as written: 3 s climb, 10 HP/s per boarder).
   Shared helper `LevelNineSetPieces.cling` poses the body at the side rail; the climb is visible (it rises up the hull side).
3. **Authored boarders instead of a pile-on**: a *rail crew* of four runners waits along the tracks (±22/26 m from the road) and
   walks in along the rails during the stall, one pair per side, 5 s apart (released at 0.5/1 s and 5.5/6 s). They climb on when
   they reach the hull (spacing 3.5 s, 3 s climb). They are on screen for a few seconds before they reach the APC: that is the
   readable warning, and the HUD names it.
4. **Nothing boards in the first 3 s** of the stall (`firstBoardTicks`), so the player can read the HUD and turn.
5. **One reinforcement wave during the stall** (at its start; it arrives about when the engine restarts and chases the APC off)
   instead of one every 6 s; the late brute/armored rush is gone.
6. **HUD hint names the threat**: "one is climbing the hull — shoot it off before it reaches you" › "biter on the hull — shoot it!" ›
   "infected coming along the tracks — shoot them before they climb on" › "the bus behind is emptying — …" › "shoot anything that
   climbs on · E climb out".
7. **Climbing out stays** (PO 2026-11-25 asked for it during holds) but is no longer the headline of the hint; the on-foot text is
   unchanged ("fight around the APC · E next to it to get back in").
8. Zombie stats unchanged; boarder damage (10 HP/s) and the 3 s climb unchanged; no shared code touched (all in `src/levels/L9`).

## Fairness targets (set before the change) and results
Probe: native L9 complete bot to the rail stall, then a policy for the stall, HIGH, seeds 1–5 (probe kept outside git:
`/private/tmp/claude-501/s/703325048040/scratchpad/l9rails/stall-probe.mts`).
Policies: `bot` = the complete bot (MG/shotgun, boarders first); `pistol` = handgun only, boarders first, 20-tick retarget;
`slow` = handgun, 45-tick retarget and notices a boarder only 2 s into its climb (human-like); `passive` = no input.

Targets: (a) a human-like player (`slow`) survives on ≥ 4/5 seeds with HP left, also when entering at 50 HP; (b) it takes real damage
(≥ 10) on ≥ 3/5; (c) a passive courier is in real danger: loses ≥ 50 HP (or dies) on ≥ 4/5; (d) first damage ≥ 6 s into the stall
(time to read); (e) the full-gear bot is unaffected.

BEFORE (be783373, 20 s stall)

| policy | HP at restart, seeds 1-5 († = died) | first damage s | boarded | max on hull |
|---|---|---|---|---|
| bot | 100 / 100 / 100 / 100 / 100 | - / - / - / - / - | 0 / 0 / 3 / 0 / 1 | 1 |
| pistol | 80 / 50 / 100 / 50 / 50 | 13.8 / 9.5 / - / 16 / 7.3 | 1 / 2 / 1 / 6 / 4 | 2 |
| slow | 80 / 50 / 100 / 50 / 50 | 13.8 / 9.5 / - / 16 / 7.3 | 2 / 2 / 1 / 6 / 3 | 2 |
| slow (enters at 50 HP) | 30 / † / 50 / † / † | 13.8 / 9.5 / - / 16 / 7.3 | 2 / 1 / 1 / 1 / 1 | 1 |
| passive | 20 / † / 60 / † / † | 12.4 / 7.3 / 16.8 / 7.2 / 7.3 | 3 / 1 / 1 / 1 / 1 | 2 |

AFTER (15 s stall)

| policy | HP at restart, seeds 1-5 († = died) | first damage s | boarded | max on hull |
|---|---|---|---|---|
| bot | 100 / 100 / 100 / 100 / 100 | - / - / - / - / - | 0 / 0 / 0 / 0 / 0 | 0 |
| pistol | 100 / 100 / 100 / 100 / 60 | - / - / - / - / 9.3 | 3 / 3 / 3 / 3 / 3 | 2 |
| slow | 100 / 90 / 90 / 90 / 40 | - / 12.7 / 12.6 / 13.6 / 9.3 | 5 / 3 / 3 / 3 / 3 | 2 |
| slow (enters at 50 HP) | 50 / 40 / 40 / 40 / † | - / 12.7 / 12.6 / 13.6 / 9.3 | 5 / 3 / 3 / 3 / 2 | 2 |
| passive | 50 / 10 / 60 / 40 / 20 | 11.1 / 9.3 / 11.9 / 9.2 / 9.3 | 2 / 3 / 2 / 6 / 3 | 3 |

Verdict: (a) PASS 5/5 from 100 HP, 4/5 from 50 HP (before: 2/5 from 50 HP); (b) PASS 4/5; (c) PASS 4/5 lose ≥ 50 (min 10 HP left),
no passive deaths any more (before 3/5 died); (d) PASS, earliest 9.2 s (before 7.2 s); (e) PASS.
Every seed now has 3+ boarders for the hatch to deal with (before: 0–6 by chance).
Note: the native policies aim perfectly; the PO's hand aim is the open variable (see Browser QA).

Browser frame strip (HIGH, zoom 1, seed 1, complete bot to the rails, then passive at the hatch; /private/tmp/claude-501/s/703325048040/scratchpad/l9rails/evidence/stall-before-after.jpg, images stay out of git):
- BEFORE: the leaper is on the hull at 1–2 s and bites at once; 100 → 80 → 60 → 40 → 20 → 0 HP, dead at 11.8 s into the stall,
  the retry restarts the same stall. HUD only "shoot boarders · E climb out and fight".
- AFTER: nothing on the hull for the first seconds, the crew walks in along the tracks and climbs at the side (HUD: "one is climbing
  the hull — shoot it off before it reaches you"); passive: 100 → 90 (10 s) → 70 → 30 (14.6 s); restart at 15 s with 20 HP.
  The HIGH browser crowd is heavier than native (passive 20 HP vs native 50 on seed 1), still survivable when idle, deadly if hurt.

## Checks
- Focused, local: `npx tsc --noEmit -p .` clean; eslint on every changed file clean; `tests/levels/L9/rail-stall.test.ts` 1/1;
  `tests/engine/vehicles.test.ts -t "hatch pose and evacuation"` 1/1 after the fix below.
- One remote bundle (runner, 1607 s):
  - Vitest (L9 tests + reach: tests/levels/L9, l9-shake-fall, vehicles, tick-fields, missions, separation-ownership,
    ally-recovery-data, nightly mission-interactions, architecture sim-seams/runtime-field-owners/entity-fields/packages-and-cycles/
    view-seams/level-rules-sentinels, level-policy-scanner): 135/136; the one failure was `vehicles.test.ts` "L9: vehicle ownership,
    hatch pose …" hard-coding the 20 s stall (`stallAt = tick - 1200`, ages up to 1180). Fixed to read `l9SetPieceTuning.stall.seconds`;
    passes locally. Not re-run remotely.
  - `qa:threat --levels L9`: "[qa:threat] L9: skilled complete, passive complete, 0 passive flags", 0 fail flags.
  - `accept-sharded --level L9`: "machine verdict FAIL: none"; L9 row statuses identical to docs/qa/acceptance-status.md on main.
  - Fingerprint L9 recorded with `--out` (changes on purpose: stall length, crew spawns, waves); base.json untouched. File kept at
    /private/tmp/claude-501/s/703325048040/scratchpad/l9rails/evidence/l9-fingerprint.json.
  - Other levels `--tiers high --compare tests/fixtures/sim-fingerprint/base.json`: 27/27 cases identical.

## For the TEST phase
- Vitest deferred (from `npm run test:changed -- --plan`): tests/engine/vehicles.test.ts, tests/nightly/mission-interactions.test.ts,
  architecture guards, tests/engine/tick-fields.test.ts. Full suite: yes. Architecture guards: yes (new module driving/stallHint.ts).
- Fingerprint levels: L9 only (re-record base.json L9 from this branch); acceptance candidate: L9.

## Browser QA needed
- L9, rail stall (first time the APC reaches x ≈ 377 on any route; checkpoint `mid-crossing`), HIGH then LOW, zoom 1 and 1.5:
  play it by hand with the handgun only and with the MG. Check: (1) the rail crew is visible walking along the tracks before it
  reaches the hull and its climb reads (3 s up the side); (2) the HUD hint changes to "one is climbing the hull …" during a climb;
  (3) clicking a climber from the hatch hits it (hatch aim at a body 1–2 m away below the courier); (4) the leaper lands and climbs
  instead of biting at once; (5) after the restart, remaining boarders can be shaken off (swerve/handbrake) and the chase pack
  arrives behind, not in front; (6) climbing out (E) at the stall and getting back in still works.
