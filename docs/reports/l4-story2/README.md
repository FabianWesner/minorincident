# L4 story clarity, siren consequences, squad Bravo, frozen civilians (lane l4-story2, 2026-12-17)

PO (verbatim): "L4 - Storyline is somehow missing. Why do I need to get the key first... as a user I don't understand that sequence. Then I need to ring the sirene, which makes sense, but it must have consequences, like sirene is actually ringing (it's not at the moment; the actual sirene rings when I got the MP) and ideally this also calls new soldiers."
PO (verbatim, screenshots of four civilians frozen side by side in the same half-crouch): "There is a Yoga group of peds just watching.... something is wrong here."

## 1. Story: every leg says why when it starts

The three beats stay (key, siren, cellar). No reorder was needed: the confusion was missing reasons, so each step now gives one when it starts (radio line plus objective text).

| Step | Objective text | Line when it starts (id: text) |
| --- | --- | --- |
| `quartermaster` (MG pickup) | Report to the quartermaster | `L4.alarm`: "Contact, all sides! This camp won’t hold. Your shelter is Kessler’s cellar, and it’s locked. The only key is in the armoury truck behind the town hall. Get it!" |
| `key` | Get the key to Kessler’s cellar from the armoury truck | (key taken) `L4.key`: "That’s the key to Kessler’s cellar. Harbor Street is crawling with them. Get to our Lakeshore post: the siren there will pull them off your way." |
| `post` | Get to the siren control at the Lakeshore post | at the post before it is armed (4 m), `L4.post`: "Courier, stay alive! The crew is still powering up the siren." |
| `siren` | Sound the siren to pull the horde to the town hall | `L4.siren-armed`: "Siren has power! Sound it, courier: it pulls them to the town hall and clears your way to the cellar." |
| `hide` | Run to Kessler's cellar via Lakeshore, Metro Road and Harbor Street | (siren sounded) `L4.siren`: "Siren’s up, they’re turning to the town hall! All units, fall back! Courier, run for the cellar!" then `L4.break` (+3 s, unchanged route line), `L4.squad` (+5 s): "Bravo here! We heard the siren. Coming in at the far end of Harbor Street: we’ll cover Kessler’s door." and `L4.squad-in` (in position): "Bravo in position outside Kessler’s. Bring them to us, courier!" |

Bug fixed on the way: sounding the siren radioed `L4.siren` and then `L4.fallback` on the same tick, so the subtitle showed only "All units, fall back!" and the siren line was never read. With the siren as the cause, the siren line now carries the fall back itself.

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

Five seconds after the siren, four riflemen (the shared army soldier spawn, `armySoldier()` in war/population.ts, same stats as the army) come in on foot from the west end of Harbor Street (-81, -38.6). They run, shooting on the move, to posts short of Kessler's cellar ((-58, -36.6), (-60.5, -38.8), (-57.5, -41), (-62.5, -41.6), facing back up the street), then hold and fight with the shared ally AI. Radio and HUD announce the call and the report in position. They are not in the army's lines, so the collapse director, the pockets and the retreat never move them. They count as soldier kills and as allies for the tank's blast clearance. Zombie counts and stats are unchanged.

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

## Numbers

`npx tsx tools/qa/acceptance/levels/L4/opening-run.ts 1,2` (complete bot, real input; runner; includes the civilian fix). It now also reports the squad.

| seed | outcome | sim time | deaths | key leg att/min, near-10 m | post | hide leg s, att/min, near-10 m | siren lured, near horns +0 → +10 s | squad called / in position after siren, shots, kills, alive at end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | complete | 183.9 s | 3 (all on the escape run) | 21.3, 0.79 | 31.1 s | 97.7 s, 78/min, 0.82 | 21, 13 → 26 | 5.0 s / 11.4 s, 99, 4, 0/4 |
| 2 | complete | 181.6 s | 2 | 35.7, 0.89 | 26.5 s | 77.4 s, 45.8/min, 0.93 | 27, 16 → 13 | 5.0 s / 11.4 s, 103, 2, 1/4 |

Both seeds are inside L4's 2:00-4:30 band with deaths ≤ 6. L4-13 (hide leg ≥ 3/min, near-10 m ≥ 50 %) holds. Without the civilian fix (local, first pass), seed 1 was 163.7 s with 1 death, hide leg 44/min and 0.90, and the squad 3/4 alive (80 shots, 5 kills). The civilian fix changes who the horde chases, so the timeline shifts.

Squad Bravo mostly falls before the courier reaches the cellar (the collapse group at the west street edge comes in behind it). It fights: 99-103 shots per run. Whether it should survive longer to cover her arrival is a design call (no stat changes were allowed).

## Threat audit L4 (`npm run qa:threat:remote -- --levels L4`)

- Before (main bf655b759): 0 fail flags. Skilled complete, passive tick-budget. First breach 43.4 s with 37 alive, peak alive 55, first attack 10.6 s (hold runs). Copy: scratchpad `l4s2/threat-before/`.
- After: see the report below this section (filled in when the run finished).

## Tests run

- `npx tsc --noEmit -p .`: clean. eslint on all touched files: 0 errors (1 old warning, ledger.ts). prettier on new files.
- Local focused, 1-2 workers: `tests/engine/l4-siren-squad.test.ts` (new, 3 tests: audio triggers, story lines, siren → squad in position ≤ 20 s and shooting) + `level-audio`: 16/16. Civilian tests `civilian-fear`, `civilian-threat-reaction`, `npcs`, `refuge-ownership`, `shared-correctness`, `shelter-placement`: 36/36.
- Runner bundle: invariant `civilian-cower` (nightly) 1/1. Focused `l4-siren-squad`, `l4-opening-flush`, `l4-escape-fires`, `l4-collapse-stalls`, `infected-doorways`, `refuge-ownership`, `l4-actor-state`, `level-audio`, `level-view-config`, `level-views`: 25/25. `opening-run` seeds 1-2 complete.
- `npx tsx tools/qa/acceptance/check-doc.ts`: 20 target rows, 0 mismatches. docs/qa/level-acceptance.md L4 step table and L4-19 are updated with the PO's 12-17 text.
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
4. **Squad Bravo.** 5 s after the siren, four national-guard riflemen enter at the west end of Harbor Street (x ≈ -81) and run to x -57..-63 short of the cellar. They face east, aim and fire, and do not walk into walls. Toasts "Squad Bravo inbound …" / "… in position on Harbor Street".
5. **Frozen civilians.** At L4 seed 1, step hide, near edge-in-4 (-58, 35) around tick 10919, and in the plaza during the war: no group of civilians crouches side by side while infected are within 15 m. They run to a door or the map edge; any crouch poses are out of phase.
6. **Story pass (fresh save).** Read each radio line as it starts: key reason, siren reason, the "crew powering it" line if you reach the post early.
