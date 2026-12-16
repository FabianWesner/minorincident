# l8-sim-perf: L8 escape sim 30-54 ms/tick after the gorilla kill (PO 12-16)

PO: "Game performance is super low" (L8, after the gorilla kill, sim 34.5 -> 53.9 ms/frame, 0.26-0.42x speed, fast again at
arena-elephant).

## How it was found

The QA bot, scripted routes and a moved gorilla corpse did not reproduce it (1.4-3 ms/tick). The PO's own telemetry replay
(f0b07187, build 6cfd8e02) did, but only on a 6cfd8e02 build (main's weapon-story changes made the replay drift). The
replay's in-page CPU profile, and a native profile from a resume snapshot at tick 42200 of that replay, both show it:

`Followers.follow -> followerGoal -> corpseApproach -> corpseDetour` = 63% of the tick. 45 followers stood bunched at the
gorilla corpse while the courier walked on. Each tick each one ran the 512-node local corpse detour search, which failed
because the courier was far away behind fences. Every node swept straight to the courier, and `StaticSolids.sweepSolids`
read every route-wall bucket in the square of `radius + distance` around the start (`NavGrid.visitSolids`). The farther
the courier went, the bigger that square got, so it kept getting worse. At arena-elephant the group stops (arenaWait), so it was fast again.

## Changes

1. `sweepSolids` passes the sweep segment. `NavGrid.visitSolids(..., to)` visits only the buckets along it
   (`gridQueries.bucketNearSegment`, a sound bound: half-diagonal slack). It gives the same distance with no behaviour change:
   an equivalence test over 4000 L8 sweeps, and whole-level state-hash traces for L6 (10957 ticks) and L7 (8620 ticks)
   identical to the branch point.
2. `corpseDetour` returns `null` when its search ran and found nothing. The follower then waits 30 ticks
   (`survivor.corpseHold`) before searching again. This is a **behaviour change** (a detour can be found up to 0.5 s
   later), so **fingerprints pending**.

## Numbers (ms per sim tick)

| Run | Before | After |
| --- | --- | --- |
| PO replay, browser WebGPU HIGH, ticks 42374-43874 (the PO's slow walk), 300-tick windows | mean 22-36, p95 43-53, max 67 | mean 2.4-2.8, p95 <= 5.1, max 28 |
| PO replay, whole L8 run (51 299 ticks) | mean 2.9, p95 3.9, p99 37, max 69, 1072 ticks > 16 ms | mean 2.09, p95 3.5, p99 4.5, max 43, 22 ticks > 16 ms |
| Native, PO resume @42200, scripted PO route (1431 ticks) | mean 47.7, p95 146, max 212 | sweep fix only: 10.0 / 21 / 73; both: 2.7 / 6.7 / 89 (merged main) |

The browser replay runs were taken on the shared Mac with other lanes running. The native runs were not quiet either.

Bot effect of the hold (seed 1, whole level, behaviour differs after the first failed search): L6 10957 -> 13080 ticks,
L7 8620 -> 9284 ticks, L8 completes (30047 ticks on merged main). The orchestrator's batch run covers fingerprints and determinism.

## Browser QA needed

- L8, PO replay f0b07187 or a play from cleared-gorilla: lead the group out of the gorilla pen with the corpse at the exit
  lane, walk on to (95,12) and on to the elephant gate. HIGH, zoom 1.5. Check: sim ms/frame stays < 6, and the group still
  gets round the gorilla corpse (no follower stuck on it for more than a few seconds).
- L6/L7 group scenes: the followers still get round the large corpses (L7 brute/elephant-size bodies).

## batch239 review items (measured on merged main c0ba616a, QA bot seed 1, whole level, cpu-prof)

- `perceivedThreat` (threatReaction.ts) and the follower plan objects: about 0.3% of L8 tick time in total, and they do not
  show up in L5/L6/L7. Not changed.
- L8 `bodyNav` (arenas/moves.ts): `withClearance` from bodyNav took 4.7% of L8 (gorilla/elephant staging and orbit), one
  full-map bake per shared-grid revision. It is now throttled like the followers' body grid (at most one rebuild a second
  after a change). L8: mean 3.19 -> 2.99 ms/tick, p95 7.2 -> 4.95, max 207 -> 178 (single runs). The bot still completes
  (25216 -> 25773 ticks). Behaviour change: fingerprints pending.
- L7: `withClearance` 3.6%, from the followers' corpse grid (`FollowerNavs.corpses`, rebuilt when a solid large corpse
  moves). Not changed (time box).
