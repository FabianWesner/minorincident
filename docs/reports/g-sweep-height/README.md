# g-sweep-height: the shared solid sweep tests the whole body height band

## Problem (verbatim, g-nightly-fix)
"`solids.sweep` only tests collisions at body-centre height (0.7 m). It misses boxes that fill only part of the body's
height, like bench seats (top 0.66 m) and backrests (bottom 1.14 m). The contact test and the audit do count them. …
every other `solids.sweep` caller has the same blind spot (knockback, infected moves, far follower routes, L5 contact, L8
arena moves)."

## Fix (commit 677d036d)
- `StaticSolids.sweepSolids` already visits exactly the boxes the contact band admits (`solids()`: body y-0.6 .. y+0.65,
  corgi y-0.25 .. y+0.3). It then ray-tested each of them at the bare centre height, so a seat below the centre and a
  backrest above it never stopped the ray. The ray height is now the centre clamped into the box's own height range
  (`bandHeight`), so every box the contact test counts also stops the sweep. One min/max per visited box.
- Boxes below the band (kerbs, ledges with top < 0.1 m above the feet) are still never visited: stepping over them is
  unchanged. Boxes taller than the band behave exactly as before (the clamp is the identity there).
- Fixed in the shared sweep, not per caller: the commit already rejects any pose inside a solid, so for visible bodies the
  blind spot showed up as stalls/rollbacks (a leg judged clear that the commit then refuses), and as real overlaps only
  for movers the commit does not check (the hidden L10 Mega).
- The L10-only `coarseLegClear` (endpoint `solids.clear` after the sweep, src/levels/L10/mega/physical.ts) is removed;
  `MegaPursuit.coarseLeg` is back to the sweep alone (physical.ts is byte-identical to before 4b9d3032).
- New test (tests/engine/collision.test.ts, "a swept move stops at every box in the body height band"): seat, backrest
  and wall stop the sweep and the end pose is clear at 1e-8; a 0.1 m kerb does not stop it. Fails on the old sweep
  ("seat: expected 3 to be less than 0.95").

## Audit (probe outside git: probe-sweep/audit.ts in the lane worktree)
Bot runs L1-L10, seed 1, policies complete and newbie, runner. Every tick, every living actor body (courier, companion,
survivors, civilians, escorts, infected; passengers, attached, pending and thrown bodies skipped) is tested with
`solids.clear(pose, actorRadius, id, bodies=false, tolerance)` plus `staticContacts` depth > tolerance. Each overlap is
attributed to the last sweep call on that body within 60 ticks whose result the blind spot changed (old result > new
result), with the calling source line; otherwise "no-blind-sweep". `legacy` = centre-height ray, `banded` = this fix,
both computed on every call.

| | legacy | banded |
|---|---|---|
| overlaps attributed to a sweep caller | L10 complete: hidden Mega, 4 ticks / 3 episodes, depth 0.104 m (`MegaPursuit.coarseLeg`; this run had no coarseLegClear, i.e. main before 4b9d3032) | **0** (all levels, both policies) |
| L10 Mega solid audit probe (active + passive, new code without coarseLegClear) | 1 visible overlap on main before 4b9d3032 (g-nightly-fix) | **0 / 0** |

Remaining overlaps, identical in both modes (not sweep-caused; justified list):
- L2 courier 1509 ticks, L8 courier 482, L9 courier 180: fully inside a vehicle hull (depth 1.4-1.8 m, `inside`) while
  she drives/rides it (the hull is her vehicle, not flagged `passengerOf` for the driver).
- L4 tick ~1183-1210: courier, corgi and the hidden bathrobe neighbour 0.04-0.05 m into blocker 900450 for 26 ticks
  (a scripted hand-over pose next to a parked hull), below the 0.3 m max.
- L1 / L5: hidden cashiers behind/inside their counter or shop blocker (hidden by design).
- L7 tick 8230: one visible runner 0.6 m inside a hull blocker for 5 ticks (a vehicle pushing onto it). Open item, not this
  lane (no sweep involved).

Where the fix changes a sweep result (calls where the banded sweep stops earlier), complete/newbie:
L1 0/3 (Unstick), L3 14/15 (Unstick escape legs), L4 46/48 (Unstick, findClear), L5 1/1, L6 1409/441 (follower
corpse-detour legs), L8 323/0 (arena moves/tactics, the L8 bot's side choice, Boarding exit probes), L10 4/1 (Mega
coarse legs, one infected physical move), L2/L7/L9 0.

