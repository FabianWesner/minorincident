# g-l8-elephant — the elephant's drawn body against solids (P3-7)

Findings (verbatim): pre-deploy QA P3-7 "L8: Elephant clips its head into the parked PARCEL truck and stands across the yard
railing." Astra: "The long animated trunk and rear feet can reach beyond the body clearance. Please verify allowed contact
depth and charge separation from both solids." Older queue note: "elephant mesh through fences".

## Cause
The elephant's only static footprint was its shared 1.2 m belly circle. The drawn `amb.elephant` (+X forward, origin at the
body) spans x -1.84..+2.41 m (GLB bounds, tail tip -2.02), half-width ~1.0 m. A circle touching a wall left the trunk up to
1.2 m and the rump/rear feet up to 0.65 m inside it: the truck (charge target), the log barrier, the yard fences, the pocket's
wheelbarrow. The sim circle itself never overlapped a solid (0 ticks in every run), so this was purely footprint vs. model.

## Fix (L8 code; one additive shared method)
- `src/levels/L8/arenas/elephantBody.ts`: four spine probes beyond the belly circle (rump -0.95/r0.9, shoulders 0.9/r0.95,
  head 1.55/r0.65, trunk 2.15/r0.28 → reach 2.43 m forward, 1.85 m back).
  - `keepElephantClear`: every tick between facing (cleanup+0.6) and the contact commit (cleanup+0.75), each live elephant
    of the arena (healthy or turned) slides along its spine by the smallest shift that clears both ends. Probes are swept
    out from the belly, so a trunk through a thin railing is pulled back, never pushed out on the far side; a body wedged
    lengthwise between two solids splits the shortfall. The commit still validates the belly circle against bodies.
  - `sweepElephant`: the charge's static clearance is the minimum over the probes, so a charge stops with the trunk at the
    truck hull / wall, not with the belly circle there.
- `moves.ts`: the charge uses `sweepElephant`; `elephantBarrier` counts a touch by the belly circle or any probe (the truck
  and walls stay valid wall-impact targets); the opening north-wall breach fires when the trunk tip (not the belly circle)
  reaches 45.35 m.
- `SolidRegistry.sweepStatics` (additive passthrough to the existing `StaticSolids.sweepSolids`; no behaviour change for
  other callers). The companion's ±0.4 m probes are the existing precedent; not generalised (elephant-only probe radii).
- No HP/damage/speed/radius changes. Animal-to-person contact keeps the shared `animalSpine` rule.

## Measurement (envelope probe kept outside git, in the orchestrator scratchpad as `l8e/elephant-envelope.ts`)
Every tick after the commit, each live infected elephant's envelope (belly r1.0 + the four probes) is tested with
`SolidRegistry.staticContacts`; overlap = depth > 0.05 m ("inside" counts as r + 0.01, so maxDepth saturates at 0.66).
Runner, L8 seeds 1–3, complete and newbie bots (newbie runs hit the 1500 s tick budget on main as well).

| run | main: overlap ticks / deep (>0.15 m) / max | branch |
|---|---|---|
| complete s1 | 4202 / 3163 / ≥0.66 | 19 / 11 / 0.27 |
| complete s2 | 4054 / 3363 / ≥0.66 | 1 / 0 / 0.06 |
| complete s3 | 3430 / 2748 / ≥0.66 | 0 / 0 / 0 |
| newbie s1 | 1490 / 1138 / ≥0.66 | 32 / 15 / 0.19 |
| newbie s2 | 7945 / 6225 / ≥0.66 | 0 / 0 / 0 |
| newbie s3 | 11025 / 8847 / ≥0.66 | 0 / 0 / 0 |

