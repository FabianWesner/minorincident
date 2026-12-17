# lane/chase-steering — retreat kiting: why chasers barely close (L7/L8)

Status: round 2 below (orchestrator decisions 2026-12-17). Round 1: **code done, target NOT met.** Fingerprints pending (sim change in every level). Threat audit L1–L10 running as a receipt
(logs: `/private/tmp/claude-501/s/703325048040/scratchpad/cs-threat-L*.log`).

## Measurement

Probe: the threat audit's own retreat-kiting policy on the complete bot (`kite-probe.ts`, scratchpad `chase-steering/`), plus a
per-tick classification of every infected chasing the courier (steer source, speed / run speed, closing rate).
20 s kiting window per seed; `a` attack starts on her, `h` landed hits while she moves, `c` mean closing rate (m/s).

| tree | L7 seeds 1–10 hits | L7 attacks | L7 closing | L8 seeds 1–3 hits |
|---|---|---|---|---|
| before 874694b29 (089115247) | 1,0,2,0,0,0,2,0,0,0 = 5 (1.5/min) | 73 | ~1.4 | 0,0,1 |
| main 42c529991 | 0 ×10 = 0 | 44 | ~0.68 | 0,1,2 |
| this lane | 0,0,1,0,0,0,0,0,1,0 = 2 (0.6/min) | 55 | ~1.06 | 0,1,1 |

Seed 1 (the seed the audit's kiting sample uses) stays at 0 hits in both levels, so `KITING_LANDED_HITS_BELOW_2` will most likely
still fire for L7 and L8.

## Causes found

1. **Chasers run at ~55 % of their run speed** on main *and* before 874694b29. Every bullet stagger resets the body's motion
   response to zero (AgentMotion `forced` → `resetResponse`), and the crowd response (6 m/s², jerk 48) needs ~0.8 s to get
   back to 4.5 m/s. Direct, aligned pursuit (align 0.95) averaged 0.64 × run speed. → fixed: pursuit steering
   (`steerHuman(..., pursue)`) now uses the courier's own limits (`pursuitMotionLimits = playerMotionLimits`, 9 m/s², jerk 80).
   L7 closing 0.68 → 1.06 m/s, attack starts 44 → 55 over 10 seeds.
2. **Every runner lunge on the kiting courier is cancelled by her fire.** All lunges in L7 seeds 1–3 started at 3.6–4.4 m
   (`lungeStartRange`) and were interrupted by a bullet stagger during the 0.35 s windup (designed: the windup consumes the
   cycle, a stun cancels it). Hits only land when several runners arrive together. Not changed (combat rule, not steering).
3. **Alpha ground slam / human grab whiffed by construction**: started at 3.2–3.6 m on a courier walking away at 2 m/s, the
   1 s slam (radius 4, centred on the planted Alpha) resolved with her at ~5.5 m. → fixed: planted area moves (slam, shield
   bash, human grab) start only if her position at the active tick is still inside the move's band; the drawn area stays the
   body-centred hit area.
4. **Alpha charges** miss because her retreat curves away from the horde centre and the charge line is stopped early by the
   pursuing runners in front of the Alpha (`physicalClearDistance`). Leading the charge by its flight time was tried: +3 hits
   over 10 L7 seeds, but it breaks the existing contract "a running circle cannot suppress every attack" (Alpha 0 hits on a
   circling courier), so it is **not** in this branch.
5. Collision audit 874694b29 shrank the L7 truck box at the kiting start (z 9.5–14 → 10.5–13) and moved the courier 0.5 m;
   the pack now starts behind her instead of across her path, so they chase straight away (closing = speed − 2 m/s). No
   steering regression from new colliders was found (flow-field and route steps are <15 % of chase ticks).
6. L8 seed 1 is not a steering problem: the sample is admitted by three runners at 7.6–9.7 m that are shot within one second;
   the remaining 19 s contain no chaser. It failed before 874694b29 too (all bisect receipts in b239-l7l8 show 0.00).

## Open (for the orchestrator)

- To reach ≥ 2 landed hits/min on seed 1, a combat-rule decision is needed (not steering): e.g. a lunge windup that a single
  bullet does not cancel, or the charge lead (needs a decision on the circle contract). Both change zombie threat everywhere.
- L8 seed 1 sample admission (three runners shot in 1 s) looks like an audit sampling issue.
- Full suite, fingerprints (all levels change), nightly determinism trace.

## Browser QA needed

- L7 start (truck at x≈275, z≈12), HIGH then LOW, zoom 1 and 0.5: runners chasing a backpedalling courier reach her and lunge;
  no foot sliding/skating when a runner re-accelerates after a flinch (now 0→4.5 m/s in ~0.5 s).
- Any level with a brute Alpha (L3/L5/L7): the slam telegraph circle still sits on the Alpha and the slam starts closer on a
  retreating courier; standing still still gets slammed from 3.5–4 m.

## Round 2 — orchestrator decisions 2026-12-17

1. **Lunge poise** (`Damage.ts`): a runner's lunge windup absorbs its first light firearm hit (handgun/AR/MG/nail;
   `heavyFirearm` shotgun/rocket, melee, explosions, knock-downs unchanged). The next light hit cancels the windup when the
   existing shared flinch cooldown (0.8 s, "automatic weapons must not pin a body") lets it through; the cooldown contract
   in `tests/engine/infected-ai.test.ts` stays as it was. Marked per attack id (`InfectedState.poiseAttackId`).
