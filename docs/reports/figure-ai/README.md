# Lane figure-ai: review and tuning of every figure's behaviour (2026-12-19)

PO request: "have a Fable agent review and optimize the "intelligence" of all figures (peds, police, Zombies, etc), to
make them move more clever, autonomous, and natural."

The review with every finding (level, position, tick) is in [REVIEW.md](REVIEW.md). This file says what the lane ships,
what it tried and removed, the numbers before and after, and what the orchestrator still has to run.

**Short version.** Five behaviour rules were built. Two are shipped: pedestrians no longer run on the spot when their
flight is blocked, and survivors and allies no longer flip their facing in a group. Three were removed after the threat
audit rejected them: pursuit lines for chasing infected (L2 kiting flag), shared panic contagion and "hear a chase
behind you" for pedestrians (both raised the L8 slow-follower flags). The infected therefore move as on main.

## What ships

Shared simulation code only; no level name in it, no zombie stat touched, deterministic (fixed ticks, the agent's own
identity for sides, no clock, no `Math.random`, no presentation reads).

| Who               | Change                                                                                                                                                                                                                                                                                                                                                                                                                                      | Where                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Pedestrians       | **Flight watchdog.** A flight that gains less than 0.4 m in 1.5 s is never held running on the spot: within 2 m of its gathering spot the person settles there; otherwise that refuge counts as unreachable and the next choice leaves it out; after three refuges (or open ground that leads nowhere) the person is cornered and cowers where it stands for 10 s (20 s, 30 s on repeats, then one refuge per attempt) before trying again. | `src/sim/outbreak/flight.ts`, `Outbreak.flee`, `Outbreak.perceive` (a cornered person does not start a new flight) |
| Pedestrians       | **Run away on clear ground.** The fallback "run straight away from the threat" turns to the nearest clear heading (the agent's own side first) instead of pressing into a wall.                                                                                                                                                                                                                                                             | `flight.ts` (`clearHeadingAway`, `runAway`)                                                                        |
| Survivors, allies | **Facing.** A walking person turns to its travel direction at 15 rad/s at most (a half turn takes 0.2 s) instead of snapping in one tick, and does not turn towards a push that runs against its own way.                                                                                                                                                                                                                                   | `src/sim/locomotion/AgentMotion.ts` (`faceTravel`, `shovedBack`, `travelTurnRadS`)                                 |

New entity fields (optional, checkpoint-safe; tick fields registered in `entityTicks.ts`):
`civilian.panic.{flightFrom, flightAt, avoid, corneredUntil, cornerings}`.

## Tried and removed (evidence in REVIEW.md, Open 1, 8 and 11)

| Rule                                                                                                         | Why it was removed                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pursuit lines: each infected keeps a line for life (tail / cut ahead of the courier / flank to its own side) | Scene Lab showed the pack opening into a wedge. `qa:threat` L2 bridge kiting stage: attack starts in 20 s fell from 5 to 1, landed hits from 2 to 0 (`L2/KITING_LANDED_HITS_BELOW_2`). A flanker runs beside a courier of its own pace and never closes. Flank-only (two in five) failed the same stage. |
| Chase hearing: an infected in chase or attack is noticed within 6 m whatever the facing                      | L8 `qa:threat` slow-follower flags: 8 with this rule alone (main 4, watchdog + facing 2).                                                                                                                                                                                                                |
| Shared panic contagion (L2's hook for every level, fleeing from the runner's danger)                         | L8 slow-follower flags: 6 with this rule alone. With all rules on, the L2 bridge checkpoint took 452 s instead of 160 s on seed 1. L2 keeps its own hook unchanged.                                                                                                                                      |
| Followers wait for the column when they stand ahead of their slot                                            | Fixed the traced case (L8 survivor #19), raised the L8 back-and-forth count from 20 to 31 events per run, no change in L6.                                                                                                                                                                               |

## Numbers before → after

Native complete bot, seed 1, one run per level (`tools/qa/figure-ai/probe.ts`; base = main `2a67436fe`). One seed: only
large differences mean something, and every changed run diverges from the base run after the first changed decision.

| Level | Finished  | Bot time s  | Deaths | Damage    | Peds stuck in flight | Survivor spins | Ally spins | Survivor osc. | Infected osc. |
| ----- | --------- | ----------- | ------ | --------- | -------------------- | -------------- | ---------- | ------------- | ------------- |
| L1    | yes → yes | 115 → 115   | 0 → 0  | 30 → 60   | 28 → 3               | 0 → 0          | 1 → 0      | 0 → 0         | 1 → 1         |
| L2    | yes → yes | 160 → 159   | 0 → 0  | 50 → 50   | 4 → 3                | 0 → 0          | 22 → 24    | 0 → 0         | 0 → 1         |
| L3    | yes → yes | 391 → 202   | 4 → 0  | 805 → 210 | 0 → 0                | 0 → 0          | 787 → 312  | 0 → 0         | 16 → 2        |
| L4    | yes → yes | 171 → 181   | 2 → 2  | 401 → 582 | 217 → 4              | 0 → 0          | 1468 → 983 | 0 → 0         | 9 → 9         |
| L5    | yes → yes | 232 → 232   | 0 → 0  | 30 → 30   | 0 → 0                | 76 → 39        | 0 → 0      | 0 → 0         | 1 → 1         |
| L6    | yes → yes | 186 → 186   | 0 → 0  | 0 → 10    | 0 → 0                | 185 → 30       | 0 → 0      | 3 → 0         | 0 → 0         |
| L7    | yes → yes | 143 → 142   | 1 → 1  | 179 → 194 | 0 → 0                | 106 → 37       | 433 → 307  | 0 → 0         | 5 → 8         |
| L8    | yes → yes | 449 → 461   | 3 → 3  | 627 → 585 | 459 → 107            | 2210 → 763     | 30 → 17    | 10 → 20       | 3 → 1         |
| L9    | yes → yes | 132 → 132   | 0 → 0  | 10 → 10   | 0 → 0                | 0 → 0          | 2 → 0      | 0 → 0         | 0 → 0         |
| L10   | yes → yes | 1167 → 1167 | 0 → 0  | 320 → 320 | 0 → 0                | 0 → 0          | 27 → 11    | 0 → 0         | 0 → 0         |

- "Peds stuck in flight": 2 s windows in which a fleeing pedestrian moved less than 0.3 m.
- "Spins": 0.1 s samples in which the facing turned by more than 2.4 rad within 0.2 s.
- "Osc.": episodes of four or more travel reversals within 3 s.

What the numbers say, plainly:

- Pedestrians running on the spot: L1 28 → 3 windows, L4 217 → 4, L8 459 → 107. The L8 rest is two people in a
  walk-grid pocket who now alternate a cower and one short attempt (REVIEW Open 9).
- Facing flips of survivors: L6 185 → 30, L8 2210 → 763, L7 106 → 37, L5 76 → 39. Allies: L3 787 → 312, L4 1468 → 983,
  L7 433 → 307.
- Not improved: survivors stepping back and forth in L8 (10 → 20 episodes; the facing no longer flips with it, the
  bodies still shuffle, REVIEW Open 8). Infected behaviour is unchanged by design (the L3 and L7 differences are run
  divergence).
- Every level finishes on seed 1. Bot totals over the ten levels: deaths 10 → 6, damage taken 2452 → 2051. L4 takes
  more damage on this seed (401 → 582), L3 much less (805 → 210, 4 → 0 deaths); both are one seed.
- L1 outbreak spread (acceptance row L1-07, idle remote observer, seeds 1 / 2 / 3): living infected at +120 s
  54 / 54 / 53 → 55 / 52 / 51 (target ≥ 15), at +240 s 54 / 56 / 53 → 55 / 54 / 53 (target ≥ 25); every turn from a bite.

### Threat audit (`qa:threat`, L1–L10, local, 4 workers)

Final commit `dc7ecf3a5`, 665 s: **2 fail flags, both known: `L8/step/escape:SLOW_FOLLOWER:19` and
`L8/phase/breached:SLOW_FOLLOWER:19`.** Main `2a67436fe` has 4 on L8 (followers #4 and #19 in the same two phases;
measured on the runner in this lane). L1–L7, L9 and L10: 0 flags; every skilled route completes.

How the rule set got there (L8 slow-follower flags, same audit): main 4; all five rules 8; facing only 2; facing +
watchdog 2 (shipped); + chase hearing 8; + contagion 6. L2 kiting stage: main 5 attack starts and 2 landed hits in
20 s; with pursuit lines 1 and 0 (flag); shipped set 4 and 2 (6.0 hits/min, target ≥ 2).

### Sim step time

| Fixture                                                                                               | Base                     | Lane                     | Change                   |
| ----------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------ | ------------------------ |
| `perf-horde-200`, 1200 ticks, 3 runs each, median of p50 / p95                                        | 0.609 / 1.013 ms         | 0.624 / 0.922 ms         | +2.5 % / −9 %            |
| L10 bot run (identical run: same 76 086 ticks), ticks with 10–29 living infected, median / p95        | 0.298 / 0.631 ms         | 0.298 / 0.629 ms         | 0 % / −0.3 %             |
| L10 bot run, whole level p50 / p95 / p99                                                              | 0.258 / 0.562 / 1.401 ms | 0.257 / 0.561 / 1.414 ms | −0.4 % / −0.2 % / +0.9 % |
| L7 bot run, ticks with 10–59 living infected (2192 ticks, identical in both runs), median per bucket  | 0.789 / 1.180 ms         | 0.795 / 1.190 ms         | +0.8 % / +0.8 %          |
| L7 bot run, ticks with ≥ 60 living infected (6357 vs 6329 ticks: the runs diverge here), median / p95 | 2.46 / 4.66 ms           | 2.65 / 4.62 ms           | **+7.7 %** / −1 %        |
| L7 bot run, whole level p50 / p95 / p99                                                               | 2.10 / 4.57 / 14.4 ms    | 2.15 / 4.54 / 12.9 ms    | +2.4 % / −0.5 % / −11 %  |

Measured on the shared Mac (load 4–6), alternating base and lane, two or three runs each. Where the two builds play
the same situation (all of L10, the first 2192 ticks of L7) the step costs the same within 1 %. In the L7 horde phase
the two runs are different fights (allies face differently, so they shoot different targets) and the lane's median
tick is 7.7 % dearer while its p95 and p99 are lower. That one number is above the +5 % budget and is not an
identical-situation measurement. **Perf pending:** L7 horde in a quiet window is the orchestrator's.

## Captures

**No capture exists for the shipped changes.** The one contact sheet of this lane showed the pursuit lines and was
removed with them. The pedestrian rule was tried in Scene Lab and showed nothing (lab pedestrians did not flee in either
build). See "Browser QA needed".

## Tests

Focused (local, 1 worker), final commit:

- `npx vitest run tests/engine/figure-ai.test.ts`: 6 passed. Flight watchdog (fires once per window, never while
  gaining ground), clear heading (turns to its own side, never back towards the threat, straight when boxed in), a
  fleeing person who cannot move tries three refuges and is cowering within 4.5 s (L4), no turn towards a push.
- `tests/engine/refuge-ownership.test.ts`, `tests/engine/civilian-threat-reaction.test.ts`: 4 passed.
- `npx tsc --noEmit -p .` and `-p tsconfig.sim.json`: clean. ESLint on every changed file: clean.

Remote (`tools/qa/figure-ai/bundle.sh` on the Hetzner runner):

Final commit `dc7ecf3a5`, one job, 2255 s (`SKIP_THREAT=1 SKIP_SIMS=1`: threat audit, bot passes and fingerprints ran
locally, see above and below):

| Step                                                                    | Result                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| `npx vitest run tests/levels`                                           | 56 files, 171 tests passed                                    |
| batch project (`determinism`, `tick-fields`, `vehicles`, `l4-contact`)  | 4 files, 67 tests passed                                      |
| architecture project                                                    | 11 files, 106 tests passed                                    |
| 18 focused engine/tools/shared files (the `test:changed` deferred list) | 16 files passed, **2 tests failed, neither from this change** |

The two failures:

- `tests/shared/render-contracts.test.ts` "the shipped flamingo keeps its animated feather pivots": `ENOENT
assets/inf.flamingo/model.skin.glb`. The lane worktree is slimmed with `--no-assets`, so the model is not in the
  sync. The file exists on main.
- `tests/engine/save-progression.test.ts` "L1–L10 starts clamp progressed saves …": timed out at 30 s (35 s on the
  runner beside two other heavy files). Locally, one worker: the whole file passes, 26 tests in 13.6 s (main: the same
  test in 9.2 s, lane 9.7 s).

Local, final commit:

- Complete bot, seed 1, every level (the probe run above): 10 of 10 finished.
- Fingerprint compare (`fingerprint.ts --tiers high --jobs 4 --compare …/base.json`): 9 of 30 cases identical, see
  "For the TEST phase".
- Not run: the full unit suite, Scene Lab, Playwright.

## Risks

- **Cowering people as obstacles.** A cornered or settled person stands where the flight ended, which can be a
  passage. Before, the same person ran on the spot there, so the body was in the way too; but a cower reads as "placed".
- **Facing turn rate** applies to every survivor and ally. Aim facing of shooting allies is separate code and was not
  touched, but no ally scene was captured: a shooter who steps sideways may show its back for up to 0.2 s.
- **Fingerprints change** on every level with fleeing pedestrians, survivors or allies; the orchestrator re-records.
- **L2 bridge checkpoint is fragile on main already:** depending on small changes the bot stood at the gate between
  145 s and 452 s on seed 1 (officers keep shooting while infected keep arriving). With the shipped set it is
  159 s (main 160 s). Worth a look independent of this lane.

## For the TEST phase (orchestrator)

- Fingerprint levels (local compare against `tests/fixtures/sim-fingerprint/base.json`, tier high, 9 of 30 cases
  identical): **L1, L2, L3, L5, L6, L9 diverge in `complete` and `retry`** (their `empty` cases are identical);
  **L4, L7, L8 diverge in all three cases**; **L10 is identical in all three.** First diverging ticks: L1 3960, L2 4080,
  L3 720, L4 120, L5 1440, L6 2040, L7 120, L8 120, L9 6960. Re-record after merge.
- Acceptance: L1 (L1-07 spread, L1-14), L2 (L2-05, L2-13, L2-15), L4 (L4-02, P1-119), L6, L8 rows; `qa:threat` L1–L10.
- Full suite: yes (`entityTicks.ts` and `npc/types.ts` are imported by most tests).
- Not run in this lane: Scene Lab, Playwright, perf in a quiet window.

## Browser QA needed

| Level  | Where / when                                        | Quality, zoom     | Check                                                                                                                                                       |
| ------ | --------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1     | after the blast, bus stop bench at (−0.1, 24.0)     | high, 1.5         | The woman from the bench (`npc.suburban-mom`, id 26 on seed 1) no longer runs on the spot at (−2.1, 17.0); she cowers. Does a cower in the open read right? |
| L2     | rescue doors at (−59, −45), ticks 4100–4400         | high, 1.5         | The 30 trapped people leave through the doors as before; nobody settles or cowers in the doorway (the watchdog must not fire on the queue).                 |
| L4     | camp when the war starts, tent rows around (67, 42) | high and low, 1.5 | People who cannot reach their tent settle beside it instead of running against it; nobody clumps at the wall (P1-119).                                      |
| L6     | retreat with the survivors                          | high, 1.5         | Survivors turn smoothly; no 180° flips; no visible lag of the facing behind the walking direction after a turn.                                             |
| L8     | pen gate queue at (0, −13.5), ticks 4700–4900       | high, 1.5         | Survivors keep facing the gate while they wait; they still shuffle (known, REVIEW Open 8).                                                                  |
| L3, L4 | allies firing while stepping                        | high, 1.5         | Officers and soldiers do not moonwalk: facing follows the step within 0.2 s, aim facing unchanged.                                                          |

## Tools added

- `node --import tsx/esm tools/qa/figure-ai/probe.ts --levels all` (≈ 5 min for ten levels): the behaviour probe; one
  JSON per level under `test-results/figure-ai/` with oscillation, spins, stuck, stacking, sides, calm-near, step times
  per load, and up to 12 findings per kind and class with id, state, tick and position.
- `node --import tsx/esm tools/qa/figure-ai/watch.ts --level L1 --ids 26 --ticks 4842,5442`: one entity's AI state at
  given ticks of the same bot run.
- `tools/qa/figure-ai/bundle.sh`: the lane's bundled remote check (`SKIP_THREAT=1`, `SKIP_SIMS=1` leave the long parts
  to local runs).
