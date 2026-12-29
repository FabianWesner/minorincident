# Lane figure-ai-3: wider band, L8 travel switch, squad rows, flankers that close (2026-12-19)

Round 3 of the PO's figure requests, on `lane/figure-ai-3` from main `f80a4a37c`. Earlier rounds: [README.md](README.md)
(pedestrians, facing), [GROUP.md](GROUP.md) (slot exchange, commitment, personal space).

## What ships

| #   | Who                                                            | Change                                                                                                                                                                                                                                                                                                                                                                                                                            | Where                                                                                                                                                               |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Survivors (shared band: L5 and any level without its own plan) | **Band 2–7 m** (coordinator decision, "PO 12-19: natural group movement"): walking rows 1.6 m apart, the front row's places 1.6 m apart, rear row in its gaps (2.7 m and 4.3 m back); at rest a follower makes room up to 1.4 m, 2–6.5 m from her. The catch-up bands count from the follower's own row. Acceptance row L5-08, its checker and its label say 2–7 m.                                                               | `src/data/survivorRoster.ts`, `followers/band.ts`, `followers/personalSpace.ts`, `tools/qa/acceptance/levels/L5/{formation,rows}.ts`, `docs/qa/level-acceptance.md` |
| 2   | L8 followers                                                   | **"She travels" with a hysteresis**: on after 0.5 s above 1.5 m/s, off after 1 s below 0.5 m/s. The shared follower controller owns it (`world.followers.courierTravelling`); the L8 plan lays its trail formation on it instead of her instantaneous speed crossing 0.8 m/s.                                                                                                                                                     | `followers/pace.ts` (`courierTravels`), `Followers.ts`, `src/levels/L8/LevelEightZoo.ts` (one line)                                                                 |
| 3   | Police / soldier squads that follow (shared squad helper)      | **Calm rows 1.4 m apart by default** (was 0.6 m: the second row walked on the first row's heels in the same lane). L3 keeps its own second-row rule (accepted level); L4's squad Bravo holds posts and does not follow, so in practice this changes the L7 squad.                                                                                                                                                                 | `src/sim/level/levelRules.ts`                                                                                                                                       |
| 4   | Infected (walkers)                                             | **Flankers that close.** One infected in four is a flanker for life. It aims at a point 2.8 m beside the courier, across its own line to her, so every step still closes (at worst 0.85 of a straight step). It flanks only between 4.5 m and 16 m, only with a speed advantage of 0.6 m/s over her current speed, for at most 3 s per chase, and at most two at a time; then it commits straight in, as every chaser did before. | `src/sim/ai/infected/pursuit.ts`, `humanBrain.ts` (`courierAim`)                                                                                                    |

No stat was touched. Shared code has no level names; the one level edit is the L8 line the coordinator asked for.
`src/sim/combat/*`, `ai/infected/bodies.ts` and saves were not touched (parallel lane).

## Numbers before → after (base = main `f80a4a37c`)

| Run               | Back-and-forth | Stop-go   | Jams  | In her lane | In her fire | Lag median / p95 (m)        | Nearest groupmate, median (m) | Bot time (s) | Deaths |
| ----------------- | -------------- | --------- | ----- | ----------- | ----------- | --------------------------- | ----------------------------- | ------------ | ------ |
| L3 squad, seed 1  | 0 → 0          | 3 → 4     | 0 → 0 | 6 → 0       | 0 → 0       | 4.63 / 9.55 → 4.55 / 11.17  | 0.81 → 0.85                   | 202 → 193    | 0 → 0  |
| L3 squad, seed 2  | 0 → 0          | 11 → 3    | 0 → 0 | 0 → 0       | 0 → 0       | 4.55 / 7.95 → 4.5 / 7.39    | 0.76 → 0.82                   | 253 → 207    | 1 → 0  |
| L5, seed 1        | 0 → 0          | 0 → 0     | 0 → 0 | 15 → 7      | 0 → 0       | 2.35 / 3.79 → 2.52 / 4.2    | 0.97 → 0.99                   | 241 → 218    | 0 → 0  |
| L5, seed 2        | 0 → 0          | 1 → 2     | 0 → 0 | 15 → 10     | 0 → 0       | 2.35 / 3.92 → 2.47 / 4.19   | 0.88 → 0.92                   | 257 → 225    | 0 → 0  |
| L6 column, seed 1 | 0 → 0          | 20 → 2    | 0 → 0 | 855 → 862   | 0 → 0       | 5.04 / 19.9 → 4.11 / 19.9   | 0.9 → 0.9                     | 186 → 186    | 0 → 0  |
| L7, seed 1        | 0 → 1          | 52 → 55   | 6 → 7 | 7 → 4       | 0 → 0       | 5.85 / 11.1 → 5.78 / 14.33  | 0.77 → 0.76                   | 108 → 103    | 0 → 0  |
| L7, seed 2        | 1 → 0          | 119 → 36  | 7 → 2 | 5 → 0       | 0 → 0       | 6.48 / 14.38 → 5.81 / 9.17  | 0.79 → 0.78                   | 129 → 102    | 1 → 0  |
| L8, seed 1        | 15 → 22        | 137 → 186 | 2 → 9 | 52 → 50     | 0 → 0       | 6.84 / 21.08 → 6.71 / 17.59 | 0.75 → 0.72                   | 427 → 410    | 1 → 1  |
| L8, seed 2        | 9 → 10         | 145 → 168 | 5 → 6 | 11 → 20     | 0 → 0       | 7.77 / 26.27 → 6.94 / 20.48 | 0.72 → 0.76                   | 436 → 418    | 2 → 1  |
| L8, passive       | 10 → 8         | 15 → 16   | 0 → 0 | 0 → 8       | 0 → 0       | 2.86 / 6.31 → 5.63 / 9.37   | 0.71 → 0.71                   | 1200 → 1200  | 0 → 0  |

| Level (bot, seed 1) | Finished | Time (s)    | Deaths | Damage    |
| ------------------- | -------- | ----------- | ------ | --------- |
| L1                  | yes      | 115 → 115   | 0 → 0  | 60 → 60   |
| L2                  | yes      | 159 → 168   | 0 → 0  | 50 → 70   |
| L3                  | yes      | 202 → 193   | 0 → 0  | 210 → 160 |
| L4                  | yes      | 181 → 166   | 2 → 1  | 582 → 433 |
| L5                  | yes      | 241 → 218   | 0 → 0  | 30 → 30   |
| L6                  | yes      | 186 → 186   | 0 → 0  | 10 → 0    |
| L7                  | yes      | 108 → 103   | 0 → 0  | 95 → 200  |
| L8                  | yes      | 427 → 410   | 1 → 1  | 344 → 250 |
| L9                  | yes      | 132 → 132   | 0 → 0  | 10 → 10   |
| L10                 | yes      | 1167 → 1143 | 0 → 0  | 320 → 310 |

Complete bot, one run per cell; "passive" is the native route without player attacks or damage. Every level finishes on
seed 1.

What the numbers say, plainly:

- **L8 back-and-forth is not reliably cut: 15 → 22 on seed 1, 9 → 10 on seed 2, 10 → 8 in the passive run.** With the band
  and the travel switch alone (before the flankers were added) the same two seeds gave 15 → 12 and 9 → 6. The
  flankers change every fight, so every L8 run is a different run, and the count moves between 6 and 22 with changes
  that have nothing to do with followers. The travel switch removes one cause (the formation re-laid at each stop and
  start); the far-route waypoint and the regroup slot at 14 m still move a rear follower's place while she fights at
  that distance. I cannot show the metric going down, so I do not claim it.
- **L5-08 with the acceptance observer** (`tools/qa/acceptance/levels/L5/formation.ts`, seeds 1 / 2 / 3, five
  followers each): share of calm straight-walk ticks inside the band, worst follower: main (2–5 m) 96.6 % / **92.1 %**
  / 97.3 %; lane (2–7 m) 97.5 % / 97.6 % / 98.8 %. Longest out-of-band run: main 25 / 38 / 16 ticks, lane 27 / 31 / 15
  (limit 120). Within 8 m: 100 % in both. Main misses the 95 % share on seed 2; the lane passes on all three.
- **Spacing in the bot runs barely moves** (L5 median 0.97 → 0.99 m, 0.88 → 0.92 m) although the walking rows are
  1.6 m apart: most L5 follower time is spent standing or in cover next to a fight, where the people still bunch. The
  walking gain is in the capture, not in this median.
- **Nobody stands in her line of fire** in any run, before or after (0 samples), so nothing was changed there.
- L7 seed 2 is much smoother (stop-go 119 → 36, lag p95 14.4 → 9.2 m); L7 seed 1 is unchanged. L3 runs changed only
  through the infected (the L3 squad keeps its own rows).
- Bot totals over ten levels, seed 1: deaths 3 → 2, damage 1711 → 1523. L7 takes more damage on this seed (95 → 200),
  L2 a little more (50 → 70), L4 and L8 less.

## Threat audit (`qa:threat` L1–L10, local, 4 workers), final code

**2 fail flags: `L8/step/escape:SLOW_FOLLOWER:4`, `L8/phase/breached:SLOW_FOLLOWER:4`.** L1–L7, L9, L10: 0. Main had 4
L8 slow-follower flags before these lanes and 0 in the round-2 audit; as written there, this count is noise-limited
(0–4 across neighbouring changes).

L2 bridge kiting stage (the row the pursuit lines failed): main 4 attack starts and 2 landed hits in 20 s (6.0 hits/min);
lane **7 attack starts and 1 landed hit (3.0 hits/min; the row needs ≥ 2)**. It passes, with one hit of margin: more
attacks start, fewer land in that window. With the flank's side offset fading over 2 m instead of 0.75 m the stage was
identical to main (4 starts, 2 hits) but the flankers then arrived only 15° off their line instead of 20°.

## Tests

- `tests/engine/group-walk.test.ts` 12 passed (adds: band rows 1.6 m apart inside 2–7 m; the travel switch does not
  flip for a courier who stops and starts every 20 ticks, turns on after 30 ticks of running, off after 60 of standing).
- `tests/engine/infected-flank.test.ts` 6 passed: one in four is a flanker; no flank inside 4.5 m, beyond 16 m,
  without a 0.6 m/s advantage, after 180 ticks, or as a third; the flank point is 2.8 m beside her and fades to her;
  behind a running courier a flanker reaches lunge range at most one second after a straight chaser (5.2, 5.6,
  6.2 m/s); at a standing or strolling courier it arrives more than 18° off its line and at most a third of a second
  later; a body without the advantage chases exactly as before.
- `tests/engine/npcs.test.ts` (22), `figure-ai`, `infected-ai`, `agent-decisions`, `civilian-threat-reaction`,
  `contact-damage`: 56 passed in 8 files. Two test edits follow the new geometry and keep their assertions: the band
  place in `npcs.test.ts` reads `bandRows.frontSideM`; the `group-walk` room-step case uses a neighbour at 1 m.
- Architecture guards, local, one worker: 106 of 106 passed. `check-doc.ts`: 20 target rows, 0 mismatches.
- `tsc --noEmit -p .`: clean. ESLint on changed files: clean.
- Fingerprints (local, tier high, against main's `base.json`): 7 of 30 cases identical; L1–L10 differ in `complete` and
  `retry` (L10 now too: the flankers), L4, L7, L8 also in `empty`. Re-record after merge.
- **The remote bundle did not run.** It waited 70 minutes in the runner queue behind `lane/combat-body`'s batch
  check (both slots held) and was cancelled. Run locally instead, on the final code: `tests/levels` 56 files, 171
  tests passed; batch project `determinism` + `tick-fields` 34 passed; architecture 106 passed; the focused files
  above. **Not run anywhere: the batch files `vehicles` and `l4-contact`, and the full unit suite.**

## Captures

`group3-sheet.jpg` (Scene Lab, WebGL, high, zoom 1.5; top row main, bottom row lane):

- **Walking** (`figure-ai-group-turn`, frame 240): main, five survivors in one tight cluster behind her; lane, five
  separate people in two rows with clear gaps. This is the visible gain of this round.
- **Attack** (`figure-ai-group-fight`, frame 240): three runners at the courier, attack ring on the ground. The
  survivors stand back from the fight in both rows; in the lane they stand apart instead of in a knot.
- **Re-forming** (`figure-ai-group-fight`, frame 950): **not shown.** The courier did not kill the runners in the
  scripted 9 s, ran on, and the survivors stayed back in cover in both builds; the frame shows her and the runners.
  A valid re-forming capture needs a scene in which the fight ends.
- **Door** (`qa-l5-metro-arrival`, last frame): the group at the Metro entrance beside the truck. No visible
  difference between the rows at this distance; nobody stands in the entrance in either.

## What to look at (Browser QA)

| Level  | Where                                                                                | Check                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| L5     | Harbor Street with 5 survivors, walking, stopping, turning back                      | People keep about 1.6 m apart walking; nobody further than 7 m; no one left behind at a turn; at a stop they spread once and stand. |
| L5     | Metro shutter (Q-145)                                                                | The wider group still fits the entrance; nobody merges or blocks the shutter.                                                       |
| L8     | courier fighting 10–14 m from the group (e.g. (−51, −29), ticks 6300–6400 on seed 1) | Rear followers no longer run to and fro each time she stops and starts.                                                             |
| L7     | corridor with the squad                                                              | Second row of soldiers walks 1.4 m behind the first, not on its heels; nobody in her line of fire.                                  |
| L1, L2 | any chase with 4+ runners while she stands or strolls (e.g. L2 bridge)               | One or two runners come in from the side instead of all down one line; they strike, they do not hover.                              |

## Open

- **L8 back-and-forth**: still 10–22 episodes per bot run. Next step is in the L8 plan again: the far-route waypoint
  and the 14 m regroup slot should hold while she fights within sight, with the same switch.
- **Re-forming capture** and a real **door** capture (a group passing a doorway at zoom 1.5) do not exist yet.
- **Squads at rest**: officers who walk up to a standing courier still stop shoulder to shoulder (nearest neighbour
  0.8 m in L3). The room-step helper could serve them, but L3 is accepted and its squad was left alone.
- **L4 squad Bravo, L9 and L10 allies** do not follow her on foot; nothing to space there. The L6 column was reviewed
  only (its own authored places).
- **Surround**: flankers arrive about 20° off the line of the pack, two at most, so a pack of five reads as a fan of
  roughly 40°, not a ring. A ring around a standing courier (the L4 ring slots for every level) is still the PO
  decision named in REVIEW.md.
- **Perf** was not measured in this round (the Mac ran at load 8–30). The flank adds a scan over the active infected
  for the flanker candidates that are not flanking, and one line test every 10 ticks per flanker.
- **L5-08 on main fails its own 95 % share on seed 2** with the bot's route (92.1 %); independent of this lane.
