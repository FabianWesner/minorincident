# L4 story clarity, siren consequences, squad Bravo, frozen civilians (lane l4-story2, 2026-12-17)

PO (verbatim): "L4 - Storyline is somehow missing. Why do I need to get the key first... as a user I don't understand that sequence. Then I need to ring the sirene, which makes sense, but it must have consequences, like sirene is actually ringing (it's not at the moment; the actual sirene rings when I got the MP) and ideally this also calls new soldiers."
PO (verbatim, screenshots of four civilians frozen side by side in the same half-crouch): "There is a Yoga group of peds just watching.... something is wrong here."

## 1. Flow and story (PO decision 2026-12-17, binding)

PO (verbatim): "L4 Let's do this: Pick up MP. 30s of free fighting. The situation gets worse. 1. Checkpoint: ring the sirene (which lets solidiers arrive and support the fight) 2. Get the key (put it to the bottom right side of the map, so the user needs to walk and fight more Zombies on the way 3. Cellar".

Each step gives its reason in the radio line that starts it.

| Step | Objective text | Line when it starts (id: text) |
| --- | --- | --- |
| `quartermaster` (MG pickup) | Report to the quartermaster | `L4.alarm`: "Contact, all sides! Courier, you have a gun now: fight with us! Hold them off!" |
| `hold` (~30 s, no ring) | Hold out: the camp is under attack | `L4.worse` at +18 s: "More of them on every street! We can’t hold this for long!" (the breach and Alpha lines also land in this window) |
| `siren` (armed +30 s; checkpoint `line-break` at the post) | Ring the siren: it calls the reserve and pulls the horde away | `L4.siren-armed`: "Courier! Ring the siren at our Lakeshore post: it calls in the reserve and pulls the horde to the town hall. Go!" |
| `key` (truck at the south-east end of Lakeshore, (70, 43.3); checkpoint `key`) | Get the key to Kessler’s cellar from the abandoned armoury truck | On ringing: `L4.siren`: "Siren’s up, they’re turning to the town hall! All units, fall back!". At +3 s `L4.break`: "Courier, your shelter is Kessler’s cellar, and it’s locked. The key is in our armoury truck, abandoned at the east end of Lakeshore. Get it!" At +5 s `L4.squad`: "Bravo here, we heard the siren! Coming in along Lakeshore to cover you, courier!" In position, `L4.squad-in`: "Bravo in position at the Lakeshore post. We’ve got your back!" |
| `hide` | Run to Kessler's cellar via Metro Road and Harbor Street | `L4.key`: "You have the key! Kessler’s cellar is at the far end of Harbor Street: Metro Road north, then west. Run!" |

