# L4 opening: MG -> key -> siren -> cellar (lane l4-opening, 2026-12-16)

PO (verbatim): "The beginning of level 4 needs a bit of storyline adjustments. So there are far too many zombies. So the only way for me to survive this is usually to walk outside of the stone wall, which is not what we intended. Do not reduce the number of zombies, this is good. [...] I'm not a big fan of these stone walls anymore. Maybe we can just not have them. [...] the idea is that these are just too many and you need to run away to survive, which is fine."
Decision (verbatim): "No survivor protection here. I like the way that you need that we have two or three different waypoints. The key ID is good, the siren is good. And then going to the cellar is good. Just moving from one place to another is already quite a challenge given so many zombies."
Added mid-lane (verbatim): "Also, when I walk to the cellar, there are zero zombies anymore. It's totally boring, I can't just walk there. Interestingly, the radar shows zombies, but they are somehow locked in a house."

## New flow

| Step | Objective text | Where | What happens |
| --- | --- | --- | --- |
| `ride` | Ride into Fairhaven with the convoy | convoy | unchanged |
| `quartermaster` | Report to the quartermaster | (-23.2, 0.6) | MG, alarm on the same tick (unchanged). Radio `L4.alarm`: the key to Kessler's cellar is in the armoury truck on Harbor Street, behind the town hall. |
| `key` | Get the cellar key from the armoury truck | truck set piece `veh.military-truck` at (-30, -41.6) on Harbor Street, anchor `l4-armoury` (-30, -38.7), 0.8 s; out of the plaza through the north alley (~45 m) | checkpoint `key` at the truck; radio `L4.key` names the army post |
| `post` | Get to the siren control at the Lakeshore army post | anchor `l4-siren` | back through the alley and across the whole plaza (~75 m); ends when the army arms the siren: 45 s after the turn, or when line one falls (radio `L4.siren-armed`); ends at once if already armed |
| `siren` | Sound the siren at the Lakeshore army post | light-tower mast (-1, 23.4), anchor `l4-siren` (-3.5, 24.8), 1.2 s | Sounding it: event `l4.siren`, base klaxon re-sounds, radio `L4.siren`; the lure (below); "Fall back!" if the army still holds (`lineBreak('siren')`), checkpoint `line-break` at the siren control |
| `hide` | Run to Kessler's cellar via Lakeshore, Metro Road and Harbor Street | escape street (unchanged route) | no escape gap any more |
| `bar`, `wait` | unchanged | | |

Siren lure (`l4.opening.lure`): for 25 s, every 1 s, a deterministic 60 % share (by agent key) of the living infected beyond 8 m of the courier and within 70 m of the horns (`l4-siren-horn`, town hall front, (-21, -18.5)) walk to a spread spot at the horns and ignore her; a lured body within 8 m of her is released; all are released when it ends. Alphas, attackers, biters and downed bodies are never lured. The HUD objective line shows `· siren m:ss` while it pulls.

The army's war is unchanged in the background: collapse director beats (line 1 / nests / armour), tank, helicopter, HMG, Alphas, waves, caps and zombie stats. An idle courier keeps all three beat windows; the siren brings "Fall back!" forward when she is fast. If the beats finish before the siren, `L4.break-early` tells her to finish the key/siren, and her line-break respawn is the convoy rally post.

## What was removed

