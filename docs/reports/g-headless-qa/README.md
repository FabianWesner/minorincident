# g-headless-qa: the headless game as a scripted player for gameplay QA (L1-L7, L9, L10)

Lane `g-headless-qa` (Opus, gameplay only). Base: `lane/g-headless-game` (the render-free playable game, `tools/headless`).
L8 skipped (changed by another lane today); L4/L9 vehicle contact left to `lane/g-vehicle-campaign`.

## What changed

| Commit                                                                                                        | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feat(qa): headless gameplay probe` (+2 follow-ups, 1 refactor)                                               | `tools/headless/qa/probe.ts` + `metrics.ts` (pure, unit-tested in `tests/tools/headless-qa-metrics.test.ts`). Plays a level with its QA bot or the generic objective runner through the headless session and measures **per objective section**: time, damage, hits and distinct attackers, attack windups on the courier and distinct infected (threats met), windups on followers, kills, deaths, failures, stuck time (no movement for 3 s while not in a ring/story/car and no enemy within 4 m), quiet time (no infected within 20 m) and the longest quiet stretch, follower deaths (boarding/leaving is not a death), longest stretch with a follower > 25 m away, dog distance, hazard damage (with the hazard and its position), and the courier's car damage. Flags: boring (≥ 45 s quiet), harmless (≥ 20 s with no attack on courier or followers, or ≥ 5 kills with 0 damage taken and no follower pressure), stuck (≥ 10 s), deaths (≥ 2), hazard (≥ 100 HP), follower-lost, follower-far, dog-far. |
| `fix(L4): line-break street fire off the escape street`                                                       | One of the four street fires lit at "Fall back!" sat at (-6, 31), 2 m beside the escape street (x = -4) right after its checkpoint (-4, 28). The street has an obstacle at (-4, 33.8); stepping round it on the west side puts the courier in the fire (burning: 35 HP/s for 4 s, i.e. 140 HP per touch). Moved to (-11.5, 33), 7.5 m off the street. The spots moved to data (`l4FireSpots` in `src/levels/L4/data.ts`) with a test (`tests/engine/l4-escape-fires.test.ts`) that every lit spot keeps the existing burning-car rule (≥ 4 m off the escape street). `burnCars` now calls the existing `escapeDistance` instead of its own copy of the same polyline distance (identical arithmetic). Still 4 fires (L4-14 needs ≥ 4).                                                                                                                                                                                                                                                                            |
| `fix(steering): a wide route clearance never holds a follower at its path node before a narrow gap` (round 2) | Shared steering (`solveImmediate`, `wideHeldAtNode`): the L10 corgi no longer circles beside the farm gate. Test `tests/engine/steering-wide-gap.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `feat(L10): midway checkpoint on the residential fringe` (round 2)                                            | `cure-fringe-mid` at (990, 80); test `tests/levels/L10/fringe-checkpoint.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `feat(qa): headless probe measures dog time > 10 m and rejoin teleports` (round 2)                            | Probe metrics `dogFarSeconds`, `dogTeleports`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Usage: `npx tsx tools/headless/qa/probe.ts --levels L4 --seeds 1,2,3 --policies bot,runner --saves default,progressed --out test-results/headless-qa/l4.json`
(`default` = the level's preset, L1 a new campaign; `progressed` = the preset plus two more tiers of health, melee, speed and
knockback, gear tier 1-4). One flag line per finding on stderr, the full per-section JSON in `--out`.

## Per level (QA bot `complete`, seeds 1-2 (L4, L7: 1-3) x default + progressed save; generic runner seed 1, 600 s cap)

Numbers are per-section averages over the bot runs unless stated. "Windups" = attack starts aimed at the courier.

| Level | Bot result                                          | Flags and numbers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Fixed / not fixed + why                                                                                                                                               |
| ----- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1    | 4/4 complete, 108-115 s, 0 deaths, 30-90 damage     | `deliver` 39 s with no infected (the pre-outbreak delivery, by design). Fights: weapon 26 windups/min, fire station 46/min. Runner completes (171 s, 1 death).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Nothing to fix.                                                                                                                                                       |
| L2    | 4/4 complete, 142-186 s, 0 deaths                   | `calm` 25 s and `ride` 27 s quiet (intro and bike ride, by design); `bridge` 86 s, 18.6 windups/min, 85 damage. Seed 2 default: bot stood 17.5 s at (81.4, 37.8) on the bridge (no damage; bot pacing). Runner completes (271 s, 3 deaths).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Nothing to fix.                                                                                                                                                       |
| L3    | 4/4 complete, 173-208 s, 0-1 deaths                 | `checkpoint` 163 s, 20 windups/min, 153 damage; never quiet > 16 s. Runner: stops 30 m before the army ring at (195.2, -2.3), **on the highway ramp deck (y 4.5)** for 165 s with 4-8 infected below that cannot reach it. Cause: the runner's `routeTo` assist (the bots' 2D route planner) cannot route on the stacked ramp; the QA bot passes the same ramp.                                                                                                                                                                                                                                                                                                                                                                                                               | Not a game bug (headless assist limit, noted for the tool).                                                                                                           |
| L4    | 6/6 complete, 293-312 s, 4-10 deaths                | **Before:** `hide` (the escape) took 125-331 HP from the fire at (-6, 31) in 4 of 6 runs (956 HP total, 4 courier deaths in `hide`; the courier respawned beside it at the escape checkpoint and burned again). **After:** 0 HP from that fire, 0 deaths in `hide` (6 runs); hide damage per run 230/331/110/20/262/290 → 10/20/110/20/57/140. Remaining: s3 progressed 140 HP from a different, dynamic fire at (13, -39), 1.6 m beside the Lakeshore leg (the fuel-truck detonation's spreading fires, which expire ~30-45 s after the line break; 1 of 6 runs). `hold`: 190 s, 200 windups/min, 870 damage, 4-8 deaths per run (default save 8 and 7 on seeds 1 and 3). `hide` on the progressed save is often harmless (0 windups in 62-74 s: the 75 s escape gap works). | **Fixed** the static fire. Fuel-truck fires: not fixed (1/6, temporary, spectacle placement; see findings). Hold deaths: PO's "hardest level", design question below. |
| L5    | 4/4 complete, 219-247 s, 0 deaths, 10-50 damage     | `look` 171 s: 2.5 windups/min on the courier + 0.5 on followers (L5-05 target ≥ 3/min player+group, mean over seeds 1-10: borderline), 0 follower deaths. `metro` (lead the group to the station) 48-62 s with 0-1 windups in 3 of 4 runs (harmless). Runner stops at `look` (hidden survivors are found by sound; the observation has no sound cue), 0 deaths.                                                                                                                                                                                                                                                                                                                                                                                                               | Not changed: design (metro walk is the calm end). Question below.                                                                                                     |
| L6    | 4/4 complete, 195-200 s, 0 deaths, 20-50 damage     | `shelter` 33-40 s without infected (story intro, by design). `stop` 30 s, 11.5 windups/min on courier, **31.5/min on followers**, 0-2 follower deaths. `retreat` 122 s: **1.3 windups/min, 0 damage on all 4 runs**, 2.2/min on followers, 56-66 kills. This is inside the PO's lowered L6-07 targets ("Ship easier L6": ≥ 1.5/min attacks on player, mean ≥ 5 HP lost over seeds 1-10, where seeds 1, 2 are 0 HP in the acceptance receipt too).                                                                                                                                                                                                                                                                                                                             | Not changed: PO-set targets. Question below.                                                                                                                          |
| L7    | 6/6 complete, 100-150 s, 0-1 deaths, 238-385 damage | `corridor` 86 s: 95 windups/min on the courier, 139/min on followers; `departure` 27 s: 213/min and 252/min. The probe's 32 "followers" are the 24 evacuees **plus the 8-soldier escort** (soldiers never board). **Evacuees boarded per run (seeds 1-3, default/progressed): 21/19, 24/16, 15/22 of 24 = 63-100 %, median 83 %: every run meets the ≥ 60 % boarding target.** (The round-1 "56 %" counted soldiers.) Losses: the rear of the column is caught by an arriving horde while the courier runs on (tail survivors stand in `flee`/`grabbed` for ~5 s at the street they were hit in, then trail 25-45 m behind); bitten evacuees turn inside the packed column and bite their neighbours (seed 2 progressed: 4 of 8 evacuee deaths by a turned follower).         | Round 2: investigated, no change shipped (see below).                                                                                                                 |
| L9    | 4/4 complete, 176-178 s, 0 deaths                   | `approach` (the APC drive) 162 s: **0-1 windups on the courier, APC hull lost 80-110 of its durability, 10-14 kills, longest quiet 30-36 s**. A 22 s stop at (449, -8) (scripted rail stall). Runner completes (170 s, 0 deaths).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Not changed: vehicle contact belongs to `lane/g-vehicle-campaign`; "L9 drive harmless" is an open queue item and a design question.                                   |
| L10   | 4/4 complete, 1168-1361 s, 1-3 deaths               | `restricted-zone` up to 66 s and `install` up to 59 s without an infected within 20 m (L10-04 allows 120 s: in spec); `research` 37 s (scripted). **Corgi stalled at the farm fence gate** (937, 79-81) in every run: orbiting its own route node ~11 s, up to 60 m behind, then a rejoin teleport. **Checkpoint gap:** `cure-residential` (x 740) to `cure-industrial` (x 1237); the runner died 4× at x ≈ 1175 and walked 430 m back each time.                                                                                                                                                                                                                                                                                                                             | Round 2: **both fixed** (shared steering fix; new checkpoint `cure-fringe-mid`), numbers below.                                                                       |

Raw results (git-ignored, this worktree): `test-results/hqa/*.json` and `*.log` (`before-botA`, `before-botB`, `before2`,
`before-runner`, `l4-before`, `l4-after`, `l4-runner-after`, `l7-before`).

### Findings with a root cause, not fixed here

1. **Corgi orbit at a narrow gap**: fixed in round 2 (below).
2. **L4 dynamic fires can land beside the escape street.** `burnCars` already refuses cars within 4 m of the street;
   the fuel-truck detonation at the line break (t ≈ 222.7 s on seed 3) lights spreading fires (eight hazards seen within 6 m) at x 12.5-16.6,
   z -37.6..-43 (radius 1.2-1.6), right on the Lakeshore leg of the escape street (z = -37.4), burning until ~252-268 s.
   A fast courier (progressed save, seed 3) reaches that leg while they burn: 140 HP. They expire, they are visible and
   the truck's place is part of the spectacle, so this lane leaves it; options: keep the truck's fire patches north of
   z -36 or shorten their life. 1 of 6 runs.
3. **Headless runner limits** (tool, not game): `routeTo` cannot plan on stacked geometry (L3 ramp deck); the runner never
   disengages from a fight (L4 hide: stands at the line-break checkpoint and dies 21 times); it throws molotovs point
   blank (L10); it has no sound cue for L5's hidden survivors. The bots complete all levels.

## Round 2 (orchestrator items, 2026-12-13)

### 1. Corgi stall at the L10 farm gate: fixed (shared steering), `fix(steering): a wide route clearance ...`

Root cause (measured at the gate): followers whose goal has room route with `routeRadius` = body + 0.4 m
(`followers/goal.ts`). From the dog's spot beside the north fence post, path node 0 is in straight view at that wide
radius but nodes 1-4 (the gate) only at the body's own radius; `followPath` therefore re-aimed at node 0 after every
re-plan (the courier moves, so the route is replaced every few ticks), and with the companion's acceleration limit the dog
circled that node. `solveImmediate` already fell back to the own radius when the wide pass found nothing; now it also
does when the wide pass holds the body at a node whose successor is visible only at the own radius
(`wideHeldAtNode`, look-ahead re-run without the wide pass's straight-segment hold). Unit test
`tests/engine/steering-wide-gap.test.ts` rebuilds the gate (thin fence, 2.2 m gate, body 1 m in front beside the post):
before the fix the body circles at path node 0 for 600 ticks; after it is through in ~140 ticks.

Headless bot, seeds 1-2, default save (`dog > 10 m` seconds / rejoin teleports / max distance):

| Level          | Before                              | After                              |
| -------------- | ----------------------------------- | ---------------------------------- |
| L10 (to 900 s) | 21.5 s, 2, 59.9 m / 20 s, 4, 58.2 m | **0 s, 0, 6.9 m / 2 s, 4, 12.5 m** |
| L1             | 0 s, 0, 5.3 m / 0.5 s, 0, 10.3 m    | 0 s, 0, 5.0 m / 0 s, 0, 9.3 m      |
| L2             | 0 s, 1, 9.7 m / 0 s, 1, 9.8 m       | 0 s, 1, 8.2 m / 0 s, 2, 8.4 m      |
| L5             | 0 s, 1, 6.0 m / 0 s, 1, 6.9 m       | identical                          |

The dog now passes the gate within ~2 s of the courier (trace: courier at the gate t 97 s, dog through at t 99 s, 2 m
behind from then on). L1/L2 runs change slightly (the dog's path differs, so the runs diverge); L2 seed 2 now ends with
1 courier death (was 0) and 1 extra teleport; nothing got worse for the dog's follow quality.

### 3. L10 midway checkpoint: added (level data), `feat(L10): midway checkpoint ...`

`cure-fringe-mid` at the authored route point (990, 80) on the farm road after the gate, 45-55 % along the residential
route (test `tests/levels/L10/fringe-checkpoint.test.ts`), committed the first time the courier passes x 990 while
`cure-residential` is current. No new mission state (old L10 resume saves stay valid); the id is appended last to the
checkpoint list; HUD retry label "the farm road". Headless: the runner's death at x 1175 now respawns at (990, 80)
(185 m walk instead of 430 m) and it reaches `cure-industrial` at 235 s (before: four respawns at x 740, never past
x 1190 in 600 s). Bot: checkpoint at 109 s, the rest of its run unchanged.

### 2. L7 escort: investigated, no change shipped

- Target check: by evacuees (the 24 who board; the 8 soldiers escort and never board), boarding is 63-100 % in all six
  runs (median 83 %), so every seed meets ≥ 60 % on the current code. Round 1's "56 %" counted soldiers.
- Why the tail falls behind: in seed 2 progressed a horde of 14-17 infected reaches the rear of the column at
  x ≈ 186 (t 20 s) while the courier keeps running at 4.9 m/s; the rear evacuees stand in `flee`/`grabbed` for ~5 s,
  then trail 25-45 m behind. Beyond the 18 m group range they walk the "far route" (`followers/farRoute.ts`): the
  courier's flow field restarts every time she enters a new cell and reaches 25 m+ only some ticks later, and while it is
  missing a far follower stands (it only probes a local route every 30 ticks), averaging ~1-4 m/s instead of 6.5.
- How they die: Alpha slams/charges on the tail, then bitten evacuees turn inside the packed column and bite neighbours.
- Tried: keep walking to the last flow waypoint while the field is missing (behaviour-correct, the tail moved up: max
  tail 39-41 m → 8-20 m at t 30-50 in seed 2 progressed). Six-run result was worse and noisier (follower deaths incl.
  soldiers 55 → 72 of 192; seed 1 default 6 → 21), so it is **reverted**. L7 group survival is chaotic (one horde
  contact decides a run); a fix needs a multi-seed (≥ 10) measurement per candidate, more than this lane's budget.
- Candidates for a follow-up lane: (a) the far-follower stall above, together with (b) a tail-protection rule (the
  column, or the courier's objective marker, waits while its rear is engaged), and (c) bitten evacuees leaving the
  column before they turn. Measure with `npx tsx tools/headless/qa/probe.ts --levels L7 --seeds 1,2,3,4,5,6,7,8,9,10` and count evacuees (`civilian.survivor`) apart from the
  soldier escort (the probe's follower count includes both).

## For the TEST phase

From `npm run test:changed -- --plan --base lane/g-headless-game` (this lane's own diff, rounds 1 and 2):

- Vitest deferred: tests/nightly/mission-interactions.test.ts, tests/engine/missions.test.ts, tests/qa/invariants/contract.test.ts, tests/qa/invariants/war-waves.test.ts, tests/qa/invariants/waves.test.ts, tests/engine/combat.test.ts, tests/engine/save-progression.test.ts, tests/engine/l4-contact.test.ts, tests/shared/architecture/view-seams.test.ts, tests/shared/architecture/level-rules-sentinels.test.ts, tests/shared/architecture/entity-fields.test.ts, tests/nightly/content-invariants.test.ts, tests/shared/architecture/runtime-field-owners.test.ts, tests/shared/architecture/sim-seams.test.ts, tests/shared/architecture/packages-and-cycles.test.ts, tests/engine/infected-ai.test.ts, tests/engine/npcs.test.ts, tests/engine/world-systems.test.ts, tests/engine/infected-doorways.test.ts, tests/nightly/campaign.test.ts, tests/engine/determinism.test.ts, tests/engine/player.test.ts
- Full suite needed: yes (`src/sim/steering/steer.ts` is imported by 95 tests)
- Architecture guards: yes (import lines changed)
- Fingerprint levels: **all (L1-L10)**: the steering change reaches every wide-routed follower (the corgi in every level
  with a dog; survivors/escorts whose goal has room). Expected: L10 changes at the farm gate (~t 97 s) and from the new
  checkpoint commit at x 990 (~t 109 s); L4 changes from the line break (fire spot); L1 and L2 changed in the headless runs
  (dog path); L5 was identical over two seeds. Others: only where a wide-routed follower is held at a node.
- Acceptance: L10 rows touching the residential fringe and the corgi (follow/teleport counts; checkpoint list: a new
  id), L4-13/L4-14, and the companion rows of every level whose fingerprint moves. Expected: same verdicts, fewer corgi
  teleports/far time in L10.
- `tests/engine/save-progression.test.ts` (deferred) holds L10 save fixtures; the new checkpoint id is appended last and
  no state was added, so old saves should still decode; please confirm there.
- Renew the nightly determinism trace for the re-recorded levels (lessons 2026-12-11).

Tests run in BUILD: the 25 files `test:changed` selects for "run now" (`npx vitest run <files> --maxWorkers=1`: 25 files,
87 tests passed; includes `steering-wide-gap`, `fringe-checkpoint`, `l4-escape-fires`, `headless-qa-metrics`,
`steering-pending`, `steering-solids`, `navigation`, the L10 level tests). `npx tsc --noEmit -p .` clean; eslint and
prettier clean on every changed file. (`npm run test:changed` itself could not start Vitest in this worktree: it looks for
`node_modules/vitest/vitest.mjs` inside the worktree; I ran its file list with `npx vitest` instead.)

## Browser QA needed

- **L4, line break ("Fall back!", level clock ~223 s on seed 1), high then low, zoom 1 and 1.5:** the street fire that
  was at (-6, 31) now burns at (-11.5, 33), west of the escape street by the building corner south of the alley gap at
  z ≈ 39. Check it reads as a street fire (flames, smoke, light) on walkable ground, not inside a wall or a parked car,
  and that the escape street from the checkpoint (-4, 28) north to the gap is visibly clear of fire.

- **L10, farm gate (937, 80), level clock ~95-100 s on seed 1, high then low, zoom 1.5:** the corgi follows the courier
  through the gate without circling beside the fence post or popping back (teleport).
- **L10, die on the farm road past x 990 (after ~110 s):** "Retry from the farm road" respawns on the road at (990, 80),
  standing on open ground facing on along the road.

## Design questions for the PO (not changed)

1. **L6 retreat** (122 s): the bot takes 0 damage in all 4 runs, 1.3 attack starts/min on the courier, 2.2/min on the
   group. This meets the targets you lowered ("Ship easier L6"). Keep, or bring back some pressure on the courier?
2. **L9 APC drive** (162 s): the APC loses ~10 % of its durability, the courier is never attacked, longest stretch with
   no infected nearby 30-36 s. Is the drive meant to be a calm transit, or should groups threaten the APC?
3. **L10 pacing**: `restricted-zone` has up to 66 s and `install` up to 59 s with no infected within 20 m (inside the
   L10-04 limit of 120 s). Fine as breathers before the Mega, or too empty?
4. (Decided by the orchestrator 2026-12-13: L10 midway checkpoint added, see round 2.)
5. **L4 hold deaths**: 4-8 courier deaths in the 190 s hold per bot run (default save 8 and 7 on seeds 1 and 3). The
   feel line says "deaths ≤ 6 per hold": per line (three lines) or for the whole hold?
6. **L5 metro walk** (48-62 s): 0-1 attack starts in 3 of 4 runs. Calm walk home by design, or should the last leg have
   a threat?
7. **L7 escort**: evacuee boarding is 63-100 % (target ≥ 60 % met); losses come from hordes catching the column's rear
   and turned evacuees biting inside the column. A follow-up lane can raise it (see round 2), if the PO wants more.
