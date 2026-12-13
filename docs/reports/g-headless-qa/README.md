# g-headless-qa: the headless game as a scripted player for gameplay QA (L1-L7, L9, L10)

Lane `g-headless-qa` (Opus, gameplay only). Base: `lane/g-headless-game` (the render-free playable game, `tools/headless`).
L8 skipped (changed by another lane today); L4/L9 vehicle contact left to `lane/g-vehicle-campaign`.

## What changed

| Commit | What |
| --- | --- |
| `feat(qa): headless gameplay probe` (+2 follow-ups, 1 refactor) | `tools/headless/qa/probe.ts` + `metrics.ts` (pure, unit-tested in `tests/tools/headless-qa-metrics.test.ts`). Plays a level with its QA bot or the generic objective runner through the headless session and measures **per objective section**: time, damage, hits and distinct attackers, attack windups on the courier and distinct infected (threats met), windups on followers, kills, deaths, failures, stuck time (no movement for 3 s while not in a ring/story/car and no enemy within 4 m), quiet time (no infected within 20 m) and the longest quiet stretch, follower deaths (boarding/leaving is not a death), longest stretch with a follower > 25 m away, dog distance, hazard damage (with the hazard and its position), and the courier's car damage. Flags: boring (≥ 45 s quiet), harmless (≥ 20 s with no attack on courier or followers, or ≥ 5 kills with 0 damage taken and no follower pressure), stuck (≥ 10 s), deaths (≥ 2), hazard (≥ 100 HP), follower-lost, follower-far, dog-far. |
| `fix(L4): line-break street fire off the escape street` | One of the four street fires lit at "Fall back!" sat at (-6, 31), 2 m beside the escape street (x = -4) right after its checkpoint (-4, 28). The street has an obstacle at (-4, 33.8); stepping round it on the west side puts the courier in the fire (burning: 35 HP/s for 4 s, i.e. 140 HP per touch). Moved to (-11.5, 33), 7.5 m off the street. The spots moved to data (`l4FireSpots` in `src/levels/L4/data.ts`) with a test (`tests/engine/l4-escape-fires.test.ts`) that every lit spot keeps the existing burning-car rule (≥ 4 m off the escape street). `burnCars` now calls the existing `escapeDistance` instead of its own copy of the same polyline distance (identical arithmetic). Still 4 fires (L4-14 needs ≥ 4). |

Usage: `npx tsx tools/headless/qa/probe.ts --levels L4 --seeds 1,2,3 --policies bot,runner --saves default,progressed --out test-results/headless-qa/l4.json`
(`default` = the level's preset, L1 a new campaign; `progressed` = the preset plus two more tiers of health, melee, speed and
knockback, gear tier 1-4). One flag line per finding on stderr, the full per-section JSON in `--out`.

## Per level (QA bot `complete`, seeds 1-2 (L4, L7: 1-3) x default + progressed save; generic runner seed 1, 600 s cap)

Numbers are per-section averages over the bot runs unless stated. "Windups" = attack starts aimed at the courier.

