# g-threat-main: threat-audit fail flags on main (L4 war-0, L7 stuck chaser, L3-02 stream)

Base: main f187e028 (= PROD batch225). All audits ran per level on the Hetzner runner (`tools/qa/threat-audit.ts --levels <L>`).
Probe scripts used for tracing (not committed): one passive run per level with per-actor traces.

| Flag on main | Confirmed on main | Cause | Result |
|---|---|---|---|
| L4/wave/war-0@1971 WAVE_FIRST_ATTACK_OVER_20_SECONDS | yes, 20.12 s | see L4 below | **not fixed** (the attempt broke L4-07, so it was reverted) |
| L7 step/corridor + phase/encounters STUCK_CHASER_OVER_30_SECONDS | yes, 2 flags | crowd queue, not nav/geometry | fixed in the audit: 0 flags (commit 5997fbe3) |
| L3/criterion/L3-02 stream FAIL | yes, 14/15 admitted in 18 s | emergence tried only the nearest source | fixed in level code: 15/15, 0 flags (commit a491ac5b) |

## L7: STUCK_CHASER (commit 5997fbe3, observer only, no sim change)

The passive L7 route parks the invulnerable courier at the bus stop (162.0, y 2.97, 16.7). She stays there from about
115 s until the 1,200 s tick budget. Every follower except one has turned, about 80 infected are within 6 m, and she takes
1,841 attacks/min. The flagged chasers (in my trace: ids 109 and 110) are two **screamer Alphas** (roar only, cooldown
15 s). They stand 2.9–4.0 m out behind a ring of about 30 runners in contact with her. Nav cell clear, combat height
reachable, line of sight true, and 5–8 bodies within 1.3 m of each Alpha. This is a queue, not a safe pocket: no
nav, geometry or solids defect.

Fix: in `observeChasers`, a chaser whose straight line to the courier is crossed by a body that started an attack on
her within the last 3 s (`isQueuedBehindAttackers`, `tools/qa/accept/census.ts`) is skipped, and its 30 s watch restarts.
A crowd walled off from the courier attacks nobody, so its front body and everyone behind it are still flagged (the r42
pocket cases stay covered). Proof assertions were added to `tools/qa/threat/proof.ts`; `tests/tools/threat-proof.test.ts`
passes.

Numbers: L7 2 flags → **0 flags**. All other L7 numbers are identical: L7-05 1841.46 player + 17.85 group/min, reach
100 %, skilled 89.74/min.
Note: this changes a file under tools/qa, so the observer hash changes (lessons-learned 12-09).

## L3-02 stream (commit a491ac5b, sim change, L3 only)

The opening cohort's last member (oak, due at +16.73 s) was admitted at +18.58 s. `emergeWaves()` filters usable
sources at their authored points but only tries `pts[0]`. `emerge()` snaps that point clear of walls ((-126, 13) →
(-125, 13)) and checks the crowd again there, and a body stood there for 1.85 s. The other 8 oak points were free and off
screen, the population cap was fine (living 26–29 of 140), and the reserved admission was true. Now the member tries the
usable sources, nearest first, until one admits it. Counts, schedule, sources and caps are unchanged. The L3 file is
exactly at the 800-line limit.

| L3 row (passive, seed 1) | main | lane |
|---|---|---|
| L3-02 stream (admitted within 18 s) | 14/15, 25/25, 35/35 FAIL | **15/15, 25/25, 35/35 PASS** |
| L3-02 cohorts | 15/25/35 PASS | 15/25/35 PASS |
| L3-02 alarm frame | 5/15 PASS | 5/15 PASS |
| L3-03 attacks/min; reach | 99.25 (19.95 s); 100 % | 50.55 (16.62 s); 100 % (floor ≥ 4) |
| L3-03 first attack | 1.03 s | 1.03 s |
| L3-06 squad (mean, 10 runs) | 3.10 | 3.10 |
| L3-07 hits/damage | 3/3 seeds | 3/3 seeds |
| L3-08 density | 3/3 seeds | 3/3 seeds |
| qa:threat flags | 1 | **0** |

L3-03's passive rate dropped from 99 to 51/min but stays far above its floor (4/min). Because the window is shorter
(16.6 s), the passive run diverges after the fix.

**Acceptance regression (accept-sharded --level L3, remote): L3-06 "calm squad following distance by member" flips
PASS → FAIL.** The rule is: every living officer is 3–6 m away on ≥ 95 % of calm ticks, no out-of-band run > 2 s, and 2 of 3 seeds
must pass. I ran the same three complete runs (`runL3`, seeds 1–3, maxSeconds 600, mortal) on main and on the lane:

| seed | main f187e028 | lane a491ac5b |
|---|---|---|
| 1 | FAIL (ids 9 92.3 %, 11 88.4 %, 12 81.5 %) | FAIL (ids 10 94.6 %, 12 84.3 %) |
| 2 | PASS (all 100 %) | **FAIL (id 12 88.7 %, worst run 75 ticks)** |
| 3 | PASS | PASS |
| vote | 2/3 PASS | **1/3 FAIL** |