Main offenders: the pocket wheelbarrow (static:5335–5381, ~4000 ticks per run), the PARCEL truck (blocker 1519539756,
408 ticks, e.g. t27703 elephant at 97.25,57.17), the log barrier (static:5545, 114 ticks), the yard south fence panels
(z≈65.5). Branch residue (seed 1, 19 ticks at 105.2,64.9): a corner wedge between the south fence (trunk) and the
earth mound at 108,64 (rump) while the elephant turns; the spine-only correction cannot rotate the body. Max 0.27 m, 0.3 s.
Newbie s1 residue (32 ticks, max 0.19 m, t11818 at 83.3,40.9 in the pocket's west corner during a swipe recovery): the same
corner wedge (fence behind, wall ahead at an angle).
Complete bot: all three seeds still complete (deaths 1/5/4 → 2/4/4; times 520/537/538 → 545/531/541 s).

## Checks (runner)
- tsc: pass. eslint on changed files: pass (LevelEightZoo stays at its 800-line cap).
- Focused Vitest (tests/levels/L8 + collision, steering-solids, bot-walker, lying-human-blocker, steering-wide-gap, npcs,
  l8-uat-1212): 21 files, 76 tests pass. New `tests/levels/L8/elephant-body.test.ts` (4 tests: probe span, trunk through a
  railing pulled back / rump pushed forward, charge stops with the trunk at the wall, lengthwise wedge split).
- Architecture project (runner): 105/106 on the first run; `sim-seams` failed because L8 now subscribes to `sim.tick`.
  Fixed in 14452db4 (L8 added to the `sim.tick` seam owners); `sim-seams.test.ts` re-run locally: 9/9 pass. The other 10
  architecture files passed on the runner (not re-run after the seam fix).
- Fingerprints vs `tests/fixtures/sim-fingerprint/base.json` (report only, not re-recorded), high tier:
  - L8: empty/complete/retry all DIVERGE from tick 120. Cause checked: with the keeper switched off, L8 empty is identical
    again; the healthy elephant in its west house (-45,14) now keeps its trunk off the pen walls (pose drift ~0.5-0.9 m
    in the first 150 ticks). Expected; the orchestrator re-records in the TEST phase.
  - L4 control (empty, complete): empty identical; complete diverges at tick 11160 — also on main's shared files
    (SolidRegistry/seams swapped back to dd73b7bf, same divergence), so pre-existing base drift, not this lane.
- Threat audit `--levels L8` (runner, branch vs main's versions of the three changed files, same job): flag kinds identical
  (KITING_LANDED_HITS_BELOW_2, SLOW_FOLLOWER in phase `breached`). Count 2 → 4: SLOW_FOLLOWER now also for followers 24
  (94.7 %, main 95.4 %) and 26 (92.7 %, main 95.8 %); follower 21 94.9 % (main 94.2 %). Skilled route complete on both
  (545 s vs 520 s). The breached-phase escort is far from the elephant yard; the shift is most likely the run diverging from
  tick 120 (single seed), but it is not proven. Orchestrator: check G-13 on seeds 2-3 in the TEST phase.

## Review follow-up (after merging main 63eae72d)
- Named slot `TickSlot.longBodyFootprint` (cleanup + 0.7) in `src/core/SimPhase.ts`; generic `sweepStatics` doc.
- The spine correction is capped at 0.25 m per tick (`elephantMaxCorrection`, the charge step at 15 m/s): a yaw snap (e.g. the
  breach turn) spreads a 2 m correction over 8 ticks instead of one pop. Probe numbers above were measured before the cap.
- Rollback: a rejected contact commit restores yaw together with x/y/z (`SolidRegistry` reserveRollbacks sets
  `p.yaw = old.yaw`; `fallbackProposal` assigns the whole committed transform), so the keeper's settled pose is what returns.
- New test: `elephantBarrier` finds the truck and an authored wall from a trunk-probe touch (belly circle 1.2 m short), and
  nothing 0.3 m further back. elephant-body.test.ts: 5/5 locally; tsc and eslint clean.
- Architecture (runner, `--project architecture --project architecture-fixtures --configLoader runner --maxWorkers=1`):
  13 files, 109 tests pass.
- Follower pace (G-13), L8 low complete, seeds 1–3, branch vs main in one runner job (ratio to group median, phase `breached`):

| follower | main s1 / s2 / s3 | branch s1 / s2 / s3 | seed vote (fail on ≥2 of 3 below 95 %) |
|---|---|---|---|
| 21 | 94.2 / 90.8 / 94.0 | 94.9 / 95.5 / 89.0 | main FAIL, branch FAIL |
| 24 | 95.4 / 100.8 / 101.9 | 94.7 / 102.4 / 102.7 | both pass |
| 26 | 95.8 / 96.2 / 90.3 | 92.7 / 94.7 / 91.6 | main pass, branch FAIL |
| 16, 29 | s3 only: 90.8, 93.7 | s3 only: 94.1, 94.3 | single-seed, no vote |

Verdict: NOT PROVEN either way. Seed 1 on the branch reproduces the threat-audit numbers exactly. With the 3-seed vote, main
flags follower 21 only and the branch flags 21 and 26. Follower 26 averages 93.0 % on the branch vs 94.1 % on main, inside
main's own seed spread (90.3–96.2 %). Follower 24 was a seed-1-only dip and is not flagged. The branch runs diverge from main
from tick 120 (state hashes differ on every seed). A control run (main plus a 2 cm, then a 0.6 m nudge of the healthy
elephant at ticks 120/300) gave exactly main's hashes, so that control did not perturb the run (the hook most likely never
reached the animal) and cannot separate divergence from cause. No mechanism links the fix to the escort: the keeper only
moves elephants along their own spine, away from statics, and the breached-phase escort does not pass the elephant pocket
or yard. Open for the orchestrator: a working divergence control, or accept 26 as a borderline follower (main s3 90.3 %).

## For the TEST phase
- Full suite: yes (SolidRegistry gained a method; behaviour unchanged outside L8).
- Architecture guards: yes.
- Fingerprints: L8 changes (expected: the elephant's poses from the outbreak on, the breach tick, charge stop points).
  Other levels must be unchanged (the new method has no callers outside L8).
- Acceptance: L8 elephant rows (yard fight, wall impacts / stagger count, breach story beat).

## Browser QA needed
- L8 HIGH then LOW, zoom 1.5 and 1: elephant in its pocket behind the north wall (89,42) before the fight — trunk not in
  the wheelbarrow / wall; the opening breach still breaks the wall at (88,46) and the bull lands in the yard.
- Yard fight, courier baiting charges at the PARCEL truck (100,54): the charge stops with trunk/forehead at the truck's
  side, no head inside the box; "Elephant staggered — fire now!" still appears on a truck/wall impact.
- Courier near the log barrier (106.5,60.5) and the south fence (z≈65.5): rear feet not over the log, trunk not through
  the fence panels. Watch for a short corner wedge at ~105,65 (known residue, ≤0.27 m).
- Check the elephant does not visibly slide (the spine correction can move it a few cm per tick while it pushes a wall).
