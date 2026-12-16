# L4 opening: MG -> key -> siren -> cellar (lane l4-opening, 2026-12-16)

PO (verbatim): "The beginning of level 4 needs a bit of storyline adjustments. So there are far too many zombies. So the only way for me to survive this is usually to walk outside of the stone wall, which is not what we intended. Do not reduce the number of zombies, this is good. [...] I'm not a big fan of these stone walls anymore. Maybe we can just not have them. [...] the idea is that these are just too many and you need to run away to survive, which is fine."
Decision (verbatim): "No survivor protection here. I like the way that you need that we have two or three different waypoints. The key ID is good, the siren is good. And then going to the cellar is good. Just moving from one place to another is already quite a challenge given so many zombies."
Added mid-lane (verbatim): "Also, when I walk to the cellar, there are zero zombies anymore. It's totally boring, I can't just walk there. Interestingly, the radar shows zombies, but they are somehow locked in a house."

## New flow

| Step | Objective text | Where | What happens |
| --- | --- | --- | --- |
| `ride` | Ride into Fairhaven with the convoy | convoy | unchanged |
| `quartermaster` | Report to the quartermaster | (-23.2, 0.6) | MG, alarm on the same tick (unchanged). Radio `L4.alarm`: the key to Kessler's cellar is in the armoury truck at the town hall. |
| `key` | Get the cellar key from the armoury truck | truck set piece `veh.military-truck` at (-28.5, -19.5), anchor `l4-armoury` (-28.5, -16.9), 0.8 s | checkpoint `key` at the truck; radio `L4.key` names the siren control |
| `siren` | Sound the siren at the Lakeshore army post | light-tower mast (-1, 23.4), anchor `l4-siren` (-3.5, 24.8), 1.2 s | a run across the whole plaza (N -> SE). Sounding it: event `l4.siren`, base klaxon re-sounds, radio `L4.siren`; the lure (below); "Fall back!" if the army still holds (`lineBreak('siren')`), checkpoint `line-break` at the siren control |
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

## Numbers

See "Results" below (complete bot, real input only, seeds 1-3, `tools/qa/acceptance/levels/L4/opening-run.ts`).

## For the TEST phase

From `npm run test:changed -- --plan`:
- Vitest deferred: tests/shared/architecture/*, tests/qa/invariants/{escape-waves,war-waves,waves,contract}.test.ts, tests/engine/save-progression.test.ts, tests/engine/l4-contact.test.ts, tests/nightly/content-invariants.test.ts, tests/engine/{save-deferred,sim-speed-equivalence,determinism}.test.ts, tests/tools/{headless-levels,headless-session,accept-shards}.test.ts
- Full suite: yes. Architecture guards: yes.
- Fingerprints: the planner lists all levels because the L4 bot file is reachable from the fingerprint tool; only **L4** behaviour changes (re-record L4, compact JSON). L1-L3, L5-L10 must stay identical.
- Acceptance: L4 (rows L4-05..L4-09, L4-13, new L4-19). `npm run qa:threat` for L4: windows moved from `step/hold` to `step/key` (L4-07) plus skilled `step/siren` (L4-07) and `step/hide` (L4-13).
- war-waves invariant: the authored waves are unchanged; only breach-site opening moved from "wall segment destroyed" to "Alpha arrived at the site". If the invariant asserts wall-break timing, adapt it to `s.breaches[side].openAt`, never loosen counts.

## Browser QA needed

1. L4 HIGH then LOW, zoom 1 and 1.5, fresh save: after the MG, the armoury truck at the town hall reads as a military truck with nothing clipping (planter at (-33,-19), bin at (-24,-19.2), sandbag north run z -14.4); the ring at its plaza side is visible.
2. Same: the siren mast (light tower) at (-1, 23.4) by the Lakeshore gap: no clipping with the planter (-3, 31) / bench (-4, 33.8) / garden fence; the ring at (-3.5, 24.8) visible and reachable.
3. Sound the siren (tick ~ seed 1 from the run below): infected visibly turn and run north to the town hall; the HUD line shows `· siren 0:2x`; the klaxon re-sounds.
4. No wall anywhere around the camp (no floating wire, signs or posts left; nothing invisible blocks the old wall line, including the south gate barriers after "Fall back!").
5. The escape run Lakeshore -> Metro Road -> Harbor Street: infected chase/intercept on every street (not an empty walk).
6. Scene Lab: `tests/scenes/catalog/l4-hold-perimeter.json` and `collision-placement-l4-perimeter.json` describe the removed wall; retire or rewrite them (their notes are obsolete).
