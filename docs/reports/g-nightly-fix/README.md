# g-nightly-fix: the two nightly failures on main f9258c2b

## 1. campaign.test.ts: the L10 Mega revealed inside a bench (game defect, fixed)

The failure is not the seed-1 bot getting stuck. `expected 'tick=58082 x=3722.16 …' to be ''` comes from
`tests/helpers/megaBuildingOverlap.ts`, the L10 Mega audit that the campaign test runs first: every visible Mega tick must be
clear of static solids (`solids.clear(…, bodies=false, limit 1e-8)`). The bot completes L10.

Trace (probe outside git, reproduced on the Mac, identical to the runner): the Mega stood stuck in `recover` mode in
front of a bench at (3720, -20) for ~180 ticks, became `detailed`, went offscreen and switched to hidden `coarse` travel
inside the resident area at tick 58057. The resident coarse branch checks each straight leg with `solids.sweep`, and at
tick 58081 it stepped 0.10 m into the bench backrest (`static:442`, y 1.14-1.57 m). At 58082 the next leg was
obstructed, so the Mega was revealed in place (`mode=recover`) and the first chase step pushed it out only to 0.0137 m
depth: one visible tick inside the bench.

Cause: `StaticSolids.sweepSolids` ray-tests each box at the body's centre height (`wallDistance` with `y: p.y`, 0.7 m above
ground), so boxes that fill only part of the body's height band (bench seat top 0.66 m, backrest bottom 1.14 m) never
stop the sweep, while the contact test (`solids()` band y-0.6 .. y+0.65) and the audit count them.

Fix (L10 only, `src/levels/L10/mega/physical.ts` `coarseLegClear`, used by `MegaPursuit.coarseLeg`): a hidden coarse leg
must also end clear (`solids.clear` at the audit's 1e-8 limit). An obstructed leg already hands the Mega to the detailed
navigator, so it now stops in front of the bench instead of inside it.

Verification: probe over L10 seed 1 (active and passive audit variants): 1 visible overlap before, 0 after; L10 complete.
L10 fingerprints (`--tiers high`, strict-full) 3/3 identical. `tests/levels/L10` + `tests/engine/l10-lab-pursuit.test.ts`
pass.

Not fixed (shared, for the orchestrator): the same centre-height blind spot applies to every `solids.sweep` caller
(knockback, infected physical moves, far follower routes, L5 contact, L8 arena moves). A knocked-back body can slide into a
bench seat or backrest the same way. Fixing it in `sweepSolids` (test the box's height band instead of one ray height)
changes sim in many levels and needs its own lane with all-level fingerprints.

## 2. sim-budget.test.ts: L8 per-tick hash (stale baseline, renewed)

Exact per-tick sequence hashes (seed 3, low, complete; `hash-level.ts`), SHA-256 over `tick:exact` lines:

| commit (first parent) | L8 (7200 ticks) | L1 (1200 ticks) |
|---|---|---|
| 92882ee5 last L8 renewal | fe51e040 (= old baseline) | e484b42c (= old baseline) |
| dac8092b | fe51e040 | e484b42c |
| 202463dd astra-startcell (one route start cell, release pursuit of turning targets) | **bd43fecc** | e484b42c |
| c9ec3685 after headless-qa (corgi wide-gap steering, L10 checkpoint) | bd43fecc | **3b052335** |
| 6255cd6b sim-speed-2 (claimed behaviour-identical: confirmed for L8 and L1) | bd43fecc | 3b052335 |
| 487379b5 g-l8-globals (L8 UAT) | **048724dc** | 3b052335 |
| f9258c2b main (Mac) / this branch (Linux run A, Linux run B) | 048724dc | 3b052335 |

All changes come from intended merges. Linux x86-64 twice and the Mac give the same hashes for all five baseline levels;
L4 (9e0aacb9), L9 (26a67e77) and L10 (c41e0c9d) are unchanged. The baseline carries only L8, L1, L4, L9 and L10, so only
L8 and L1 were renewed (`tests/nightly/sim-determinism.baseline.json`); L2, L3 and L7 are not in it. The L10 fix does not
change the L10 trace (identical after the fix on Linux).

Timing budget (Mac, `measureHorde`, two runs on a busy Mac): perf-horde-200 p95 1.53 / 1.69 ms (budget 4), perf-horde-100
p95 0.73 / 0.74 ms (budget 6), 0 collision failures. Holds.

## Test results
- Mega audit probe (L10 seed 1, active + passive): 1 overlap -> 0. L10 fingerprints 3/3 identical. `tests/levels/L10` +
  `tests/engine/l10-lab-pursuit.test.ts`: 9/9.
- Determinism: Linux run A = Linux run B = Mac for L8, L1, L4, L9, L10 (table above); renewed baseline matches.
- Runner job (campaign, sim-budget, `npm test`):
  - campaign: the Mega audit now passes; L1-L7 complete, but **L8 now fails** (see 3). Before the fix the test never got
    past the audit, so this failure was hidden.
  - sim-budget on the cx33 runner: timed out at 600 s (669 s), the known lesson from 12-11 (it does not fit on a runner).
    Rerun on the Mac: **passed** (determinism against the renewed baseline, then p95 1.17 ms at 200 infected,
    0.45 ms at 100, 0 collision failures).
  - `npm test`: on the runner it hit the 240 s wrapper budget (runner busy). On the Mac: 493/495 in 149 s; the 2 failures
    are missing asset files in this `--no-assets` worktree (`assets/inf.flamingo/model.skin.glb`,
    `assets/kit.river-terrain/model.glb`), unrelated to this lane.
- eslint on the changed TypeScript files: clean.

## 3. Open: L8 in the campaign chain stalls on the 7th monkey (not fixed, time box)
With the real campaign save (L1-L7 chain, seed 1; the save reproduces locally, same results as the runner), the L8 bot
reaches "Kill monkeys 6/7" at about t = 205 s and then stands at (-8, 13) until t = 960 s. The last monkey (id 382) stays
`alerted` at (-21.9, 13.5), right beside the survivor group parked at (-23..-27, 17..23), about 14 m from the courier; it
does not attack anyone and the bot does not walk to it. The monkey arena stays in phase 2 with its track last updated at
tick 12318. Something releases it at t = 960 s ("Enter the zebra paddock"), but the group never moves again from the
primate yard, so the level ends on "Lead the group to the armored vehicle" at the time budget (group 120 m from the
APC). 3 courier deaths (lion habitat twice, gorilla area once).
Two questions for a follow-up lane: (a) why an alerted monkey idles for 12 minutes next to the survivors (a player
would walk over and kill it, but an idle arena animal next to the group is a defect), and (b) why the group stays in the
primate yard after the arena ends while the courier moves on. Probe (outside git):
`/private/tmp/claude-501/s/703325048040/scratchpad/nf-probes/` (campaign-to-l8.ts writes the save, l8-trace.ts samples
the level every 5 s); save: `/private/tmp/claude-501/s/703325048040/scratchpad/nf-save-before-L8.json`; trace:
`/private/tmp/claude-501/s/703325048040/scratchpad/nf-l8trace.log`.


## For the TEST phase
- Fingerprints: L10 only (identical locally); no other level's sim changed.
- Full suite: yes (MegaPursuit is imported widely); architecture guards: yes (new import in MegaPursuit.ts).
- Acceptance: none expected to change.

## Browser QA needed
- L10, late pursuit near the bench at (3720, -20) (residential block, tick ~58000 of the seed-1 complete bot), high then low,
  zoom 1 and 0.5: the Mega does not clip into the bench when it comes on screen.
