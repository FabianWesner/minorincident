# g-l8-campaign: L8 from the real campaign save stalls at the 7th monkey

Problem (g-nightly-fix): with the L1–L7 campaign save (seed 1) the L8 bot reached "Kill monkeys 6/7" at about 205 s and
then stood at (-8, 13) until 960 s. The last monkey (id 382) stood `alerted` at (-21.9, 13.5) beside the parked group.
Something released the level at 960 s, but the group never left the primate yard, and the level ended at the time budget
on "Lead the group to the armored vehicle".

All three causes are game defects; a real player hits them the same way. The bot was right in each case.

## Causes

### (a) The monkey leader was shut outside its pen (game)
The pack leader (slot 6, 2x HP) walks in phase 1 to its "house" at (-22, 14). That spot is **outside** the pen, in the
antechamber west of the primate door, where the group waits. The only way there is the courier's entry gate. In phase 2
it walks to (-6, 14) inside the pen and only then fights (`controlEngaged` returns before any attack until `leaderEntered`).

- Standalone L8 seed 1: the gate arms (shuts behind the courier) before the leader gets out. It stays inside, phase 2
  works.
- Campaign save: the fight started with the courier still in the doorway (noticed, t = 10929). The leader walked out
  past her through the open gate to (-22, 14). The gate armed at t = 11500. At phase 2 (t = 11593) it had no way back
  in. It returned from its walk every tick (`path = 0`) for 12 minutes, next to the group, attacking nobody.
- Map of the area with the gate shut (probe): antechamber x -27..-21, the house block x -21..-9 × z 10..18, the pen wall at
  x = -20. The only openings are the entry gate (shut) and the exit gate (shut until clear).
- The "release" at 960 s: the armed guards in the group shot the leader through the fence (HP 397 → 0 at about
  0.5 HP/s).

(b) The bot did not walk to it because there was no route. That is correct; no bot change.

Fix (`src/levels/L8/arenas/control.ts`): a leader outside its pen at phase 2 climbs in three hops on the existing
traversal arcs:
1. onto the antechamber wall top, `monkeyLeaderWall` (-21.9, 3.6, 14);
2. onto the primate house roof, `monkeyLeaderRoof` (-12, 4.8, 14);
3. down at `monkeyRoofDrop` (-6, 14), the harassers' drop point.

A ground landing beside her leads into the usual lunge-and-grab. Landing on the roof starts none, and the leader cancels
any move before it drops (review P2a). A leader inside the pen walks in as before.

Review: the first version leapt straight from the antechamber floor to the roof. Sampling that arc against the solids
showed 19 of 91 points inside the pen fences, which are solid up to y 3.2 at body centre. All three new arcs sample clear
(probe `probes/arc-probe.ts`).

### (c) The group could not get through the primate door (game, three parts)
After the clear the 37 survivors in the antechamber had **no route** into the yard on any follower grid
(`nav.reachableFrom` = 0 for the infected, body and corpse grids). The door is a 1.6 m lane between the house (z ≤ 18.03)
and the inner fence panel (z ≥ 19.675). On that lane lay:

1. a thrown debris crate, `prop.crates` at 0.25 scale (0.30 × 0.26 × 0.17 m), at (-18.75, 18.93) (home: the house roof).
   Monkeys lob debris at the waiting group, so it lands around this door. Every resting pushable is a nav wall, and
   survivors (unlike the courier and the infected) cannot push it;
2. two monkey corpses at (-18.6, 18.5) and (-18.5, 19.4). Monkeys are `enclosureAnimal`, so their corpses were solid
   (`solidLargeCorpse`). Together they cover z 18.2..19.7, the whole door.

With those fixed, a third part showed up. When the courier reached the zebra gate, the group's plan switched to the
zebra **wait spot** (65 m on). That plan used the crowd grid with a 2400 budget, which the crate closes, so 17 survivors
stayed at the door. Once the zebra gate armed, the cleared primate pen's **entry** shut on the ones still outside. The exit
already had a straggler rule; the entry had none.

