# l8-11-fair: L8 arena fairness (L8-11) and the L8-06 high bounded-reach sample, 2026-11-29

Base: main 67174978, then merged main fe527451 (bite-turn change). All final numbers below are on the merged head.

## Probe
`tools/qa/diag/l8-arena-standshoot.ts` generalises the gorilla probe to every arena: the native complete bot plays L8 up to
`ARENA`'s engagement, then a stand-and-shoot courier holds the army MG on the nearest live arena animal from `STAND` m
(no dodging; `DODGE=1` sidesteps telegraphs). It prints deaths with the arena HP left at each death, and damage per move.
`HITS=1` prints every hit on the courier. Seed 1808, 6 min cap.

## What killed her (before)
| Arena | Probe (before) | Cause |
| --- | --- | --- |
| Lion | 0 deaths both tiers, cleared in 12-13 s (MG) | the native stand-and-shoot courier is never in danger; the real-input low run on main also had 0 lion deaths. The earlier "3 lion deaths" was run-dependent; the retry change below still covers it. |
| Zebra | high stand 4 m: 2 deaths (107 s); low: 0 | (1) the herd stampedes abreast at 0.95 m spacing, so 2-3 zebras hit on the same tick (two 35 HP stampede hits on ticks 11699/11700 = 70 HP at once); (2) each zebra had its own 4 s kick timer, so the herd chained 4 rear kicks in 4 s (100 HP; after variant at 9 m); (3) a death restored all four zebras whole (attempt 2 began at 2000 HP each, a dead zebra came back). |
| Gorilla | low stand 4 m: 3 deaths | throw then pound 1.5 s later, two pounds 1.7 s apart, barrage throws every 1.7 s; the real-input low run on main had 5 gorilla deaths (no enemy listed for most hits: the ledge barrage). |
| Elephant | real-input low run on main: 6 deaths in a row, one every ~13.5 s | the courier reached the yard at 25-30 HP; each retry the charge (70 HP, knockdown) was followed 3 s later by the trunk swipe (55 HP): 125 HP from full in one combo; every retry restored the elephant to 1200 HP (it reached 662 and 814 before her deaths). |

## Fixes (no animal or infected stat changed)
1. `src/sim/missions/Mission.ts` `restore()`: the v3-D1 gorilla rule now holds for every L8 arena checkpoint (`arena-<id>`):
   each living animal keeps its wounds (an animal she killed comes back at its checkpoint HP; see the softlock note). The
   first attempt is still the full fight; any other checkpoint restores the animals whole.
