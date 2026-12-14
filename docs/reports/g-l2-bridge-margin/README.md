# g-l2-bridge-margin: margin for L2-12 (bridge attack rate)

Branch `lane/g-l2-bridge-margin`, based on `lane/g-headless-qa` (corgi wide-gap steering fix). Level data only.

## Problem

L2-12 (competent bridge player, 2–30 attacks/min) sat at the ceiling and swung with tiny changes. On
g-headless-qa: seeds 1/2/3 = 31.3 / 31.9 / 25.9 (FAIL). Moving the corgi 0.2 m at tick 3870 gave 13.8–49.7.

The `step/bridge` window starts at doors-open. Per-attacker breakdown (seeds 1–3): 14–22 attacks came from the market
ambushers that follow the courier, and 10–26 from the two Maple street groups at (-64, 8) and (-64, 25). The complete
route breaks away up Maple, a 6 m street. The groups stood in that street and held the courier until the pursuers
caught up. From there the bot got mobbed (HP down to 0–23), and the rate depended on which side of a swing the
crowd landed.

## Change

`src/levels/L2/data.ts` `l2.escape.groups`: the two Maple groups move off the break-away street.
- (-64, 8, 4) to (10, -17, 4): the cross street between Juniper and Larch, visible from Main Row, off every bot route.
- (-64, 25, 4) to (20, 48, 4): the north-edge side path. The courier meets them later and on their own, after the
  pursuit has thinned out.

Unchanged: group sizes (3 groups of 4 plus the 13-member Elm cluster, so L2-11's groupsOf4 is 4), the six scattered
singles, the cluster, the ambush (L2-06) and all zombie stats. Maple still carries the market pursuit, which is most
of the bridge threat. The only other edit is a comment in `src/debug/bot/levels/L2/bot.ts`.

## Numbers (local sims, deterministic; the runner reproduced the base values exactly)

L2-12 official probe (`probeRun` low, complete): **17.1 / 19.2 / 12.7** (was 31.3 / 31.9 / 25.9 on headless-qa;
18.0 / 17.0 / 20.4 on main).

Corgi-offset sweep (offset added to the corgi at the tick; rate in attacks/min over 3876 to the gate):

| set | offsets | seed 1 | seed 2 | seed 3 |
|---|---|---|---|---|
| before (headless-qa) | 0 / ±0.2x / -0.2z | 32.4 28.8 28.6 32.4 | 31.6 27.8 28.9 13.8 | 25.9 36.4 27.8 49.7 |
| after, tick 3870 | 0, ±0.2 (x,z), ±0.5 diag, 1x, 1z | 17.7 21.2 17.7 17.7 21.6 16.0 15.5 19.2 | 18.9 9.6 13.6 11.3 15.9 9.5 15.4 16.4 | 12.7 16.4 13.4 24.9 12.3 14.3 14.0 16.1 |
| after, tick 3870 | 0.1x 0.1z -1x -1z 2x 2z ±0.3 diag | 23.0 20.1 17.0 17.7 17.5 20.1 19.2 18.5 | 17.3 14.6 12.7 11.9 12.0 16.0 15.7 14.3 | 12.0 13.7 12.7 9.7 9.5 16.8 16.4 13.4 |
| after, tick 3650 (first wait) | same 8 | 19.2 17.7 17.7 21.6 21.0 16.7 18.6 21.6 | 18.9 9.8 9.8 18.9 18.9 9.8 9.8 18.9 | 25.3 14.8 11.1 16.8 10.9 17.1 22.7 18.1 |

All 72 perturbed runs fall between 9.5 and 25.3/min (the ceiling is 30). Unperturbed seeds are all ≤ 25.

Variants rejected (same sweep): groups moved to Maple junctions (max 42), to the parallel street x=-80 (max 44.9 on
seed 1 at +1 m), to Juniper north (max 34.6), only one group moved (max 35–45). (50, 0) on Larch scored as well as the
final change, but it sits on the car-alarm route and added alarm-approach deaths (seed 1: 2, seed 3: 4).

## Other L2 rows

Runner, `accept-sharded --level L2` on this branch: 26 rows measured natively, machine verdict FAIL: none.
- L2-12: PASS 3/3 on low and high (17.1 / 19.2 / 12.7). The per-30 m encounter clause also passes 3/3: the route
  still meets plenty of infected (seed 1: 257 m with more than 25 distinct infected).
- L2-11: PASS (escapeArea 31, groupsOf4 4, chase share 0.17, 6 singles).
- L2-14: PASS. Cluster 13. Side approach: 0 deaths, kills 0 of the cluster, side path visited. The alarm-approach
  clause stays unqualified (N/A), as before; the cause is pre-existing (no alarm noise is recorded and the kill share
  is > 50 % on headless-qa too).
- L2-01..06, 09, 13, 15: PASS, as before.

Probe on the Mac (side/alarm approaches, seeds 1–3): headless-qa died once on side seeds 2 and 3; this branch has
0 deaths on every side and alarm run.

`qa:threat --levels L2`: skilled complete, passive complete, **0 flags** (kiting L2 9.0 hits/min PASS).

Fingerprints (`--levels L2,L3 --tiers high --strict-full` vs base.json, run for this branch and again for
headless-qa's data in the same job): both diverge from main only in L2 complete/retry, first at tick 3480 (the
corgi fix). L2 empty and all three L3 cases are identical. This branch differs from headless-qa only in L2
complete/retry (72/81 vs 76/79 samples).

Vitest (local, 1 worker): tests/qa/invariants/escape-waves.test.ts and waves.test.ts, 6/6 pass.

## For the TEST phase

- Fingerprints: only L2 should change relative to g-headless-qa (data in `l2.escape.groups`; the bot.ts edit is a
  comment). The L3 sanity check is in Remote results.
- Acceptance: L2 (expect L2-12 PASS with about 13–19/min; L2-14 side may now PASS).
- Vitest: escape-waves and waves already pass. Run the rest of the `test:changed` list (mostly from
  headless-qa's steer.ts) in the bundled run.

## Browser QA needed

L2 high, then low, zoom 1 and 1.5. After the doors open, take the Maple break-away (west on Main Row, north on Maple)
and check: the pursuit still feels threatening; no infected group stands on Maple any more. North side path (z 48,
x 10–30): a group of four now waits there. It should be visible, read as a threat and be passable without dying.
Cross street (10, -17): check the group is visible from Main Row and stands on the street, not inside a building.
