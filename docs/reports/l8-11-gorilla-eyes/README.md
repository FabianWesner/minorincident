# l8-11-gorilla-eyes: L8 gorilla checkpoint deaths (game or driver?) and the elephant checkpoint snapshot, 2026-11-30

Base: main 57110284 (PROD batch214 + checkpoint playtest tool). No game code changed: animal HP, damage, arena design untouched.

## Verdict: the playtest driver, not the game
Every browser death was a floor combo (grab-throw 18 x 2-3, then pound 30-44 or grab-slam 48-54); no ledge throw killed her
(source height y=0.7 at every killing combo, all browser deaths in the table below). The game gives a fair fight: native gorilla probe, MG, seed 1808:

| Native policy (`tools/qa/diag/l8-arena-standshoot.ts ARENA=gorilla`) | low | high |
| --- | --- | --- |
| stand-and-shoot 4 m (no dodge) | 2 (cleared 107 s, l8-11-ledge) | 2 (123 s) |
| stand 7 m, no dodge | 1 (112 s) | 3 (115 s) |
| `DODGE=1` sidestep telegraph within radius + 4 m, stand 4 m | 0 (81 s) | 0 (91 s) |
| `DODGE=2` also sidestep throw wind-ups up to 16 m, stand 7 m | 1 (127 s) | 1 (106 s) |

The arena's own counter text is "Dodge the throw and shockwave". The browser driver did three things no player does:
1. **Its eyes lost the boss.** `eyes.ts` drops any enemy whose ground ray (`NavGrid.visible` from her feet, radius 0) is blocked. The
   gorilla behind a dead tree, a pillar or its rock shelf, and on the shelf itself, failed that ray while drawn on screen beside her
   with its boss bar: seen in 64 % (high) / 50 % (low) of observations. Natively (`VIS=1`) the ray fails 18 % of floor time and 73 %
   of shelf time. Unseen, the driver walked back to the ring and stood idle while the gorilla pounded and slammed her.
   Capture `gb2-high-1 t2774` (opened): courier at 9 HP in the ring, the gorilla over her with its bar, mid grab-slam;
   observation: `enemies: []`. Same segment `t5481` (opened): gorilla 1 m from her in the ring, 48 HP, `enemies: []`.
2. **It never dodged.** Fighting from 5-10 m on the ring it ate every scavenge throw (grab-throw 216-244 HP per segment).
3. **It locked itself out of the fight** (after fix 1 made the shelf gorilla visible): the shelf gorilla takes no floor fire, the
   8 s "unhittable" rule ignored it for 20 s, and the unchanged HP re-flagged it at once, forever: `ga-low-a` seg 1 gorilla HP
   stuck at 841 from 27 s to 200 s, 5 deaths. The re-flag is a general driver bug (any level).

## Driver fix (`tools/playtest/eyes.ts`, `tools/playtest/session.ts`)
- An engaged L8 arena boss that is drawn (its bar is always shown) is seen regardless of the ground ray (`arenaBoss` on the body).
- While such a boss winds up a move the body carries `tell` (move, telegraph radius); the ranged loop sidesteps 3 m perpendicular
  to it (native `DODGE=1` policy: within radius + 4 m; a throw wind-up up to 16 m), keeps the mouse aimed and firing.
- An arena boss that took no damage for 8 s stays the target with a fresh window (`arenaBossNoDamage` log); any other ignored
  target gets a fresh 8 s window after its 20 s ignore instead of being re-flagged on sight.

## Deaths per 200 s gorilla segment (real input, pool, headless, ports 5497/5498, `--checkpoints arena-gorilla --session-seconds 200`)
| Run | Tier | Driver | Deaths | Gorilla cleared | Boss in `enemies` | Killing combos (hit, hit, ... -> 0) |
| --- | --- | --- | --- | --- | --- | --- |
| gb2-high-1 | high | before (main) | **4** | 160 s | 64 % | throw 18, pound 30, slam; throw x3, slam 48; throw x3; throw, pound 30, slam 52 |
| gb2-low-2 | low | before (main) | **4** | not in 200 s | 50 % | throw x3; throw x2, slam 50; throw x2, pound; throw x3, slam 47 |
| ga1-high-1 | high | eyes only | 4 | 137 s | 87 % | throw, pound, slam; throw x2; throw x2; throw x3, slam 48 |
| ga-low-a 1 / 2 | low | eyes + sidestep within r+4 (lockout bug) | 5 / 5 | no (HP stuck 841) | 99 % | throw x2-3 + slam/pound; roar + throw |
| ga-high-b 1 | high | final | **1** | 100 s | 98 % | throw 18, pound |
| ga-high-d 1 | high | final | **1** | 98 s | 99 % | pound 30, slam |
| ga-high-d 2 | high | final | **1** | 115 s | 99 % | pound 30, pound 30, slam |
| ga-low-c 1 | low | final | **1** | 123 s | 98 % | pound 48 x3 (phase 2) |
| ga-low-e 1 | low | final | **0** | 94 s | 99 % | - |
| ga-low-e 2 | low | final | **0** | 109 s | 99 % | - |

