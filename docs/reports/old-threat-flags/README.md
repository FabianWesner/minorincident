# old-threat-flags (2026-12-17)

Three threat-audit flags that predate 12-16. Audits: `node --import tsx/esm tools/qa/threat-audit.ts --levels LN` on the
Hetzner runner, base = main 658084075, branch = lane/old-threat-flags.

| Flag | Base | Branch | Skilled route |
| --- | --- | --- | --- |
| L1-08 reach (phase/spread) | 60.00 % (FAIL), 1 flag | 100.00 % (PASS), 0 flags; attacks 42.82 → 47.23/min, first attack 14.37 s unchanged | complete, 0 deaths both |
| L4 breach-north first attack | 7.35 s (3 spearheads), 0 flags | no code change | complete |
| L5-05 mean attack starts/min (seeds 1–10 high) | 2.43 (FAIL): 1.54 1.59 1.99 2.94 1.51 1.22 3.14 3.35 1.62 5.36 | 4.96 (PASS): 3.22 5.74 2.54 6.53 4.03 2.78 1.87 12.76 2.92 7.21; 0 flags; L5-08, G-13 PASS | complete, 0 deaths both |

## L1-08: lab staff behind the door

`labDepartureRoute` started its fan 1.1 m out of the annex door, inside the porch band that the nav grid blocks
(the first clear cell is the doorstep, 1.57 m out). Both fan legs failed `nav.visible`, so it always fell back to
`exit.route` (empty) while keeping `branchAt = 0.9`. The front-row staff (#79, #81) were therefore handed to ordinary AI
inside the porch band, and the audit's bounded path from there found no start cell: 2 of 5 unreachable for the first
2 s of the spread. Fix: the fan starts on the doorstep; with no clear fan the staff simply walk to the doorstep like the
rear row. One of the two fans (staff 1, west) now actually runs; staff 2's east fan still has no clear line and walks
straight out.

## L4 breach-north: not reproduced on current main

The 9-member, no-attack receipt is from the b239 base tree (north opened at 149.8 s). On main the north spearhead attacks
at 7.35 s in the audit, and at 7.0–9.8 s in local passive probes on seeds 1–4. Forcing the courier into the 1 m nook at
(−27.3, −5.3) at the breach: seeds 1, 2 still attack at 7.0 / 8.6 s, but on seed 3 no north member attacks: spearhead #346
reaches (−25.66, −6.53), 1.9 m from her, and stays wedged for 16+ s pressing west (v ≈ −3.2, −0.4) into the nook's wall,
with its body inside a nav-blocked cell; the way round is 0.25 m north. That is shared chase steering (blocked start cell
→ direct push), not L4 data; left for a separate lane since it changes every level's sim.

## L5-05: competent runs met lone infected one at a time

Per-run ledger (diagnostic, seeds 1–10): ~60–65 infected start chasing the courier at ~12 m (the L5 hearing floor) during
`step/look`; the skilled bot kills ~92 % of them before any windup, because they arrive singly. Survivors absorb only
~5–8 % of chase targets. Fix (level design, zombie stats unchanged): `l5.searchCall` — once Mia is found, every 30 s a pack
of three runners comes for the courier from the existing idleCall ring (18–26 m, off screen, reachable), moving or not,
unless three infected are already within 10 m; at most 15 per search. Tried 3 every 20 s (mean 8.0, seeds 3 and 9 died /
mission-failed) and 2 every 30 s (mean 2.93) first.

Corgi: with the extra pressure, skilled seed 9 failed the collision invariant at the Metro (corgi #2 vs survivor #13):
#13 walked into the wedged dog under its `letPass`, stopped there (its slot while the courier waits), and the 120-tick
pass expired with the body still inside. The pass now lasts until the passer is clear of the dog's long body.

## Tests

- typecheck, eslint on changed files: clean.
- `npm run test:changed -- --remote`: 94/95; the one failure is `save-progression` "L1–L10 starts clamp …" timing out
  at 30 s on the runner (33.4 s); it times out on main too (31.7 s, same runner).
- Fingerprints pending (L1, L5 sim changed); full suite in the TEST phase.

## Browser QA needed

- L1, high then low, zoom 1 and 0.5: accident at the annex front door. Watch the four staff come out: the front-left
  staff member (row 1) now steps onto the doorstep and fans 2 m west then further west along the frontage before rushing;
  check no clipping through the porch railing/steps and no snap at the branch.
- L5, high then low: after finding Mia, keep walking the search; every ~30 s three runners appear from off screen
  (never pop in view) and come for the courier. Check pacing feels like pressure, not a swarm; a full-gear player should
  still finish without dying.
- L5 Metro stairs, the courier waiting at the gate: corgi and survivors queued on the stairs; a survivor may stand
  overlapping the wedged corgi a little longer than before (until it is clear) — check it does not look stuck.
