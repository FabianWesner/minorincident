# g-l8-uat: PO L8 UAT 2026-12-12 (gameplay/sim only)

Lane: Opus, BUILD phase 2026-12-13, on `lane/g-l8-globals` (on top of the paused g-l8-globals integration, see
`docs/reports/g-l8-globals/README.md`; its fingerprint attribution is still owed by the TEST phase). Gameplay only: no
visual, corpse or monkey-look work (UAT 5 is unanswered and out of scope).

Every fix is level data or L8-owned code under `src/levels/L8`; no shared code, no regular-zombie stats changed. Animal
health/speed values are PO design decisions (animal bosses are not regular zombies).

## Evidence method

Isolated probes, no level bot, seed 1, high tier, one process at a time:

- `tools/qa/acceptance/levels/L8/uat-stage.ts`: loads L8, runs the real breach, ends the hold, seals the plaza with the
  group inside, clears the earlier arenas (animals dead, phase 3) and puts courier and group at the leg's approach node.
- `tools/qa/acceptance/levels/L8/uat-fight.ts`: on top of that, the courier stands at a fixed spot (`SPOT=inside`: 3 m
  past the fight-start depth; `SPOT=outside`: 6 m outside the entry gate) and holds the army MG on the nearest live
  animal, god mode. Reports engagement time, clear time, her hits, the animals' hits and damage on her.
  `ARENA=<id> [SPOT=…] [CAP=s] node --import tsx/esm tools/qa/acceptance/levels/L8/uat-fight.ts`
- "Before" numbers come from the same tools run on a `git archive` copy of `4b85e4d2` (the lane start), not from memory.

## Per item

### UAT 7 (root cause) — animals attack only after the yellow circle

PO: "The animales are only on attack mode, after I walked into the yellow circle BUT I can already shot them before....
they should attack as soon as they get aware of me (like any regular Zombie)"

Cause: an arena fight started only when the courier stood `depth` metres inside the enclosure zone with no follower
inside (`arenaCast`, `deep && !followersInside`). Before that, phase 0 kept every animal on its idle routine (orbit,
grazing line, pacing) whatever happened; hits were scaled but answered by nothing.

Fix (`src/levels/L8/arenas/awareness.ts`, `fight.ts`): once its route is open (the previous arena is clear), an arena
also starts when one of its turned animals notices her like an ordinary infected: the shared infected vision
`seesPlayer` (14 m, 110 degree cone, cover/smoke), her shot within 30 m (the zoo's existing shot-answer radius, now one
constant `l8AnimalAwareness.shotHearingM`), or her hit on one of them (remembered 5 s, `L8ArenaState.awareAt`, rebased
with the checkpoint seam). The opening hold, the flamingo's first visible turn and a follower inside the cage or its doorway still gate it (the
last found by the nightly route fixture: the corgi stood in the lion doorway). The entry gate still
shuts only once she is inside alone (unchanged `armed` rule), so a fight that starts from outside is fought through the
open gate. Flamingos and zebras no longer circle home when she is outside their pen; they come for her.

A cage whose route is not open yet (an earlier enclosure still uncleared, its doors closed) cannot start its fight; a hit
there makes its animals come to the fence point nearest her for the 5 s memory (no elephant: it is in its pocket).

Evidence, courier 6 m outside the entry gate (`SPOT=outside`), standing and firing:

| Arena    | Before: engaged / animal hits on her                   | After: engaged / animal hits on her (damage) |
| -------- | ------------------------------------------------------ | -------------------------------------------- |
| flamingo | never / 0 (she killed 4 of 8 birds)                    | 3.5 s / 2 (60), 33 telegraphs                |
| lion     | never / 0 (she killed both lions from outside in 30 s) | 3.2 s / 24 (670)                             |
| zebra    | never / 0 (she killed the herd from outside in 57 s)   | 3.0 s / 13 (395)                             |
| elephant | (not run before)                                       | 0.1 s / 6 (180), 16 telegraphs               |

### UAT 2 — flamingos do not react

PO: "I was able to shoow three of them without any reaction or attach"

