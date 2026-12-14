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

## Round 2

Orchestrator decisions after round 1: the L7 audit change (5997fbe3) and L3-02 (a491ac5b) stay. Round 2 fixes the L3-06
regression that a491ac5b exposed, and the L4 war-0 ordering bug.

### 1. L3-06 squad regroup: kerb lamps in the alley mouths (commits da3a17a9, 4bcd8844)

**Cause.** I traced every out-of-band calm run on seeds 1–3, tick by tick. On main seed 1 and on lane seeds 1–2, the
large miss is the same moment. The courier walks north out of Commerce Street into the x = -90 mid-block alley. The
squad rests on the north sidewalk west of the alley mouth. A kerb lamp at (-93, 3) and the protruding corner frontage
(x -93.5..-92, z ≥ 4.5) leave one 0.5 m nav cell (z ≈ 4.0) between them. All four officers queue through that gap single
file, then round the alley corner where no slot is visible (goal = courier, stop 3 m). The rear officers (9 and 12) stand
6–7 m back for 75–87 ticks (budget per seed ≈ 27–33 ticks). This is a placement defect, not follower pace: the generator
skips lamps near the cross streets but not near the three alleys. Officer 12 was the last in the queue because he is
slot 3.

**Fix (level design, generator).** `layouts/D-CORRIDOR/layout.py`: a kerb lamp within 4.5 m of an alley line that faces
the alley moves along the kerb to the nearest spot 6.5–10.5 m from the alley that keeps 2 m off every refuge door. The
lamp is moved, not dropped, so placement ids and light groups are unchanged. Six lamps move: (-93 → -96.5, -24),
(-93 → -98.5, 3), (-13 → -8.5, -24 and 3), (83 → 78.5, -24), (83 → 74.5, 3). The rebuilt `D-CORRIDOR.layout.json`
differs only in those six placements. `base.glb` differs only in their instance nodes (`glbDifference`). Shared
follower code is unchanged, so other levels are untouched: D-CORRIDOR is used only by L3.

**Numbers** (`runL3` complete, mortal, maxSeconds 600, the L3-06 rule: ≥ 95 % in 3–6 m, no run > 120 ticks):

| seed | main f187e028 | lane round 1 (a491ac5b) | round 2 |
|---|---|---|---|
| 1 | FAIL (9 92.3 %, 11 88.4 %, 12 81.5 %) | FAIL (10 94.6 %, 12 84.3 %) | **PASS** (11 95.6 %, worst run 26 ticks; others 100 %) |
| 2 | PASS | FAIL (12 88.7 %) | **PASS** (11 96.4 %, worst run 24 ticks; others 100 %) |
| 3 | PASS | PASS | **PASS** (100 %, 47 samples) |
| vote | 2/3 | 1/3 | **3/3** (local probe; remote acceptance below) |

**Remaining margin.** Seeds 1–2 now pass with a thin margin. The remaining miss is officer 11 (outer slot, lane +1.8 m)
bumping the next kerb lamp west of the alley while the courier walks near the north kerb. The same effect happens at the
(-109, 3) lamp on main seed 1 (11, 47 ticks). Ordinary sidewalk furniture inside the outer slot lane is a general
follower trait (shared slot lanes, used by L7 too). I did not change it.

### 2. L4 war-0 first windup: the opening flush runs its authored branches (commits 500815f2, 69d2d083)

**Cause.** `waves()` increments `s.wave` when it announces a wave. `flushGroups` runs after it in the same tick, so the
war-0 cohort flushes while `s.wave === 1`, and every `s.wave === 0` branch was dead. Because of that, the war-0 cohort
used the edge-cursor mouths (far street mouths) instead of each edge's nearest legal mouth. The spearhead grace then went
to walkers from the far south-west mouth (-40, -35), 39 m out, behind the solid perimeter until breach-west opened. The
fastest one wound up at 20.12 s.

**Who kills the fast arrivals (traced, main code).** The ungraced war-0 bodies that reach her from the north and east
doors (origins 9, 13, 37, 38) are shot by the soldiers' pistols from about 4 s on, at 2–7 m from the courier
(`combat.hit` from soldiers 78–96). The graced bodies are only engaged at contact, as designed. Soldiers were not changed.

