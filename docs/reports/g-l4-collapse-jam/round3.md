# g-l4-collapse-jam round 3: L4 complete-bot timeout after the main merge, full-state digest

Round 1: README.md. Round 2: round2.md. This round: the merged tree (main 791fca4b in, 44c2d09d) failed
`l4-contact › outside-wire routing` (complete bot `timeout`), and the fingerprint compare reported "full-state digest
differs (core identical)" from tick 1 on L3/L5/L6/L8/L9/L10.

## 1. Why the L4 complete bot timed out
Trace (probe outside git: /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/r3/cbot.mts, cbot2.mts, bench.mts):
- Main's newer changes move the run slightly, so the round-2 corpse hold happens (blocking bodies #205/#82 at 195-200 s);
  from then on the L4 bot planned around corpses **for the rest of the run** (round-2 bot change).
- The corpse planner is the walker's private grid: `forPlayer(0.35).withClearance(0.35)` and clearance 0.35 instead of
  0.45, and it drops the nav blocker of any loose prop that moved more than 1 m.
- On the finale street (route leg x = -4, z 28 to 43) the tighter clearance took the courier into the bench
  `prop.bench` #1129978941 at (-4, 33.8). Once shoved more than 1 m, the bench lost its blocker on the private grid, so
  she pushed it straight ahead up the street (228.3-232 s) and into the corner at (-1.05, 41.34) against the static block
  east of her. From 234 s she stood at (-2.31, 41.15) pressing east into the bench; the stuck detour (3.75, 41.25) points
  through the same corner. Timeout at 520 s.
- Main (same probe) passes the bench at 0.45 clearance without touching it (the bench never moves) and completes at
  300 s.

This is the bot, not gameplay: the corridor is open on the plain route grid and a player walks around the bench.

**Fix** (src/debug/bot/levels/L4/bot.ts): the bot plans around corpses only while it is within 8 m of the corpse that
held it (`heldBy`, cleared on retry). That keeps the round-2 escape from the wire gap and returns to the normal grid on the
street. `walkTo`'s option is a plain boolean now (only L4 passes it).

Complete bot, seed 1, god, local (round 2 ran the same four zooms; the lane boxed in 2 of 4 before the round-2 bot fix):

| zoom | outcome | sim s |
|---|---|---|
| 1 | complete | 299.2 |
| 0.9 | complete | 297.6 |
| 1.1 | complete | 296.6 |
| 0.75 | complete | 299.9 |

Main: complete at 300.2 s (zoom 1).

## 2. Full-state digest
The full digest hashes `getState()`, which includes `perf.listeners` (the event bus listener count). `LyingBlockers`
registered a `civilian.state` listener in its constructor, so every level got one more listener from tick 1. That was the
only shape change: `Civilians.lying` is not in any snapshot.

**Fix** (src/sim/npc/lyingBlockers.ts, Civilians.ts): no listener. `sweep()` runs every tick at the end of
`Civilians.update`, after both state writers (the outbreak, then the civilian loop), and drops the blocker of anyone who
is no longer a lying human. A human who rises in either writer still frees his ground in the same tick (the
lying-human-blocker test checks this). With nobody lying, `sweep()` is one size check.

## 3. Results (one remote bundle, runner; receipts copied to /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/r3/remote/)
- Focused: lying-human-blocker, l4-opening-flush, l4-collapse-stalls, bot-walker: 5/5 green. l4-contact: 11/11 green
  (also 11/11 locally). eslint + prettier clean on every changed file.
- Fingerprints, `--tiers high --compare tests/fixtures/sim-fingerprint/base.json`, recorded to
  /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/fingerprint-high.json: 22/30 identical, **no
  "full-state digest differs" line**, so L3, L5, L6, L8, L9, L10 and every `empty` case are identical in core and full
  digest. Diverged (complete + retry only, same first ticks as round 2):

| level | first diverging tick (complete / retry) | outcome (complete / retry) |
|---|---|---|
| L1 | 5040 / 5040 | complete / complete |
| L2 | 4560 / 4560 | complete / complete |
| L4 | 4560 / 4440 | tick-budget (240 s window, as base) |
| L7 | 5640 / 6720 | complete / complete |

- qa:threat L1, L2, L4, L7: L1 0, L2 0, L4 0 flags (skilled complete 304 s); **L7 1 flag:
  `step/corridor:BELOW_REACHABILITY_PERCENT_90`** (passive run, minimum bounded-path share 89.62 % at tick 5535,
  95 of 106 nearby; the previous verification of the round-2 tree had 0 flags).
- accept-sharded L1, L2, L4, L7 (native, no browser): unit failures none, 0 fresh FAILs, 16 fresh complete-row passes
  (L1-01/07/08/09/13, L2-04/07/08/10/12, L4-01/04/06/09, L7-04/10); verdict NO-GO for incomplete coverage only
  (164 NOT CHECKED rows, browser/timing clauses), as before.

