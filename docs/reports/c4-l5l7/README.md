# c4-l5l7: real-input QA sweep L5-L7 (head a0df2e53, 2026-11-28)

Method: `tools/playtest/play.ts --levels Lx --quality high|low --zoom 1.5 --capture-zooms 1,1.5 --no-skip --level-minutes 8`, mortal, one browser, ports 5431/5432. Plus one L5 high god-mode run (`--immortal`, 10 min cap) to try to reach hiding places. Raw captures stay in `test-results/playtest/c4-*`. Every cited frame was opened. The driver is a generic bot, so deaths are a fairness signal, not the native complete-policy ledger.

## Numbers

| Run | Deaths | Sim s | Finished | Objective at end | Issues |
| --- | --- | --- | --- | --- | --- |
| L5 high | 9 | 471 | no | Look for anyone, 0/5 found | P3 cap |
| L5 low | 7 | 477 | no | 0/5 found, 47 m | P3 cap |
| L5 high god mode | 0 | 128 | no | 0/5 found | P0 cannot-finish 91 s (tick 7655), P2 stuck x2 |
| L6 high | 17 | 473 | no | Rejoin Marcus 20 m | P2 stuck 32 s no marker, P3 cap |
| L6 low | 17 | 480 | no | Cover the retreat 239 m | P2 stuck, P3 cap |
| L7 high | 5 | 477 | no | Bring the group to the corridor, 252 m | P1 ally-passive x2, P2 enemy-frozen |
| L7 low | 1 | n/a | yes (reached the bus, departure step, tick 13254) | level result loaded | P1 ally-passive |

## Rows

| Row | Verdict | Numbers | Evidence | P-note |
| --- | --- | --- | --- | --- |
| L5-03 | FAIL | clump of ~12 infected at tick 3680, queue of 8 plus ~30 minimap dots at tick 7655 (limit: group <= 3) | c4-L5-high-immortal captures 3680, 7655 | none |
| L5-07 | P | 0/5 found in 3 real-input runs | c4-L5-high cap frame, immortal 7655 | driver is not a muted player; blocked by L5-03 clumps |
| L5-11 | P | heroine opaque in fog on 5 frames (PASS); bus not reached | c4-L5-high t8127, t10838 | second clause needs a run that reaches the bus |
| L6-01 | P | ~24 occupants seated/lying with bars, no gun seen; idle time not measured | c4-L6-high t12 | PO: L6 good |
| L6-08 | P | bars visible on all followers; speed not measured | c4-L6-high t10846, t16274 | PO: L6 good |
| L6-11 | P | 17 deaths high and low, never past retreat | c4-L6-low t13547 | fairness call; generic bot |
| L7-03 | P | blast visible in dark, no white-out; cadence/kills not measured | c4-L7-high t18992 | numeric clauses open |
| L7-09 | PASS | group 24/24 nearby, bars, upright, both tiers | c4-L7-high t18992, c4-L7-low t13569 | none |
| L7-12 | P | heavies look washed/translucent in firelit pile | c4-L7-high 438, 603 | PO: L7 good |

Not reviewed (no evidence from this sweep): L5-02, 06, 09, 10, 12, 14 (never reached a hiding place or the metro: 0/5 found in all runs), L6-02, 04, 06, 09, 12, 14, L7-02, 05, 06, 07, 08, 11 (the low run reached the bus but the end cinematic was not captured; the result frame is the next level loading). These need a tool that reaches the spot (native fixtures), not another bot run.

## Per level

- L5 glitches: street clumps (D1), death loop on the Harbor Books street (D2), driver cannot pass a clump (D3). Stunning? The foggy ash street, awnings, lamps and corgi read well at zoom 1.5; missing: the quiet, lonely search the level wants, because the streets are full of packs.
- L6 glitches: no objective marker for ~20-32 s at the start (HUD "Look around the shelter", D5, probably the intended rest window); 17 deaths (D4). Stunning? Shelter with lamp pools, seated survivors and tunnel with the tracks is atmospheric; the end of the sample frame at low is almost pure black around the courier (readability, P).
- L7 glitches: civilians standing still while an infected bites them (D6), translucent heavies in firelight (D7). Stunning? Yes: burning street, 24 followers with bars, rocket blasts, the bus ending reached on low with 1 death.

## Defect list with repros

1. D1 (L5-03): clumps of 8-12 infected. Repro: L5, high, god mode, follow the objective from the cellar; frame at tick 3680 (street east of the church) and 7655.
2. D2 (fairness): L5 mortal bot dies 9x (high) / 7x (low) in 8 min, 0/5 found; it respawns and dies at the same spot ("A radio crackles above Harbor Street", 15-18 m from the radio; frames t13543, t16260, t21682 are identical). Repro: L5 high mortal, `--level-minutes 8`.
3. D3: L5 god mode run stops with P0 cannot-finish at tick 7655 (infected queue blocks the gap, 91 s no progress). Repro: as D1.
4. D4 (fairness): L6 17 deaths in 473 s on both tiers, "Survivor lost!", infected on the tracks beside the group. Repro: L6 mortal 8 min.
5. D5 (minor): L6 start has no objective marker for 20+ s (P2 stuck-navigating, tick 1238/1239 both tiers).
6. D6 (P1): L7 civilian (calm, hp 32/100) stands still while an infected attacks it for ~4 s: ticks 603/678 high (#68, #65), 624 low (#67). Repro: L7 mortal from the start, first minute at the exit.
7. D7 (glitch candidate): L7 high heavies/bodies look semi-transparent in the firelit pile at ticks 438-603; one infected stays in attack state 5.5 m away without moving for ~5 s (P2 enemy-frozen #75 tick 438).
8. D8 (minor): L7 intro "They're inside!" hint overlaps the objective box (t2 high).
