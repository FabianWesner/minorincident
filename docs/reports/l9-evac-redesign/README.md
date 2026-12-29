# l9-evac-redesign — L9 bridgehead hand-off (PO 2026-11-30)

PO (PROD, verbatim): "This scene is absolutely horrible gameplay. I'm somehow stuck, I cannot move the car anymore. I can leave the car
and fight, but I have no chance, and it's also not clear for how long I need to do it. That should be completely reconsidered and
re-implemented, this part. It is absolutely horrible." Add-ons: "I also cannot re-enter the car easily." / "Also, the whole yellow bus is
unclear what that means. I can see the bus, but the bus is not doing anything. So what's the gameplay here?"

## What the scene was (L9 step `evac-point`, bay x 443–484 before the bridge gate at x 472)

Screenshot = the evacuation bay: APC nose on the red-white bridge-gate wall, yellow ring = evacuation radius, school bus parked behind,
HUD fragment "Sch… 2 s" = `School bus lining up a ram · dodge now! 2 s`.

Old flow (`LevelNineDriving.evacuate`, `holding()`):
- The APC was locked (`holding` brakes it) from the moment it stopped in the bay until **every** survivor was in a truck **and** the corgi
  and Sam were seated back in the APC. There was no upper bound: survivors waited seated while infected stood near the door, the corgi
  had to reach the passenger door (impossible with the door against the wall), the hug beat waited for both. HUD after 30 s:
  `Defense complete · 2/4 at the trucks` with no time at all → "stuck, cannot move the car, not clear how long".
- The hatch did not open in the bay (`hatchOpen` was left `false` from driving), so the HUD's "shoot from the hatch" was impossible; the
  only action was E = climb out on foot into the pack ("I can leave the car and fight, but I have no chance").
- Reinforcement waves of 8 every 6 s for as long as the hold lasted (passive probe: 82 infected within 15 m of the APC at +120 s).
- Re-entry only at one 2 m disc at the driver door (`doorX`, one side). Door against the wall/soldiers → no way back in.
- The bus followed the APC into the bay, parked 4.5 m behind it, did nothing, and still wound up rams ("dodge now!") at a car that
  could not move.

Native before/after (tools/qa/diag/l9-evac-hold.ts, seed 1, L9 complete bot to the bay):

| Case | Before | After |
|---|---|---|
| Bot driver (low/high) | hold 30 s, then gate; 0 deaths | hold 25 s (fixed), 0 deaths, 4/4 survivors, drives 80 m on |
| APC nose on the wall (SETUP=wall), player climbs out, walks 10 m away, returns to the **rear** and presses E | never re-entered; **died at +33.9 s** on foot; the reload restarted the hold (`Hatch defense 26 s · 0/4`) | **re-entered at +9.6 s** from the rear, 0 deaths, 4/4 saved, drove through the opened gate (130 m) |
| Passive at the wall | bus ram telegraph on a parked APC; 70+ infected around the hull by +70 s | `Guards stopped the infected bus at the gate`; 2 authored packs only |
| HUD | `Cover the survivors · Hatch defense 30 s` → `Defense complete · 2/4` (no time) | `Hold the bridgehead · gate opens in 0:18 [■■■■■■■···] · 3/4 survivors at the trucks · shoot from the hatch · E climb out` (on foot: `fight by the APC · E next to it to get back in`), then `Gate open · drive onto the bridge` |

Raw logs: scratchpad `l9-evac-redesign/` (before-*.txt, after-*.txt, evac-after-*.txt).

## New design

1. **Fixed countdown, the whole beat.** Driving into the ring (any speed) or stopping anywhere in the bay starts a 25 s hand-off
   (`l9Course.evacuation.defendTicks` 1800 → 1500). The APC brakes to a scripted stop; the hatch opens. At 0:00 the bridge gate opens and
   the APC is free, whatever happened: seated stragglers transfer to their truck, walkers finish their walk visibly, the corgi and Sam
   climb in at once (`release()`). The countdown never stretches; a retry still keeps progress from the 2nd death (r43 fail-forward).
2. **What to do is on the HUD.** One line: action, time with a bar, survivors at the trucks, and the input (hatch vs on foot). Losses and the
   bus stop are called out for 4 s.
3. **Fair way to do it.** Hatch open with the stall's boarder spacing (one climber per 5 s); the guard fan covers the door. Survivors wait
   inside for a clear door at most 8 s (`doorWaitTicks`), then run (6 m/s) to the trucks; from 15 s the last ones sprint straight
   (`fallbackTicks`). Rosa's goodbye with the corgi is skipped while infected are within 15 m. Reinforcements: two authored packs of 5 at
   +5 s and +14 s (was 8 every 6 s). Zombie stats unchanged.
4. **The bus has an ending.** When the hand-off starts, the chasing bus brakes 14 m before the evacuation gate and the guards shoot it to a
   burning wreck where it stands (no blast near the courier); its infected spill out as part of the hold. HUD: `Guards stopped the infected
   bus at the gate`. No ram windup/"dodge now!" while the APC is held.
