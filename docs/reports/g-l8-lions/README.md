# g-l8-lions: L8 lions press the courier; an arena retry restarts the whole encounter

Lane `lane/g-l8-lions` (Opus, gameplay, no browser). PO findings on PROD (verbatim):
(1) "Lions aren ot really attackoing me." (screenshot: lioness down, male at ~25 % a few metres away, not engaging);
(2) "after they killed me and I respawned, the male lion still had the lower health bar, while the female lion, which was dead already, is now living. I think both should be fully reactivated."

## Causes

**Respawn (2).** Deliberate L8-11 "fail forward" (`L8Controller.retainOnRetry`/`patchRestoredEntities`): a death after an arena's engagement restored the arena checkpoint, but every *living* animal kept its current wounds while a *killed* one came back at its checkpoint HP. Exactly the PO's half-dead male plus revived lioness. It applied to every arena (flamingo, lion, monkey, zebra, gorilla, elephant), not only the lions.

**Lions idle (1).** Measured with the baseline bots and an isolated god-mode probe (`.probe`, not committed):
- Between moves both lions orbited a **12 m ring** round her (outside their 8 m pounce and far outside the 2.8 m swipe); with her near the habitat edge the ring point lay outside the habitat and the lion walked back to the centre: standing or drifting away 10-30 s per minute.
- Only the lead lion acted on the arena cycle (7 s, phase 2: 5 s). The lioness in phase 1 leapt only on the roar cycle (every 14 s) or as a "mate call" when the male was shot.
- During the 4 s post-hit grace a hunting lion stood on its flank mark.
- A stalk walk blocked by its mate or a habitat rock stood until its 2 s stalk expired; a leap line blocked by a rock with a walk that made no progress stood indefinitely (bot seed 3: the lioness 5.2 m from her behind a rock for 35 s).
- The last lion (mate dead, the PO's screenshot) hunted by walking to the nearest *rock cover point* (away from her) on each 5 s cycle, then orbited at 12 m.

## Fix

- `src/levels/L8/arenas/retry.ts` (new, pure) + `index.ts`: on an `arena-<id>` restore every animal of that arena that was alive at the engagement comes back at **full health**; positions/state come from the engagement checkpoint (the arena seam already restored phase, cycle, timers). All six arenas. Other checkpoints unchanged.
- `moves.ts`: lion stalk ring 12 m → **6 m** (`lionStalkM`).
- `control.ts`:
  - a ready lion (readyAt passed, no grace, mate not mid-leap) that is not on the cycle's leap **closes in at a run and swipes** (the existing 0.4 s telegraphed swipe, 24 HP) instead of circling until the next cycle. Leaps stay on the cycle (one landed pounce plus its pin is most of her health);
  - during the post-hit grace a hunting lion circles her on the ring;
  - a leap waits while the mate's move is in its tell/strike (two lions never land together);
  - a stalk walk held up for 0.5 s ends there; a lion whose leap line is blocked and whose walk round makes no progress for 0.5 s hops clear (`unwedge`, as the gorilla).
- `tactics.ts`: the last lion stalks straight in to 6 m on its own side of her (1 s) instead of walking to a rock.
- `L8BossArenas.animalHit`: the mate call (shooting one lion sends the other on a flank leap from behind) is skipped when the mate is already within 8 m of her (it is pressing her anyway). With both lions pressing, these leaps were 60-80 % of the bots' damage.
- No HP, damage or speed value changed. The close-in run reuses the existing 6.72 m/s hunt sprint.

## Numbers

Native bots (`.probe/probe.ts`: L8 complete bot to the lion clear; "idle near" = a live lion 2.8-10 m from her, no move/pin, < 0.5 m per 0.5 s; main's idle column also counted < 2.8 m):

| | fight s | tells/min | hits on her/min | deaths | idle near s | far (>10 m) s | cleared |
|---|---:|---:|---:|---:|---:|---:|---|
| main seed 1 | 58.6 | 18.4 | 5.1 | 1 | 13.5 | 18 | yes |
| main seed 2 | 63.1 | 18.1 | 6.7 | 2 | 9 | 16 | yes |
| main seed 3 | 70.3 | 15.4 | 5.1 | 2 | 19 | 18.5 | yes |
| lane seed 1 | 278 (cap) | 20.1 | 9.1 | 11 | 50.5 | 32 | no |
| lane seed 2 | 278 (cap) | 20.3 | 8.9 | 11 | 44.5 | 43 | no |
| lane seed 3 | 276 (cap) | 20.2 | 9.6 | 12 | 50 | 62 | no |

Lane rows: remote receipt, CAP 300 s after the engagement; the 7,000 HP pair restored whole after each of 11-12 deaths (see the open decision below). Their "idle near" and "far" seconds are summed over 4.6 min of fight including the bot's own retreats and respawn walks, i.e. 9-11 s idle per minute of fight vs 9-16 s per minute on main. The bot's per-minute pressure went up (tells 15-18 → 20, hits on her 5-7 → 9 per minute).

The main runs restored the arena at e.g. `lion=226/4000 lioness=2723/3000`: the bot finished the lions across retries on accumulated wounds.

The **newbie** bot never reaches the lion arena on main (tick-budget at 1500 s on seeds 1-3, all three), so it has no lion numbers before or after.

Isolated, god mode, staged at the habitat (`uat-stage`), local, seeds 1-3:

| | main | lane |
|---|---|---|
| both lions, she stands still, 40 s: tells/min | 18 | 22.5-31.5 |
| idle near (s, per 40 s fight) | 7.5-11.5 | 1.5-3 |
| time a lion spent > 10 m from her (s) | 9.5-12 | 0 |
| PO screenshot (lioness dead, male 25 %), she kites and dodges, 30 s: tells/min | 8-10 | 14-16 |
| ... hits on her/min | 2-4 | 4-6 |
| ... male > 10 m from her (s) | 5.5-9 | 0 |

## Open decision for the orchestrator/PO: lion HP after the full reset

With the full reset every retry is a fresh 7,000 HP fight. Local complete-bot runs (CAP 300 s per arena):
- main behaviour + full reset only: 7-11 deaths, **not cleared** on seeds 1-3;
- lane behaviour + full reset: 11-12 deaths, not cleared on seeds 1-3 (one interim build cleared seed 3 only because the lioness was stuck behind a rock for ~90 s; fixed);
- lane behaviour + full reset + lion HP **2000/1500** (probe only, not committed): cleared with **1/1/2 deaths in 43/39/73 s** (main: 1-2 deaths, 59-70 s).

The PO set 4x/3x on 2026-12-12 ("Lions need more health, fight was too easy") while retries kept the wounds and the lions rarely pressed her; `tests/engine/l8-uat-1212.test.ts` pins 4x/3x, so I did **not** apply a value change. Proposal: lion 2000 / lioness 1500 (2x/1.5x of the 1000 base), or keep 4x/3x and accept that the L8 skilled bot (threat audit, fingerprints `complete`) does not finish the lion arena. Alternative without HP: keep the L8-11 wound retention but make it consistent (killed animals stay dead), which the PO did not ask for.

## Tests

- New `tests/levels/L8/arena-retry-reset.test.ts`: pure helpers; every L8 arena with one wounded + one killed animal restores both at full health.
- New `tests/levels/L8/lion-pressure.test.ts`: both lions ≥ 4 telegraphed attacks in 40 s and ≤ 4 s idle near her each; PO screenshot case, male ≥ 5 attacks and ≤ 3 s idle in 30 s. An earlier draft of it failed on main's source in the remote bundle (male 7.5-8.5 s idle).
- `tests/engine/save-progression.test.ts`: the L8-11 wound-retention expectations now expect the full reset (gorilla and zebra herd).
- Local: `npm run test:changed` 15 files / 67 tests passed; eslint clean on changed files.
- Remote bundle (runner, one job): `tsc --noEmit -p .` exit 0; architecture project 11 files / 106 tests passed; deferred set (leader-entry, minimap-threats, perched-drop, zebra-gate, save-progression) 34 tests passed.
- `threat-audit --levels L8`: main 4 flags (KITING_LANDED_HITS_BELOW_2, 3 × SLOW_FOLLOWER), skilled `complete`; lane 8 flags, **same kinds** (KITING_LANDED_HITS_BELOW_2, SLOW_FOLLOWER in `phase/breached` and `step/escape`), but the skilled route ends `tick-budget` (it dies in the lion habitat, see the open decision). No lion-specific row exists in the audit; the lion pressure is in the bot/probe tables above.

## For the TEST phase

- Vitest deferred: tests/levels/L8/leader-entry, minimap-threats, perched-drop, zebra-gate, tests/nightly/mission-interactions (ran in the lane's remote bundle, see receipt below).
- Full suite: yes (src/levels/L8/index.ts imported by 69 tests). Architecture: yes (new module `src/levels/L8/arenas/retry.ts`).
- Fingerprints: L8 (remote, `--tiers high` vs base.json, after the final commit): `empty` **identical**; `complete` and `retry` **diverge at tick 6000** (the lion engagement, ~5850-6105 in the bot runs): expected, the lion AI and the arena restore changed. Not re-recorded; re-record after the HP decision. (A first run also diverged `empty` at tick 1440: the pre-fight pacing round the habitat centre had picked up the 6 m ring; fixed, it keeps 12 m.)
- Acceptance: L8 arena rows; `qa:threat --levels L8`.

## Browser QA needed

- L8 lion habitat, HIGH then LOW, zoom 1 and 1.5: enter the habitat, stand ~9 m inside the gate. Both lions circle at ~6 m and come in for swipes between pounces; no lion stands still 3-10 m from her; the swipe and pounce tells read; nothing clips through the rocks after a lion hops clear of one (unwedge is a short relocation, check it does not pop visibly).
- Kill the lioness, keep the male low: he keeps coming straight in (no walk to the rocks).
- Die in the lion habitat after killing the lioness: on the retry both lions stand at full health at their engagement places; health bars full. Repeat once in the zebra paddock and the gorilla house (all arenas use the same rule).
- Mate call: shoot the male from far away while the lioness is > 8 m away: she still circles behind and leaps (telegraphed).
