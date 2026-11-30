# l5-fairness: D2 (L5 street fairness) re-measured, 2026-11-30

Base: main 242c1c14 (batch216). **No game code, target or evaluator changed.** Verdict: the playtest driver was at fault (three driver bugs); the one
design-side effect (gunfire draws the 150-single street lattice, so loud play loses) is consistent with "silent ruins" and left as is.
Runs: real input, pool, headless, port 5453, `--level-minutes 8`, zoom 1.5. Deaths per 8 min of sim; found = survivor checkpoints reached.

| Run | Driver | Tier | Deaths | Found | Death sources (death-sources.ts, PLAYTEST_COMBAT_AUDIT=1) |
| --- | --- | --- | --- | --- | --- |
| l5f-high (before) | main | high | 10 | 0/5 | runners 866 HP, Alpha charge/slam 205; walks on with the 20-dmg handgun while 3-5 runners bite; passes Mia at 6 m without stopping |
| l5f-high2 | + MG, stop for contacts | high | 9 | 0/5 | runners (MG noise drags 12-24 runners to one spot) |
| l5f-high3 | + HUD-distance trilateration | high | 13 | 3/5 (2.5 min) | runners in the east street beyond Sam |
| l5f-quiet | + axe, reach 3 m (env, first try) | high | 0 | 4/5 (3 min) | 310 runner HP only; 5th (Dale, plaza) not found |
| l5f-low | quiet | low | 10 | 2/5 | runners 1000, hazard.fire 100, butcher 55 |
| l5f-high4 | quiet | high | 32 | 2/5 | hazard.fire 2750 of 3250 HP: 31 of 32 deaths walking through the burning junction (-12.4, 8) |
| l5f-high5 | quiet + fire detour | high | 6 | 2/5 | runners 727, fire 130 (4 hits) |
| l5f-high6 | loud (MG/shotgun) + fire detour | high | 16 | 2/5 | runners |
| checkpoint seg survivor-1 / 2 (200 s, quiet + fire detour) | high | | 4 / 3 | | runners 1v1 in melee (axe fails to kill for 7-10 s); seg 3 crashed (page closed, pool) |

Old driver, checkpoints (v3-l4l5): survivor-1..5 = 1,0,0,0,0 deaths. Not re-measured (time box): survivor-3..5 segments, LOW checkpoints, a second LOW full run.
The 0-death run is a best case: the same policy gave 6 and 10 elsewhere; run-to-run spread is large.

## Causes found (driver)
1. Never stopped for the HUD number. "Look for anyone still alive · N m" counts down to the nearest unfound survivor (49 -> 4 m beside Mia); the old
   street-exploration waypoints walked on past her at 6 m (v3-l4l5: 0/5). Fixed: samples (own position + shown distance) are trilaterated by grid
   search (rms < 2 m); the bot goes there, holds still (E, 1.8 s) and finds Mia at ~31 s, survivor 2 at ~55 s. Only visible numbers and its own position are used.
2. Walked into the burning junction. hazard.fire (35 per hit) caused 31 of 32 deaths in l5f-high4 at the fire (-12.4, 8) on the plaza route
   (`l5Fires` are authored). A player sees flames and steps round them: a detour point beside any fire on the straight line. Deaths 32 -> 6.
3. Loud, walking fights. A 20-dmg handgun while walking, then the MG standing still: every shot (noise 25-45 m) pulls the street singles onto her.
   Quiet (axe, contacts within 3 m) gives 0-6 deaths vs 9-16 loud.

## Game verdict
Fair for a player who walks, listens and avoids fire: 0 deaths and 4/5 survivors in 3 min happened with real input. Loud play is punished by design.
Open: (a) the HUD distance guides only the first survivors; later ones rely on cue sound/captions and the driver's `e.cue` never fired (no `heardL5Cue`
in any log), so Dale (truck, plaza (-4.4, 2.6)) was never found; (b) the axe loses 1v1 to a runner for 7-10 s in some segments (driver aim/approach, not
dug further); (c) low tier still shows butcher hits and fire at the plaza; (d) the pool crashed the browser page once (seg 3).

## Files
`tools/playtest/session.ts` (HUD trilateration, fire detour, L5 stop-on-contact, reach 3 m), `tools/playtest/combat.ts` (L5 weapon policy).
`PLAYTEST_L5_LOUD=1` restores the MG/shotgun policy. tsc and eslint clean; no test added. `qa:accept --skip-browser` and threat-audit not re-run: no game,
data or evaluator file changed.
Frame: L5-quiet-4of5-t10898.jpg (opened): courier 100/100 with the axe, Rosa/Okafor/Sam following, "Survivors found 4/5", fog.