Same root as UAT 7 (flamingo row above: before 0 telegraphs while she killed 4 birds; after the flock engages in 3.5 s
and dives at her). Damage.ts check (brief: "check the 0.6x damage / zero stagger outside exposed windows"): the 0.6x
factor is `level8Hooks.damageScale` (damage only, 1.8x in exposed windows, allies 0.2x). Arena animals do get a hit
reaction: `actorCombat.minimumReactionTicks: 8` gives every hit at least an 8-tick flinch (`Damage.reactInfected`);
`heavyPoise`/`avoidHeavyReaction` only stop light-gun hits from cancelling their attack windups and suppress the 80-tick
heavy knock-down. So "zero stagger" is not the cause; the missing reaction was behavioural (no engagement). Unchanged.

### UAT 6 — zebras attack to the left

PO: "All Zebras are attacking to the left, although I am standing rihgt of them. The entire attacking logic seems
wrong." — "again" — "Zebras health is good, but they are not dangerous bc not attacking me"

Causes (traced with `test-results` probes at the PO's two debug positions):

1. The stampede staging lines were z 16 / 48, 2 m OUTSIDE the paddock fences (fences at z 18 / 46, nav map of the
   paddock). The herd could never reach its line; after the 90-tick staging timeout every zebra charged along the fixed
   lane axis (`{x: 0, z: ±1}`) from wherever it stood, past or away from her.
2. Measured aim error of every stampede (angle between charge direction and the direction to her), 60 s each:
   before `[5,51,16,105,162,46,63,3,21,78,43,135,31,123,123,39,65,75,118,151,109,150,70,30]` at (58.34, 29.10) and up
   to 179 degrees at (65.71, 39.17); after: all 0 (24 and 25 stampedes).
3. The second screenshot (two zebras behind the north rail on the paved strip) is the outer corridor at z 47–51: the
   stray rule only caught animals across the entry-gate line within 14 m of it, so a zebra that walked out through the
   retry-open entry gate and round to the old z 48 line stayed there, fenced off from her.

Fix: staging lines 2.5 m inside the fences (`zebraLaneZ`, from the zone), lane x clamped to the zone; each zebra's
stampede aims at her predicted position from its own position; a courier outside the paddock gets an immediate
stampede at her instead of a lane; an animal beyond its enclosure fence (zone + 1.5 m) during an armed fight is
returned like the gate strays (all cells have their fences on the zone lines, nav maps of zebra and lion). Zebra health
unchanged (2000 each).

Hits on a standing courier in 60 s at the PO positions: 9 → 10 and 8 → 12; from outside the paddock 0 → 13.

### UAT 3 — lions too easy (PO value)

PO: "Lions need more health, fight was too easy. 4x for the male and 3x for the female."

`hpByAnimal: { 'infected.lion': 4000, 'infected.lioness': 3000 }` (authored 1000 each). Scripted MG fight from inside:
clear 13.5 s before; from outside after the change 45 s with 24 hits on her.

### UAT 8 — gorilla 25 % faster (PO value)

PO: "gorilla is good. Has good health, different attack mods that are fun. Still easy to win without taking any damage.
Make the gorilly 25% faster, maybe that makes it a bit harder."

`moveSpeed: 1.25` on the gorilla arena, applied in the arena `walk()` (every gorilla walk: approach run, prowl, scavenge,
smash). Health (1200) and moves unchanged. Measured with the scripted fight: before 86 s to kill, 11 hits on her
(281 damage); after 71 s, 12 hits (264). The faster gorilla closes in sooner, so a courier who stands still also gets
more exposed-window shots: for her, x1.25 alone does not make the fight harder. The awareness fix (UAT 7) is the bigger
change here (from outside the house it now engages in 3.7 s and hits her 5 times, 180 damage). If the PO wants it
harder, the lever is its damage factors (0.08 / 0.28 in `level8Hooks.damageScale`) or its grace between moves, not
speed.

### UAT 9 — elephant too easy and never attacks

PO: "Elephant died after 4-5 shots. Far too easy and zero challenge. Didn'T even attack once."

Cause of "4-5 shots": not the gun. The third lured wall/truck impact applied `10 x max health` of scenery damage
(`finishTravel`, "Three impacts stop him"); a fight near a wall ended after three charges whatever she fired, and the
charges that hit walls were his only attacks. Measured army-MG damage on him: 25 per hit (0.6x), 75 in recovery windows;
the old 2400 HP took 160 MG hits / 17 s from inside.

Fix: each impact takes `l8ElephantImpactShare` = 10 % of his health (still unscaled scenery damage, still opens the 1.8x
recovery window); the counter line now says impacts daze him. Health 2400 → 12000 (5x).

Reasoning for 12000: time to kill with the scripted stand-and-shoot MG fight (same tool, same spot rules) — gorilla
86 s before / 71 s after UAT 8 (the hardest animal so far, 0.08/0.28 damage factors), lions after UAT 3 45 s, zebra herd 53 s, elephant at 2400
17 s. The elephant is the finale and the biggest animal, so it must be the longest fight: 12000 gives 93 s from inside
(9 hits / 415 damage on her, was 2 / 85) and 81 s from outside. Three lured impacts now save about 30 % of that.
Tell the PO: elephant 12000 HP (5x), impacts 10 % each instead of a kill.

### UAT 4 — no zombies between flamingos and lions

PO: "also L8 is missing Zombies. I walked to Flamingogs and then to Lions without meeting a single Zombie"

Cause: after the seal, ordinary infected come only as the periodic perimeter release (every 36 000 ticks = 10 min) and
as one walk-in cohort the first time she enters a region (`LevelEightZoo.region`: north z < -52, south z > 12, east
x >= 82). The pond-to-lion corridor (z -32, x -46..-14) and the lion-to-primate connector lie in no region, so nothing
was ever released on those legs. Second cause found while fixing: in these short cells every climb-in point 18–26 m
from her is in view (`sealedEntry` ring: 29 points in a zone, 45 unreachable, 46 in view, 0 usable), so even a
triggered cohort would never have appeared.

Fix (level data `src/levels/L8/data/legWaves.ts`): two new leg regions (bits 16 and 32, 4 ordinary runners each, west
gate), and `sealedEntry` tries a far ring 26–40 m when the near ring has no out-of-view point (only then; regions that
found a point before are unchanged). Same zombie stats as everywhere.

Probe (`test-results/leg.mts`, courier standing on the leg 30 s, earlier infected removed): pond-to-lion before 0
arrivals; after 4 runners climb in 36–40 m north and come down the corridor (the group's soldiers shot them before they
reached her). Lion-to-primate before 0 arrivals; after 4 arrivals, 6 infected came within 6 m of her, 33 hits on her
(god mode). On the pond leg the group's soldiers shoot the cohort before it reaches her, so the walk has a fight
but little danger to her; raising `count` in `legWaves.ts` is the knob if the PO wants more.

### UAT 1 — the plaza gate split the group

PO: "The gate closed and divided my group...." (tick 6062, "Lead the group to the armored vehicle", checkpoint sealed;
~12 soldiers and civilians shut outside the east plaza door)

Cause: `trySeal` shut the plaza doors 75 s after the breach hold even with members outside, to leave a stuck straggler
behind; it also fired on the whole rear of the group walking up to the door. After the seal the doors never reopen.

Fix: `plazaMaySeal` (pure, `zoo/gates.ts`, values `l8PlazaSeal` in L8 data): everybody in → seal at once (unchanged);
after 75 s only if every member still outside is more than 15 m from the cell (a stuck straggler is left as before);
after 150 s regardless (no softlock from a member stuck near the cell).

Probe (`test-results/seal.mts`: 76 s after the hold began, courier in the cell, 13 members 5–9 m outside the east door):
before sealed on the first tick with 13 outside; after sealed 1.6 s later with 0 outside.

## Tests run (BUILD phase, isolated only)

- `tests/engine/l8-uat-1212.test.ts` (new, 7 tests: PO values, zebra lines inside the fences, awareness memory, leg
  rects vs enclosures/plaza, plaza seal rule) — pass.
- `tests/engine/l8-actor-state.test.ts` (5), `tests/engine/enclosure-ownership.test.ts` (1) — pass.
- `tests/levels/L8/arena-awareness.test.ts` (new, 2 tests: lions shot from outside engage within 10 s and hit her
  within 30 s; every zebra stampede aims within 10 degrees of her at the PO position) — pass.
- `tests/helpers/l8Route.ts` (`checkL8Route`, nightly mission-interactions) run alone via tsx: PASS (base PASS too).
  The zebra fixture now waits 16 m outside the gate (out of the herd's 14 m sight), since a herd that sees her engages.
- `npx tsc --noEmit -p .` pass; eslint on the changed files clean.
- The probes above. No full suite, fingerprints, acceptance, threat audit or browser.

## For the TEST phase

Reach: only L8 (every change is under `src/levels/L8`; `shotResponse.ts` only swaps its literal 30 for the same
constant). Expected changes:

- Fingerprints: L8 high/low complete and retry will diverge (arenas engage earlier, lion/elephant health, gorilla speed,
  zebra aim, leg cohorts, seal timing). L8 empty probably unchanged (the empty courier never seals the plaza, so no arena
  route opens and no leg region is entered) — if it diverges, check `trySeal` first. L1–L7, L9, L10 must stay identical
  to the g-l8-globals re-record (this lane adds no shared change). Re-record L8 only, after the g-l8-globals attribution.
- Nightly determinism trace for L8 (`tests/nightly/sim-determinism.baseline.json`) needs renewing on Linux.
- `qa:accept --level L8`: expect the arena fight lengths (lion, elephant) and courier damage taken to rise, completion
  time to grow by roughly a minute (lions +30 s, elephant +60–75 s for a stand-and-shoot bot); rows to read: L8-05
  (outbreak carried by the arenas), L8-07 (gates: an arena can now engage from outside, the entry still shuts behind
  her only once she is inside alone), G-22 (the new leg cohorts are announced by no caption, so they add pressure but
  no new phase), G-13 (follower pace on the legs with cohorts). The plaza seal now waits for arriving members: the
  seal tick moves later in runs where the group trails her.
- `qa:threat` L8: arena animals may now leave their pen through an open entry gate to reach her (before every fight,
  not during an armed one); the sealed-pen proof (`l8EnclosureFootprints`) may need to accept that. Two new leg cohorts.
- Nightly `tests/helpers/l8Route.ts` passes locally with the moved zebra waiting spot (see Tests).
  `tests/qa/invariants/waves.test.ts` lists the regions; adding the two leg regions there (bits 16/32, gate 2) would
  cover UAT 4 in the wave census (not done: nightly, not runnable in BUILD).
- The complete-run bot (`src/debug/bot/levels/L8/arenaBot.ts`) fights longer lion and elephant fights; watch for cap
  timeouts and deaths in the complete runs.

## Browser QA needed

High first, then low; zoom 1 and 1.5; seed 1.

1. Flamingo pond (after the seal, from the plaza side, about (0, -12)): fire at the birds from outside the pond. The
   flock title should show within a few seconds and the birds come out and dive at her. Check the birds' flight/landing
   outside the pond reads well.
2. Lion habitat (from the corridor, about (-40, -32)): shoot a lion through the fence. The fight starts, the lions come
   out through the open entry gate and attack; lion 4000 / lioness 3000 bars. Then walk in: the gate shuts behind her
   only once she is alone inside.
3. Zebra paddock (PO positions (58.3, 29.1) and (65.7, 39.2), and from outside the entry about (40, 32)): every
   stampede runs at her (no zebra charging away), the staging line is inside the fences, no zebra on the paved strip
   outside the north rail. Retry from the arena-zebra checkpoint and check no zebra stays outside the rail.
4. Gorilla house: gorilla visibly quicker; prowl/approach still look natural (no sliding) at 1.25x.
5. Elephant yard: he charges and swipes/stomps at her; a wall impact shows "Elephant staggered" and takes about a tenth
   of his bar, not the whole fight; fight lasts well over a minute.
6. Legs pond → lion (x -40..-20, z -32) and lion → primates (about (-50, -8)): a few runners climb in out of view and come
   at the group.
7. Plaza seal (tick ~6000, group trailing her to the east plaza door (14, 0)): the doors wait until the group is in.

## Open questions

- UAT 5 (monkeys "far too simple") is unanswered by the PO and out of scope here.
- With awareness, a fight can start from outside the cage and the animals fight the waiting group too (lions and
  zebras come through the open gate). That is what "like any regular Zombie" asks for, but it changes the old "courier
  enters alone" set piece: the PO may want the entry gate to shut the animals in once they notice her instead.
- Elephant 12000 HP is my proposal (hardest animal by time to kill); the PO set only the lion and gorilla values.
- Monkeys from outside: engaged in 3 s but cleared in 9 s with no hit on her (7 small monkeys, 80 HP). Out of scope
  here (UAT 5 is open), but the pack is the easiest fight.