- The military wall/wire perimeter (E26 `l4-wall` slots, the body barriers, the courier's player bounds, the stay-inside bark and HUD toast, `MilitaryPerimeter`/`lineCastings` views), the funnel/vault/breach-mouth routing around it, Alpha wall battering (`chargeWall` now runs to the site and opens it on arrival; `crossBreach` and `batter` removed). Breach sites still "open" (when their Alpha arrives), so the `perimeterPressure` cohorts keep their timing and size. A restore from an older checkpoint clears any saved wall segment (`war/perimeter.ts perimeter()`).
- The `hold` step and its "Hold the X breach · time remaining" HUD text.
- The 75 s escape-street gap (`clearGap`, `inGap`, `offStreet`, `gapUntil`, `escape.gapM/gapS/checkpoint`). The collapse respawn keeps its 15 s distant-ignore window.
- Civilian refuge reachability split by the wall.

## Route pressure (PO "zero zombies on the way to the cellar")

- No gap: nothing is cleared off the route and street groups may spawn on it.
- Collapse: infected within 30 m (`l4.opening.pursueM`, was 7 m) of the courier stay on her instead of being re-tasked to the retreating army.
- Every authored street group (not only heavy/Alpha ones) may swap in for one far (>= 40 m), idle, unseen body when the war fills the cap: same living count, placed on her way.
- The "locked in a house" part belongs to lane g-waves-invariant (rebase after it merges).

## Numbers (complete bot, real input only, `npx tsx tools/qa/acceptance/levels/L4/opening-run.ts 1,2,3`, Mac, final tuning)

| seed | outcome | sim time | deaths | fall back after turn | key leg s / hits landed / per min | post leg | hide leg s / per min / near-10 m share | siren lured / near horns at +0 → +10 s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | complete | 153 s | 0 | 45.2 s (siren) | 13.4 / 8 / 36 | 31.8 s, 0/min | 66.9 / 62.7 / 0.95 | 20 / 5 → 14 |
| 2 | complete | 167 s | 1 (121 s, Harbor St) | 45.0 s | 17.1 / 11 / 39 | 27.9 s, 26/min | 80.6 / 42.4 / 0.96 | 32 / 10 → 15 |
| 3 | complete | 180 s | 2 (67 s war, 142 s Harbor St) | 52.9 s | 14.1 / 13 / 55 | 30.9 s, 60/min | 80.3 / 75.5 / 0.85 | 24 / 8 → 25 |

An infected stood within 10 m of the bot in 63–88 % of the key-leg samples, 70–95 % on the post leg and 85–96 % on the cellar run (L4-13 target ≥ 50 %). Living infected peak 55 (unchanged caps). Earlier iterations: siren available at once → fall back 23 s after the turn and no horde build-up (seed 1); siren armed at the line-1 beat → ~25 s of fighting at the panel (a hold). Final: the army arms it 45 s after the turn.

**Time band:** PO decision 2026-12-16: complete bot 2:00–4:30 (was 4:20–7:40, which assumed a 3-minute hold); measured 2:33–3:00.

## Tests run in this lane

- `npx tsc --noEmit -p .`: clean. eslint on all touched files: 0 errors (1 old warning in ledger.ts).
- `npx tsx tools/qa/acceptance/check-doc.ts`: 20 target rows, 0 mismatches.
- Local, 1 worker, nice 19 (remote queue was blocked ~40 min, local fallback blocked by a GPU reservation): 19 focused files, 69 tests pass: l4-actor-state, level-audio, level-view-config, qa-drivers, collision, l4-opening-flush, l4-collapse-stalls, navigation, l4-escape-fires, convoy-ownership, vault-commit (fixture now places its own wire slot), wave-cursor-resume, refuge-ownership, director-pressure, playtest-marker-ring, level-views, infected-doorways (census window moved to `step/key`), and nightly `war-waves` + `contract` (6 tests, L4 high and low pass: the war-1 armoured body that froze 2.3 m short of the south wire on main has no wire to reach any more).
- **Fingerprints pending** (PO runner rule 12-16: the orchestrator re-records L4 in its merge batch; only L4 behaviour changes, L1–L3 and L5–L10 must stay identical). Determinism two-run check: pending with the same batch.
- Runner job (`opening-bundle.sh`, log /private/tmp/claude-501/s/703325048040/scratchpad/r6.log):
  - `tests/engine/l4-contact.test.ts`: 2 failures on the first pass, both fixed and rerun locally (11/11 by file; the two tests pass): the archetype vault check now places its own wire slot; the old-line stall census skips siren-lured bodies (two bodies standing at their lure spot at the town hall during the 25 s lure, by design).
  - `npm run qa:threat -- --levels L4` (pulled to test-results/qa-threat): **L4-07 step/key PASS** (passive 515 attacks/min, first attack 7.0 s, reach 97.5 %; skilled 54/min), skilled **step/hide 93/min PASS**, breach-west/south cohorts first attack 8.9 s / 6.6 s, first breach at 43.4 s level time with 39 alive (L4-06 ≥ 27).
  - Flags: `step/siren` (a 1.2 s interaction window, 0.02 s in the skilled run) and `UNOBSERVED_PASSIVE_CRITERION_STEP` siren/hide (the passive audit never leaves the quartermaster): the two extra windows were mine and cannot work in this harness, so they are removed; post/siren/hide pressure is measured by `opening-run.ts` (table above).
  - **Open: `wave/breach-north` first attack 51.8 s (G-22 ≤ 20 s, L4-05).** The north breach site opens at 130 s in the passive run, when the plaza already holds the full living cap (55; every war wave from war-3 on admitted 0). Its 4 bodies come from the north approaches (z -20.4) to a stationary courier at (-27.3, -5.3); breach-south (5 bodies) attacked in 6.6 s. Not traced yet: either crowd saturation round a stationary courier or the north sandbag run (z -14.4) plus the reception light tower forcing a detour now that the cohort no longer gets the wall's scripted mouth/inside leg. Needs one trace of those 4 ids (tools/diag) before tuning.

## For the TEST phase

From `npm run test:changed -- --plan`:
- Vitest deferred: tests/shared/architecture/*, tests/qa/invariants/{escape-waves,war-waves,waves,contract}.test.ts, tests/engine/save-progression.test.ts, tests/engine/l4-contact.test.ts, tests/nightly/content-invariants.test.ts, tests/engine/{save-deferred,sim-speed-equivalence,determinism}.test.ts, tests/tools/{headless-levels,headless-session,accept-shards}.test.ts
- Full suite: yes. Architecture guards: yes.
- Fingerprints: the planner lists all levels because the L4 bot file is reachable from the fingerprint tool; only **L4** behaviour changes (re-record L4, compact JSON). L1-L3, L5-L10 must stay identical.
- Acceptance: L4 (rows L4-05..L4-09, L4-13, new L4-19). `npm run qa:threat` for L4: windows moved from `step/hold` to `step/key` (L4-07) plus skilled `step/siren` (L4-07) and `step/hide` (L4-13).
- war-waves invariant: the authored waves are unchanged; only breach-site opening moved from "wall segment destroyed" to "Alpha arrived at the site". If the invariant asserts wall-break timing, adapt it to `s.breaches[side].openAt`, never loosen counts.

## Browser QA needed

1. L4 HIGH then LOW, zoom 1 and 1.5, fresh save: after the MG, the armoury truck on Harbor Street (-30, -41.6) reads as a military truck, nothing clipping (street lamp near (-32, -44), parked cars at (-46, -42.6) / (-8, -42.6)); its ring at (-30, -38.7) is visible from the north alley mouth; the route marker leads through the alley (x -22..-18.5).
2. Same: the siren mast (light tower) at (-1, 23.4) by the Lakeshore gap: no clipping with the planter (-3, 31) / bench (-4, 33.8) / garden fence; the ring at (-3.5, 24.8) visible and reachable.
3. Sound the siren (tick ~ seed 1 from the run below): infected visibly turn and run north to the town hall; the HUD line shows `· siren 0:2x`; the klaxon re-sounds.
4. No wall anywhere around the camp (no floating wire, signs or posts left; nothing invisible blocks the old wall line, including the south gate barriers after "Fall back!").
5. The escape run Lakeshore -> Metro Road -> Harbor Street: infected chase/intercept on every street (not an empty walk).
6. Scene Lab: `l4-hold-perimeter` and `collision-placement-l4-perimeter` are retired; new `tests/scenes/catalog/l4-opening-siren-run.json` (courier runs from the siren control over the old south wire line with an Alpha chasing) and `collision-placement-l4-opening.json` (same gates as before); `controls-l4-pickup-alarm.json` now extends the new base. Run `npm run scene:catalog -- --filter "*l4-opening*"` and `controls-l4-pickup-alarm`, open the sheets.