| Level | Bot result | Flags and numbers | Fixed / not fixed + why |
| --- | --- | --- | --- |
| L1 | 4/4 complete, 108-115 s, 0 deaths, 30-90 damage | `deliver` 39 s with no infected (the pre-outbreak delivery, by design). Fights: weapon 26 windups/min, fire station 46/min. Runner completes (171 s, 1 death). | Nothing to fix. |
| L2 | 4/4 complete, 142-186 s, 0 deaths | `calm` 25 s and `ride` 27 s quiet (intro and bike ride, by design); `bridge` 86 s, 18.6 windups/min, 85 damage. Seed 2 default: bot stood 17.5 s at (81.4, 37.8) on the bridge (no damage; bot pacing). Runner completes (271 s, 3 deaths). | Nothing to fix. |
| L3 | 4/4 complete, 173-208 s, 0-1 deaths | `checkpoint` 163 s, 20 windups/min, 153 damage; never quiet > 16 s. Runner: stops 30 m before the army ring at (195.2, -2.3), **on the highway ramp deck (y 4.5)** for 165 s with 4-8 infected below that cannot reach it. Cause: the runner's `routeTo` assist (the bots' 2D route planner) cannot route on the stacked ramp; the QA bot passes the same ramp. | Not a game bug (headless assist limit, noted for the tool). |
| L4 | 6/6 complete, 293-312 s, 4-10 deaths | **Before:** `hide` (the escape) took 125-331 HP from the fire at (-6, 31) in 4 of 6 runs (956 HP total, 4 courier deaths in `hide`; the courier respawned beside it at the escape checkpoint and burned again). **After:** 0 HP from that fire, 0 deaths in `hide` (6 runs); hide damage per run 230/331/110/20/262/290 → 10/20/110/20/57/140. Remaining: s3 progressed 140 HP from a different, dynamic fire at (13, -39), 1.6 m beside the Lakeshore leg (the fuel-truck detonation's spreading fires, which expire ~30-45 s after the line break; 1 of 6 runs). `hold`: 190 s, 200 windups/min, 870 damage, 4-8 deaths per run (default save 8 and 7 on seeds 1 and 3). `hide` on the progressed save is often harmless (0 windups in 62-74 s: the 75 s escape gap works). | **Fixed** the static fire. Fuel-truck fires: not fixed (1/6, temporary, spectacle placement; see findings). Hold deaths: PO's "hardest level", design question below. |
| L5 | 4/4 complete, 219-247 s, 0 deaths, 10-50 damage | `look` 171 s: 2.5 windups/min on the courier + 0.5 on followers (L5-05 target ≥ 3/min player+group, mean over seeds 1-10: borderline), 0 follower deaths. `metro` (lead the group to the station) 48-62 s with 0-1 windups in 3 of 4 runs (harmless). Runner stops at `look` (hidden survivors are found by sound; the observation has no sound cue), 0 deaths. | Not changed: design (metro walk is the calm end). Question below. |
| L6 | 4/4 complete, 195-200 s, 0 deaths, 20-50 damage | `shelter` 33-40 s without infected (story intro, by design). `stop` 30 s, 11.5 windups/min on courier, **31.5/min on followers**, 0-2 follower deaths. `retreat` 122 s: **1.3 windups/min, 0 damage on all 4 runs**, 2.2/min on followers, 56-66 kills. This is inside the PO's lowered L6-07 targets ("Ship easier L6": ≥ 1.5/min attacks on player, mean ≥ 5 HP lost over seeds 1-10, where seeds 1, 2 are 0 HP in the acceptance receipt too). | Not changed: PO-set targets. Question below. |
| L7 | 6/6 complete, 100-150 s, 0-1 deaths, 238-385 damage | `corridor` 86 s: 95 windups/min on the courier, **139/min on followers**; `departure` 27 s: 213/min and 252/min. **Follower deaths 4-14 of 32 (12-44 %)**; seed 2 progressed 14 died (56 % boarded, below the 60 % boarding target), seed 3 default 14. Every death is a follower that turned (Alpha slams/charges), 14-112 m behind the courier (the bot pushes ahead). | Not fixed: the open queue item "[L7 escort] evacuation group gets wiped" (crowd/escort AI, several earlier lanes); numbers and a reproducible probe for it are here. |
| L9 | 4/4 complete, 176-178 s, 0 deaths | `approach` (the APC drive) 162 s: **0-1 windups on the courier, APC hull lost 80-110 of its durability, 10-14 kills, longest quiet 30-36 s**. A 22 s stop at (449, -8) (scripted rail stall). Runner completes (170 s, 0 deaths). | Not changed: vehicle contact belongs to `lane/g-vehicle-campaign`; "L9 drive harmless" is an open queue item and a design question. |
| L10 | 4/4 complete, 1168-1361 s, 1-3 deaths | `restricted-zone` 149 s with up to **66 s** without an infected within 20 m (L10-04 allows ≤ 120 s between encounters: in spec); `install` 87 s with up to 59 s quiet and 2.8 windups/min; `research` 37 s (scripted). **Corgi stalls at the farm fence gate** (937, 79.5-80.3, the courier-width escape gap) in all 4 runs: it orbits ~0.5 m around its own route cell for ~11 s while the courier walks on (up to 60 m away), then the rejoin teleport brings it back. Runner: dies 4 times at x ≈ 1175 (its own point-blank molotov) and each time respawns at `cure-residential` (x 740), 430 m back: the next checkpoint (`cure-industrial`, x 1237) is ~500 m on. | Not fixed: the corgi orbit is in shared steering (below); checkpoint spacing is design (question). |

Raw results (git-ignored, this worktree): `test-results/hqa/*.json` and `*.log` (`before-botA`, `before-botB`, `before2`,
`before-runner`, `l4-before`, `l4-after`, `l4-runner-after`, `l7-before`).

### Findings with a root cause, not fixed here

1. **Corgi orbits its own route cell at a narrow gap (shared steering).** At the L10 fence gate the dog overshoots the
   gap, then the path is re-planned every few ticks as the courier moves; each new path starts at the cell the dog is in
   (`pathIndex` 0 = a cell centre 0.2-0.5 m away), and with the companion's acceleration/jerk limit (`brakeResponse`,
   the same default in every level) it circles that centre instead of reaching it (velocity sweeps through all
   directions, ticks 5901-6061 in seed 1). The stall detector does not fire because the body keeps moving. Suggested
   fix (shared, all fingerprints): on a re-plan, start at the first path node that lies ahead of the body (skip a start
   cell within one cell size), or count "no progress toward the next node" as a stall. Needs its own lane + all-level
   fingerprints.
