# L7-05 bounded reach (lane l7-05-reach, 2026-11-29)

Row L7-05: combat reachable ≥ 90 % (bounded path ≤ 2.5× direct within 30 m), passive first attack ≤ 10 s, ≥ 6 attacks/min, ≥ 3 road arrival directions per street fight.

## Cause (L7 low/complete, seed 1, step/corridor)

Diagnosed with `tools/qa/diag/l7-reach-log.ts` (real ThreatObserver census, every sub-100 % sample) plus `reach-probe.ts`, `l7-area-map.ts`, `l7-alpha-wedge.ts`, `l7-solid-at.ts`, `l7-entity-track.ts`.

1. **66.7 % (tick 14534): Alpha 323 wedged.** Its `alpha.charge` (tick 7374, 8.4 m/s) crossed the parked `veh.sedan-blue` physics prop at (-29.4, 43.4): the charge's hit lifts the prop's blocker, so the sweep found no solid. The charge ended in the 1.2 m strip between the sedan and the z 40.6 rear-yard privacy fence. At its 0.55 m radius no nav cell is visible there, so `seek()` returned every tick (state `chase`, frozen from tick 7470 to the end).
2. **85.7 % (tick 15134, after fixing 1): final-horde runners in the yard lot.** The final group's south row (z 36) and attracted runners walked into the open lot south of the same fence row (x -52..-26). The courier 4 m away on the corridor side needed an 18 m walk round the fence's west end (ratio 4.2–5.4).
3. **85.7 % (tick 13454) and 87.5 % (tick 6974): next-junction runners on the parallel street.** Group 704's staged lanes at the x 50 connector heard a rocket's 60 m report (explosionLarge) from the 3rd street fight and walked east along the north street, behind the pharmacy / Kessler hardware / supermarket block. When the courier came west along the z 28 street they were 12 m away but 35 m by road (ratio 2.6–3.2).

## Fix (all L7-scoped; zombies, stats, corpses and targets unchanged)

- `src/sim/ai/InfectedSystem.ts` `seek()`: when no start cell is visible (`from < 0`) and `scenario === 'L7'`, walk to `nav.escapeCell(...)` (the L1 brain's pocket escape), then route normally. Same code as the reverted c9 change (ac99b201), gated to L7 like the L10 `yieldsFailedRoute` scoping.
- `src/sim/ai/InfectedSystem.ts` `noise()`: in L7, infected answer a report within `min(radius, 35 m)` (the launcher's own range) instead of the 60 m rocket report. Staged junction lanes hold their road positions until the fight comes within 35 m.
- `src/levels/L7/layout.ts`: the z 40.6 rear-yard privacy-fence row along the corridor's south verge (x -52..-26, 11 panels) is removed in W6, like its west part (`westYardFence`). The yard lot opens onto the corridor and the sedan/fence strip is gone.

## Before → after (qa:accept --level L7 --skip-browser, QA_ACCEPT_ROOT=test-results/l7-05-accept)

| Clause | low before | low after | high before | high after |
|---|---|---|---|---|
| complete: bounded reachable min | 66.7 FAIL | 94.1 PASS | 100 PASS | 91.7 PASS |
| complete: player+group windups/min | 138.4 | 97.1 PASS | 154.1 | 161.2 PASS |
| complete: hard rule (player windups) | PASS | 234 PASS | PASS | 166 PASS |
| stationary: first attack | 2.02 s | 2.02 s PASS | 2.02 s | 2.02 s PASS |
| stationary: windups/min | 920.6 | 920.6 PASS | 924.1 | 924.1 PASS |
| stationary: bounded reachable min | 100 | 100 PASS | 100 | 100 PASS |

All 12 measured L7-05 clauses PASS; the row is NOT CHECKED only because the `direction-trace` clause (≥ 3 road arrival directions within 5 s) is not produced by `--skip-browser`. Other L7 rows: same statuses as the main tracker (L7-01 FAIL from its physical-pickup browser receipt, L7-04/L7-10 PASS, the rest NOT CHECKED).

Remaining thin margin: high/complete 91.7 % (1 of 12 blocked: runner 856 of group 714 in the semi-enclosed lot at x 34-45, z 32-40 south of the 4th-street junction, tick 6374); low/complete 94.1 % (group 704 runner 617 at the low-tier lane-2 spot (36, 38) in the same lot).

## Other checks

- `node --import tsx/esm tools/qa/threat-audit.ts --levels L7,L4`: 1 flag, PARTIAL_LEVEL_SELECTION only. L4 high/low hold: first breach 51.1 s, first attack 8.2/8.5 s, three directions.
- `tests/engine/director-pressure.test.ts` + `tests/engine/l4-contact.test.ts`: 4/4 pass.
- `tests/qa/invariants/waves.test.ts` (nightly): 3 failures (L10 evacuee advance 129.96 < 130; L4 alarm low 35/36) identical on main 8e75b41a source, so pre-existing.
- `tests/nightly/content-invariants.test.ts` (remote): 3 failures — placement vs solids (9 offenders, identical on main source), LOD fidelity and asset inventory (asset-only checks, untouched by this lane). `tests/engine/infected-ai.test.ts`, `missions.test.ts`, `combat.test.ts`, `npcs.test.ts`: pass.
- `npm run typecheck`, eslint on changed files: clean. No tests added (budget full).

## Browser QA needed

- L7 HIGH then LOW, zoom 1 and 1.5, corridor x -55..-24, z 36..46: the removed fence row must leave no floating posts, baked fence pieces or holes; the yard lot (hedges at z 38.8, blossom trees at z 36.6) should read as an open verge of the corridor. Check that the escort column still walks the corridor and does not drift into the lot.
- L7 4th-street junction (35, 46) arrival: staged lanes still close in from ≥ 3 directions within 5 s (direction-trace clause).
