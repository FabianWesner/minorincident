# g-l4-collapse-jam round 2: downed humans who cannot rise block routes

Orchestrator decision for this round: option 1 (a downed human who cannot rise counts as a solid blocker) plus a rise fix,
then fix A on top and a new measurement. Round 1 is in README.md.

## What changed
- `lyingHuman(e, tick)` (src/sim/world/actorContact.ts): a civilian in `down` past his down time (`tick >= until`), not
  hidden, alive. Level-agnostic; it reads only civilian state.
- `SolidRegistry.pinned` counts him like a solid large corpse, so a routed body rolled back against him gets the pinned
  stall window and walks out (every body, not only authored approaches).
- `SolidPlacement.clearLeg` counts him, so an Unstick walk-out leg no longer crosses him (#424 over #89 in round 1).
- `LyingBlockers` (src/sim/npc/lyingBlockers.ts, owned by Civilians): while he lies, a square of his body radius is a nav
  blocker on the infected grid and its districts (scope `'infected'`) and on the wide-body grid. Route searches, straight
  view and the courier flow field go around him, and the gap he blocks is closed. The blocker is `routeOnly`
  (StaticSolids skips it for exact contact; his body circle stays the contact). He is held from the civilian loop
  (`down` covers both state writers, Civilians and the outbreak), released on every `civilian.state` event that leaves
  `down` (rising, saved, finished), and swept every 30 ticks (hidden, removed).
- L4 bot (src/debug/bot/levels/L4/bot.ts, `walkTo` in src/sim/bot/helpers.ts): once a solid large corpse holds the
  courier, the bot plans around corpses for the rest of the run, as the L7 bot does. See "l4-contact" below for why.

## The rise fix: not applicable
The brief assumed the soldiers cannot rise for lack of room. They cannot rise because of the population cap. A probe of
the fixture logs `riseRoom false`, `living 55`, `cap 55`, turn chain 0 of 40, the whole 40 s. `population.riseRoom` is the
cap slot, not floor space. Lifting it would put more infected over the cap, so I left it unchanged. The held soldiers
still go down for good after `holdS` (30 s) as before.

## Fix A: measured again, not applied
Fix A (an L4 native body grabs a calm civilian in its way) on top of the blockers, single probe:
- stand: jitter 168 -> 246, stalls of 5 s or more 0 -> 3.
- move: jitter 174 -> 234 (PROD 177), windups on her 10 -> 9 (PROD 10).

Both targets get worse, so the patch stays out (it is still in the scratchpad).

## Targets: before/after
Probes (outside git): /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/ (probe2.mts with `DELAY`, stall5.py,
ens.sh, enssum.py). One fixture (L4 line-break, seed 1), 40 s from "Fall back!", the courier takes no damage. A single run is
chaotic: one far-away brute (#399, 27 m off) moved the jitter count by about 100 between runs. So each configuration ran an
ensemble of 5 start delays (0, 7, 13, 19, 29 ticks); the sums are below. "Stall >= 5 s" means 5 or more consecutive 1 s
steps with less than 0.25 m of travel, within 1 m of any human (calm or down), not attacking and not biting.

| target (5 runs x 40 s) | stand PROD | stand lane | move PROD | move lane |
|---|---|---|---|---|
| stalls >= 5 s within 1 m of a human (runs / body-s) | 35 / 360 | 1 / 5 | 19 / 233 | 15 / 152 |
| back-and-forth windows (3 s jitter) | 1258 | 834 | 1051 | 1020 |
| windups on her | 427 | 671 | 37 | 37 |
| windups on soldiers | 125 | 68 | 218 | 202 |

Single run d0 (the round-1 probe): stand stalls 8 -> 0, jitter 246 -> 168, windups on her 86 -> 135; move stalls 1 -> 1,
jitter 177 -> 174, windups on her 10 -> 10.

Target status:
- Jitter below PROD in both variants: met (ensemble and d0).
- Windups on her at least PROD: met (stand +57 %, move equal).
- No chase stall of 5 s or more within 1 m of any human: **not met**. Stand is down to 1 run of exactly 5 s. Move has
  15 runs (PROD 19). What is left:
  - direct-view chasers pressing into a soldier during his down phase (the collapse of his turn, before he is "held");
  - a brute and a firefighter head-on in the 1 m gap at (-13.7, -13).
- Variants I measured and rejected:
  - Blocking every downed human from the start of his down phase: stand jitter 834 -> 1500, stalls 1 -> 18, because the
    route churn reopened the calm-soldier #79 gap (cause A).
  - Stall rules for every downed human, blocker only when held: no gain.
  - A head-on rule (two bodies rolled back against each other count as pinned, the higher id yields): move stalls
    15 -> 8, but it changed L7 from tick 120 (no downed humans there) and every other level. It is out of scope, so I
    dropped it.

## Tests
- tests/engine/lying-human-blocker.test.ts (new, two cases):
  - a held human closes his footprint on the infected grid, blocks straight view and walk-out legs, and releases on rise;
  - a chaser whose gap is closed by a lying human takes the other opening, with no 5 s stall beside him.
- Remote job (runner): 17 focused files green (84 tests: lying-human-blocker, steering-solids, actor-state x3,
  contact-damage, L8 retry-placement, bot-walker, sim-speed-equivalence, steering-wide-gap, npcs, infected-ai, missions,
  l4-opening-flush, l4-collapse-stalls, headless-levels, headless-session). tests/engine/l4-contact.test.ts green, 11 of 11.
- l4-contact "outside-wire routing" failed locally before the bot change. Its complete-bot run (seed 1, god) timed out:
  - From 205 s the courier stood in the 1 m wire gap at (-14.7, -13.7). An Alpha corpse (solid) lay in the north mouth of
    the gap and calm soldiers stood on both sides. The L4 walker plans on the base grid without corpses, so it walked into
    the corpse for 300 s.
  - Main never had the Alpha die there. Over zoom 1/0.9/1.1/0.75 the lane got boxed in 2 of 4 runs, main in 0 of 4.
  - With the bot change: complete in both boxed variants (377 s and 376 s, main about 300 s), and the test is green
    remotely.
- eslint and prettier clean on every changed file.

## Fingerprints, threat, acceptance
All-level fingerprints, runner, final tree (`--compare tests/fixtures/sim-fingerprint/base.json`): 44 of 60 cases
identical in core.
- Identical: L3, L5, L6, L8, L9, L10.
- Diverged (high and low alike):

| level | first diverging tick | justification (expected, not yet traced actor by actor) |
|---|---|---|
| L1 | 5040 (84 s), complete and retry | outbreak bites: a bitten civilian held down at the cap now blocks routes |
| L2 | 4560 (76 s) | same: held-down bitten civilians |
| L4 | 4440-4560 (74-76 s) | the war: held-down soldiers (the target of this lane) and the L4 bot's corpse planning |
| L7 | 5640 / 6720 (94 / 112 s) | held-down soldiers / civilians in the departure fights |

The full-state digest differs at `empty@1` for every level: the new `Civilians.lying` member changes the state shape only,
and the core is identical. An earlier run with the head-on rule changed L1-L8, L7 from tick 120. That is why I dropped the
rule.
Open: confirm actor by actor that the first diverging tick in L1, L2 and L7 is the first held lying human (one
`down.mts`-style probe per level). Then run qa:threat and accept for L1, L2 and L7.

L4 native acceptance on the runner (accept.ts --level L4 --skip-browser, at 913d6efb with the head-on rule, before I
dropped it): 0 fresh failing rows, 0 machine failures, 0 threat flags, 14 incomplete rows, 155 review rows. Verdict PASS.
I have not run accept or qa:threat for the other changed levels: that is TEST-phase work (see below).

## Frame strip (HIGH, zoom 1, 5/10/15/20 s after "Fall back!", main vs lane)
Sheets: /private/tmp/claude-501/s/703325048040/scratchpad/l4jam/sheet-north.jpg (the north line and breach from a fixed pose)
and sheet-follow.jpg (follow camera). Top row is main, bottom row is the lane. I looked at both:
- North line: the infected pack along the wire and the sandbags looks much the same in both rows. In the lane rows (t15,
  t20) the pack spreads a little further west along the wire.
- Follow camera: in the lane rows more bodies close on the courier (the soldier wall no longer shields her; windups on her
  are up).
- No new visible defect (bodies on lying soldiers, floating, teleports).
- Stills cannot show the back-and-forth itself; the jitter counts above measure it.

## For the TEST phase
- Full suite: yes (actorContact and SolidRegistry are imported by over 100 tests). Architecture guards: yes (new imports).
- Fingerprints: re-record the levels listed above after review.
- Acceptance and qa:threat: L4 is done (PASS, no flags). Still to run: every other level whose fingerprint changed.
- Nightly sim-determinism trace: renew for every changed level.

## Browser QA needed
- L4 line-break checkpoint, HIGH then LOW, zoom 1 and 1.5, 5-25 s after "Fall back!":
  - at the #79 gap (-12.7, -16.8) and the north breach (-20, -17.4), watch for bodies walking back and forth at a lying
    soldier;
  - watch that no body stands on a lying soldier;
  - watch that a soldier who rises is not pushed.
- Same checkpoint, moving: walk the escape street (x = -4) and check that pursuers do not stall at lying soldiers.