2. **L4 dynamic fires can land beside the escape street.** `burnCars` already refuses cars within 4 m of the street;
   the fuel-truck detonation at the line break (t ≈ 222.7 s on seed 3) lights spreading fires (eight hazards seen within 6 m) at x 12.5-16.6,
   z -37.6..-43 (radius 1.2-1.6), right on the Lakeshore leg of the escape street (z = -37.4), burning until ~252-268 s.
   A fast courier (progressed save, seed 3) reaches that leg while they burn: 140 HP. They expire, they are visible and
   the truck's place is part of the spectacle, so this lane leaves it; options: keep the truck's fire patches north of
   z -36 or shorten their life. 1 of 6 runs.
3. **Headless runner limits** (tool, not game): `routeTo` cannot plan on stacked geometry (L3 ramp deck); the runner never
   disengages from a fight (L4 hide: stands at the line-break checkpoint and dies 21 times); it throws molotovs point
   blank (L10); it has no sound cue for L5's hidden survivors. The bots complete all levels.

## For the TEST phase

From `npm run test:changed -- --plan --base lane/g-headless-game` (this lane's own diff; the base branch's sim perf
commits are not included):

- Vitest deferred: tests/qa/invariants/contract.test.ts, tests/qa/invariants/war-waves.test.ts, tests/qa/invariants/waves.test.ts, tests/engine/save-progression.test.ts, tests/engine/l4-contact.test.ts, tests/engine/convoy-ownership.test.ts, tests/engine/level-view-config.test.ts, tests/engine/collision.test.ts, tests/nightly/content-invariants.test.ts, tests/engine/infected-doorways.test.ts, tests/engine/refuge-ownership.test.ts, tests/engine/director-pressure.test.ts, tests/engine/determinism.test.ts
- Full suite needed: yes (src/levels/L4/war/collapse.ts is imported by 48 tests)
- Architecture guards: yes (an import line changed)
- Fingerprint levels: **L4** (expected to change: one fire hazard moves at the line break, so infected that burned there
  and the courier's damage change from the line break on; everything before the line break identical). The `burnCars`
  refactor alone is arithmetic-identical.
- Acceptance: L4 rows that read the collapse/escape: L4-13 (hide: escape gap, infected met on the route), L4-14 (fires
  ≥ 4: still 4), and the L4 hold rows only if the fingerprint diverges before the break (it should not). Expected:
  same verdicts, lower courier damage in `hide`.
- Nightly determinism trace for L4 needs renewing if L4's fingerprint is re-recorded (lessons 2026-12-11).

Tests run in BUILD: `tests/tools/headless-qa-metrics.test.ts`, `tests/engine/l4-escape-fires.test.ts`,
`tests/shared/campaign-boundary.test.ts`, `tests/tools/qa-drivers.test.ts` (4 files, 17 passed, `--maxWorkers=1`), `npx tsc --noEmit -p .` clean, eslint + prettier clean on the changed files. The headless probe runs above
are the before/after evidence (local, 1 process).

## Browser QA needed

- **L4, line break ("Fall back!", level clock ~223 s on seed 1), high then low, zoom 1 and 1.5:** the street fire that
  was at (-6, 31) now burns at (-11.5, 33), west of the escape street by the building corner south of the alley gap at
  z ≈ 39. Check it reads as a street fire (flames, smoke, light) on walkable ground, not inside a wall or a parked car,
  and that the escape street from the checkpoint (-4, 28) north to the gap is visibly clear of fire.

## Design questions for the PO (not changed)

1. **L6 retreat** (122 s): the bot takes 0 damage in all 4 runs, 1.3 attack starts/min on the courier, 2.2/min on the
   group. This meets the targets you lowered ("Ship easier L6"). Keep, or bring back some pressure on the courier?
2. **L9 APC drive** (162 s): the APC loses ~10 % of its durability, the courier is never attacked, longest stretch with
   no infected nearby 30-36 s. Is the drive meant to be a calm transit, or should groups threaten the APC?
3. **L10 pacing**: `restricted-zone` has up to 66 s and `install` up to 59 s with no infected within 20 m (inside the
   L10-04 limit of 120 s). Fine as breathers before the Mega, or too empty?
4. **L10 checkpoint spacing**: `cure-residential` (x 740) to `cure-industrial` (x 1237) is ~500 m; a death near the end
   of that stretch means a ~430 m walk back (~85 s). Add a checkpoint in between?
5. **L4 hold deaths**: 4-8 courier deaths in the 190 s hold per bot run (default save 8 and 7 on seeds 1 and 3). The
   feel line says "deaths ≤ 6 per hold": per line (three lines) or for the whole hold?
6. **L5 metro walk** (48-62 s): 0-1 attack starts in 3 of 4 runs. Calm walk home by design, or should the last leg have
   a threat?
7. **L7 escort**: 12-44 % of the 32 followers turn before boarding (bot pushes ahead; Alphas slam the trailing group).
   Already in the queue; the probe gives a quick measure (`--levels L7 --seeds 1,2,3 --saves default,progressed`).
