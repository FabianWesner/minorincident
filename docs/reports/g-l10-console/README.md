# g-l10-console — L10 console stand: respawn death loop (Opus, 2026-12-15)

Finding (pre-deploy QA 2026-12-15b, verbatim): "L10 final console stand: the real-input playtest dies 14–15 times in a row at
'Install the cure'. Each respawn lands 3–9 m from the console, back in the same pack. From checkpoint cure-complex it was
15 deaths on the candidate and 15 on PROD. It needs a check with the complete bot and qa:threat to tell a real death loop from
the playtest driver being weak in fights."

## Verdict: a real respawn death loop (plus two playtest-driver problems)

**Cause (level):** a death after the cure is installed restores the `cure-disperse-ready` snapshot (taken at install). The
dispersal assault keeps its clock and wave index across the restore (`retainedAssault`), but its bodies are not in the snapshot
and are deliberately not carried (`dispersal-assault:*` keys are skipped in the death ledger). So after every respawn the
current wave was owed in full: the cohort admitted one member per director tick (plus the service breach every 1.5 s), each
spawned ≥ 18 m away off screen and was sent straight at the courier (`chargeArrival`). The respawn's mercy rule for this
checkpoint (`rules.ts`: clear 150 m, pursuers blind for 15 s) only touches bodies that exist at the respawn, so the fresh wave
ignored it. Measured with a passive courier (`threat-passive` bot, stands at the console): 0 infected within 10 m for 3 s, then
5–7 within 10 m at +5 s (10 fresh assault members within 15 m, all from the current wave), dead about 12.5 s after every
respawn, 12–13 times in a row (seeds 1–5).

**Not the level:**
- The `--checkpoint cure-complex` playtests (candidate 15 deaths, PROD 15 deaths) never moved: the courier stood at
  (3695.0, -25.1), 312 m from the install point, for the whole 300 s while the pack from the complex approach killed her on the
  spot. From the same checkpoint the complete and newbie bots walk the 312 m and install in 87–107 s with 0 deaths, so this is
  the real-input driver's navigation from that restore (open item, driver).
- The campaign segment that reached the console (`pd2-L10/log-campaign-3.jsonl`) stood 3.4–3.5 m from the console (anchor
  radius 2 m) and never activated it ("Activate the dispersal console · 3 m" for 14 deaths). The activation needs E within 2 m;
  the bots do that 2.4–3 s after installing. That driver gap made it stand in the respawn loop above for 4–5 minutes.

## Fix (level design, no zombie stats)

While the respawn ring of the last death is live (`world.respawnRing`, 15 s for `cure-complex`/`cure-disperse-ready` from the
existing L10 mercy rule), the finale treats it as a regroup window:
1. No assault admission: the dispersal-assault cohort waves and the service breach wait. Carried members (`admitCarried`) are
   not held: as before, they are admitted during the window only at spots at least the ring radius (160 m) from the respawn.
   All three read one shared helper, `respawnHold(world)` in `src/sim/missions/Respawn.ts`.
2. The assault clock waits (waves resume where they were, no skipped escalation).
3. The charge does not count, so a death never buys charge time; the HUD says `Get ready · Charge paused · n/60 s`.
After the window the stand resumes at the same pressure as before (same waves, same breach cadence, same caps).

Files: `src/levels/L10/LevelTenEncounters.ts`, `src/levels/L10/LevelTenFinale.ts`, `src/sim/missions/Respawn.ts` (helper only;
no shared behaviour change), test `tests/levels/L10/console-respawn.test.ts` (real L10 console fixture: activate, let the assault
arrive, die, respawn; for the whole window no new assault member and no charge progress, full health, HUD text; afterwards the
charge counts and the assault admits again; fails on main). Review follow-up: the window also keeps `assaultTicks` and
`assaultWave` unchanged; a second death 5 s into a window opens a fresh, equally quiet window; a death in the Mega phase holds
the service breach for the window and it admits again afterwards.

## Numbers (headless, from checkpoint cure-complex, real checkpoint state reached by the complete bot per seed)