5. **Easy re-entry.** The mission APCs (L9 crossing, L8 escape) take E from anywhere within 2 m of the hull (`Vehicles.hullEntry`), either
   side or end; the E prompt shows there too. Standing still at the door still boards on its own.
6. **Never stuck leaving.** After the gate opens, a driver holding the gas whose hull has not moved 5 m in 2.5 s inside the bay is set free
   by the existing recovery (`pin.bayTicks` 150, was the global 11 s).

Files: `src/sim/missions/LevelNineDriving.ts`, `src/data/l9.ts`, `src/sim/vehicles/Vehicles.ts`, `src/sim/outbreak/Outbreak.ts` (grab
release at the door-wait end instead of the old defend end), `tests/engine/vehicles.test.ts` (existing L9 tests updated to the new design,
re-entry-from-behind check added inside the existing hatch test; no new test()), `tools/qa/diag/l9-evac-hold.ts` (probe).

## Rows (native, after; before had the same 0 failing rows)

`qa:accept --level L9 --skip-browser`: low 0 failing rows, high 0 failing rows (18 incomplete = browser clauses, as before); checkpoint
restores crossing-start / mid-crossing / evac-point / bridge / outskirts-approach PASS on both tiers. L9-15 ledger 4/4 (low completeAt
9574, high 9588). `threat-audit --levels L9`: L9 skilled + passive complete, 0 passive flags (the one fail flag is L8-04 "not measured",
partial level selection).

7. **Honest E prompt.** The HUD's vehicle hint said `E · Back inside the APC` at the open hatch (E actually climbs out) and
   `E · Open the hatch` whenever the APC stood still (E did nothing). It now says `E · Climb out and fight` during a hold and nothing
   otherwise (`src/ui/Hud.ts`).

## Browser (real input, pooled headless GPU, port 5469/5470)

- **HIGH, live session** (`tools/playtest/live.ts --level L9 --quality high --step --l9-bay-prefix`, `L9_PREFIX_X=428`: native complete
  InputFrames until the APC is ~40 m short of the gate, then only my keyboard input). I drove into the bay and ended nose-on against
  the red-white bridge-gate wall exactly like the PO's screenshot. Frames: `high-01-handoff-start` (HUD `Guards stopped the infected bus
  at the gate · Hold the bridgehead · gate opens in 0:25 [■■■■■■■■■■] · 0/4`, courier at the hatch), `high-02-climbed-out` (E → on foot
  between hull and wall), `high-03-on-foot-rear` (walked 7 m away behind the hull, survivors walking out), `high-04-back-in-hatch` (E
  from behind the rear wheel → back in the hatch at 0:19, first press), `high-05-handoff-mid` (0:12, 4/4 at the trucks, guards firing),
  `high-06-gate-open` (0:00 → `Gate open`, trucks pull out, Sam's line), `high-07-driving-off` (APC off the wall onto the bridge; the
  Mega/collapse beat followed normally). Deaths 0, HP 100, 4/4 survivors, APC never stuck.
- **LOW, live session**, same prefix: stopped nose-on against an evacuation truck inside the ring. `low-01-handoff-start` (prompt now
  `E · Climb out and fight`), `low-02-handoff-mid` (0:13, 3/4), `low-03-gate-open-driving` (APC reverses off the truck and drives to the
  bridge). Deaths 0, HP 100, 4/4 survivors.
- **HIGH, scripted driver from `evac-point`** (`npm run playtest -- --checkpoints evac-point --session-seconds 120`): level finished
  (crash + crawl + handover to L10), deaths 0, max no-progress 6.7 s. The driver never fires from the hatch (`attacks: {}`), and 3/4
  survivors were bitten: the cost of not shooting is visible on the HUD (`Dale was bitten · …`) but the gate still opens at 0:00.
- **HIGH, scripted driver from `mid-crossing`**: never reached the bay in 180 s: it pressed only `S+D`/`S+A` route-recovery keys (305
  times, never W) with the APC's rear against the parked police van at (446, -71). Native repro from that exact pose with W held
  (`tools/qa/diag/l9-bay-pin.ts`) drives into the bay in 9 s and through the whole hand-off; with S+D held it circles. This is the
  playtest driver's recovery loop, not a game jam (open item for the driver tool).

Frames (all 10) and logs: scratchpad `l9-evac-redesign/frames/`, `browser-high-evacpoint/`, `browser-high-midcrossing/`; the in-repo copy
`docs/reports/l9-evac-redesign/handoff-high.jpg` is git-ignored (images stay out of git).

## Open

- Survivor losses with a passive courier: 1 of 4 in native passive probes, 3 of 4 with the non-shooting scripted driver; 0 with a
  shooting player (native complete bot 3 seeds/tiers, both live sessions). A longer door wait (14 s) did not help (3/4 even for the
  shooting bot) and was reverted. If the PO wants survivors safe regardless, the next lever is a guard post on the door→truck lane.
- Playtest driver: `vehicleRouteRecovery` can loop reverse-only against a wreck (see above).