**Fix.** `const opening = s.wave === 1` (the flush window of the announced war-0 cohort):
- The opening sorts each edge's eligible mouths by distance to the courier (authored intent: "selecting their nearest
  legal approach so opening cohorts reach the courier inside the 20-second contact window"). The west edge now uses the
  west door (-42.3, 10.2), 21.6 m out, instead of its street mouth (31 m).
- The first three courier-bound opening bodies keep the spearhead grace. They now come from the west door.
- The scripted 'inside' leg those branches set is removed. Every flushGroups mouth lies outside the wire, so a scripted
  straight walk at her froze the groups at their mouths (round-1 attempt 1: 31.15 s). The ordinary press walks them in.
- "Every opening group targets the courier" is **not** revived. The audit showed why (trade-off below). Groups keep the
  authored courier/soldier alternation. No alarm runner is counted as war-0, and counts, mouths, caps and soldier
  stats are unchanged.

| variant (L4, seed 1, passive low unless noted) | war-0 first windup | L4-07 first attack | kiting probe (retreat, 20 s) | breach-west first |
|---|---|---|---|---|
| main f187e028 | 20.12 s (flag) | 8.15 s | 2 attack starts, 1 landed hit (3.06/min PASS) | 5.18 s |
| v1: dead branches revived, all opening groups at the courier | 7.57 s | 7.33 s | **0 attacks, 0 hits (2 flags)** | 5.08 s |
| v2: v1 + grace on each group's lead | 8.18 s | — | 0 attacks | — |
| **v3 (committed): nearest mouths + grace, authored alternation** | **10.53 s** | **7.73 s** | **2 attack starts, 1 landed hit (3.00/min PASS)** | 7.05 s |

The v1 full remote audit (test-results/gtm2/threat-L4-v1): every L4 row PASS (L4-07 536/min, reach 100 %, first attack
7.33 s; breach-west 5.08 s, breach-south 7.25 s, breach-north 10.57 s; war-0 7.57 s), but two new flags:
`KITING_BELOW_ATTACKS_PER_MINUTE_2` and `KITING_LANDED_HITS_BELOW_2`. With every opening group courier-bound, the
≥ 3-horde trigger fires 1.4 s earlier, with the whole front on one side. The retreating courier's army MG then kills all
graced runners at 10–13 m (traced kills by `weapon.army-mg`). v3 keeps the kiting sample at main's level.

New test: `tests/engine/l4-opening-flush.test.ts`. It fails on main (the west edge uses origin 0) and passes on the lane.

### 3. L4 bot: escape route join inside the camp (commit bb86a333, QA tool only)

The bundle's `tests/engine/l4-contact.test.ts` "outside-wire routing" test (god-mode complete run, 520 s limit) timed
out on the lane. Trace: the courier holds the line at (-15.6, -15.3) instead of main's (-14.7, -14.7). At the break,
`joinLeg` picks the route segment nearest to her, which is the Lakeshore loop's return leg along z = -37.4, beyond the
north wire. She then walks at the wire beside a dead Alpha and two soldiers, swinging at an endless god-mode stream, and
never moves again (stuck in `hide` until the limit). This is a bot defect that the shifted opening exposed: inside the
camp the route now starts at its first leg (the escape gap). Outside, the nearest-leg join is unchanged. God-mode
complete seed 1 on the lane: 309.1 s, was a timeout. On main code: 302.8 s (was 301.4 s), so the bot change alone also
changes the L4 complete input.

### Verification (remote bundle, Hetzner; test-results/gtm2 in the lane worktree)

- `qa:threat --levels L3`: 0 flags. L3 army line over seeds 1–3: 4 / 4 / 3 officers.
- `qa:threat --levels L7`: 0 flags (L7 follower pace seeds 1–3: 0 flags).
- `qa:threat --levels L4` (v3, before bb86a333): **0 flags** (main: 1). war-0 10.53 s; L4-07 first attack 7.73 s
  (main 8.15 s); breach-west 7.05 s; breach-south 6.10 s; breach-north 10.70 s (main 10.32 s); kiting 2 starts /
  1 landed hit, PASS; hold: first breach 50.7 s with 42 alive, plaza minimum 34 after 45 s, ≥ 3 directions.
