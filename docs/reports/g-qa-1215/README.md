# g-qa-1215 — pre-deploy QA fixes (L9 result count, L10 hangar wait, L10 playtest stalls)

Lane: Opus, branch `lane/g-qa-1215` from main be01a47c (PROD batch228). Headless only, no browser runs.

## 1. P3-8 L9 — "Result card says 'Survivors out 0' right after the HUD showed '4/4 survivors at the trucks'."

**Cause.** `stats.rescued` is the shared counter raised only by `Mission.civilianSaved` (`civilian.saved`). The crossing
never raises it: its evacuees board the trucks through `driving.state.evacuated`. L6/L7/L8 overwrite `rescued` in their
controller `result()`; `L9Controller` had no `result()`, so the card showed the untouched 0.

**Fix.** `L9Controller.result()` returns `rescued` = evacuees in `driving.state.evacuated` that are alive and not the
companion. The same set is now one helper, `livingPassengers()` (src/levels/L9/crossingHandover.ts), also used for the
L10 hand-over's `shelteredPassengers`, so the card and the L10 shelter count cannot drift apart. Sam (research companion) is
never in `evacuated` (same as the HUD's n/n).

Test: tests/levels/L9/result-rescued.test.ts (3 living of 5 evacuated: one bitten, one corgi → 3; no driving state → 0).

## 2. P3-12 L10 — "'Enter the hangar · 0 m': the step waits for the hangar conversation, the HUD does not say so (playtest stood 20 s in the ring)."

**Cause.** Step `research` ("Enter the hangar", ring at `cure-terminal`) completes on `hangar-dialogue-done`, set after the
10 authored lines (2220 ticks = 37 s) have played while the courier is inside the hangar. The HUD kept the step text and the
distance to the reached ring.

**Fix (presentation only).** src/levels/L10/hangarBriefing.ts: while `research` is active, the conversation is not done and
the courier is inside the hangar, the objective line reads **`Hear Dr. Voss out · 0:37`**, counting down the remaining
conversation time (the line progress follows `hangar-line` / `hangar-line-ticks`). The L10 HUD widget (bossWidget
`prepare`) drops the "· 0 m" distance meanwhile. The ring stays (the courier is standing in it; the playtest driver keeps
its marker). Outside the hangar the line is still "Enter the hangar · n m" (the conversation pauses outside, as before).
The driver strips the ` · m:ss` countdown from the line both in its progress key (session.ts) and, since the review fix,
in the stall tracker (progress.ts); a countdown that ticks down counts as visible progress (`countdown`), a frozen one
still stalls, so the driver no longer flags the briefing wait.

Test: tests/levels/L10/hangar-briefing.test.ts (remaining-time arithmetic; text only inside the hangar while it runs;
`0:37` at start, `0:01` in the last line; null outside / after / on another step).

## 3. L10 real-input playtest did not finish in 2 × 420 s

Evidence: /tmp/predeploy-qa/test-results/playtest/pd-L10/ (issues-campaign*.json, log-campaign*.jsonl, captures).

| Stall | Where | Verdict | Fix |
|---|---|---|---|
| `stuck-navigating` tick 14701, "Find a way through the farms · 383 m" | x 1479, z −34, open farmland | **Driver limitation (false positive).** The log shows her walking straight east at 4.5 m/s the whole time (x 1362 → 1536 in 39 s). The HUD distance had been measured to a weapon find (~60 m); once she passed it by 15 m the L10 guidance moved the ring on to `cure-military` 440 m away **under the same objective line**. The driver's progress tracker kept the old best distance (≈ 50 m), so 440 → 383 m never counted as "nearer". Capture campaign-L10-14701-stuck-navigating.jpg: courier and corgi walking on open dirt, HUD arrow pointing on. A player sees the ring move on: not confusing. | tools/playtest/progress.ts: when the HUD distance changes (up or down) by more than the courier's own movement + 15 m between two samples, "nearer" is measured from the current target; a jump in either direction earns nothing, so a HUD flip-flopping between two targets still stalls (review P2). Tests in tests/tools/qa-drivers.test.ts: walk-past retarget (fails without the fix), idle after retarget stalls, 60 ↔ 440 m flip-flop stalls (fails with an up-only rebaseline). |
| `stuck-navigating` tick 29912, "Get through the restricted zone · 410 m" | x 2057, z 22 | **Same driver false positive** (restricted-zone weapon finds → `r4-r5-seam`); log shows steady eastward walking 1876 → 2113. | same |
| `stuck-at-ring` tick 42570, "Enter the hangar · 0 m" | x 2699, z 66 (terminal ring) | **Game: unclear wait** (P3-12). The conversation ran (41087 → 43281 = 36.6 s, exactly the authored 37 s); the HUD did not say so. | item 2 |

None of the three stalls cost the driver real time (the stall ladder only reached the 60 s "try E" rung; max no-progress
72 s and 81 s were spent walking), so **the fixes remove the false issues but do not make 2 × 420 s reachable.**

**What blocks the 2 × 420 s finish: the level's length, not navigation.**
- Route (anchors): crash x 547 → river-exit 647 → cure-military 1857 → r4-r5-seam 2467 → hangar 2707 → motorbike
  (spawned at x 2800) → cure-console 4002. Walking part ≈ 2 280 m at the courier's top speed 4.5 m/s (no sprint) =
  **≈ 507 s floor**, plus the fixed 37 s briefing ≈ **545 s** before the bike, with zero fights and zero weapon detours.
- Then ≈ 1 300 m by motorbike past four roadblock gates that hold the bike until their encounter is cleared, the 60 s
  console charge, the Mega fight and the release/epilogue. The authored region minutes in src/levels/L10/mission.ts sum to
  15 min = 900 s, already above 840 s.
- Observed: the driver averaged 2.9 m/s crash → cure-military (450 s sim for ~1 310 m: farm encounters, the farmhouse map
  detour and weapon finds the ring leads to, one death in run 1), 3.7 m/s through the restricted zone, and reached
  `dispersal-complex` at sim ≈ 791 s of 815 s with 761 m + charge + Mega + epilogue left (≈ 250–350 s more).

Orchestrator decision (2026-12-15, queue.md): L10 gets a 3 × 420 s budget (`--level-minutes 21 --session-seconds 420`),
recorded in tools/playtest/README.md and in the pre-deploy batch script; with the driver fix
the run should no longer raise farm/restricted-zone stall issues. A real player is not confused by any of the three
stalls after item 2.

## Tests run (local, Mac GREEN, --maxWorkers=1)
- `npx vitest run tests/tools/qa-drivers.test.ts tests/levels/L9/result-rescued.test.ts tests/levels/L10/hangar-briefing.test.ts` — 3 files, 12 tests passed.
- `npm run test:changed` — 20 files, 77 tests passed (31 s).
- `npx tsc --noEmit -p .` — clean.
- `npx eslint` on all changed files — 0 errors; 1 pre-existing warning (tests/tools/qa-drivers.test.ts first test > 100 lines).
- Remote (Hetzner) bundle: fingerprints L9,L10 `--tiers high --compare base.json` + missions / world-systems /
  sim-timing-determinism / architecture — result below.

Remote result (runner 91.98.42.75, 474 s): **fingerprints L9/L10 high: 6/6 cases identical** (not re-recorded).
Vitest: 14/16 files passed; the 2 failures were architecture guards on the new `L9Controller.result()` (owner set of
`LevelController.result` in src/sim/level/seams.ts did not list L9). Declared L9 there; both files rerun locally:
tests/shared/architecture/runtime-field-owners.test.ts + sim-seams.test.ts — 2 files, 10 tests passed.

## For the TEST phase (from `npm run test:changed -- --plan`)
- Vitest deferred: tests/shared/architecture/* (view-seams, level-rules-sentinels, entity-fields, runtime-field-owners, sim-seams, packages-and-cycles), tests/engine/infected-ai.test.ts, tests/engine/vehicles.test.ts, tests/engine/l4-contact.test.ts, tests/nightly/campaign.test.ts, tests/engine/sim-timing-determinism.test.ts, tests/engine/world-systems.test.ts, tests/engine/missions.test.ts, tests/engine/tick-fields.test.ts, tests/engine/determinism.test.ts
- Full suite needed: yes (src/levels/L9/index.ts is loaded by 28 tests)
- Architecture guards: yes (import lines changed)
- Fingerprint levels: L9, L10 — already run remotely, 6/6 identical; expected unchanged: `result()` only runs at L9 completion and only adds to the result
  object; the L10 change is presentation/HUD only.
- Acceptance: none expected to change.

## Browser QA needed
- **L10, high, zoom 1 and 1.5:** load checkpoint `cure-research-entry`, walk into the hangar to the terminal ring. Expect the
  tracker `Hear Dr. Voss out · 0:37` counting down to `0:01`, no "· n m" suffix, subtitles of the 10 lines; step out of
  the hangar mid-way → "Enter the hangar · n m" again and the countdown holds; back in → it resumes; at 0:00 the step moves
  to "Bring the cure to the dispersal complex". Then low quality once.
- **L9, high:** finish the crossing (or checkpoint `bridge`) with 4/4 at the trucks → the result card shows
  "Survivors out 4" (one bitten → 3).
- **L10 playtest re-run:** `pd-L10` from a fresh L10 start, `--level-minutes 21 --session-seconds 420`: expect no `stuck-navigating` on the farm
  (x ≈ 1 400–1 540) or restricted-zone (x ≈ 2 030–2 110) stretches and no `stuck-at-ring` in the hangar.
