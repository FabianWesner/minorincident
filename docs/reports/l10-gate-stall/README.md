# l10-gate-stall (L10-03, L10-04, L10-11), 2026-11-29

Base: main d3b5d196 plus the parked route-budget fix d1161ab3 (cherry-picked as 9cf9c15e).

## Root cause 1: the roadblock gate stall was A* budget starvation
- Low/stationary: hazmat 246 (destroyed-corridor cohort) stood in `chase` at (2986.7, 73.7) from spawn (s 645) until the run ended (s 1800). It never moved a millimetre, so the quarantine gate never opened.
- Phase trace (tools/qa/diag/l10-actor-trace.ts): every tick ran seek() normally. Path stayed empty, goal = -1, and the flow field was not used (11 active). The shared A* budget was already **0** each time its seek ran.
- Who spent the budget: firefighter 243, a cohort member 80 m past the shut gate at (3082.7, 97). The courier was unreachable for it, so every tick it ran a failing 2,000-cell `nav.path` (`found:false, exp:2000`). It comes earlier in the active order, so it ran first.
- seek() only throttled failed requests for the L4 army approach (`pathRetryAt`). L1 pedestrian routes already wait 15 ticks.
- In isolation the same spawn has no starving neighbour, which is why it reached the courier in 10 s there.
- The hospital-gate nurse delay on low/complete (180 s at x 3495) went away with the same fix. The courier now clears that gate in about 25 s.
- Fix (1ba19527): in L10, a failed native request waits 15 ticks (`yieldsFailedRoute`), the same as L4 and L1. Other levels are untouched.

## Root cause 2: the L10-04 overshoot to 16 came from sleepers waking
- With the gate fix, all four policies peaked at 16, at (2699, 65), s 531–537.
- That peak had no spawn behind it. Six bodies (211–216: two cohort members, four pressure sprinters) were not in `active` from s 527 to 531.
- Those bodies sat in ChunkResidency sleep records about 150 m behind the courier. The chunk prefetch lead (36 m) drops the chunk behind a moving courier and loads it again when she stops. All six woke together (10 → 16).
- The route budget only counted `active`, so pressure and cohorts had already refilled it.
- Fix (1bee059c):
  - ChunkResidency keeps a derived per-chunk count of living sleepers (`inactiveLiving`). It is not serialized; it is rebuilt from the records on store and restore.
  - `sleepingInfectedNear(at)` sums sleepers within one chunk ring beyond the residency window.
  - `ordinaryAlive()` adds that sum.
- Zombies are unchanged, and no actor or corpse is removed.

## Results (qa:accept `--level L10 --skip-browser`, both tiers, QA_ACCEPT_ROOT=test-results/l10-accept, source 1bee059c)
| Row | Parked fix alone (report l10-g08-pace) | After gate fix only (1ba19527) | Final (1bee059c) |
|---|---|---|---|
| L10-03 low complete s | 1426 (4 deaths) | 1106 (diag) | **1075, 0 deaths, PASS** |
| L10-03 high complete s | 1118 | 1243 FAIL | **1156, 0 deaths, PASS** |
| L10-04 low c/s | 16 / 16 | 16 / 16 | **13 / 13 PASS** |
| L10-04 high c/s | 15 / 15 | 16 / 16 | **13 / 13 PASS** |
| L10-11 low stationary hold | not reached (`UNOBSERVED_PASSIVE_CRITERION_STEP:hold`) | reached | **reached: 249 windups/min, reach 100 %, assault peak 12 PASS** |
| L10-11 high stationary hold | — | reached | **171/min, 100 %, peak 20 PASS** |
| L10-11 complete-policy hold windups | — | high 0 FAIL | **low 0, high 0 FAIL** (main: 26 / 22) |

- Threat: `node --import tsx/esm tools/qa/threat-audit.ts --levels L10` reports PARTIAL_LEVEL_SELECTION only (0 flags). Passive run 0 flags.
- L10-03 still FAILs on the stale composition clause ("28–130 alive per region"), as already noted in l10-g08-pace. Route duration passes on both tiers. The epilogue is still inside the clock.
- L10-02 and L10-05 are the other lane's rows.

## Open: L10-11 complete-policy hold has 0 player windups
- Install and hold attacks, main vs this lane:
  - low: 12+26 → 0+0
  - high: 32+22 → 1+0
- Trace (low/complete):
  - During install the parked fix makes the opening wave share the route budget. The budget also counts recovering downed bodies, so nothing is admitted.
  - At the charge about 12 come at once. The skilled bot downs them within 5 s.
  - Their recovering bodies then hold the finale cap (director.count 13 of 14 with 1–2 standing) for the rest of the hold.
  - Main shows the same cap hogging (count 13, 1–9 standing), but its opening wave fought during install.
- Variants tried, both dropped:
  - No sleepers after `cure-installed`: high 1322 s, 1 death.
  - Opening wave limited by the standing count to 15: high 1216 s, 1 death, L10-04 high 16.
- Next step is a design decision, not more tuning:
  - Either let the pre-charge opening wave bypass the route budget (the observer counts install as "outside assault", so L10-04 needs the PO's reading of "finale is the only crowd fight").
  - Or stop recovering downed bodies from counting against the finale cap.

## Files
- src/sim/ai/InfectedSystem.ts: L10 failed-route yield in seek().
- src/sim/world/ChunkResidency.ts: sleeper counter and `sleepingInfectedNear`.
- src/sim/missions/LevelTenEncounters.ts: `ordinaryAlive` counts sleepers near the courier.
- tests/engine/infected-ai.test.ts: the perception test is extended with a sleeper count assertion and an unreachable-route retry assertion. The retry assertion fails without the fix.
- tools/qa/diag/l10-gate-stall.ts, tools/qa/diag/l10-actor-trace.ts: diagnostics (census and peak and join and spawn tracing, per-actor phase/budget/path-call trace).
