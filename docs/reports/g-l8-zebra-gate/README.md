# g-l8-zebra-gate: zebras frozen in the paddock gate (pre-deploy QA batch226, P2)

Finding (verbatim): "Zebras frozen in the paddock gate (new). In the arena-zebra fight (HIGH, zoom 1.5), zebras #48 and #49
stand at (45.3, 30.1) and (45.2, 28.6), just outside the paddock (it starts at x = 46), in the open west gate, pressed into
the escort group. They stay there ~40 s without moving or attacking, while soldiers slowly shoot them down."

## Reproduction (native)
`ensureSnapshots('L8', ['arena-zebra'])` (the playtest `--checkpoint` record, native complete bot seed 1, 30 s), then
`loadLevel` + `Mission.loadResume` + god + `LevelEightBot('complete')`. Main: zebra #48 stood at (45.3, 30.1) from tick
14581 until it died at ~16650 (35 s), cycling chase (90 ticks, no motion) -> stall stampede (telegraph, blocked by the
gate, recovery) -> chase. Same position as the QA run.

## Cause
After the checkpoint restore the courier starts outside the paddock; the herd (UAT 12-12 awareness) comes out to her.
She walks in, the fight arms 5 m in and the west entry gate shuts with zebra #48 on the outside. The armed-fight stray
return (`arenaFight`, fight.ts) should put it back inside after 2 s, but
1. it exempted any body in the gate's doorway rectangle (`doorway(e)`), which with the gate shut is exactly where a
   shut-out animal stands (|x - 46| < ~1.3), and
2. it reset its 2 s count whenever a special move was in progress; `stallCharge` starts a stampede (into the shut gate)
   after every 1.5 s without motion, so the count never reached 2 s.

## Fix (src/levels/L8/arenas/fight.ts)
- The doorway no longer exempts a body across the line of the armed (= shut) entry gate.
- A move in progress pauses the stray count instead of resetting it; the return happens once the move has ended.
- The unused `doorway` field left the arena context.
Stampede staging lines are unchanged (still inside the fences, `zebraLaneZ`).
After the fix, the same native trace returns #48 to (49.5, 32.5) about 2 s after the gate shut and it joins the next
stampede; the arena clears at tick ~16900 with all four zebras fighting inside.

## Test
`tests/levels/L8/zebra-gate.test.ts`: L8 staged at the zebra arena (uat-stage), fight armed with the courier 8 m inside,
one zebra placed at the QA spot (45.3, 30.1), the mission's retry record (`saveResume`) restored into a fresh world
(`loadResume`). Expects the zebra back inside within 6 s and then within 3 m of her (or hitting her) inside 20 s.
Without the fix it fails ("expected -1 ...": never back inside in 20 s); with it it passes (back in at 316 ticks).

## For the TEST phase
- Fingerprints: L8 changes wherever an armed-fight animal stood shut outside an entry gate (zebra, lion, gorilla,
  elephant use this stray return). Other levels: no change expected.
- Acceptance: L8 rows.

## Browser QA needed
- L8, checkpoint `arena-zebra` (playtest `--checkpoint arena-zebra`), HIGH, zoom 1.5: walk in with the group; no zebra
  stays in the west gate outside the paddock for more than ~5 s; all four fight inside.
