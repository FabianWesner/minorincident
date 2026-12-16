# g-waves-invariant: nightly wave invariants red on main (L4 war waves, L8 leg census)

Lane: `lane/g-waves-invariant` from main 6cfd8e02 (= PROD batch238). Opus, 2026-12-16.

## Failures on main

- `tests/qa/invariants/war-waves.test.ts` L4 high and low: `L4/<tier>/war-1: authored 48, spawned 48, admitted 48, reached 47`.
- `tests/qa/invariants/waves.test.ts` census high and low: `L8/region-leg-32-gate-2: authored 4, actual IDs 8` and
  `authored 4, admitted 8, reached 8` (the "2 offending entries" per tier). L1, L2, L3, L6, L7, L10 were all exact.

## Bisect (remote, only these two files, `-t "L4 high|census high"`)

| first-parent merge | L4 war-1 high | L8 leg-32 |
|---|---|---|
| 08911524 (before collision audit) | 48/48 | 8 IDs (fails) |
| 874694b2 g-collision-audit | 48/48 (war-8 47/48, fixed by the next merge) | fails |
| d34928c9 g-building-collision | 48/48 | fails |
| 6693275b g-building-collision follow-ups (stand-in routing) | **47/48** | fails |

- L4: introduced by 6693275b (the unreachable-goal stand-ins in `steer.ts`/`gridQueries.ts`) on top of the baked building
  collision. Not the corpse `underSolid` change.
- L8: older than all three collision merges; it has failed since the leg waves landed (12-13, same lines in the 12-14 triage log).

## Root causes

### L4 war wave 1: armoured arrival frozen 2.3 m short of the south wire

Traced actor 279 (origin 9, `infected.armored`, radius 0.5): from tick ~620 to the deadline it stood at (-14.75, -20.26),
state `alerted`, breach leg `wire`, scripted wire point (-14.79, -18.0) (= perimeter z0 - 0.6 native margin).

- Armoured bodies route on the wide grid (clearance 0.7). The wire point lies in the wide clearance strip, and right beside it
  the baked building east of x -14.5 (z -24 .. -18.8) blocks the wide cells north of the body.
- The authored order has a goal radius, so `nearestCell(goal, 0.5)` picks the nearest cell from which the goal is in view:
  that was (-14.75, -20.25), 2.25 m short. The route ended on it; the body reached that node and `steer` kept answering
  `moving` with a zero step (waypoint = its own position). No stall window fires at zero velocity, and the `no-route` / `stuck`
  wide fallback never triggered, so it never came within reach of the wire to vault.
- The admission grid (own radius) is clear right up to z -18.3, i.e. the body can physically reach the point.

Fix (`src/sim/ai/infected/routing.ts`): in `seek`, a wide body whose steer result is `moving` while it stands on the last node of
its route (within 0.02 m) switches to the admission grid for 600 ticks, exactly as the existing wide `no-route` / `stuck` cases
do. On the admission grid it walks the last metres, arrives, vaults the wire and joins the wave.

### L8 leg 32: fixture re-armed another leg, and the leg's own cohort came at half strength

Traced the census per region (`legWaves`, arena phases, arrivals per `c.update()`):

1. Fixture: the census set `legWaves = 0` before every region. With the flamingo arena already cleared, that re-armed the
   pond-to-lion leg's (bit 16) ambush in every region; its 6 runners use gate 2, the same gate as leg 32, so they were counted
   into leg 32's cohort. In a mission every leg releases once. The fixture now marks the other legs spent and clears only the
   measured region's own bit. The authored count (4) and the reach goal are unchanged.
2. Game bug exposed by (1): leg 32 itself admitted only **2 of 4**. Its climb-in point (-61.2, 9.7) had two safe spots along
   the gate axis (the others were in view/not clear, the far ones not in straight view of the fence point). `releaseGate`
   counts the leg as released after any admission, so the other two never came.
   Fix (`src/levels/L8/zoo/gates.ts`): `sealedEntry` now prefers a climb-in point that seats the whole cohort (same spot list
   and checks as `releaseGate`, factored into `spreadsFor` / `spot` / `spotFree` / `fenceRoom`); the previous partial pick is
   kept only when no point in any ring has room. Cohorts whose old point had room pick the same point as before.

## Results

Invariants (remote, both files, both tiers): see "Bundled run" below; after the fixes in isolation:
- war-waves L4 high and low: every war wave 0-9 and the collapse batch authored = spawned = admitted = reached (war-1 48/48).
- census high and low: all rows exact, `L8/region-leg-32-gate-2` 4/4/4/4, L4 alarm high/low pass.

## Bundled run

(filled in below)

## For the TEST phase

- Fingerprints: see bundled run; changed cases re-recorded in `tests/fixtures/sim-fingerprint/base.json` (only those cases).
- Levels whose behaviour can change: L4 (wide bodies at the wire), L8 (post-seal climb-in points), any level with wide bodies
  that end a route on a stand-in (fingerprints say which).
- Acceptance candidates: L4, L8 (`qa:accept --level L4,L8`), `qa:threat`.

## Browser QA needed

- L4 war phase, south wire around (-15, -19) beside the building east of x -14.5: armoured infected reach the wire and vault
  (HIGH, zoom 1 and 1.5).
- L8 after the seal, courier on the lion-to-primate connector (around (-48, -3)): four runners climb in out of view and reach
  her; no runner appears in view (HIGH, zoom 1).