## 4. Open: the L7 reachability flag is caused by the lying blockers
Probe (/private/tmp/claude-501/s/703325048040/scratchpad/l4jam/r3/l7p.mts, the threat audit's passive L7 run): the
passive courier stands at (162.0, 16.7) from ~80 s; four group civilians (#34, #45, #50, #51) lie 0.6-1.3 m east of her,
20-30 s past their down time (rise held), so all four are lying blockers. The 11 "blocked" infected (#119, #147, ...)
stand 1-2.7 m east of her, behind that ring: their path around the closed squares is more than 2.5x the direct line,
which the audit counts as unreachable. The blockers release at ticks 5580-5640 as the humans turn.

So this is round 2's design, not round 3's change: a lying human beside the courier closes the infected route grid
between the pack and her. In the previous verification run the timing happened to stay above 90 %. Not fixed in this
round (time box). Options for the follow-up (decision needed):
1. Do not block route cells within ~2 m of the courier (or of the body's target): the gap-oscillation case is at
   wire gaps, not at the target, and bodies at the target attack instead of routing.
2. Let route searches treat a lying-blocker cell as expensive instead of closed (cost, not wall), so the gap fix keeps
   its effect when another opening exists and bodies still reach a target ringed by lying humans.
3. Count lying humans as "reachable over" in the audit: rejected here, that would loosen the measurement.

## Commits
- 7fe3497d fix(L4 bot, lying blockers): plan around corpses only near the one that held her; no event listener for
  lying blockers
- this report and a lessons-learned line (docs commit after it)

## For the TEST phase
- Re-record L1, L2, L4, L7 (high; low is shared) from the file above after review; the other six stay as in base.json.
- The L7 threat flag above blocks a merge until option 1 or 2 lands (or the orchestrator decides otherwise).
- Full suite: yes (Civilians/SolidRegistry). Architecture guards: yes.

## Browser QA needed
Unchanged from round 2 (L4 line-break checkpoint, HIGH then LOW, zoom 1 and 1.5). Add: L7 corridor, stationary courier
with downed group members beside her, check that the infected still reach and attack her.


## Round 4: no route blocker beside a target (coordinator decision: option 1)
Worktree recreated from the branch, main 791fca4b (unchanged since round 3) merged, slimmed.

**Change** (src/sim/npc/lyingBlockers.ts): a lying human closes no route cells while he lies within 2 m of a target:
the courier, or the current `targetId` of any living, visible infected. The target positions are gathered once per tick
on first use, only while someone lies. A blocker placed earlier is removed when a target comes within 2 m and comes back
when it leaves. Away from targets (the wire gaps) nothing changed.

New test (tests/engine/lying-human-blocker.test.ts): a held human 1.3 m from the courier blocks nothing, blocks once she
walks off, and is released again when an infected targets a bystander 1.5 m from him.

**Results** (one remote bundle, receipts in /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/r4/):
- Focused (lying-human-blocker 3/3, l4-opening-flush, l4-collapse-stalls): green. l4-contact 11/11 green.
- Fingerprints `--tiers high` vs base.json: 22/30 identical, no "full-state digest differs" line. L3, L5, L6, L8, L9,
  L10 and all `empty` cases are identical in core and full digest. L1, L2, L4, L7 diverge at the same first ticks as
  round 3 (5040, 4560, 4560/4440, 5640/6720). Recorded to
  /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/fingerprint-high-r4.json.
- qa:threat L1, L2, L4, L7: **0 fail flags**; the L7 corridor reachability flag is gone.
- accept-sharded L1, L2, L4, L7: unit failures none, 0 fresh FAILs, the same 16 fresh complete-row passes as round 3;
  NO-GO for incomplete coverage only (164 NOT CHECKED rows: browser/timing clauses).

**L4 jam A/B** (line-break fixture, 5 start delays x 40 s, courier takes no damage; same probes as round 2):

| target (5 runs x 40 s) | stand PROD | stand r3 | stand r4 | move PROD | move r3 | move r4 |
|---|---|---|---|---|---|---|
| stalls >= 5 s within 1 m of a human (runs / body-s) | 35 / 360 | 1 / 5 | 1 / 5 | 19 / 233 | 15 / 152 | 15 / 152 |
| back-and-forth windows (3 s) | 1258 | 834 | 834 | 1051 | 1020 | 1020 |
| windups on her | 427 | 671 | 671 | 37 | 37 | 37 |
| windups on soldiers | 125 | 68 | 68 | 218 | 202 | 202 |

The r4 probe output is byte-identical to round 2's final ensemble. In this fixture no lying soldier ever lies within 2 m
of a target (a counter probe: lying humans = blockers at every sample, max 7), and the round-3 cleanup timing does not
reach it either, so r3 equals r4 here (r3 was not run separately: it differs from r4 only by the new rule, which never
fires in this fixture). The gains over PROD stay as in round 2.

## For the TEST phase (round 4)
- Re-record L1, L2, L4, L7 from fingerprint-high-r4.json after review; the other six stay as in base.json.
- Full suite: yes (Civilians/SolidRegistry). Architecture guards: yes.
