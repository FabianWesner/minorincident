# Playtest driver options

`npm run playtest -- ...` runs the headless real input driver. Existing callers keep the standard campaign behavior.

| Option                  | Default                   | Effect                                                                                                                         |
| ----------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `--quality low\|high`   | `low`                     | Requested render tier; reapplied and checked after each level or save load.                                                    |
| `--zoom 1\|1.5`         | `1.5`                     | Requested play zoom.                                                                                                           |
| `--capture-zooms 1,1.5` | existing capture defaults | Override acceptance/threat capture zooms.                                                                                      |
| `--scream-captures`     | off                       | Captures scream noise and Alpha roar telegraphs per active mission world; writes event/level/tick metadata to the session log. |
| `--route-only`          | off                       | Disables combat for route diagnostics. Output labels this acceptance mode.                                                     |
| `--immortal`            | off                       | Enables god mode and labels output `IMMORTAL / ROUTE ONLY`; use only for route diagnostics.                                    |
| `--levels L6-L10`       | `L1-L10`                  | Select levels; scream capture covers screamer missions L6/L9/L10 and Alpha roars in L6/L7 when events occur.                   |

For a seeded menu run, set `PLAYTEST_WORLD_SEED=2` on the play command. This supplies the world seed to the first menu level load in each browser session, including a Continue after yield. The save's progression, gear and upgrade seed stay the same. Check `worldSeed` in the `levelStart` log record. Checkpoint and fixture entries keep their own setup.

The L9 `Hold the hatch` objective allows attacks on rendered infected while the player is seated in the APC. Rendered infected attached to the APC remain eligible as targets despite the hull blocking ground visibility. Standard combat and acceptance behavior are unchanged unless the route-only or immortal option is selected.

The L9 driver follows the live bridge objective after evacuation and uses physical reverse/steer input when the APC revisits the same approach without closing on its target. L10 travel backs away from nearby crowds at low health and heads for a nearby visible medkit when one is available. An empty opening objective HUD does not accrue stall time. Reaching the configured per-level time cap is recorded as a P3 `sample-cap` and ends the sample without a `cannot-finish` P0.

Bicycles and the motorbike (`tools/playtest/mount-policy.ts`, `mount-input.ts`): mounted, the driver uses the bike's own controls (W throttle, S brake/reverse, A/D steer, learned steer sign and reverse recovery shared with cars) toward the next point of the player's street route (logged as assist `mount-route`). It presses E to get off within 8 m of the ring (the on-foot interaction approach takes over), when the objective prompt shows, when a stopped bike has an infected within 6 m for 1.5 s, after 15 s without 3 m of headway, or after 4 s without an objective marker. On foot it walks back to a visible parked bike and presses E when the objective is ≥ 40 m away, no infected is within 10 m and the detour is small (after a crowd dismount, a knock-off, or for a new objective); it gives up on a bike it cannot reach after 20 s. Cars keep the level `vehicle-route` policy.

Long frames (> 200 ms of play) carry `busyMs` (Long Tasks API: main-thread work inside the gap) and `frameBuilds` (renderer node builds started in the gap). A frame over 500 ms with no shader build and less than 20 % of its time on the main thread is reported as P3 `external-stall`, not as a game `hitch`: the page was idle while something outside it held the frame back, typically another context of the shared browser pool rendering or compiling in the same Chrome GPU process (2026-12-15 L10 Mega "hitches", docs/reports/g-l10-mega-hitch). Every hitch text names the main-thread time, the build count and the pool contexts at audit time. `PLAYTEST_FRAME_GATE=1` still fails on any long frame. For timing verdicts, run alone (no other pool holder).

During L10 travel the driver also approaches visible unowned guns and visible medkits when nearby enemies leave room to collect them. These pickups use ordinary movement input.

L10 real-input playtest budget (orchestrator decision 2026-12-15, queue.md): **3 × 420 s** — `--level-minutes 21 --session-seconds 420`. The on-foot route alone (~2,280 m at 4.5 m/s + the 37 s hangar briefing ≈ 545 s before the motorbike) and the authored section minutes (900 s) exceed 2 × 420 s. This is a driver budget, not a game target.

For long mortal L10 runs, `--session-seconds 480` saves the live production Resume snapshot through pause/settings before releasing each browser reservation. The next segment resumes through the normal menu. Segment logs remain separate and must be considered together for full-run evidence.

L10 travel cover keeps movement on the player navigation route toward the live objective while aiming ordinary attacks at close pursuers, to avoid unbounded retreat into the corn rows.

A logged farmhouse map detour seeks the authored hunting rifle while travelling through the farms without a firearm. Recovered hunting/assault rifles and nail guns are eligible for carried-weapon selection; empty weapons still fall back normally.

`enemy-unhittable` warnings require eight recent unique resolved melee queries that include the named target and no positive target damage. Logs retain attack IDs, query IDs, hit IDs and damage under `unchangedHpDiagnostic`; elapsed observation time or ranged misses alone remain diagnostic.
