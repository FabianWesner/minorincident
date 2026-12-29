# g-sweep-escape: bodies pressed into a box can sweep out; L7 bus shoulder push lands clear

Follow-up to g-sweep-height (merged f1e44fd7).

## Review P2 (verbatim)
"A body already pressed into a box is frozen for every sweep (StaticSolids.ts ~344-349). The early return only fires when
depth ≤ skin. If a body is more than 1 mm into a box, the ray starts inside the padded box and returns 0 in every
direction, even away from it. … now also applies to bench seats, backrests and low fences. Scenario: the scripted L4
hand-over pose sits 0.04–0.05 m into blocker 900450 … Unstick swept steps, courier knockback, Boarding exit probes report
fully blocked, even in the escape direction. Suggested follow-up: skip a box when moving away from it (n·dir ≥ 0)
regardless of depth."

## Fix (commit b740883c)
- `StaticSolids.sweepSolids` skips a box whenever the move does not point into it (`n·dir >= 0`, n = boxContact normal),
  whatever the depth. Why that is safe: the distance from a convex box is convex along a line, so a move whose start
  derivative is >= 0 never gets closer; with the centre inside the box, `boxContact` uses the nearest face, and any move
  with a non-negative component along that face's normal can only shrink min(slack) and therefore the depth. Moving into
  the box is unchanged (0 when already pressed, the padded-ray distance otherwise). For clear or touching boxes the result
  is identical to before (the old early exit covered touching; a clear box moved away from never hit the ray).
- It is also slightly cheaper: boxes behind the mover are skipped without a ray test.

## L7 runner 0.6 m inside a parked sedan (seed 1, tick 8230)
Trace (probe outside git): the runner touched the parked `veh.sedan-red` (blocker 1386331261) at z 44.566 during the
departure shot. `LevelSevenDeparture.clearGuards` found it inside the bus's envelope and, as the dense-pack fallback,
wrote `z = shoulderZ` (43.96) with no static check: 0.606 m inside the sedan. The commit's projection pushed it back, the
`motionPublish` reassertion wrote the shoulder line again, and the infected depenetration needed 5 ticks to free it. No
sweep is involved. Fix (L7-local, `placeOnShoulder`): the forced pose takes the first spot clear of static solids,
outward from the shoulder line (never back toward the lane) in 0.25 m steps up to 3 m, at x offsets 0, ±0.5 … ±3 m;
bodies may still overlap (that is why the fallback exists) and separate as before. After the fix the runner lands at
(-37.54, 43.85), clear, and stays clear.

## L4 batch failure after the g-sweep-height merge (coordinator priority)
`batch tests/engine/l4-contact.test.ts > L4: outside-wire routing reaches an entrance from the perimeter` failed on main
03d68e22 (passed on 21fd526b). Locally, single test: main 03d68e22 **fails** ("real perimeter actors keep routing through
an available entrance: expected [ { id: 413, start: 11887, … } ] to deeply equal []": an armored Alpha on the north breach,
armor job stage `charge`, stood still for 300 ticks); this branch (main + the escape fix) **passes**. Cause: the P2 freeze.
The height-band sweep made more boxes count, and a body pressed > 1 mm into one could not sweep out in any direction. Test
unchanged. Remote whole-file run on this branch (main 03d68e22 merged): `npx vitest run tests/engine/l4-contact.test.ts --project batch --configLoader runner` **11/11 passed** (340 s).

## Audit (same probe as g-sweep-height, new code, L1-L10, seed 1, complete + newbie, runner)
0 overlaps from sweep callers. The L7 runner row is gone (L7 now 0 overlaps). Remaining rows unchanged and justified as in
g-sweep-height: the courier inside her own vehicle hull while driving (L2/L8/L9), the L4 hand-over pose 0.04-0.05 m into
a parked hull for 26 ticks, hidden cashiers (L1/L5).

## Fingerprints (`--tiers high --jobs 2`, runner, vs main f1e44fd7 run the same day; all levels at b740883c, L4/L7 again at 8bed458a)
Identical: L1, L2, L3, L5, L6, L8, L9, L10 (all inputs) and every empty input. Changed (outcomes as main):
| level | complete | retry | why |
|---|---|---|---|
| L4 | 11160 (tick-budget, as main) | 6600 (tick-budget) | escape: bodies pressed into a box now step out instead of standing frozen (the stalled armored Alpha of the batch test is one of them) |
| L7 | 8280 (complete, as main) | 9480 (complete) | the departure shoulder push (`placeOnShoulder`): the runner pushed into the parked sedan at 8230 now lands at a clear spot |
Main's base.json gets L3/L4/L8 re-recorded by the coordinator; L4 and L7 need re-recording after this merge.

## Threat audit (L4, L7; branch vs main 03d68e22, runner)
| level | main | branch |
|---|---|---|
| L4 | 0 fail flags; informational WAVE_FIRST_ATTACK_OVER_20_SECONDS war-0 | same |
| L7 | 0 fail flags; skilled + passive complete | 0 fail flags; skilled + passive complete (8bed458a) |
No new flag kinds. Found on the way: the first L7 fix (static-only clear spot, b740883c) stacked several bodies pushed in the
same tick onto the one free spot, and the passive route failed the collision invariant (5 body-body offenders at tick 8742,
writer `cleanup.separation`, `mission-failed`). 8bed458a prefers a spot clear of statics and bodies, statics-only second;
the passive route completes again (local before/after, then Linux).

## Performance (measureHorde, runner, 4 alternating rounds, median p50 / p95 ms)
| scenario | old early exit, centre ray | old early exit, band ray | this branch |
|---|---|---|---|
| perf-horde-200 | 2.057 / 3.974 | 1.993 / 3.760 | 2.029 / 3.912 |
| perf-horde-100 | 1.012 / 2.630 | 0.974 / 1.999 | 1.036 / 1.613 |
No regression (runner noise).

## Checks
- Tests (runner): tests/engine/collision.test.ts, l10-lab-pursuit, lying-human-blocker, steering-wide-gap: 4 files, 13
  tests. New cases fail on the old early exit ("pressed 0.04 m: away: expected +0 to be 2").
- `tests/engine/l4-contact.test.ts --project batch` (runner, whole file): 11/11.
- Architecture projects (runner): 13 files, 109 tests. tsc and eslint on changed files clean.
- L7 overlap audit at 8bed458a: complete and newbie both complete, 0 overlaps.
- Nightly determinism (seed 3, low, complete) at 8bed458a: L1, L4, L9, L10 identical to the baseline. L8 is f15222c7 (baseline 2272677c), and main 03d68e22 gives the same f15222c7 (Mac): the L8 change comes from the L8 flamingo merge on main, not from this lane; the baseline needs renewing for L8 regardless.

## For the TEST phase
- Full suite: yes (StaticSolids). Architecture: green (runner). Fingerprints: L4, L7 change (re-record after merge, on top
  of the L3/L4/L8 re-record). Acceptance: L4, L7 rows.

## Browser QA needed
- L7 bus departure (seed 1 ~tick 8230, high then low, zoom 1): pushed infected stand beside the parked sedans on the
  shoulder, not inside them, and do not pile up on one spot.
- L4 north breach during the war (armored Alpha charge): no body stands frozen against a barrier or bench.