## Fingerprints (`--levels L1..L10 --tiers high --jobs 2`, runner; main 21fd526b vs branch)
Inputs empty / complete (240 s) / retry (death at 3000). Identical: L1, L2, L5, L6, L7, L9, L10 (all three inputs),
and the empty input everywhere. Changed (outcomes unchanged vs main in every case):
| level | complete | retry | why |
|---|---|---|---|
| L3 | diverges at tick 6120 (complete, as main) | 5160 (complete) | `Unstick.tryEscape` escape legs (`clearLeg` -> sweep) now reject cells whose straight walk passes through a bench/low box; the old choice was a leg the commit would then refuse. Audit: 14 changed calls, all Unstick. |
| L4 | 5640 (tick-budget, as main) | 3480 (tick-budget) | same: Unstick escape legs (46 calls) plus one `findClear` connected search. |
| L8 | 14400 (tick-budget, as main) | 7320 (tick-budget) | zoo arena moves (`arenas/moves.ts` static clearance, `tactics.ts` free-space probe) now see seats/low fences; the L8 bot's side choice in arena fights (`arenaBot.ts`) sees them too. |
L6 (1409 changed corpse-detour calls) and L10 (Mega coarse legs) are identical within the 240 s window: the changed
leg tests did not change a chosen move there (L10 also proves removing coarseLegClear is neutral in the window).

## Threat audit (changed levels, branch vs main)
`node --import tsx/esm tools/qa/threat-audit.ts --levels <L> --maxWorkers 2`, per level, runner, main 21fd526b worktree vs
branch. **No new flag kinds.**
| level | main fail flags | branch fail flags | informational (main -> branch) |
|---|---|---|---|
| L3 | 0 (skilled complete) | 0 (skilled complete) | WAVE_FIRST_ATTACK_OVER_20_SECONDS station-2 -> same |
| L4 | 0 (skilled complete) | 0 (skilled complete) | WAVE_FIRST_ATTACK_OVER_20_SECONDS war-0 + breach-south -> war-0 only |
| L8 | 2: KITING_LANDED_HITS_BELOW_2 0.00, phase/breached SLOW_FOLLOWER (follower 16) | 2: same kinds (slowest follower now 21) | tunnel-breach WAVE_NO_ATTACK_WITHIN_20_SECONDS -> same |
Both L8 fail flags exist on main (open L8 items, not this lane).

## Nightly determinism baseline
`tests/nightly/sim-determinism.baseline.json` (seed 3, low, complete; exact per-tick SHA-256), computed on the branch on the
runner: L8 (7200 ticks) 2272677c, L1 3b052335, L4 9e0aacb9, L9 26a67e77, L10 c41e0c9d: **all identical to the committed
baseline**, no renewal needed (the seed-3 windows never reach a changed sweep decision).

## Performance (tools/performance/sim measureHorde, runner, same process, 4 alternating rounds, median)
| scenario | legacy p50 / p95 ms | banded p50 / p95 ms | branch code p50 / p95 ms |
|---|---|---|---|
| perf-horde-200 | 2.107 / 4.416 | 2.049 / 3.333 | 2.050 / 3.275 |
| perf-horde-100 | 0.972 / 1.407 | 0.969 / 1.484 | 0.976 / 1.387 |
No regression (differences are runner noise; the change adds one min/max per visited box). 0 collision failures.

## Checks run
- Focused: tests/engine/collision.test.ts, tests/engine/l10-lab-pursuit.test.ts, tests/levels/L10 (runner): 8 files,
  18 tests passed. New test locally passes, fails on the old sweep.
- Architecture (`--project architecture --project architecture-fixtures`, runner): 13 files, 109 tests passed.
- `tsc --noEmit`: clean. eslint on changed files: clean.

## For the TEST phase (from `npm run test:changed -- --plan`)
- Vitest deferred: tests/nightly/campaign.test.ts, tests/shared/architecture/packages-and-cycles.test.ts,
  tests/engine/world-systems.test.ts, tests/engine/l4-contact.test.ts, tests/engine/determinism.test.ts
- Full suite needed: yes (StaticSolids is imported by 122 tests)
- Architecture guards: yes (ran on the runner, green)
- Fingerprint levels: all; changed: L3, L4, L8 (explained above). base.json not re-recorded.
- Acceptance: L3, L4, L8 rows (behaviour changed there).

## Browser QA needed
None required for correctness (sim-only change). Optional: L3/L4/L8 at high, zoom 1: infected and followers near benches
walk around them instead of pressing into them; L10 late pursuit near the bench at (3720, -20): the Mega does not clip.
