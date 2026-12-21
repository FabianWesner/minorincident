# ds-mortal-allies: real health, death and turning for allied fighters

## Summary

PO 2026-12-21: allied fighters (soldiers, armed civilians/survivors, squad members) must be mortal. They now take real
health damage from infected blows, grazes, explosions and environment hazards (fire/blasts/vehicles/props), can die or
turn, and leave persistent bodies. Story protection, the firefighter/soldier `keepAlive` 1-HP clamp and the
`soldiers`/`armed` exemptions were removed. Only non-fighting story actors the mission strictly needs remain protected
(see below). Story beats that named a specific fighter now use a living stand-in or a short `.alone`/fallback line, and
missions remain completable with that cast dead. Hurt fighting allies show the existing teal allied health bar.

No ally/zombie stat or LOW/HIGH quality numbers were changed. No `specs/`, reference, experiment, or asset files were edited.

## Damage seam and health bars

- `Damage.routeHit`: every `civilian.ally` (soldier, officer, firefighter, armed survivor/civilian, squad member) goes
  through the ordinary damage pipeline; the `civilians.hit` non-damaging branch skips fighting allies. Friendly fire
  stays off at the same seam for allies as for the courier (`friendlyCapable` sources never damage another ally).
- `DamageEvent.keepAlive` removed; a story-protected (non-fighting) actor takes no damage at all rather than a 1-HP clamp.
- `HealthBars`: `isFightingAlly`/`isHurtFightingAlly` mirror the existing teal follower bar for any hurt fighting ally;
  healthy fighters with no follower/squad role stay bare.
- `humanBrain`: an authored contact-damage recipient (L3 following squad officers, `meleeScale > 0`) takes its normal
  melee hit on contact instead of a hold bite; a pack keeps attacking a live squad officer and the last hit can still
  turn him. (With the old story protection, removing it exposed a hold bite grabbing the officer before any melee landed.)

## Still-protected non-fighting actors (reason)

All fighters (soldiers, officers, firefighters, armed civilians/survivors, squad members) are unprotected and mortal.
The remaining protections are non-fighters:

| Level | Protected actor | Reason |
| --- | --- | --- |
| L1 | depot clerk | hands over the station key/story beat |
| L1 | lab technician until parcel delivery | receives the parcel; protected only until `delivered` |
| L2 | trapped civilians inside the market until doors open | sealed non-combat rescue crowd; protected only until `doorsOpenAt` |
| L3 | evacuees waiting at army buses (`waitingIds`) | non-fighting command/evacuation cast at the buses |
| L4 | off-duty quartermaster until the machine-gun handover (`gunAt`) | hands over the machine gun; the turn begins on that issue tick |
| L5 | lookout until shutter, station crew, hidden and freshly rescued following survivors | non-fighting station/rescue cast and rescue grace window |
| L6 | unarmed rescued evacuees with status `out` past Northgate | non-fighting survivors kept in the street after crossing |
| L7 | following evacuees vs the courier's rocket (`weapon.rocket-launcher` explosive only) | existing set-piece rule: rocket splash does not hurt the escorted column; no enemy/hazard immunity |
| L8 | dormant elephant | non-fighting animal story actor until the enclosures breach |
| L9 | unarmed APC passengers seated inside the armoured car | non-fighting rescue cast; Sam/Reyes and all armed survivors are mortal |
| L10 | non-fighting hangar cast `voss`, `ruiz`, `researcher`, `sam` | deliver the cure conversation/story handover; hangar guards are mortal |

L3 squad sergeant/officers, L4 army soldiers/armed civilians/squad Bravo, L6 armed shelter guard/medic/armed survivors,
L8 Hale/Reyes/guards, L9 Sam/Reyes and L10 hangar guards are all ordinary mortal targets now.

## Story fallbacks and works

- L1: a dead/turned firefighter is not respawned; the station invitation is skipped and the objective remains.
- L3: sergeant/handgun lines fall back to another living squad member, or radio-only `L3.sergeant.alone` /
  `L3.handgun.alone`; camera/caption speakers follow the living speaker.
- L4: squad Bravo arrival uses `L4.squad-lost` when no member arrives alive.
- L6: named survivor lines fall back to any living survivor in the column (no corpse speech).
- L8: dead Hale skips the greeting and closes the elephant beat/fall state without a corpse cinematic; radio uses
  `L8.soldier-enclosures`; Hale is recreated as a normal survivor only when alive.
- L9: Sam/Reyes and armed survivors join the ordinary rules; dead speaker beats use `*.alone` lines and caption/voice
  `speaking` refuses a dead actor; `researchAlive()` gates Sam/Reyes lines.
- L10: dead hangar guards no longer animate idle/work clips and cannot hold up the cure cast; non-fighting cast remains.