**Before -> after (deaths per 200 s segment): high 4 -> 1, 1, 1; low 4 -> 1, 0, 0.** Target <= 2 met on every final segment; all
six final segments cleared the gorilla (94-123 s), in line with the native clear times (81-127 s).
Final driver: throw damage per segment 0-18 HP (before: 216-244). Every remaining death is a floor pound/slam combo.

## Tool fix: arena-elephant snapshot (`tools/playtest/checkpoint-snapshots.ts`)
The L8 arena checkpoint is set inside the engagement tick; for the elephant that is the wall-breach tick (Hale's cinematic
running, the breach charge in flight, the elephant `emerging`). The snapshot is now stored once the arena's entry beat is over
(mission `playing`, no arena animal `emerging`, the opening move ended; 10 s cap), with the bot's courier holding still and not
firing meanwhile so the animal keeps its checkpoint HP (the first variant let the native bot shoot the elephant to 620/1200).
The stored pair is the live frame after the beat + the checkpoint's own retry record (what a mid-fight Continue persists), so a
death in the segment still retries from the arena checkpoint. Arenas without an entry beat (gorilla) are stored on the checkpoint
tick as before. Cache dir is `test-results/playtest/checkpoint-snapshots-v2` (old cached v1 snapshots are not reused).
- v2 elephant snapshot: set at tick 19065, stored at 19251 (+3.1 s); native probe `tools/qa/diag/l8-snapshot-probe.ts`: phase 1,
  elephant 1200/1200 in `chase`, cycle charge at +4 s, swipe kills a passive courier at +12 s (the fight runs).
- Browser (real input, v2 snapshot): `ga-high-b` seg 2 high: start `phase: playing`, HP 100, elephant drawn through the breach
  (capture `cp-2-arena-elephant-L8-t61`, opened: elephant at the breach top left, Hale's line on screen, "Kill elephant 0/1"),
  0 deaths, elephant down at 22 s, boarding started, level finished (90 s). `ga-low-c` seg 2 low: 0 deaths, elephant down at
  18 s, finished (71 s).
- Not reproduced with v1 here: `eb-high-1` (v1 snapshot, start phase `cinematic`) also fought and cleared (1 death, 115 s). The P1
  "Stuck 120 s on Kill elephant 0/1" must have come from an older snapshot/build; the v2 start (`phase: playing`, after the beat)
  removes the breach-tick resume either way.
- Game death retry inside the elephant fight (native `ARENA=elephant KILL_AT=1/3`, high and low): the courier dies at +6 s (swipe),
  the retry keeps the elephant's wounds (401 HP) and the arena clears 4 s later (10 s after the engagement). Fine.

## Rows (no game change)
- `QA_ACCEPT_ROOT=test-results/accept-gorilla-eyes npm run qa:accept -- --level L8 --skip-browser`: `0 fresh failing rows; 10
  incomplete rows` (same as main), checkpoints high 15 clauses, 0 errors.
- `node --import tsx/esm tools/qa/threat-audit.ts --levels L8`: skilled complete, passive tick-budget, 0 passive flags; only flag
  PARTIAL_LEVEL_SELECTION.
- `npx tsc --noEmit` clean; eslint on changed files clean. No test added (budget full).

## Tools
- `tools/playtest/death-sources.ts <out dir>`: per-death hit list (12 s window) and damage per move from a
  `PLAYTEST_COMBAT_AUDIT=1` playtest output.
- `tools/qa/diag/l8-arena-standshoot.ts`: `VIS=1` (eyes ground-ray visibility of the arena animals), `DODGE=2`.
- `tools/qa/diag/l8-snapshot-probe.ts <snapshot> [arena]`: load a checkpoint snapshot natively and print the arena every 2 s.

## Open
- P2 (game, not investigated): `ga-low-c` seg 1 `enemy-frozen #398`: the gorilla stood still at (63.2, -29.3) in `chase` for ~7 s
  (ticks 6458-6900) under MG fire, HP 156 -> 73, courier 6.3 m away (capture `6836-enemy-frozen`, opened: gorilla beside a dead tree,
  bar almost empty, courier firing). Possibly the cover/pound approach wedged on the tree; harmless for the courier, but it reads as a
  stuck boss.
- The shelf gorilla takes no MG fire from the floor (native: HP unchanged across every ledge visit). By design per l8-11-ledge
  (short visit, max 2 throws); a player sees its bar and bullets doing nothing for ~5 s. Not changed here.
- The other lane's L4 playtests shared the pool; each of my reservations waited ~6-10 min.
