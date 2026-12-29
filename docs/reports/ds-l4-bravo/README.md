# ds-l4-bravo: squad Bravo reinforcement and siren target selection (PO 2026-12-21)

PO: the siren calls a reinforcement that really fights and draws the horde, so the courier fights less while getting the
key and the infected are distracted fighting soldiers.

## What changed

- **Squad Bravo (8 riflemen in two fireteams):** first 4 arrive ~5 s after the siren, second 4 ~15 s, from Lakeshore to
  eight posts round the post. Existing army rifle stats and shared ally AI, no buffs, still mortal. Losses are reported
  on the radio (`L4.squad-loss`, `L4.squad-half`, `L4.squad-lost`) and `l4.squad` now carries the fireteam, arrival and
  loss phases. Bravo soldiers are marked `AllyState.radar` and drawn as ally dots by `SurvivorRadar`.
- **Siren target selection (shared systems, L4 parameters in `l4.opening.threat` / `sirenSquad.ts`):**
  - `L4/senses.ts` (via `hooks.infected.senses`) senses a live soldier firing within `shotM` (16 m) or standing within
    `nearM` (16 m) after the siren, like the courier.
  - A generic `LevelInfectedHooks.targetBias` hook is read by `Perception.closest`, `closestHeard` and
    `archetypeRetarget`; L4 gives a sensed soldier `soldierBiasM` (12 m) threat preference so the nearest threatening
    human it can sense is the soldier or courier, not a bystander.
  - At the siren, stale courier focus/pressure orders from the war are released (`releaseCourierOrders`), while soldier
    orders and committed melee/attack targets stay locked (no keep-alive; an infected in melee keeps its victim).
  - The blanket `l4.opening.pursueM` field/rule is gone; near-courier bodies choose through the shared target selection.
    Distant bodies still join the army retreat battle as before. The no-siren and Bravo-wiped paths stay completable.
  - No zombie stat changed and the lure still pulls its share to the town-hall horns.

## Measurements (complete bot, seeds 1–5, `tools/qa/acceptance/levels/L4/opening-run.ts`)

“Key” is the siren → key-pickup leg (the window in the PO report). Damage is the sum of `player.damaged` amounts; hits
are damage events; attacks are infected `combat.hit` events on the courier.

| Seed | Key deaths before → after | Key hits before → after | Key damage before → after | Total deaths before → after | Bravo alive at cellar after |
| ---: | :---: | :---: | :---: | :---: | ---: |
| 1 | 0 → 0 | 5 → 5 | 125 → 36 | 0 → 2 | 7 |
| 2 | 0 → 0 | 8 → 5 | 59 → 36 | 2 → 1 | 8 |
| 3 | 0 → 0 | 8 → 8 | 66 → 52 | 1 → 0 | 4 |
| 4 | 0 → 0 | 7 → 5 | 42 → 36 | 1 → 0 | 0 |
| 5 | 0 → 0 | 8 → 11 | 66 → 103 | 2 → 1 | 6 |
| **Mean** | **0.0 → 0.0** | **7.2 → 6.8** | **71.6 → 52.6 (−26.5 %)** | **1.2 → 0.8** | **5.0** |

- Key leg deaths stay **0 on all seeds** (≤ current 0); total deaths fall **1.2 → 0.8** mean; key damage falls
  **−26.5 %**. Hide-leg damage is unchanged (305.8 → 308.0 mean) and every run completed, including seed 4 where all
  Bravo soldiers were lost before the cellar.
- **Bravo alive at the cellar:** baseline 4/4/2/3/4 men (mean **3.4**); after 7/8/4/0/6 (mean **5.0**).
- **Infected share engaging soldiers while Bravo stands** (sampled every 30 ticks until the cellar, target from the
  shared brain state: human `targetId`/`biteTargetId`/focus, archetype pressure/heard target):
  - of infected engaging a human target (soldier or courier): **59 %** mean of target choices overall (48–68 % per
    seed), **65 %** on the key leg (50–75 %), **60 %** on hide (46–65 %);
  - all allied fighters (soldiers + armed civilians) share of human targets: 67 %; soldier-only target share of all
    living infected (lured/scripted and idle bodies included in the denominator): 23 % overall, 30 % key leg.
- Siren pull still works: lured 27/28/26/26/22, near horns at +10 s 17/18/23/15/7; the lure is unchanged.

## Validation

- `npm run typecheck` — passed.
- eslint on every changed source/test/tool file — clean.
- Focused tests: `tests/levels/L4/siren-targeting.test.ts` (soldier in range draws an infected out of the courier's
  cone; melee lock persists against a closer courier), `tests/engine/l4-siren-squad.test.ts` (two fireteams at 5/15 s,
  8 men at post, radar flags, loss radio), `tests/engine/ally-mortality.test.ts` (Bravo dead still completes),
  `tests/engine/radar-ally-dots.test.ts`, `l4-opening-flush`, `l4-collapse-stalls`, `l4-escape-fires`, `missions` — 27/27.
- Batch `tests/engine/l4-contact.test.ts` — 11/11.
- Architecture `NODE_OPTIONS=--max-old-space-size=7168 npx vitest run --project architecture --project architecture-fixtures --maxWorkers=1`
  — 13 files / 109 tests passed.
- Threat audit `node --import tsx/esm tools/qa/threat-audit.ts --levels L4 --maxWorkers 2 --out test-results/ds-l4-bravo`
  — **0 fail flags**, skilled complete, passive tick-budget, zero harmless/zero-attack flags; skilled `step/key` 7
  attacks (19.5/min) and `step/hide` 86 attacks (69.9/min), `step/hold` 27 attacks (53.7/min) — courier is threatened.