The admission change makes the run diverge after the station attack. Officer 12 then lags in a second seed. Main
already shows the same lag in seed 1, so this is a squad-follow weakness that the shifted seed exposes, not new
behaviour, but the row verdict does regress. Every other L3 row is unchanged (L3-08 populations 75/120/390 against
75/117/390, all within ±20 %). **Orchestrator decision:** either drop a491ac5b, or merge it together with a follow-up
on the squad formation lag (officer 12 > 6 m on calm ticks). Fingerprints: 28/30 identical with `--tiers high`; only
L3 complete and retry diverge (first tick 600), as expected. The L3 recording is in
test-results/g-threat-main/fingerprint-L3.json (lane worktree, not committed).

## L4 war-0 first attack (not fixed)

Trace (passive, low, seed 1, war starts at 32.85 s, courier standing at (-22.85, 0.74) inside the wire):

- `flushGroups` runs after `waves()` has already incremented `s.wave`, so the war-0 cohort flushes while `s.wave === 1`.
  Every `s.wave === 0` branch in `flushGroups` is therefore dead code: the nearest-mouth sort, "every opening group
  targets the courier", and the scripted inside-leg walk. Only the 11-30 spearhead grace (`s.wave === 1`) runs.
- That grace goes to the first three courier-bound bodies in edge order. These are ordinary walkers from edge 1's far
  south-west mouth (-40, -35), 39 m away and outside the wire. The fastest one (id 235) took the whole time and made the
  first windup at 20.12 s.
- The war-0 walkers from the west and south mouths stand still behind the solid perimeter (for example 190 at 16.3 m
  from 3 s to 18 s) until breach-west opens (+17.3 s). The ones that do get in from the north and east (origins 9 and 13)
  reach 2–3 m by 10–11 s and are shot by the soldiers just before their windup (203: 2.3 m at 11 s, dead).
- The alarm runners (`spawnAlarmStreet`, from `l4War0Mouth`) reach her at 8 s. They are not war-0 ledger members.

Attempts (L4 probe, seed 1, war-0 first attack):

1. Revive the dead branches (`opening = s.wave === 1`): **31.15 s**. The scripted inside leg freezes the groups at
   their mouths.
2. Grace only for mouths with a nav route to her (`reachableFrom`): **24.6 s**. No outside mouth is connected on the
   AI grid, so nobody got the grace.
3. Spearhead = runner/sprinter archetypes in the first courier-bound group: **21.33 s**. The runners bite civilians
   outside the wire.
4. Spearhead = the lead runner of each of the first three courier-bound groups: **21.53 s**.
5. Like 4, but the leads emerge at `l4War0Mouth` (the alarm runners' mouth): war-0 **10.77 s**, but the full L4 audit
   then failed **L4-07 first attack 10.77 s (> 10 s; main 8.15 s)** and **breach-north first attack 32.12 s** (main
   10.32 s). Every other L4 row stayed PASS: L4-06 first breach 52.18 s with 47 alive, plaza minimum 32, L4-07
   481/min. Result: 3 flags instead of 1, so I reverted it.

My conclusion: the war-0 cohort cannot reach a courier standing inside the wire before the first breach, except
through the north and east doors, and there the army kills it. The sim is chaotic: every change to the opening moved the
alarm runners and the north breach. A real fix needs a decision, not tuning:

- (a) Should the alarm runners count as the war-0 cohort? The `spawnAlarmStreet` comment says "On the announced war-0
  cohort, the first three bodies are runners", but the audit ledger leaves them out.
- (b) Or give the war-0 north/east entries the spearhead grace and make sure what kills the graced runners respects
  the grace. In attempt 5 the graced alarm runners died at 6–9 s, 5–8 m from her, and I did not trace the killer (tank,
  heli or fire).

Removing the dead `s.wave === 0` branches does not change behaviour and can go into the next L4 lane. The attempt-5
diff is saved at /private/tmp/claude-501/s/703325048040/scratchpad/gtm/l4-attempt.diff.

## Tests run

- `npx tsc --noEmit -p .`: clean (Mac, green).
- `npx eslint` on the changed files: no new errors. `LevelThreeCollapse.ts` is at 800 lines; the `proof.ts` warning
  was already there.
- `npx vitest run tests/tools/threat-proof.test.ts --maxWorkers=1`: 1/1 pass.
- Remote `threat-audit --levels L4` (main), `--levels L7` (main and lane), `--levels L3` (lane). Main L3 numbers come
  from the orchestrator's 12-14 05:57 receipt (test-results/qa-threat/README.md in the main checkout).
- Bundled remote job (`test-results/g-threat-main/`): fingerprints `--tiers high --compare base.json` for all levels,
  L3 recorded to `test-results/g-threat-main/fingerprint-L3.json`, `accept-sharded --level L3` (one FAIL: L3-06, see
  above).

## For the TEST phase

- Fingerprints: only L3 should change (commit a491ac5b). Re-record L3 on merge, plus L3's nightly determinism trace.
  The L7 commit is observer-only.
- Acceptance: L3 (all rows; L3-06 regresses with a491ac5b, see above). L7 rows are unchanged; the observer hash changed.
- qa:threat: L3 and L7 0 flags. L4 keeps `war-0 WAVE_FIRST_ATTACK_OVER_20_SECONDS` (open, see above).

## Browser QA needed

- L3, high then low, zoom 1 and 1.5: station attack from the armory pickup to +20 s. Check that the oak-avenue
  arrivals (east gate, x ≈ -122..-126, z ≈ 13..17) still emerge off screen and that no body pops in at the gate when a
  neighbouring source is used.
- No browser QA for L7 (audit-only change).