## L7 escort pace correction

Making allied soldiers mortal changed the L7 corridor fight slightly, exposing a G-13 follower-pace failure for wide
escort slots (`slot >= 12`). `squadRegroup` now keeps escort lanes at most one lane step out (3.6 m, clear of the
survivors' ±0.8 m column) and stacks the extra tier behind instead of placing slots 5–7 m off the walked corridor. That
removes the frontage-pocket detour without changing slots 0–11 or any other level's squad behaviour. Native L7 follower
pace over seeds 1–3 now passes (`flags []`, `pass true`).

## Validation

- `npm run typecheck` — passed.
- `npm run lint` — exit 0 (only the repository's existing `max-lines-per-function` warnings); eslint on every changed source/test file — clean.
- Focused tests — `tests/engine/ally-mortality.test.ts` (11/11), `tests/engine/infected-ai.test.ts` (6 tests, re-run after the
  squad-melee correction), `tests/engine/npcs.test.ts` (22/22), `tests/engine/combat.test.ts` (10/10), `tests/levels/L7` (2/2),
  `tests/engine/shared-correctness.test.ts` (8/8), `tests/shared/level-three-trail.test.ts`,
  `tests/qa/invariants/scripted-scenes.test.ts` (2/2), and the focused set `l4-contact`, `l8-actor-state`, `contact-damage`,
  `l4-siren-squad`, `guaranteed-weapons`, `missions` (6 files, 51/51).
- `npm test` (full batch) was also attempted; it hit its 240 s budget while running in parallel and its two failures were
  the worktree's missing `assets/inf.flamingo/model.skin.glb` (pre-existing slim-worktree asset) and the L3 squad melee
  case since fixed and verified focused above.
- Architecture — `NODE_OPTIONS=--max-old-space-size=7168 npx vitest run --project architecture --project architecture-fixtures --maxWorkers=1`:
  13 files / 109 tests passed (re-run on the final source after the squad-melee correction).
- Threat audit — `node --import tsx/esm tools/qa/threat-audit.ts --levels L1,L2,L3,L4,L6,L7,L8,L9,L10 --maxWorkers 2 --out test-results/ds-mortal-allies`:
  **0 fail flags** in 1033.1 s. Every affected level skilled complete; passive complete on L1, L2, L7, L9 and passive
  tick-budget (documented window caps) on L3, L4, L6, L8, L10; all passive flags 0. L7 follower pace over seeds 1–3:
  skilled 0, passive 0 flags. L8 follower pace seeds 1–3: skilled 0, passive 0 flags.
- Complete bot — `node --import tsx/esm tmp-ally-report.ts ...` (complete policy, seeds 1–3): every run completed; table below.

## Ally survival (complete bot, seeds 1–3)

Ordinary complete policy (`runLevel(level, 'complete', seed, …, 'auto')`) on every affected level; all 27 runs completed.
Counts are allied fighters alive after the mission (not turned/turned corpses; total allies can vary when a level's
roster/armed group is dynamic, e.g. L4 52/52/51).

| Level | Allies (S1/S2/S3) | S1 alive | S2 alive | S3 alive | Average alive | Notes |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| L1 | 1 / 1 / 1 | 0 | 0 | 0 | 0.0 | firefighter turned |
| L2 | 10 / 10 / 10 | 4 | 4 | 4 | 4.0 | all 6 firefighters lost; 4/4 officers survive each seed |
| L3 | 19 / 19 / 19 | 13 | 11 | 13 | 12.3 | 9/9 soldiers survive; 4/2/4 officers survive |
| L4 | 52 / 52 / 51 | 14 | 18 | 16 | 16.0 | 24 soldiers + armed civilians; mixed turns/deaths |
| L6 | 15 / 15 / 15 | 15 | 14 | 15 | 14.7 | 1 turned in S2; no deaths |
| L7 | 16 / 16 / 16 | 11 | 8 | 8 | 9.0 | 16 soldiers; remaining turned/dead |
| L8 | 8 / 8 / 8 | 8 | 6 | 8 | 7.3 | 8 soldiers; S2 lost 2 |
| L9 | 5 / 5 / 5 | 5 | 5 | 5 | 5.0 | 1 armed civilian + 4 soldiers |
| L10 | 2 / 2 / 2 | 0 | 0 | 0 | 0.0 | both armed hangar guards lost; cure cast protected |

Across all affected levels the average is 7.6 surviving allied fighters per level over seeds 1–3
(seed 1: 7.8, seed 2: 7.4, seed 3: 7.7).
Raw receipts: `test-results/ds-mortal-allies/ally-survival.json` (merged seeds 1–3; source runs `ally-survival-{b,l3,s3}.json` plus seed-1/2 levels).
