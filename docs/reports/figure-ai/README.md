# Lane figure-ai: smarter, more natural figures (2026-12-19)

PO request: "have a Fable agent review and optimize the "intelligence" of all figures (peds, police, Zombies, etc), to
make them move more clever, autonomous, and natural."

The review with every finding (level, position, tick) is in [REVIEW.md](REVIEW.md). This file says what was changed,
what the numbers are before and after, and what the orchestrator still has to run.

## What changed

All of it is shared simulation code; no level name appears in it, no zombie stat was touched (speed, damage, health,
attack timing and reach are unchanged), and nothing reads the clock, `Math.random` or the presentation.

| Who | Change | Where |
| --- | ------ | ----- |
| Infected (walkers, human brain) | **Pursuit lines.** Each infected keeps one line for life, decided by its own identity: two in five run at the courier (as all did before), two in five run at the point she will reach (cut the corner), one in five also keeps to its own side (flank). The offset fades to nothing close to her, so every line ends in the ordinary strike approach. It applies only while she moves faster than 2 m/s, is on foot, and the aim point is clear ground in straight view (re-tested every 10 ticks on the agent's beat); otherwise the body chases as before. | `src/sim/ai/infected/pursuit.ts`, `humanBrain.ts` (`courierAim`) |
| Pedestrians | **Flight watchdog.** A flight that gains less than 0.4 m in 1.5 s is never held running on the spot: within 2 m of its gathering spot the person settles there; otherwise that refuge counts as unreachable and the next choice leaves it out; after three refuges (or open ground that leads nowhere) the person is cornered and cowers where it stands for 10 s (20 s, 30 s on repeats) before trying again. | `src/sim/outbreak/flight.ts`, `Outbreak.flee` |
| Pedestrians | **Run away on clear ground.** The fallback "run straight away from the threat" turns to the nearest clear heading (its own side first) instead of pressing into a wall. | `flight.ts` (`clearHeadingAway`) |
| Pedestrians | **Panic spreads in every level.** A calm person who sees someone run in flight (≥ 2 m/s, in view, clear line) is alarmed, and flees from what the runner flees from. This was an L2-only level hook that made the witness flee from the runner; the hook is removed and L2 uses the shared rule. | `Outbreak.perceive`, `ThreatScan.consider`, `src/levels/L2/index.ts` |
| Pedestrians | **Hearing a chase.** An infected in chase or attack is noticed within 6 m whatever the person's facing (still needs a clear line). Before, a person facing away noticed only at 2.5 m or on a scream. | `ThreatScan.ts` |
| Survivors, allies | **Facing.** A walking person turns to its travel direction at 15 rad/s at most (a half turn takes 0.2 s) instead of snapping in one tick, and does not turn towards a push that runs against its own way. | `src/sim/locomotion/AgentMotion.ts` (`faceTravel`, `shovedBack`) |

New entity fields (all optional, checkpoint-safe; tick fields are registered in `entityTicks.ts`):
`civilian.panic.{flightFrom, flightAt, avoid, corneredUntil, cornerings}`, `infected.human.aimClear`.

Tried and removed: a "wait for the column" rule for followers that stand ahead of their slot. It fixed the traced case
(L8 survivor #19) but raised the L8 back-and-forth count from 20 to 31 events per run and changed nothing in L6.

## Numbers before → after

Native complete bot, seed 1, one run per level (`tools/qa/figure-ai/probe.ts`; base = main `2a67436fe`). One seed: only
large differences mean something, and every changed run diverges from the base run after the first changed decision.

| Level | Finished | Bot time s | Deaths | Damage | Peds stuck in flight | Survivor spins | Ally spins | Survivor osc. | Infected osc. | One-sided chase |
| - | - | - | - | - | - | - | - | - | - | - |
| L1 | yes → yes | 115 → 115 | 0 → 0 | 30 → 50 | 28 → 4 | 0 → 0 | 1 → 0 | 0 → 0 | 1 → 0 | 80 % → 89 % |
| L2 | yes → yes | 160 → 195 | 0 → 1 | 50 → 185 | 4 → 18 | 0 → 0 | 22 → 46 | 0 → 0 | 0 → 0 | 68 % → 66 % |
| L3 | yes → yes | 391 → 238 | 4 → 1 | 805 → 345 | 0 → 0 | 0 → 0 | 787 → 456 | 0 → 0 | 16 → 3 | 29 % → 34 % |
| L4 | yes → yes | 171 → 181 | 2 → 2 | 401 → 468 | 217 → 7 | 0 → 0 | 1468 → 789 | 0 → 0 | 9 → 21 | 38 % → 41 % |
| L5 | yes → yes | 232 → 239 | 0 → 0 | 30 → 40 | 0 → 0 | 76 → 43 | 0 → 0 | 0 → 0 | 1 → 0 | 0 % → 0 % |
| L6 | yes → yes | 186 → 186 | 0 → 0 | 0 → 10 | 0 → 0 | 185 → 30 | 0 → 0 | 3 → 0 | 0 → 0 | – |
| L7 | yes → yes | 143 → 141 | 1 → 1 | 179 → 125 | 0 → 0 | 106 → 80 | 433 → 371 | 0 → 0 | 5 → 9 | 22 % → 28 % |
| L8 | yes → yes | 449 → 458 | 3 → 3 | 627 → 660 | 459 → 221 | 2210 → 733 | 30 → 15 | 10 → 20 | 3 → 2 | 66 % → 81 % |
| L9 | yes → yes | 132 → 132 | 0 → 0 | 10 → 10 | 0 → 0 | 0 → 0 | 2 → 0 | 0 → 0 | 0 → 0 | – |
| L10 | yes → yes | 1167 → 1184 | 0 → 2 | 320 → 520 | 0 → 0 | 0 → 0 | 27 → 12 | 0 → 0 | 0 → 0 | 82 % → 56 % |

- "Peds stuck in flight": 2 s windows in which a fleeing pedestrian moved less than 0.3 m.
- "Spins": 0.1 s samples in which the facing turned by more than 2.4 rad within 0.2 s.
- "Osc.": episodes of four or more travel reversals within 3 s.
- "One-sided chase": share of the samples with four or more chasers within 8 m of the courier in which they left an
  empty arc wider than 225°.
- Calm (not sheltering) pedestrian-seconds within 5 m of a living infected: L1 7 → 1, L2 43 → 3, L4 0 → 0.
- L1 outbreak spread (acceptance row L1-07, idle remote observer, seeds 1 / 2 / 3): living infected at +120 s
  54 / 54 / 53 → 52 / 54 / 51 (target ≥ 15), at +240 s 54 / 56 / 53 → 56 / 54 / 53 (target ≥ 25); every turn from a bite.
- Bot totals over the ten levels: deaths 10 → 10, damage taken 2452 → 2413.

What the numbers say, plainly:

- Fixed and measurable: pedestrians running on the spot (L1, L4; halved in L8, where two people stand in a walk-grid
  pocket and now alternate cowering and one short attempt), facing flips of followers and allies (−59 % to −84 % for
  survivors, about −45 % for allies in L3 and L4), people ignoring an infected beside them.
- **Not shown by the bot runs: the pursuit lines.** "One-sided chase" does not improve (it moves both ways). The bot
  stands and fights, and the lines act only while the courier runs. Their evidence is the kinematic unit test (a pack of
  20 behind a running courier closes in on both her sides instead of one file) and the Scene Lab capture below.
- Worse on one seed: L2 (bot dies once, damage 50 → 185, 35 s slower) and L10 (bot dies twice, damage 320 → 520). L3
  is easier on this seed (4 → 1 deaths). The totals are level. The threat audit below is the fairness check.
- Not improved: followers stepping back and forth in L8 (10 → 20 events), L2 pedestrians stuck at the rescue doors
  (4 → 18, the scripted crowd at the glass doors; the lane run is 35 s longer).

### Sim step time

| Fixture | Base | Lane | Change |
| ------- | ---- | ---- | ------ |
| `perf-horde-200`, 1200 ticks, 3 runs each, median of p50 / p95 | 0.627 / 0.944 ms | 0.626 / 0.971 ms | −0.2 % / +2.9 % |
| L7 bot run, ticks with ≥ 60 living infected (6300 ticks), median / p95, 2 runs each | 2.50 / 4.78 ms | 2.58 / 3.88 ms | +3.3 % / −19 % |
| L7 bot run, whole level p50 / p95 / p99 | 2.12 / 4.66 / 14.5 ms | 2.18 / 3.74 / 12.9 ms | +2.9 % / −20 % / −11 % |
| L10 bot run, ticks with 10–29 living infected (36 000 ticks), median / p95, 2 runs each | 0.300 / 0.635 ms | 0.296 / 0.833 ms | −1.3 % / **+31 %** |
| L1 with 100 runners spawned around a courier running a circle (60 living, 17–19 chasing her), mean / p50 / p95, 3 runs each | 1.409 / 1.336 / 1.981 ms | 1.401 / 1.289 / 2.121 ms | −0.6 % / −3.5 % / **+7.1 %** |

Measured on the shared Mac while other agents ran (load 3.5–6), alternating base and lane. Medians and means are inside
the +5 % budget. Two p95 values are above it: the L10 bucket (+0.2 ms; the lane's bot dies twice there and fights
longer, so the two runs are not the same situation) and the L1 chase fixture (+0.14 ms; the lane run has 19 instead of
17 chasers on the courier). **Perf pending:** an identical-situation timing in a quiet window is the orchestrator's.

## Captures

`pursuit-sheet.jpg` (Scene Lab `specs/scenes/figure-ai-pursuit.json`, WebGL, high, zoom 1.5, frames 150 / 300 / 450 /
600; top row main, bottom row lane): 12 runners behind a courier who runs a line and turns.

- Before: the pack stays one tight clump behind and to the left of her in every frame.
- After: from frame 300 on, two to three infected run clear of the clump, one out to each side; at frame 450 the pack is
  a loose line rather than a ball; at the end (frame 750, not on the sheet) it reaches her as a spread with two attack
  telegraphs side by side instead of one mound.
- The difference is visible but modest: most of the pack is still on one side of her in this scene.

A second scene for the pedestrian rules was written and dropped: lab pedestrians did not react in either build (the
pack ambled past instead of charging), so it showed nothing. **No capture exists for the pedestrian and facing changes.**

## Tests

Focused (local, 1 worker):

- `npx vitest run tests/engine/figure-ai.test.ts`: 11 passed. Pursuit lines (distribution, null cases, aim geometry,
  fade-out without a jump, a pack of 20 closes in on both sides vs one file without the lines), flight watchdog (fires
  once per window, never while gaining ground), clear heading (turns to its own side, never back towards the threat),
  chase hearing (heard at 4 m behind, not when wandering, not through a wall, not at 6.5 m), a fleeing person who cannot
  move tries three refuges and is cowering within 4.5 s (L4), panic contagion with the runner's danger point (L4), no
  turn towards a push.
- `tests/engine/civilian-threat-reaction.test.ts`, `infected-ai.test.ts`, `npcs.test.ts`, `agent-decisions.test.ts`,
  `refuge-ownership.test.ts`: 35 passed. `tests/shared/architecture/entity-fields.test.ts`: 3 passed.
- `npx tsc --noEmit -p .` and `-p tsconfig.sim.json`: clean. ESLint on every changed file: clean.

Remote bundle (`tools/qa/figure-ai/bundle.sh`, one job on the Hetzner runner, commit `61c623efd`):

REMOTE_RESULTS

## Risks

- **Fairness.** Chasers that cut corners and come in from the side are harder to kite. Stats are unchanged, but the
  feel of every chase changes, including the PO-accepted L1, L3 and L6. The L10 finale (gun shield that protects from
  the front) and the L2 ride are the places to look at first.
- **Panic spreading everywhere** empties a street faster. L1-07 still passes with margin; other levels with civilians
  (L4 camp, L8 zoo, L10 farms) were only checked by the bot runs and the level tests.
- **Facing turn rate** applies to every survivor and ally. Aim facing of shooting allies is separate code and was not
  touched, but no ally scene was captured.
- **Fingerprints change on every level** (shared sim code); the orchestrator re-records.

## For the TEST phase (orchestrator)

- Fingerprint levels: L1–L10, all change. Re-record after merge.
- Acceptance: L1 (L1-06 … L1-09, L1-14), L2 (L2-05, L2-13, L2-15), L3, L5, L6 rows; `qa:threat` L1–L10.
- Perf in a quiet window: L7 horde and L10 finale, identical situation (see "Perf pending").
- Full suite: yes (`entityTicks.ts` and `npc/types.ts` are imported by most tests).

## Browser QA needed

| Level | Where / when | Quality, zoom | Check |
| ----- | ------------ | ------------- | ----- |
| L1 | escape step, run from the 5 infected along the main road | high and low, 1.5 and 1 | The pack spreads out behind the courier and one or two come in from the side; nobody runs ahead of her and waits; no jitter when a chaser switches from its side line to the strike. |
| L1 | after the blast, bus stop bench at (−0.1, 24.0) | high, 1.5 | The woman from the bench (`npc.suburban-mom`) no longer runs on the spot at (−2.1, 17.0); she cowers. Does the cower read right in the open? |
| L2 | rescue doors at (−59, −45), ticks 4100–4400 | high, 1.5 | The 30 trapped people leave through the doors as before; nobody settles/cowers in the doorway (the watchdog must not fire on the queue). |
| L4 | camp when the war starts, around (−20, 5) | high and low, 1.5 | Civilians flee as a wave away from the wire; nobody stands calm beside an infected; nobody clumps at the wall (P1-119). |
| L6 | retreat with the survivors | high, 1.5 | Survivors turn smoothly; no 180° flips; no visible lag of the facing behind the walking direction after a turn. |
| L8 | pen gate queue at (0, −13.5), ticks 4700–4900 | high, 1.5 | Survivors keep facing the gate while they wait; they still shuffle (known, Open 8). |
| L3, L4 | allies firing while stepping | high, 1.5 | Officers and soldiers do not moonwalk: facing follows the step within 0.2 s, aim facing unchanged. |
| L10 | finale on the gun platform | high, 1.5 | Waves still come at the shield front in the main; flankers do not make the shield pointless. |

## Tools added

- `node --import tsx/esm tools/qa/figure-ai/probe.ts --levels all` (≈ 5 min for ten levels): the behaviour probe; writes
  one JSON per level under `test-results/figure-ai/` with the metrics above, step times per load, and up to 12 findings
  per kind and class with id, state, tick and position.
- `node --import tsx/esm tools/qa/figure-ai/watch.ts --level L1 --ids 26 --ticks 4842,5442`: one entity's AI state at
  given ticks of the same bot run.
- `specs/scenes/figure-ai-pursuit.json`: the pursuit scene.
