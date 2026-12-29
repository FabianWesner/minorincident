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

## Results (rebased on main a539f1984, with lane/l4-opening merged)

Focused remote run (one job): `tsc --noEmit` OK; eslint on the changed files OK (0 errors); war-waves L4 high and low pass
(every war wave 0-9 and the collapse batch authored = spawned = admitted = reached; war-1 48/48); wave census high and low
pass (`L8/region-leg-32-gate-2` 4/4/4/4, all other rows exact); L4 alarm high/low pass; `tests/engine/l4-contact.test.ts`
11/11.

Earlier, before the rebase (full bundle, superseded by the PO rule of 12-16): default+batch 169/174 files, the 5 failures were
4 missing-asset ENOENT/timeouts from the `--no-assets` worktree and `l4-contact` "outside-wire routing" (a hazmat pinned
against a corpse at the old west breach mouth; that wall and test path changed with lane/l4-opening and the test passes on the
rebased tree); architecture 13/13; fingerprints run twice hash-identical (30/30, determinism); complete bot seed 1 L4
completed (309 s, 7 deaths with the bot's default policy) and L8 completed (536 s, 3 deaths).

**Fingerprints pending** (sim behaviour changes: wide-body routing everywhere, L8 post-seal climb-in points). Not re-recorded.

## PO finding 12-16: L4 cellar run empty, infected "locked in a house" / backyard

Native probe (`line-break` checkpoint, courier walked along `l4.finale.route` at 3 m/s, god mode; every collapse home group
tracked by min distance to her). Rebased tree, seed 1:

- 23 home groups, 69 bodies: 36 came within 3 m of her. Lakeshore/Metro Road groups (homes 0-2, 7-11, 15-18, 21) reach her.
- **Home 20 (-60, -20), the Alpha group ('alpha' roster), is the cluster the PO saw**: it stands in the side lane/yard
  x -62..-54, z -22..-6 north of Harbor Street, behind the brick-house row now solid since the building-collision bake. On
  the infected grid the yard is connected (gaps at the north end and at x -62, z -10..-6), but the courier passes the lane
  mouth 17 m south and sight never finds her through the solid buildings, so the group stays idle (closest approach 16-21 m).
  With an extra "press the courier when she passes within 22 m" the Alpha does start the chase, but its route to her is a
  ~56 m detour (113 cells) round the block, and it ends behind her as she reaches the cellar; no measurable gain
  (36/69 vs 38/65 bodies within 3 m, chaotic). I reverted it; it is not a fix.
- **Home 22 (-60, -57), the heavy group by the cellar approach**: 17-18 m closest or not spawned at all in the run.
- **Homes 15 (26, 44) and 16 (45, 44)** lie inside dynamic blockers (blocked cells, `blocker:*` contacts) at load; their groups
  still emerge beside them and reached her in this run.
- Trapped >10 s on another grid component: none of the home groups; 4 war stragglers (2 hazmat, riot, armoured) stayed
  north of the plaza.

So the infected are not inside a sealed building: the Harbor Street encounters (homes 20 and 22) wait where the new solid
buildings hide them from her and where their walk to the route is long. The fix needs a level-design decision on the homes
(move homes 20 and 22 to the open crossing in view of Harbor Street, e.g. into the lane mouth at about (-58, -33), or give
them a shorter way out), which overlaps lane/l4-opening's L4 redesign; I did not change L4 data here. Probe:
/private/tmp/claude-501/s/703325048040/scratchpad/gwi/probes/probe-l4c.test.ts (copy into tests/qa/invariants to run).

## For the TEST phase

- Fingerprints pending: all levels with wide bodies can change; L8 post-seal cohorts change where a climb-in point lacked room.
- Acceptance candidates: L4, L8 (`qa:accept --level L4,L8`), `qa:threat`.

## Browser QA needed

- L4 war phase, south wire around (-15, -19) beside the building east of x -14.5: armoured infected reach the wire and vault
  (HIGH, zoom 1 and 1.5).
- L8 after the seal, courier on the lion-to-primate connector (around (-48, -3)): four runners climb in out of view and reach
  her; no runner appears in view (HIGH, zoom 1).
