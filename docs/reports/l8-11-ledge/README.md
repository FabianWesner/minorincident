# l8-11-ledge: L8 gorilla ledge visit is a short phase, not a siege (L8-11), 2026-11-29

Base: main c5361459. Design (orchestrator): a ledge visit is a short telegraphed phase; at most 2 throws per visit, then the
gorilla must come down to the floor (where it is hittable) and stay there at least 10 s before it may climb again.
Animal HP and damage unchanged.

## Cause (probe receipt)
`tools/qa/diag/l8-arena-standshoot.ts` (ARENA=gorilla, seed 1808, MG; the hit log now prints the source height, `LEDGE`
and distance). Before: every ledge visit was 3 throws (18 HP each, ~3.9 s apart) from y 3.7, and the floor follow-up often
went straight into a floor barrage of 3 more throws (low 9 m: ledge 3 x 18, floor 3 x 18 = 108 HP in 17 s, death).
The cycle order brought the ledge back every 4th cycle with no floor time requirement.

## Change (`src/sim/missions/L8BossArenas.ts`)
- Ledge visit barrage 3 -> 2 throws (each keeps its existing windup/telegraph).
- When the gorilla leaves the ledge, `arena.ledgeAt = tick + 90 (descent) + 600 (10 s on the floor)`; the ledge cycle
  (`cycle % 4 === 2`) only climbs when `tick >= ledgeAt`, otherwise the cycle falls through to the floor moves
  (slam / prop throw / pillar / pound), where the gorilla is hittable.
- `restore()` shifts `ledgeAt` with the other arena ticks.
- Not needed: making the shelf gorilla hittable from the floor (the cap alone met the target).

## Deaths, native stand-and-shoot (gorilla arena, MG, seed 1808)
| Variant | before | after |
| --- | --- | --- |
| low, stand 4 m | 2 (cleared 121 s) | 2 (cleared 107 s) |
| low, stand 9 m | 3 (126 s) | 2 (101 s) |
| high, stand 4 m | 2 (107 s) | 2 (123 s) |
| high, stand 9 m | 3 (130 s) | 2 (119 s) |
Ledge throws per visit after: 1-2 (2 max). Remaining deaths are floor combos (pound 30 + slam 54, or a floor throw after a pound).

## Deaths, real-input browser (pool, headless, one browser, ports 5491/5492, `--session-seconds 480 --level-minutes 16`, MG)
Each 480 s segment restarts L8 from the start.
| Run | Lion | Zebra | Gorilla | Elephant | Reached |
| --- | --- | --- | --- | --- | --- |
| before (l8-11-fair, final build, high seg 1/2) | 0/1 | 2/1 | 3 (not cleared)/1 | - | gorilla |
| before (main 67174978, low) | 0 | 0 | 5 | 6 | elephant |
| after low seg 1 | 1 | 0 | **2** (cleared) | 1 | boarding (all arenas cleared) |
| after high seg 1 | 0 | 1 | **2** (cleared) | 1 | elephant |
| after high seg 2 | 0 | 1 | **2** (cleared) | 3 | elephant |
Gorilla target (<= 2 per run) met on both tiers. All three after-segments clear the gorilla and reach the elephant inside 480 s.

## Rows
- `QA_ACCEPT_ROOT=test-results/accept-ledge npm run qa:accept -- --level L8 --skip-browser`: `0 fresh failing rows; 10 incomplete`,
  L8-06 PASS, other rows NOT CHECKED (same as main per l8-11-fair).
- `node --import tsx/esm tools/qa/threat-audit.ts --levels L8`: `skilled complete, passive tick-budget, 0 passive flags`;
  only fail flag PARTIAL_LEVEL_SELECTION.
- `npx tsc --noEmit` clean; eslint on changed files clean. No test added (the gorilla is a civilian until the arena turns
  it, so a unit-level ledge check would need the whole arena run; the probe is the receipt).

## Open
- Elephant: 1-3 browser deaths per segment after the gorilla (high seg 2: 3). Not in this lane's scope.
- High seg 1 P2 from the playtest eyes: `enemy-frozen` infected #401 in chase 5.2 m away for ~5 s at (51.6, 32), zebra yard.