2. Charge lead not restored; running-circle contract kept.
3. **Kiting window** (`tools/qa/threat/kiting.ts`, all levels): the 20 s sample opens only once a chaser targeting the courier
   has stayed alive within 10 m of her for 60 ticks; written into the audit README text (`report.ts`).

Kiting probe (same policy, 20 s per seed), hits landed while moving:

| variant | L7 seeds 1–10 | L7 hits/min | L8 seeds 1–3 |
|---|---|---|---|
| round 1 only | 0,0,1,0,0,0,0,0,1,0 | 0.6 | 0,1,1 |
| + poise only (old window) | 0,0,0 (seeds 1–3) | 0 | 0,1,1 |
| + window rule only (no poise) | 4,2,3,1,1,2,4,2,5,3 | 8.1 | 3,1,1 |
| + poise + window rule (this branch) | 2,4,2,1,1,2,1,2,3,2 | 6.0 | 3,1,1 |

Every seed now has ≥ 1 hit in 20 s (≥ 3/min); seed 1: L7 6/min, L8 9/min. **The window rule produces the gain; poise
alone adds nothing measurable** (seeds 1–3 unchanged at 0 with the old window; with the new window 20 vs 27 L7 hits, within
noise). Kept because it was decided; worth a look in play whether it is needed.

### Threat audit L1–L10 (runner, this branch at f54547ddf) vs batch239

Every skilled route completes (L5 was mission-failed in batch239; fixed on main by b239-l5l6).

| Level | batch239 flags | this branch | note |
|---|---|---|---|
| L1 | 1 (phase/spread reachability) | same 1 | unchanged |
| L2 | 0 | **1 new: KITING_LANDED_HITS_BELOW_2:0.00** | window rule shifts the L2 seed-1 sample 7 ticks later (3984 → 3991) and its 2 hits become 0; seeds 1–5: 0,4,5,3,2 (old window 2,7,5,2,2). Noise of a single 20 s sample, not a lost threat |
| L3 | 0 | 0 | |
| L4 | 1 (wave breach-north no attack ≤ 20 s) | 0 | fixed |
| L5 | 1 (skilled mission-failed) | 1: L5-05 mean player/group attack starts/min FAIL | same flag on round 1 receipt (ae61003f6); not caused by poise/window |
| L6 | 2 (stop first attack > 15 s, breach1 first attack > 20 s) | **1 new: step/retreat SKILLED_PLAYER_ATTACKS_PER_MINUTE_BELOW_1_5** | skilled retreat 2.56 → 0.97 player attack starts/min, first attack 2 s → 60 s; old two flags gone. Not investigated (time box) |
| L7 | 1 (kiting 0.00) | **1 new: step/corridor BELOW_REACHABILITY_PERCENT_90** | kiting flag gone; the new flag is one passive sample with 2 nearby infected, 1 without a bounded path (id 304 at 1.3 m from the courier, tick 3615) |
| L8 | 21 (kiting 0.00 + 19 slow-follower + wait bound) | 2 (slow follower 16) | kiting flag gone |
| L9 | 0 | 0 | |
| L10 | 0 | 0 | |

### Round 3 — the two new flags (L6 retreat, L7 corridor)

**L6 `step/retreat SKILLED_PLAYER_ATTACKS_PER_MINUTE_BELOW_1_5`** (seed 1: 2.94 → 0.97/min, first attack 0.5 s → 60 s).
Bisect on the Mac (L6 audit reproduces the runner numbers exactly): main 2.94; + pursuit acceleration only 0.97; round 1 0.97;
head 0.97; head without poise 0.97 → the acceleration change moves seed 1. Over seeds 1–10 (same measurement, attack starts on
the courier during `step/retreat`, roars excluded) there is no threat loss:

| seed | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | starts | seeds < 1.5/min |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| main | 2.94 | 2.96 | 5.47 | 0.99 | 2.47 | 2.48 | 3.89 | 1.48 | 2.81 | 2.41 | 58 | 2 |
| branch | 0.97 | 4.48 | 4.52 | 0.96 | 4.01 | 3.45 | 2.94 | 2.50 | 1.99 | 1.47 | 55 | 3 |

Main has the same quiet-start pattern on seed 4 (first attack 75.8 s) and seed 9 (54.8 s). Seed 1 now lands in that tail. Not
changed: tuning for seed 1 would be fitting to one route; a multi-seed gate for this row would fix the flag (decision for the orchestrator).

**L7 `step/corridor BELOW_REACHABILITY_PERCENT_90`** (passive seed 1, tick 3615, id 304): id 304 is a **thrower Alpha**
(archetype brain; the pursuit-acceleration change does not touch it, and grab-throw is not a planted move). At tick 3510 it
starts `alpha.grab-throw` on a sedan; from tick 3525 the lifted sedan's nav blocker (2.4 × 0.9 m) sits on the Alpha's own cell, then the
thrown sedan lands at (45.7, 45.5) still covering it. The Alpha stands in a blocked cell and the audit finds no bounded
path for it, while it is 1.3 m from the courier and starting an attack. A held/thrown prop's blocker over its carrier, exposed by different
timing; not a body pushed into a no-route spot.