- `accept-sharded --level L3,L4`: unit failures none, **0 fresh FAILs**. L3-06 "calm squad following distance by
  member": **3/3 seeds PASS** (seed 1: 11 at 563/589, worst run 26; seed 2: 11 at 648/672, worst run 24; seed 3: 100 %).
  L3-06 squad at army arrival, mean over high seeds 1–10: 3.5 (≥ 2). The row stays NOT CHECKED only for its open
  real-input trajectory clause.
- Fingerprints `--tiers high`: L1, L2, L5–L10: **24/24 identical** with base.json. L3 diverges in all three inputs (the
  layout change; `empty` from tick 1). L4 complete/retry diverge from tick 2040 (war-0 flush). L4 empty is identical.
  L3/L4 recorded to test-results/gtm2/fp-L3L4.json (before bb86a333; re-record on merge).
- Vitest (remote): l4-opening-flush, infected-doorways, war-waves (nightly, high and low) PASS. l4-contact: 1 FAIL
  (outside-wire routing timeout). bb86a333 fixes that timeout (follow-up run below).

**Follow-up run after bb86a333** (test-results/gtm2b): `qa:threat --levels L4` **0 flags**, with the same numbers as
above (war-0 10.53 s, L4-07 7.73 s, kiting 2/1 PASS). L3/L4 fingerprints were recorded to test-results/gtm2b/fp-L3L4.json.
`l4-contact` "outside-wire routing": the run now **completes**, but the test's second assertion **fails**. Two
army-approach infected stall outside the north wire with a live route, which the test forbids:
- #293 (firefighter) at (-17.63, -17.50), ticks 14292–14593. State `attracted`, scripted goal (-4.8, -34.5), path of
  68 nodes. Soldiers 78 and 89 stand 0.7 m from it outside the wire, and it does not attack them.
- #201 (crawler, revived) at (-13.75, -17.52), ticks 14814–15115. State `idle`, scripted goal about (4.5, -1.9),
  path 0, nothing within 1.3 m, nav and solids clear.

Both follow `armyApproach` collapse orders (src/levels/L4/war/retreat.ts and approachOrders), which this lane did not
touch. The god-mode timeline differs from main's, so main's run never produced this. I see it as a latent collapse-
routing defect that the shifted run exposed. It is **not root-caused** (time box reached). Repro: the probe
/private/tmp/claude-501/s/703325048040/scratchpad/gtm/r2probes/gtm-probes/l4stuck.ts, copied into the worktree root's
gtm-probes/ (seed 1, god, maxSeconds 520).

### For the TEST phase

- Re-record fingerprints for **L3** (layout) and **L4** (war-0 flush + bot join), plus both nightly determinism traces.
  Everything else stays identical.
- Acceptance: L3 and L4. Expected: no fresh FAIL. L3-06 calm-follow 3/3 with a thin margin (officer 11 at 95.6–96.4 %).
- qa:threat L3/L4/L7: 0 flags expected. Re-run L4 after bb86a333, because the bot change moves the skilled route.
- Full suite: tests/engine/l4-contact.test.ts (batch; currently 1 FAIL, see above), tests/qa/invariants/war-waves.test.ts (nightly),
  tests/engine/determinism.test.ts.
- `npm run layouts:check D-CORRIDOR`: the outputs were rebuilt by the generator (6 lamp placements changed).

## Browser QA needed (round 2)

- L3, high then low, zoom 1 and 1.5: the six moved kerb lamps. Commerce north at x = -98.5 and -8.5 (z = 3),
  x = 74.5 (z = 3); Grove Boulevard north at x = -96.5, -8.5 and 78.5 (z = -24). Check that no lamp stands in a doorway,
  intersects a shop front or floats, and that the alley mouths at x = -90, -15 and 85 now look intentionally clear.
  Also check that the night light pools still read along both streets.
- L3: the squad following the courier through the x = -90 alley from Commerce Street north (about 45 s after the
  fallback). All four officers should stay within about 6 m, with no single-file queue at the corner.
- L4, high, zoom 1: the war turn (+0 to +12 s). The opening comes from the nearest mouths: the west door group
  (-42, 10) reaches the courier at about 8–11 s; the other groups take on soldiers. Check that no body pops in visibly at
  the west door (it must be off screen or occluded), and that nothing freezes at a mouth.