Fixes:
- `src/data/infected.ts`: monkeys are `smallCorpse` like flamingos (no blocking corpse). Zombie stats are unchanged.
- `src/sim/interact/PropSystem.ts`: `looseDisplaced(item)` is the courier walker's existing rule (light, not fixed or
  braced, more than 1 m from its placement) as one predicate. `shoveAhead(e, toward, reachM)` applies the same shove a
  walking infected gives a light prop (the infected loop now calls the extracted `shove`, with identical maths).
  `src/sim/bot/Walker.ts` uses the predicate (identical behaviour).
- `src/sim/followers/navs.ts` `body()`: the separated-follower grid leaves `looseDisplaced` props open (as the courier's
  walker grid does). `controller.ts` `unjam`: a stalled separated follower shoves the light loose props ahead of it, then
  nudges as before. It shoves only props at most knee high (half height ≤ 0.3 m). Only L8 reaches `body()` and `unjam`:
  `LevelEightZoo.plan`, plus the corgi's arena lookout (`Companion.holdLookout`, which is called only from
  `src/levels/L8/companion.ts`).
- `src/levels/L8/zoo/boarding.ts` `waitRoute`: a wait spot more than 10 m away routes like a separated follower (body
  grid, 16000 budget, unjam).
- `src/levels/L8/data/bosses.ts` `l8GateClosed`: a group member behind a cleared pen's entry (outside the pen, ≤ 12 m
  from the entry) keeps both the entry and the exit open. Without the exit part, the exit could latch shut while the
  entry let them into the pen (review P1). The entry latches together with the exit (`shut`), so a later visitor does not
  reopen a sealed pen (review P2b).

## Evidence (campaign save, seed 1, `complete` bot, 1200 s budget)

| build | monkeys cleared | group | result |
|---|---|---|---|
| main 803f6741 (base) | t = 960 s (guards shot the leader) | stays in the antechamber | not complete at 1200 s |
| + leader roof entry | t = 207 s (leader entered via the roof) | stays in the antechamber until the final release; 40/43 board after a 120 m walk | complete, 629.9 s |
| + corpses, body grid, shove | t = 207 s | most follow; 3 to 17 stay at the door (wait-spot plan, entry shut) | complete, 567.2 s |
| + wait route, entry straggler (final) | t = 211 s | the whole group waits outside every cage and boards together, 42/42 aboard | **complete, 523.0 s**, 3 deaths |

Probe logs (outside git): `/private/tmp/claude-501/s/703325048040/scratchpad/l8c/` (probe1 = base monkey detail,
probe3 = base after the release, fix1..fix4 = the rows above, map/route/strag probes in `probes/`). Save:
`/private/tmp/claude-501/s/703325048040/scratchpad/nf-save-before-L8.json`.

Standalone L8 seed 1 (no save) at base: the leader stays inside, and the door is clear because the monkeys died elsewhere.
This is why only the campaign save showed the defect.

## Tests
- New: `tests/levels/L8/leader-entry.test.ts` (outside → roof climb; roof → drop and entered),
  `tests/engine/follower-body-nav.test.ts` (a displaced crate in a 1.6 m door stays open on the body grid, a crate at home
  stays closed), `tests/levels/L8/entry-straggler.test.ts` (a member outside keeps a cleared entry open; inside or through
  does not).
- `npm run test:changed` (local, 1 worker): 22 files, 100 tests passed (before the last commit). New tests: 3 files, 7 tests passed.
- `npx tsc --noEmit -p .` clean; eslint clean on every changed file.

## Results
After the review fixes (main be01a47c merged in), one runner bundle on Linux:
- **Campaign L8 from the save** (probe, same bot and budget as the nightly test): complete in **533.4 s**, 5 deaths. Log:
  `test-results/g-l8-campaign/campaign-L8-from-save.log` (git-ignored). Before the review fixes it was 523.0 s, 3 deaths,
  42/42 aboard.
- **Fingerprint L8** vs `tests/fixtures/sim-fingerprint/base.json` (`--tiers high --jobs 2`), written to
  `test-results/g-l8-campaign/fingerprint-L8.json`. Empty is identical; **complete and retry diverge from tick 4560**.
  That is intended: separated followers route through displaced light props before the first cage. base.json was not
  re-recorded. In the earlier run, L4 (the other-level check) was identical in all 3 cases.