Probe outside git: `scratchpad/l10-console/probe.mts` (HeadlessGame, follow-camera frustum, the level's bots).

Passive courier (`threat-passive`, 300 s), seeds 1–5:

| | deaths in 300 s | damage in first 5 s after respawn | infected within 10 m at +5 s | life after respawn | charge ready at |
|---|---:|---:|---:|---:|---:|
| main | 12–13 | 9.2–10 HP (grace 2 s) | 4–7 | 12.5–13.1 s | 184–186 s |
| branch | 6–7 | 0 | 0 | 27.1–27.8 s (15 s regroup + 12–13 s) | 259–261 s |

Once the window ends she dies about 12.5 s later, as before: the stand is as dangerous as it was, only the respawn is fair.
The passive courier needs 5 deaths for the 60 s charge on both trees (main: charge counted while she was being killed; branch:
the same, the regroup never counts).

Complete and newbie bots (420 s), seeds 1–5: identical on main and branch for the console (they never die at the stand):

| policy | deaths | install | console activated | charge ready | Mega dead | released |
|---|---:|---:|---:|---:|---:|---:|
| complete | 0,0,0,1,0 | 86.6–89.6 s | +2.4 s | +60 s | 291–316 s (seed 2: not within 420 s) | 305–320 s |
| newbie | 0,1,0,0,0 | 105–107 s | +3 s | +60 s | 289–329 s (seed 2: not within 420 s) | 293–332 s |

The only deaths are in the Mega fight (complete seed 4, newbie seed 2); on the branch those respawns had 0 damage in the first
5 s. Seed 2 does not kill the Mega within 420 s on either tree (complete and newbie): see open items.

`evade-only` (never shoots): seeds 1, 3 identical on both trees (11 deaths each on the 312 m approach to the install, before the
cure is installed, so outside this change); seed 2: main 10 deaths, branch 6.

## Checks

- `tests/levels/L10/console-respawn.test.ts`: pass (fails on main: charge counted during the window, assault admitted).
- `npx tsc --noEmit -p .`: pass. eslint on the four changed files: pass (LevelTenEncounters.ts at its 835-line limit).
- Remote bundle (one runner job, 822 s): results under "For the TEST phase".

## For the TEST phase
Already run in this lane (one bundled runner job, commit 3a1ff4ac):
- L10 fingerprints vs `tests/fixtures/sim-fingerprint/base.json` (`--tiers high --strict-full`): **3/3 cases identical**
  (empty, complete, retry). Not re-recorded; nothing to re-record (the fingerprint routes never die at the console).
- `qa:threat` L10 (`tools/qa/threat-audit.ts --levels L10`): 0 fail flags on branch and on main (main run locally on a base
  worktree at ece078fb). The L10 section is identical: L10-11 hold passive 417.87 attacks/min (first 1.28 s), skilled 12.49/min,
  passive reach 20/21, dispersal-assault wave 29 spawned, first attack 0.40 s, same unreachable `21@12` notes. No new flag kinds;
  the stand stays as threatening as before.
- Architecture project: 11 files, 106 tests passed.
- Focused: tests/levels/L10 + l10-camera-framing, missions, world-systems, save-progression, infected-ai, residency-owners,
  l10-lab-pursuit, campaign-credits, l4-collapse-stalls: 16 files, 71 tests passed.
- Nightly tests/nightly/mission-interactions.test.ts: passed.

Still for the orchestrator's TEST phase:

From `npm run test:changed -- --plan`:
- Vitest deferred: tests/engine/save-progression.test.ts, tests/engine/l4-contact.test.ts, tests/nightly/mission-interactions.test.ts,
  tests/qa/invariants/contract.test.ts, tests/qa/invariants/war-waves.test.ts, tests/engine/tick-fields.test.ts,
  tests/engine/vehicles.test.ts, tests/engine/infected-ai.test.ts, tests/shared/architecture/packages-and-cycles.test.ts,
  tests/nightly/campaign.test.ts
- Full suite needed: yes (the planner counts `src/sim/missions/Respawn.ts`, imported by 91 tests; the change there is one new
  exported read-only helper, no behaviour change outside L10).
- Architecture guards: yes (import lines changed).
- Fingerprint levels: the planner lists L1–L10 for Respawn.ts; only L10 can change (the helper is used by L10 only).
- Acceptance: L10 console rows (L10-11) if anything moves; expected unchanged for the skilled route.

## Browser QA needed

- L10, checkpoint `cure-disperse-ready` (or play to the console), HIGH then LOW, zoom 1 and 1.5: activate the console, let the
  assault reach her, die on purpose. Check: after the respawn (about 12 m south of the console) nobody new arrives for 15 s, the
  HUD reads `Get ready · Charge paused · n/60 s`, the charge number does not move; after 15 s the HUD returns to
  `Defend the dispersal console · Charge n/60 s` and runners/dogs come in again from out of view (not popping in on screen).
- Same before activation: die while the HUD says `Activate the dispersal console`; she must have time to walk the ~12 m and press
  E before the next wave reaches her.
- Mega phase: die to the Mega once; the service breach should pause for 15 s, the Mega itself is unchanged.
- Driver check (the browser pool was held exclusively by Astra's trace run, so not run in this lane): one L10 real-input run
  `--checkpoint cure-complex --level-minutes 21 --session-seconds 420`. Expect: the courier walks the 312 m to the install point
  (no `selectedCarriedWeapon` spam; if `weaponSwitchIgnored`/`checkpointStartReleasedFocus` appear, note what focus was
  released), `interactionApproach` then `interactionPress` at <= 1.5 m from the install point and the console, the charge
  starts, and after deaths at the console a 15 s quiet window before the assault comes back.

## Follow-up: playtest driver (commit 17790555)

The two driver gaps above, fixed generically in `tools/playtest/interaction-approach.ts` (wired into `session.ts` and
`browser-start.ts`); the console activation radius stays 2 m (orchestrator decision).
- **Approach before E.** When the live objective completes by E at its anchor (step type `interact`, or the level's console
  action such as L10 `hold`/`release`) and she is within 8 m but outside 0.75 x the anchor radius, the driver walks in with WASD
  before fighting at the edge, then holds E for 0.9 s inside the radius (a press edge plus the 0.6 s interact hold). If 6 s pass
  without 0.3 m of headway (bodies on the spot) it backs off for 5 s and lets combat and navigation run, then tries again.
- **No starved loop after a restore.** The cure-complex log shows `selectedCarriedWeapon: weapon.rocket-launcher` every
  ~300 ms for 300 s while the HUD weapon stayed the handgun: each press was followed by `continue`, so navigation never ran.
  A shortcut that has not taken after three presses within 6 s is now left alone for 15 s (`weaponSwitchIgnored` in the log),
  and the loop goes on to fight and walk. Why the key did not take is not confirmed without a browser. The likely cause: the
  checkpoint start never clicks the menu, so a menu button can keep focus, and `Keyboard` ignores keys aimed at buttons and
  dialogs. That would also explain why she never moved. The driver therefore blurs a focused menu control while the mission
  plays, at the checkpoint start and whenever a switch is ignored, and logs what it was (`checkpointStartReleasedFocus`,
  `releasedFocus`). If the log shows a released button, the cause is confirmed.
- Tests: `tests/tools/playtest-interaction-approach.test.ts` (5 tests: approach then press at 3.44 m vs 1.4 m, range and no-E
  cases, back-off and headway, the three-press guard, interaction anchor read, focus release only for menu controls while
  playing). tsc pass; eslint on the changed files: 0 errors (pre-existing function-size warnings in `runSession`/`enterSession`;
  `session.ts` kept at 1000 lines); architecture project 106/106; driver tests 18/18 across the four playtest test files.
- Review follow-up for the respawn test (commit 753c4a7c): see Checks above.

## Open items

1. Playtest driver: fixed (see the follow-up section); the real-input run below is still to do.
2. Seed 2 (complete and newbie) does not kill the Mega within 420 s after the charge, on main as well. Not a death loop (0–1
   deaths), but worth a look in the Mega fight lane.
3. A real player still needs the console's E prompt to be found within 2 m while infected press in; the 15 s regroup gives the
   time. If the PO finds activation fiddly, a larger activation radius (e.g. 3 m) is the next lever.