- If the army's beats finish before the siren: `L4.break-early`: "The army is pulling out! Ring the siren at the Lakeshore post, then get the cellar key. Keep moving!"
- The key route passes the existing Lakeshore street groups at (45, 44) and (58, 44). A new heavy group (index 22, `[79, 48.5, 4, 0, 'heavy']`) comes off the east edge at the truck.
- Bug fixed on the way: with the siren as the cause, `L4.fallback` no longer replaces the siren line on the same tick.
- The cellar, its door and the end scene are untouched (compatible with Astra's shared cellar on lane/astra-13).

## 2. The siren really rings, and only when she sounds it

- Cause of "the actual sirene rings when I got the MP": the MG pickup started the base alarm, a slow 6 s 420-640 Hz rise and fall (a siren wail) for 24 s, plus the `vehicle.siren` police siren as the cue of `l4.war`. The siren interaction only re-sounded that same base alarm (`retrigger`).
- Now:
  - The MG pickup sounds a short camp klaxon: a fast 0.8 s 460-590 Hz warble, 14 s plus a 6 s fade. L4-03 (klaxon and attack on the pickup tick) is unchanged.
  - The air-raid wail (9 s sweeps, 180-540 Hz, positional from the town-hall horns at (-21, -18.5) plus a quiet bed) starts on `l4.siren` only. It holds 23 s, fades over 4 s and matches the 25 s lure.
  - Shared change: `LevelAlarms` in src/audio/BaseAlarm.ts holds the base klaxon plus an optional level siren (`AudioViewConfig.siren`). The `BaseAlarmTuning.retrigger` field is gone. The police-siren one-shots are removed from L4's event cues.
- Visual cue: new `src/levels/L4/views/sirenBeacon.ts`. A civil-defence pole at (-21, -21.3) on the town-hall pavement (behind the lure's half circle) carries four horns and a red beacon. While the siren sounds, the dome flashes at 2 Hz, two light blades turn (hidden under flash reduction) and a red strobe pool lights the pavement. It goes dark when the lure ends or she is in the cellar.
- HUD: a toast "Siren on — the horde turns to the town hall" (5 s), and the objective line reads `… · siren on 0:23` while it pulls.
- The infected turning toward it is the existing lure. Measured in the runs below: 21-27 lured, and bodies within 12 m of the horns went 13 → 26 (seed 1) at +10 s.

## 3. Consequence: the siren calls squad Bravo

- 5 s after the siren, four riflemen (the shared army soldier spawn `armySoldier()` in war/population.ts, same stats as the army, shared ally AI) come in on foot along Lakeshore from (24, 47).
- They run, shooting on the move, to posts round the siren post at (-1, 29.5), (-7.5, 29), (0.6, 34.1) and (-6, 36.5), clear of the fire spot (-11.5, 33). There they hold, facing the plaza, and fight beside her.
- They report in when every man has finished his run: 13.6 s after the siren in the unit test (`l4-siren-squad`, ≤ 20 s).
- The collapse director, the pockets and the retreat never move them. They count as soldier kills and as allies for the tank's blast clearance.

## 4. Frozen "yoga group" civilians (shared fix, src/sim/outbreak/Outbreak.ts)

Root cause (headless seeds 1-2, the PO's group = #44/#48 near edge-in-4 at step hide):

1. `hearGunfire()` parks calm civilians near army gunfire at a hide spot 2-6 m away (`panic.haven.cower`). Nothing ever drops it.
2. With an infected within 15 m, `shelterCower()` holds `npc-cower`.
3. When `perceive()` flips them to flee, `fleeHaven()` finds them already at the spot and sets them calm and cowering again.
4. They loop alarmed → cower on the spot until bitten. Infected treat cowering people as quiet, so the group just "watches".

A whole group got its spots from one burst of gunfire, and every cower started on the same tick, hence the identical poses.

Fix:

- `runFromHide()`: with a live infected within 15 m, a person at a gunfire hide spot drops it and flees through the ordinary refuge choice (a refuge door or map edge away from the infected; straight away when none is free). The same applies to a doorstep whose entry stalled more than 1.5 s past its entry time.
- Each cower clip's start is phase-shifted per person (0-0.75 s).
- Allies, survivors and pets are exempt.

Before the fix, seed 1 had 9 civilians frozen more than 2 s with an infected within 15 m (longest 22 s) and 6 sharing one cower start tick. On the unfixed code, the invariant below reports 41 offenders.

New nightly invariant `tests/qa/invariants/civilian-cower.test.ts` (L4 seed 1 complete bot): no unarmed civilian holds the cower pose in one place for more than 2 s with a live infected within 15 m and a clear flee spot (walkable and visible 3 m straight away), and at most 2 people share one cower start tick. Exempt: doorstep waiters whose entry is due within 1.5 s. **PASS** on this branch.

## Numbers (new flow)

Command: `npx tsx tools/qa/acceptance/levels/L4/opening-run.ts 1` and `… 2` (complete bot, real input, Mac). The squad-arrival report was still the old 1.2 m rule in these runs; the unit test covers the final rule.

| seed | outcome | sim time | deaths | hold 30 s: att/min, near-10 m | key leg: s, att/min, near-10 m | hide leg: s, att/min, near-10 m | lured, near horns +0 → +10 s | squad shots / kills / alive at end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | complete | 159.9 s | 1 (Metro Road) | 25.9, 0.75 | 25.2 s, 61.9, 0.98 | 63.5 s, 51, 0.70 | 22, 5 → 14 | 267 / 29 / 2 of 4 |
| 2 | complete | 185.3 s | 2 | 20.0, 0.78 | 39.7 s, 75.5, 0.90 | 74.2 s, 111.5, 0.93 | 21, 5 → 8 | 170 / 19 / 0 of 4 |

- Time band 2:00-4:30 holds: measured 2:40 and 3:05. Expected length is now about 2:30-3:15, recorded in L4's feel row.
- Deaths are ≤ 6.
- L4-13 holds: hide leg ≥ 3/min, near-10 m ≥ 50 %.

With the earlier interim order (key, then siren), the runner results were: seed 1 183.9 s, 3 deaths; seed 2 181.6 s, 2 deaths; both complete.

## Threat audit L4 (`npm run qa:threat:remote -- --levels L4`)

- **Before** (main bf655b759): 0 fail flags (529.8 s of the 600 s budget). Skilled complete, passive tick-budget. First breach at 43.4 s with 37 alive, peak alive 55.
- **Interim order** (key, then siren, with the civilian fix): 0 fail flags (572.3 s).
- **New PO 12-17 flow: PENDING.**
  - The first try was killed by the 600 s test budget, and a second by the session interrupt. Both times the shared runner was loaded with the batch242 bundle and an architecture job, so stages took 450-470 s against 280-310 s alone.
  - The L4-07 window moved from `step/key` to `step/hold`: the passive courier now spends the 30 s free fight in it. Check its first attack (≤ 10 s) and ≥ 6/min.
  - Run it alone in the TEST phase.

## Tests run

- `npx tsc --noEmit -p .`: clean. eslint on all touched files: 0 errors (1 old warning, ledger.ts). prettier on new files.
- Local focused, 1-2 workers: `tests/engine/l4-siren-squad.test.ts` (new, 3 tests: audio triggers, story lines, siren → squad in position ≤ 20 s and shooting) + `level-audio`: 16/16. Civilian tests `civilian-fear`, `civilian-threat-reaction`, `npcs`, `refuge-ownership`, `shared-correctness`, `shelter-placement`: 36/36.
- Runner bundle: invariant `civilian-cower` (nightly) 1/1. Focused `l4-siren-squad`, `l4-opening-flush`, `l4-escape-fires`, `l4-collapse-stalls`, `infected-doorways`, `refuge-ownership`, `l4-actor-state`, `level-audio`, `level-view-config`, `level-views`: 25/25. `opening-run` seeds 1-2 complete.
- `npx tsx tools/qa/acceptance/check-doc.ts`: 20 target rows, 0 mismatches. docs/qa/level-acceptance.md L4 step table and L4-19 are updated with the PO's 12-17 text.
- Architecture guards: two runner attempts crashed in the vitest worker at `level-no-self-id.test.ts` (`Worker exited unexpectedly`, an infra/memory crash, not an assertion) with a plain `npx vitest run tests/shared/architecture`. **Pending**: run them via `--project architecture --project architecture-fixtures` with `NODE_OPTIONS=--max-old-space-size=6144`, as the batch bundle does.
- **Fingerprints pending.** The civilian fix is shared sim behaviour (Outbreak), so every level with outbreak civilians may change, not only L4. Re-record in the TEST phase.

## For the TEST phase

- Fingerprints: all reachable levels (shared Outbreak change), L4 by design.
- Full suite + architecture guards (seams: `AudioViewConfig.siren` added, `BaseAlarmTuning.retrigger` removed).
- Acceptance L4 (L4-03, L4-07, L4-13, L4-19), `qa:threat` L4.
- Other levels' civilians: check that no scripted civilian scene relies on a gunfire hide spot or a stalled doorstep (L5/L6 shelters use survivors, which are exempt).

## Browser QA needed

1. **L4 audio (HIGH, zoom 1).** Take the MG at the quartermaster: a short, fast warble from the camp speakers for ~20 s, no slow wail and no police siren. Sound the siren at the Lakeshore post (seed 1 ~tick 4700, `l4.siren@78 s`): a slow air-raid wail, loudest near the town hall, audible on the escape route, fading out at ~27 s. Captions read "Siren wailing".
2. **Siren pole at the town hall (-21, -21.3), HIGH then LOW, zoom 1 and 1.5, WebGPU and WebGL2.** Pole, horns and dome read clearly. Nothing clips the town-hall facade (z -22.12), the trash bin (-24, -19.2) or the steps. While the siren sounds, the dome flashes, the blades turn, and a red strobe pool shows on the pavement. Dark after the lure. With flash reduction on, no blades. Lured infected gathering at the horns do not stand inside the pole.
3. **HUD.** Toast "Siren on — the horde turns to the town hall". The objective line reads "Run to Kessler's cellar … · siren on 0:2x". The subtitles show `L4.siren`, then `L4.break` and `L4.squad`, each readable (no line skipped).
4. **Squad Bravo.** 5 s after the siren, four national-guard riflemen come west along Lakeshore from x ≈ 24 to the posts round the siren post (-7.5..0.6, 29..36.5). They face the plaza, aim and fire, and do not walk into the planter (-3, 31), the bench (-4, 33.8) or the light-tower mast (-1, 23.4). Toasts "Squad Bravo inbound — they hold the Lakeshore post with you" / "Squad Bravo in position at the Lakeshore post".
4b. **Armoury truck at the south-east end of Lakeshore (70, 43.3), HIGH/LOW, zoom 1/1.5.** It reads as an abandoned military truck in the parking lane, clear of the lamp (64, 42), the Kessler/pharmacy shop fronts (z 40.3) and the lake-side lamp and tree (68, 52.4) / (70, 52.6). The key ring at (70, 46.3) is visible and reachable. The route there from the post (Lakeshore east past Metro Road) has infected on it, including the heavy group off the east edge.
5. **Frozen civilians.** At L4 seed 1, step hide, near edge-in-4 (-58, 35) around tick 10919, and in the plaza during the war: no group of civilians crouches side by side while infected are within 15 m. They run to a door or the map edge; any crouch poses are out of phase.
6. **Story pass (fresh save).** Read each radio line as it starts: key reason, siren reason, the "crew powering it" line if you reach the post early.
