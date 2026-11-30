# l4-hold-fair: L4 hold deaths (game or driver?) and D3 floor weapon litter, 2026-11-30

Base: main 42e06783. Status: **diagnosis done, no game fix shipped.** Two level-design variants were tried and measured, neither helped,
and both were reverted. Only tooling is committed.

## Verdict: mainly the game; the driver doubles the deaths
Native probe `tools/qa/diag/l4-hold-fair.ts`. The native complete bot plays up to the line-1 checkpoint, then POLICY plays 200 s, seed 1.

| Policy (200 s from line-1) | high | low |
| --- | --- | --- |
| `complete`: native complete bot (axe at arm's length, MG on chasers, backs off a crowd of 4, medkits) | **7** (6 in the hold) | **9** (8 in the hold) |
| `stand`: the browser driver's hold rule (MG on the nearest, steps away only at 3 within 5 m, clamped box) | 8 (8 in the hold) | 10 (9) |
| `kite`: MG on the nearest, walks away from anything within 3.5 m | 11 (6 in the hold) | - |
| Browser, real input, original driver (`l4f-before-high`) | **14** | (v3-l4l5: 12-14) |

- Every policy dies every 15-25 s in the hold. Each death is 10-13 melee hits of 10 HP. At the moment of death 9-30 live infected
  are within 5 m (`within5` in the probe output). The hazmat is the top damage source; riot, firefighter, armored, butcher and brute follow.
- TRACE=1 (every 5 s): 50-80 infected are alive in the plaza, 15-40 of them are aimed at the courier, and 10-27 are within 5 m of her.
  The soldiers' fallback line (x ~ -15/-16, 16-18 alive) is **behind** her. The line-1 camp post `l4.director.checkpoints[1] = (-20, -2)`
  is in front of that line, by design ("plaza centre, in front of the retreating second line").
- What a human sees (opened): `l4f-before-high-t61.jpg`, the line-1 restore frame: the courier is already ringed by about 15 infected,
  including 5 butchers (900 HP). `l4f-before-high-t2481.jpg`: she is buried in about 25 bodies with no gap to step into. A player has no
  way out there. Since the native complete bot dies 7-9 times as well, this is not a driver artefact. The browser driver's 14 is about
  2x the native number. Driver gap found by reading the code: the L4 hold retreat target is clamped to x -25..-18 / z -10..10
  (session.ts `fight`, L4 hold branch). That box lies in front of the soldiers, so the driver never backs off behind the line. Not changed:
  the game kills even the competent policy.

## Game variants tried (reverted, at most 3 per sub-problem)
1. **Courier press budget** (`l4.war.courierPress` high 8 / low 6). Street cohorts and wire pressure past the budget press the nearest
   soldier or armed civilian instead. Native complete: high 7 -> 5, low 9 -> 9.
2. **+ line-1 post behind the fallback line** (-12.5, -2). Native complete: high 6, low 8.
3. **Upper bound, budget 0** (no director press on the courier at all after the opening). Native complete: high 8, low 9. The trace still
   showed 14-40 infected on her.
=> The director's courier assignments are not what kills her. The horde reaches her through ordinary perception: she is the nearest
visible human in an open plaza holding 50-80 live infected (L4-06 requires >= 40 in the plaza from +45 s). The r31 MG provocation
(every hit pulls the shot infected onto her for 12 s) adds to it. A fair hold needs a stronger design lever, which is the
orchestrator's call:
(a) the courier's hold post inside a protected pocket, e.g. on the convoy side with soldiers on all three open sides (a barricade or
    sandbag ring she can stand behind; infected must pass the soldiers);
(b) a smaller live plaza share near the courier after line 1. This conflicts with the L4-06 floor (>= 40 alive in the plaza);
(c) a fixed engagement cap on the courier in InfectedSystem perception for L4 (an AI rule, not a stat; it changes the "zombies same
    everywhere" behaviour, so it needs the PO).
Targets were not touched. L4-04/L4-06 and qa:threat were not re-run because no game change remains.

## D3 (orchestrator add-on): floor weapon litter
- Reproduced in the line-1 restore, high, zoom 1.5. Opened: `l4f-mesh-high-t3095.jpg` shows hundreds of red/black rifles lying in fans
  around corpses, and black pistols standing upright in rows near the bus. Fewer at t662 (one fan); it grows with time.
- **Not the sim:** `tools/qa/diag/l4-drop-census.ts` (native, high) finds at most 19 `droppedProp` entities in the whole level
  (5 coffee, 3 phone, 2-5 rifle, ...). There are no weapon pickups, only 19 medkits.
- **Not the batch209 RoutineProps change (a24ac221):** with RoutineProps.ts restored to a24ac221^ and rebuilt (`l4f-props-old-high`),
  the same litter appears at the same places (`l4f-props-old-high-t3092.jpg`, opened). The file is restored to main.
- `PLAYTEST_MESH_AUDIT=1` (new, session.ts): no `wpn.*` instanced batch has an instanceMatrix translation within 10 m of the courier,
  although the rifles are drawn there. The drawn copies therefore do not come from a per-instance matrix that sits at the litter. Likely
  sources: a merged or baked mesh (static corpse batches bake per-corpse pieces into `corpses:<model>:<clip>:<acc>` batches; a soldier
  or armed civilian corpse that bakes its hand weapon would draw it at every corpse, in the death-pose fan), or a weapon accessory on a
  look. Next step (about 10 min, browser): list every scene mesh whose geometry or name holds `wpn`/rifle/pistol, with its vertex count
  over time, at the t3095 frame. Not done inside this time box. Not reproduced on a full-start run yet (no time). Same place and time on
  a fresh start is still open. The positions are identical across two runs (deterministic content), so it is likely on PROD for anyone
  in the L4 hold → **P1/P2 until disproven**.

## Tools (committed)
- `tools/qa/diag/l4-hold-fair.ts`: POLICY=complete|stand|kite, TIER, WINDOW, TRACE=1 (pressure on the courier, near-5 by origin,
  soldier positions).
- `tools/qa/diag/l4-drop-census.ts`: dropped props and pickups over the L4 war.
- `tools/playtest/session.ts`: `PLAYTEST_MESH_AUDIT=1` writes `<capture>.mesh.json` (instanced batches near the courier, low instances,
  live holders, dropped props).

## Runs
- Browser (pool, headless, ports 5443/5444, high, zoom 1.5, line-1): `l4f-before-high` (200 s, 14 deaths),
  `l4f-mesh-high` (60 s, mesh audit), `l4f-props-old-high` (60 s, old RoutineProps).
- `npx tsc --noEmit` clean; eslint clean on the changed files. No test added.
