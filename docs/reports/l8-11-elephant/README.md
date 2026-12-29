# l8-11-elephant: L8 elephant yard fairness (L8-11) and the zebra-yard shut-out (P1/P2 #401), 2026-11-29

Base: main 93cd18d0. Animal HP and damage unchanged (charge 70, swipe 55, elephant 1200 HP).

## Probe
`tools/qa/diag/l8-arena-standshoot.ts` (seed 1808, MG). New options: `ENTRY_HP=<hp>` (courier HP at the engagement),
`ARRIVE_HP=<hp>` (courier HP set when each earlier arena clears, a browser-like arrival), pickup log, `hale-keys` and the
elephant wall-breach signal in the hit log.

## What killed her (causes)
1. **Opening breach charge = unavoidable 70 HP.** At the engagement the elephant is relocated to (89, 42) and charges her at once:
   native hit at +1.2 s from 2.0 m, during the Hale cinematic (camera on Hale). From 25-30 HP (browser arrival) this is a death
   1 s into the fight; from full it leaves 30 HP.
2. **Charge after charge.** The first cycle charge came 5.4 s after the breach charge (native high 4 m: 70 + 70 from full = death
   at +6.6 s). The existing 5 s grace only held the swipe; cycle charges and the "stuck for 1.5 s" charge ignored it.
3. **Opening loop without cooldown.** `!hale-keys` re-charged every ~4 s with no readyAt check; hale-keys can only fire in the
   first 30 ticks (LevelEightZoo), so with Hale absent or far the loop never ended. (Not hit in my probes, hale-keys was set; a
   latent cause.)
4. **Arrival HP.** Browser high seg 2 (before the rest-beat fix): she entered the yard at 32 HP (gorilla cleared at 19 HP; regen
   2 HP/s resting, a third walking) and the first swipe killed her 5.6 s in. The real-input route enters the yard from the west
   (82, 40), not along the x=96 service lane the route nodes describe, so a lane-placed kit (my first attempt at (96, 34)) was missed.
5. **Zebra yard P1 (and the #401 P2).** High browser seg 1: a zebra death retry respawns her in the entry doorway with the gate
   open (`armed` restores false) until she is 5 m in; zebra #401 chased her out through it, stood pressed on the gate from outside
   (the "enemy-frozen #401 in chase ~5 s at (51.6, 32)" sample is the courier position; #401 was at (45.6-46.7, 31)), the gate
   armed and shut it out: "Stuck 120 s on Kill zebras 3/4" (P1 hidden-condition). Native never armed the gate (stand-and-shoot
   courier stays within 5 m of it), so the probe could not see it.

## Change (`src/sim/missions/L8BossArenas.ts`)
- The wall-breach charge is a story beat: range stops 3 m short of her and its attack id never damages her (`openingAttack`);
  4-5 s before the first real move (`graceAt` +300).
- Any elephant hit (charge or swipe) holds every next elephant move for 6 s (`graceAt` +360); the cycle charge and the stuck
  charge now wait for `graceAt` too.
- The `!hale-keys` opening loop is limited to its 30-tick story window.
- Rest beat: when the finale engages and she is below 70 % HP, a field medkit spawns at her feet (collected through the normal
  pickup system, heals to full). Spawned only then, so the native complete route (arrives at 100) is unchanged.
- Shut-out return: an arena animal (lion, zebra, gorilla, elephant; not the monkey leader, who waits west of its gate) that stands
  across its armed entry gate's fence line, within 14 m of the gate, for 2 s is relocated 4 m inside the gate.

## Deaths before -> after
Native stand-and-shoot, elephant (MG):
| Variant | before | after |
| --- | --- | --- |
| low 4 m | 0 | 0 |
| low 9 m | 0 | 0 |
| high 4 m | 1 (breach 70 at +1.2 s, cycle charge 5.4 s later) | 0 |
| high 9 m | 0 | 0 |
| high 4 m, ENTRY/ARRIVE 30 HP | 1 (breach charge, +0.0 s) | 0 (kit at engagement, 41 -> 100) |
Zebra KILL_AT=20/40 retry probes: unchanged (2/1 deaths incl. the forced one, cleared 112/65 s).

Real-input browser (pool, headless, one browser, ports 5493/5494, `--session-seconds 480 --level-minutes 16`, MG):
| Run | Zebra | Gorilla | Elephant | Reached |
| --- | --- | --- | --- | --- |
| before (l8-11-ledge high seg 2) | 1 | 2 | 3 | elephant |
| high A seg 1 (interim, lane kit) | 1, then **P1 softlock 3/4** | - | - | zebra |
| high A seg 2 | 1 | 3 | - | gorilla |
| high B seg 1 (stray fix, lane kit) | 1 | 3 | - | cleared-gorilla |
| high B seg 2 | 1 | 3 | **1** (entered at 32 HP, missed the lane kit; swipe) | elephant |
| low C seg 1 (final) | 1 | 0 at 480 s | - | gorilla |
| high D (final) | - | - | - | monkey (slow run, 595 s pool limit) |
| low E seg 1 (final) | 1 | 5 (cleared) | **0** (entered 100, cleared in ~12 s, one swipe) | boarding |
| low E seg 2 (final) | 1 | 4 | - | gorilla |
No zebra softlock after the stray fix (4 zebra fights, all cleared or still fighting).

## Rows
- `QA_ACCEPT_ROOT=test-results/accept-el3 npm run qa:accept -- --level L8 --skip-browser` (final code): `0 fresh failing rows;
  10 incomplete`, L8-06 PASS, others NOT CHECKED (same as main). Note: the interim lane-kit build (kit spawned at gorilla clear)
  failed L8-06 high (bounded reach 0 % for #510 west of the yard wall at tick 71880): the extra entity shifted later pool ids and
  wave timing. The final kit spawns only for a hurt courier at the engagement, and the row is back to PASS.
- `node --import tsx/esm tools/qa/threat-audit.ts --levels L8`: `skilled complete, passive tick-budget, 0 passive flags`; only
  fail flag PARTIAL_LEVEL_SELECTION.
- `npx tsc --noEmit` clean; eslint on changed files clean. No test added (budget full; the probe is the receipt).

## Open
- **Elephant browser target only partly measured**: 1 high segment (before the final rest-beat placement: 1 death) and 1 low
  segment (final: 0 deaths). Most 480 s segments now end in the gorilla house (3-5 gorilla deaths per segment in these runs, above
  the l8-11-ledge result of 2): the gorilla is now the main cause of L8 browser deaths again and the reason the elephant is rarely
  reached. A faster measurement needs a resume-at-`cleared-gorilla` entry for the playtest driver.
- P2 `enemy-frozen #400 in chase 9.7 m` at (44.4, 32.6), low E seg 1, before the zebra fight engaged (zebra outside its gate in
  phase 0, gate not armed); not investigated.