2. `src/sim/missions/L8BossArenas.ts`:
   - one zebra stampede tramples her once (siblings' hit lists are marked when one zebra hits);
   - the herd kicks one at a time, at least 4 s apart (`arena.graceAt`), and no rear kick lands in the 4 s after a stampede hit;
   - no elephant swipe in the 5 s after its charge hit her;
   - after any landed gorilla hit (slam, pound, roar or a thrown prop; via a `combat.hit` listener in `LevelEightZoo`) the
     gorilla waits 2.5 s before its next move (prowls at 6 m, or holds its shelf);
   - a restore inside a live arena gives 3 s before the next move (`restore()`: `nextAt`/`graceAt` >= tick + 180).
3. L8-06 (game fix, not the checker): see below.

## Deaths per arena (native stand-and-shoot, stand 4 m, MG)
| Arena | low before -> after | high before -> after |
| --- | --- | --- |
| Lion | 0 -> 0 | 0 -> 0 |
| Zebra | 0 -> 1 | 2 -> 1 |
| Gorilla | 3 -> 2 | 2 -> 2 |
| Elephant | (native 0, cleared in 8 s) | (native 0) |

Other variants during tuning: zebra stand 9 m 0-1 deaths, DODGE 0 both tiers; gorilla stand 9 m 3 deaths (ledge barrage
on a static courier, see Open). The zebra/gorilla per-variant results move by about one death with any timing change.

## Real-input browser runs (pool, headless, one browser each, ports 5471/5472)
Deaths per arena from the respawn events in each session log (`--session-seconds 480`: every segment restarts L8 from the
start, so each segment is its own sample; deaths are per segment).

| Run | Build | Lion | Monkey | Zebra | Gorilla | Elephant | Reached |
| --- | --- | --- | --- | --- | --- | --- | --- |
| low before (595 s session) | main 67174978 | 0 | 1 | 0 | 5 (cleared) | 6 (one every ~13.5 s, charge 70 + swipe 55) | elephant |
| low after, seg 1 | merged, interim (dead-body retry clone) | 0 | 0 | 1 | 4 (cleared) | - | cleared-gorilla |
| low after, seg 2 | same | 0 | 0 | 1 | 3 | - | gorilla |
| high after, seg 1 + 2 | same | 0 | 1 | 1, then **P1 softlock "Kill zebras 2/4"** (two zebras never came back, 200+ s) | - | - | zebra |
| high after2, seg 1 | final (b39ddefe) | 0 | 0 | 2 (cleared, no softlock) | 3 (not cleared at 480 s) | - | gorilla |
| high after2, seg 2 (stopped at the time box) | final | 1 | 0 | 1 | 1 | - | gorilla |

Gorilla deaths in the browser come from the ledge barrage: the courier stands on the "Kill gorilla" ring at (60, -32) and
takes 17-18 HP throws every ~4 s with no enemy listed (the playtest eyes cannot see or target the gorilla on its shelf).
The softlock in the interim build appeared after a zebra death; the interim retry kept a killed animal's live body. That
part was removed (b39ddefe: retries keep living wounds only), and the final high run cleared the zebras after its zebra
deaths. The removal is precautionary: I did not reproduce the softlock natively (forced and natural zebra deaths with the
clone cleared in the native probe), so the root cause is not proven.

## L8-06 high: infected #451 at (37.4, -42.4), tick 17640
Trace: `tools/qa/diag/l8-451-trace.ts high 451` (canonical complete route, seed 1, L8-default).
- #451 is the K9 dog (`s.dogId`), spawned at tick 1200 at the south perimeter gate to hunt the pond keeper. It went down at
  2100 and rose at 3000, then idled in the outer south strip (x 0..14, z -46..-75) for ~4 min.
- At 16500 it heard the gorilla fight, ran east and pressed on the gorilla house's west fence at (37.4, -42.4).
- 16980-17580: gorilla phase 2, entry gate closed (armed): no path. At 17640 the gorilla is cleared (phase 3), so
  `l8GateClosed('gorilla.entry')` is OPEN, as the brief says: the gate is not shut. The dog's real route then goes north
  round the house and in through the entry: 108 m against 24.8 m direct (limit 62 m). The checker reads the game correctly.
- Cause: `recycleStranded()` (the c1-l8 rule that returns stranded, unseen, unengaged infected to the pool after the seal)
  exempted the K9 dog forever (`e.id === s.dogId`, plus its `arenaCarrier` = keeper), long after its keeper job ended.
- Fix (`src/sim/missions/LevelEightZoo.ts`): the dog is exempt only while its keeper is still an unbitten living civilian.
  After that it is an ordinary stranded infected and is recycled like the others; `s.dogId` becomes -1 so the dog is not
  spawned again and a reused pool ID is not retargeted at the keeper. Re-trace: #451 is recycled at tick ~4440 and never
  returns.

## Rows (QA_ACCEPT_ROOT=test-results/accept-l811b, `--skip-browser`, both tiers, merged head)
- L8: L8-06 PASS (main: PASS; the tick-17640 high sample no longer occurs, #451 is recycled at ~4440); L8-02 FAIL on main ->
  NOT CHECKED (from main's own L8-02 change, not this lane); the other 9 rows NOT CHECKED -> NOT CHECKED. `0 fresh failing rows`.
  Measured on the merged head before b39ddefe; b39ddefe only changes what a death restores and the native complete route
  does not die, so the rows are unaffected.

## Validation
- `npx tsc --noEmit` clean; eslint on changed files clean.
- `tests/engine/save-progression.test.ts` (remote runner): 7/7 pass; extended with the zebra wound-retry check.
- Threat audit: `[qa:threat] L8: skilled complete, passive tick-budget, 0 passive flags`; only fail flag PARTIAL_LEVEL_SELECTION.

## Open
- **Target not met for the gorilla in the browser**: 3-4 deaths per attempt (native stand-and-shoot: 2 per tier). The elephant
  was not reached in the after runs (480 s segments), so its browser numbers after the swipe grace are unmeasured.
- Gorilla ledge barrage: on its shelf the gorilla is nearly unhittable from the floor (v3-d1d5: 0-6 HP in 3 s), so a static
  courier only bleeds there (18 HP per throw). Spacing reduced the chains, but a stand-still courier at 9 m still dies 3 times
  in the native probe. Next step: make the shelf gorilla hittable (shot height vs the rock top at y 3) or give the shelf
  phase a hard throw cap.
- The courier often reaches the elephant yard at 25-30 HP (regen between arenas is slow); the first elephant death in the
  browser came from one charge at 30 HP.