- **Threat audit L8**, flag names against main be01a47c (both run on the runner):
  - main: `KITING_LANDED_HITS_BELOW_2:0.00`, `phase/breached:SLOW_FOLLOWER:21` (94.8 %),
    `phase/breached:SLOW_FOLLOWER:26` (93.5 %); follower wait upper bound 5.97 %; survivors saved 28/28.
  - lane: `KITING_LANDED_HITS_BELOW_2:0.00`, `phase/breached:SLOW_FOLLOWER:16` (94.2 %; on main 106.4 %); follower wait
    upper bound 3.37 %; survivors saved 27/27.
  - No new flag kind; 2 flags against main's 3. The SLOW_FOLLOWER flag moved from 21/26 to 16, all just under the 95 %
    line.
  - An intermediate build (22c00d3f) raised a new `FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT` (10.79 %). Cause: the line
    queued behind thrown crates during the 1.5 s stall window before the shove. Fixed by shoving every tick (last commit).
- **Architecture guards** (`--project architecture --project architecture-fixtures`, `--maxWorkers=1`): 13 files,
  109 tests passed.
- **Vitest**: tests/levels/L8 (all), follower-body-nav, l8-uat-1212, missions: 14 files, 44 tests passed. The earlier
  bundle also passed spawn-director, combat, headless-levels and headless-session (17 files, 66 tests).
- **Sim geometry of the leader climb** (probe `probes/arc-probe.ts`, 91 samples per arc, radius 0.3): the old direct leap
  had 19 samples inside the fences; wall hop, roof hop and drop are all clear.

## For the TEST phase
From `npm run test:changed -- --plan`:
- Vitest deferred: tests/levels/L8/retry-placement.test.ts, tests/levels/L8/wave-cursor.test.ts,
  tests/levels/L8/zebra-gate.test.ts, tests/nightly/mission-interactions.test.ts, tests/engine/combat.test.ts,
  tests/engine/l4-contact.test.ts, tests/tools/headless-levels.test.ts, tests/tools/headless-session.test.ts,
  tests/engine/spawn-director.test.ts, tests/engine/missions.test.ts
- Full suite: yes (PropSystem is imported by 118 tests). Architecture guards: yes (new imports in followers/controller.ts,
  PropSystem.ts, L8 boarding.ts).
- Fingerprints: the plan lists L1–L10 because `src/data/infected.ts` is shared. Expected change: **L8 only** (monkeys exist
  only in L8; `body()`/`unjam` are used only by L8; the infected shove and Walker refactors are identical maths). L4 was
  run as a sentinel (see Results).
- `tests/nightly/campaign.test.ts`: should now get past L8. L9/L10 from the new L8 carry are not verified here.
- `tests/nightly/sim-determinism.baseline.json` carries L8: the L8 trace changes and needs a renewal (Linux, checked on
  the Mac), as in g-nightly-fix.
- Acceptance: L8 rows.

## Browser QA needed
- L8 from a progressed save (or the seed-1 campaign save above), primate yard, high then low, zoom 1 and 0.5: start the
  fight from the doorway so the leader walks out; at phase 2 ("The leader is coming out") it climbs the antechamber wall, leaps onto
  the primate house roof and drops in at (-6, 14). Check the three arcs against the wall, fences and house (the sim
  samples are clear; the drawn meshes may differ), and that the pose on the wall top reads as climbing.
- Existing, not from this lane: the roof harassers' climb ends 0.0–0.1 m inside a solid at (-12, 4.8, 12.5) (3 of 91 arc
  samples).
- Same run: after "Kill monkeys 7/7" the group walks through the 1.6 m primate door past debris and dead monkeys. A shoved
  debris crate slides (no pop or teleport). Monkey corpses do not block anyone, and nobody walks visibly through a corpse
  in a way that looks wrong.
- Zebra paddock: the survivors arrive at their wait spots outside the zebra gate; the primate entry fence closes once the
  last one is through (L8Gates view uses the same rule).

## Open
- Followers within 10 m of the courier still plan on the crowd grid, which a loose crate can close. It did not matter here
  (the group is separated when it is behind a door), but a crate in a door with the courier standing beside it would hold
  them until she moves on.
- `prop.crates` debris thrown into other narrow L8 passages is now handled for separated followers and long wait routes
  only; the infected grid itself still treats resting debris as walls (unchanged on purpose: shared with every level).
