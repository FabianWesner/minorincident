# L8 globals: blocked trail slots and ordinary lunge contact

Baseline: `dac8092b` / prior investigation commit `b6be7a85`. This continuation uses the explicitly authorized single-process Mac exception, with a 4 GB Node heap. Full acceptance and all-level fingerprints run remotely, sequentially. No browser, zombie stat, threshold, seed or sample-set changes. Candidate L8 sim source hash: `e26f1d4322dec37d4da80e30a92130982a9afde6d315d1957779f47fc4212fb0`.

## Changes and causal evidence

**G-13:** an obstructed lateral trail slot fell back to the courier's current position. At cage walls this discarded that follower's place on the walked route and caused needless regroup/catch-up movement. L8 now enables the existing shared `centreFallback` option: use the reachable walked centre line at the same distance behind the courier. The formation algorithm and the existing 4.8 m/s base, catch-up ramp and caps are unchanged. This is a movement-planning defect, not incorrect speed arithmetic; the trace does not establish personal waiting time for actor 7.

A native seed-1 control that disables only this routing datum restores actor 7's exact baseline: 236 samples, median 4.5046287274 m/s versus matching human group median 4.7436582310 m/s, **94.9611%**, completion **381.05 s**. With the datum enabled, actor 7 has 242 samples, median 4.6629168308 versus 4.7781749919 m/s, **97.5878%**. This control retains the lunge fix, isolating the routing change rather than attributing the pace improvement to changed combat.

**Kiting / threat contact:** soft crowd spacing displaced ordinary lunges during their committed active burst. Declared travelling specials already bypass that spacing. Ordinary active lunges now receive the same treatment; windup spacing and the final hard-contact transaction remain authoritative. No speed, damage, reach, timing or recovery tuning changed.

Before: seed-1 sample ticks 1930–3129, 20 s moving, 3 attack starts, **0 hits / 0 per minute**. Runner 86 started its warning at tick 2020, remained 1.862 m away at tick 2070, and expired its burst at 2071 outside live strike reach. After the contact fix: the same sample gets **1 hit / 3 per minute**, clearing the unchanged 2/min floor. Runner 83 hits at tick 2120 for the ordinary 10 damage, after actual 7 m/s burst travel and contact around 1.12 m. Courier movement remains approximately 39.94 m in 20 s.

This is traced causality, not an acceptance bisect. The ordinary-lunge omission is already present in the earliest available squashed snapshot `2cc5adb2`; the controller introduced by `f28e6495` also leaves L8 centre fallback unset. Those are code origins, not a claim that either commit first failed today's acceptance suite.

## Native local evidence

Final candidate retains only centre fallback and active-lunge contact priority. A trial change to moving follower base pace was discarded because it introduced additional per-seed pace misses.

| Seed | Qualified human pace floor in breached phase | Actor 7 | Actor 26 | Completion |
| --- | ---: | ---: | ---: | ---: |
| 1 | 95.5825% (actor 24) | 97.5878% | 99.9253% | 389.5333 s |
| 2 | 97.1310% (actor 34) | 97.2548% | 124.3967% | 384.7000 s |
| 3 | 94.0828% (actor 21) | 99.0496% | 99.9931% | 383.2833 s |

Seed-3 actor 26 was 89.97% in the retained baseline receipt. **Seed-3 actor 21 still has a raw per-seed miss** (69 samples, 4.5159553694 versus 4.7999788000 m/s). Current acceptance votes per follower over seeds 1–3; this existing rule is unchanged. Do not describe the candidate as every raw per-seed measurement passing. Actor 21 passes in seeds 1 and 2. Calling the production `followerPaceVerdict` on the three final trace receipts returns PASS, 28 rows, zero flags/failing votes. Companion actor 2 is evaluated separately from the human group by the existing tool.

The full single-seed `probeRun` for low/complete seed 1, with the production acceptance observer, completes in 389.5333 s: zero deaths, zero sim errors, 27/28 survivors saved, **zero failing evaluated clauses**, including G-13/G-22 native clauses. It is not a substitute for the full acceptance matrix.

Supplementary final-candidate kiting diagnostics (outside the tool's ordinary seed-1 gating sample) measured seed 2 at zero hits and seed 3 at 6 hits/min. Seed 2 is a remaining diagnostic miss; the seed-1 gating result must not be presented as every kiting seed passing.

## G-22 reporting distinction

The retained baseline stationary opening cohort already passes: 25 admitted members, first player attack 13.3333 s after announcement, no wave flags. Running current evaluation on the retained low complete, low stationary and high complete receipts produces no failing G-13/G-22 clauses. The retained `final-baseline/L8.json` summary instead contains older actors (355+) and `test-results/v3-accept-b/` paths. Its singleton/two-member reinforcement failures are not fresh evidence for the 2026-12-12 native receipts. Global review decisions additionally cite other levels (G-13 L5/L7; G-22 L4).

A fresh, separate checkout of baseline `dac8092b` (sim hash `355ea9bf2d399b13acc794d57d25821fc0ecb13df39b6d4b003bb35e08de24a2`) also reproduces a **raw seed-2 stationary G-22 miss**: 25 opening members, no player attack in 180 s. The candidate retains that same miss. Seeds 1 and 3 record first attacks at 13.3333 and 13.5000 s. The existing course vote is unchanged; do not describe G-22 as every raw seed passing. The temporary baseline checkout was removed after its single process completed, and its receipt was retained under ignored captures.

The reproducible reported seed-1 failure here was the threat audit's real zero-hit kiting sample and seed-1 breached follower flag. No actors or phases were removed from measurement. Fresh report generation uses an empty output directory.

## Validation

- Typecheck passed; targeted ESLint passed. No full-tree ESLint or architecture tests run under the Mac exception.
- New focused tests cover obstructed trail-slot fallback and active-lunge spacing versus windup, including final physical clearance. Existing pile-up/contact test passed (one selected test, four skipped).
- Fresh stationary seed-1 control passed: 25 opening members, first attack 13.3333 s, no wave flags and zero failing evaluated clauses (180 s bounded control).
- The remote threat audit passed with zero flags (skilled complete, bounded passive observed; 747.7 s for both stages).
- Remote low/high complete seeds 1–3 all completed without errors at 389.5333 / 384.7000 / 383.2833 s, matching local measurements. Seed-1 full-observer state hash `158cc664` matches Mac and Linux.
- **Full remote acceptance passed (exit 0): native machine G-13 PASS, G-22 PASS; zero failing machine rows, zero fresh failing L8 rows, zero threat flags.** Ten L8 browser/PO rows remain incomplete. Whole compound G-13/G-22 status remains NOT CHECKED for open review clauses; their native machine verdict is PASS. Both fixture sets: 4 clauses, zero errors. Both checkpoint sets: 15 clauses, identical control, zero errors. Output: `test-results/g-l8-globals-2/final`; one worker, 4 GB heap; 5,042 s remote wall time including the matrix. Expected Git-history warnings come from manifest-only remote jobs, not failed sim checks.
- Full remote all-level fingerprint comparison completed: **26/60 identical, 34 divergent**, all outcomes unchanged, exit 1 against the old fixture. Seed 1, every 120 ticks, 240-second native profile budgets, Node v26.0.0/Linux x64 match baseline metadata. High/low core streams agree for all 30 profile pairs in both captures. Baseline-source controls passed (17 high-profile controls, exit 0); all 34 divergent tier cases are attributed to the intended changes and selectively re-recorded. The other 26 cases and all fixture metadata remain unchanged.

Earlier queued attempts never started simulation; they were cancelled to refresh output paths and the source manifest. Original runner scarcity and failed pool placement are recorded in `b6be7a85`; this continuation has acquired a slot. Runner-1 was never contacted.

## Fingerprint attribution and selective update

The full remote comparison used all 60 existing cases, seed 1, every 120 ticks, the original 1,800-tick empty / 240-second policy budgets and both tiers. It returned exit 1 against the old fixture: 26 identical, 34 divergent, **no changed outcomes**. This broad drift is expected from correcting shared ordinary-lunge contact in every level, rather than tuning L8 zombies separately.

To avoid absorbing unrelated drift, a separate `dac8092b` checkout ran 17 high-profile baseline controls remotely, one process at a time with the same 4 GB heap (exit 0; 712 s execution after queue/sync). For L1–L9 the controls extend two seconds beyond each first divergent sample. Every baseline prefix matches the old fixture through that sample, while the candidate differs there. These bounded controls are diagnostic only; they do not replace qualification cases or golden captures. L10 ran all three full profiles: **each complete baseline case is exactly equal to its old fixture**, including full digests and outcome. Thus the suspected earlier L10 route drift is not present in these cases. Both original and candidate full captures have identical high/low core streams for all 30 profile pairs, so the high-profile controls cover the paired low-tier witnesses.

Only the 34 cases below were replaced, using the full remote candidate capture. “Lunge contact” means the shared active-burst soft-spacing correction; the L8 moving cases additionally include the declared trail-centre fallback. No prefix capture was used as golden data.

| Level | Tier | Input | First changed tick | Intended cause |
| --- | --- | --- | ---: | --- |
| L1 | high | complete | 5280 | Lunge contact |
| L1 | high | retry | 5280 | Lunge contact |
| L1 | low | complete | 5280 | Lunge contact |
| L1 | low | retry | 5280 | Lunge contact |
| L2 | high | complete | 4680 | Lunge contact |
| L2 | high | retry | 4680 | Lunge contact |
| L2 | low | complete | 4680 | Lunge contact |
| L2 | low | retry | 4680 | Lunge contact |
| L3 | high | complete | 1680 | Lunge contact |
| L3 | high | retry | 1680 | Lunge contact |
| L3 | low | complete | 1680 | Lunge contact |
| L3 | low | retry | 1680 | Lunge contact |
| L4 | high | complete | 8880 | Lunge contact |
| L4 | low | complete | 8880 | Lunge contact |
| L5 | high | complete | 5280 | Lunge contact |
| L5 | low | complete | 5280 | Lunge contact |
| L6 | high | complete | 7800 | Lunge contact |
| L6 | low | complete | 7800 | Lunge contact |
| L7 | high | complete | 2160 | Lunge contact |
| L7 | high | retry | 2160 | Lunge contact |
| L7 | low | complete | 2160 | Lunge contact |
| L7 | low | retry | 2160 | Lunge contact |
| L8 | high | complete | 3240 | Trail-centre fallback and lunge contact |
| L8 | high | retry | 3240 | Trail-centre fallback and lunge contact |
| L8 | low | complete | 3240 | Trail-centre fallback and lunge contact |
| L8 | low | retry | 3240 | Trail-centre fallback and lunge contact |
| L9 | high | retry | 3840 | Lunge contact |
| L9 | low | retry | 3840 | Lunge contact |
| L10 | high | empty | 1800 | Lunge contact |
| L10 | high | complete | 600 | Lunge contact |
| L10 | high | retry | 600 | Lunge contact |
| L10 | low | empty | 1800 | Lunge contact |
| L10 | low | complete | 600 | Lunge contact |
| L10 | low | retry | 600 | Lunge contact |

Artifact verification after selective replacement: all 60 case objects equal the completed full remote candidate capture; the 26 unselected case objects equal the original fixture byte-for-byte when serialized, and metadata is unchanged. This is a receipt comparison, not a second simulation run against the updated fixture. Runtime source remained frozen throughout acceptance, fingerprints and controls. Captures and control receipts are ignored under `test-results/g-l8-globals-2/`; the temporary baseline worktree was removed after preserving them.

## Reproduction and artifacts

Full acceptance (remote, one worker):

```sh
sh tools/remote/run.sh "$PWD" \
  --pull test-results/g-l8-globals-2/final \
  --env QA_ACCEPT_ROOT=test-results/g-l8-globals-2/final \
  --env NODE_OPTIONS=--max-old-space-size=4096 -- \
  node --import tsx/esm tools/qa/accept.ts --level L8 --skip-browser --maxWorkers 1
```

All-level comparison (sequential cases, submitted after acceptance):

```sh
sh tools/remote/run.sh "$PWD" \
  --pull test-results/g-l8-globals-2/fingerprint.json \
  --env NODE_OPTIONS=--max-old-space-size=4096 -- \
  npx tsx tools/sim-runner/fingerprint.ts \
  --compare tests/fixtures/sim-fingerprint/base.json \
  --out test-results/g-l8-globals-2/fingerprint.json
```

Run `tools/qa/acceptance/levels/L8/globals-trace.ts [seed]` under `node --import tsx/esm`. Default mode observes the ordinary complete route; `--without-centre-fallback` is the explicit causal control. It emits 2 Hz positions, speeds, slots, locomotion and path lengths, final production pace receipts, state hash and completion. It does not call the planner for observation because that can advance boarding.

`kiting-trace.ts [seed]` uses the ordinary kiting policy and records telegraphs, damage, attacker state/position and final hit counts. Both scripts run one seed per process. Local raw captures are ignored under `test-results/g-l8-globals-2/`; none are committed. The initial blocked report is available in `b6be7a85`.

## Follow-up 12-14: retune for the no-lunge world (Opus)

Context: the ordinary-lunge spacing exemption was reverted in `7e4bd9a8` (orchestrator decision; ordinary infected stay as on
main). The lane's remote threat run after that showed L8 `SLOW_FOLLOWER` 6/5/24 (escape step and breached phase) and
`FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT`. `main` (fe50f738, with g-vehicle-campaign and the re-recorded L4/L9 base) is
merged in. After that merge, the seed-1 skilled route (the threat audit's skilled stage, `probeRun('L8','low','complete')`)
showed the real cause: **retries**. The lane's harder fights (lions x4/x3 and gorilla x1.25 from the PO, elephant 12000)
make the bot die in fights; main's bot never dies there, so three latent L8 restore bugs had never been exercised.

Fixes (L8 code only, no shared code, no stat, target or measurement change):

1. **Elephant retries never kept their wounds** (`LevelEightZoo.ts`, `escapeRouteCheckpointDue`). The `escape-route`
   checkpoint fired whenever the courier came within 12 m of the APC door, and the APC stands in the elephant yard, so it was
   taken mid-fight. A death then restored `escape-route`, `retainOnRetry` (keyed on `arena-*` checkpoints) kept nothing, and
   the elephant came back near full health every time. Trace: first attempt brought him to 676 HP, the restore put him at
   10471. With the corgi fix alone the run never finished (12 deaths, 1200 s tick budget). The checkpoint now waits until
   every arena is cleared.
2. **The corgi got lost after a restore** (`companion.ts`, `lookoutWalkOk`). Shared respawn snaps the corgi beside the courier,
   inside the shut pen. Its lookout took the outside rim point nearest the gate that the planner could reach, which was only a
   detour round the zoo; it ran ~100 m off to (45, -17) and stayed there until boarding (boarding window: 1104 of 1262
   escort ticks with it > 10 m away, the whole `FOLLOWER_WAIT` flag). From inside a pen the lookout must now be a short walk
   (path <= 2x direct + 8 m), otherwise it waits where it was put. The behaviour outside a pen is unchanged.
3. **A restored K9 dog idled outside the wall** (`zoo/gates.ts`, `recycleStranded`). After the keeper beat the dog is free,
   but its walk-in point (`scripted`) kept it out of stranded recycling. A lion retry restored it idle at (-0.8, -82):
   1 of 3 living infected unreachable for 30 s (`phase/breached:UNREACHABLE_SHARE_OVER_30_PERCENT_FOR_OVER_20_SECONDS`).
   The free dog is now recycled like any other stranded body.

4. **Escort front row held below the group** (`LevelEightZoo.ts`, `l8FollowerPace.courier.nearK` 1.12 -> 1.18). With the trail
   centre fallback the rows behind walk the 4.8 m/s base, while the front row within 5 m of the walking courier (4.05 m/s on
   the passive threat route) was capped at 1.12x = 4.54 m/s: 94.6 % of the group median, the passive `SLOW_FOLLOWER` 5/6/24
   flags. 1.18x keeps them with the group and still below the 1.2x catch-up beyond 5 m. A follower-pace *rule* change, not a
   target change.

The leg waves, plaza seal and centre fallback needed no retune.

### Before / after (native skilled route, low, `tools/qa/accept/probe.ts probeRun`; same rows the threat audit reads)

| Run | Completion | Follower pace flags (G-13 coverage) | Follower wait (far / escort ticks) | Other phase flags |
|---|---|---|---|---|
| main seed 1 | 381.05 s | breached:7 | 235 / 9480 = 2.48 % | — |
| main seed 2 | 405.18 s | breached:26, breached:21 | 213 / 9095 = 2.34 % | — |
| main seed 3 | 382.67 s | breached:21, breached:26 | 220 / 9132 = 2.41 % | — |
| lane before, seed 1 (after merging main) | 851.65 s | — | 1108 / 8711 = **12.7 % FAIL** | UNREACHABLE (breached) |
| lane, only the corgi fix, seed 1 | **tick budget (1200 s)** | — | 4 / 7449 | UNREACHABLE (breached) |
| lane final, seed 1 | 555.00 s | **none** | 89 / 8082 = 1.10 % | **none** |
| lane final, seed 2 | 518.50 s | breached:3 (94.7 %), breached:6 (94.4 %) | 339 / 8371 = 4.05 % | none |
| lane final, seed 3 | 529.13 s | **none** | 440 / 8427 = 5.22 % | none |

**Real `qa:threat --levels L8` (remote, final tree b044171e):** skilled complete in 552.88 s, wait upper bound 6.94 %,
skilled G-13 row: every follower 97.4-113.4 % of the group median (main: 2 at 94.4 %, 7 at 95.0 %). Fail flags:

| Flag | main | lane before (7e4bd9a8) | lane final |
|---|---|---|---|
| `L8/KITING_LANDED_HITS_BELOW_2:0.00` | yes | yes | yes (unchanged) |
| `L8/phase/breached:SLOW_FOLLOWER:7` (skilled coverage) | yes | — | **cleared** |
| `SLOW_FOLLOWER` 5 / 6 (passive, escape + breached) | — | yes | **cleared** |
| `SLOW_FOLLOWER:24` (passive, escape + breached) | — | yes | **still open** (94.0 %) |
| `FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT` | — | yes | **cleared** |
| `phase/breached:UNREACHABLE_...` (after merging main) | — | yes | **cleared** |

Open: passive follower 24 walks 4.51 m/s against a passive group median of 4.80 (threshold 4.56). It walked 4.50 on main
too, where the passive group median was 4.53 (most of the group was held at the courier by the old blocked-slot fallback); the
lane's centre fallback lifted the rest of the group to the 4.8 base, so 24 now shows as the outlier. It is not the front-row
cap (unchanged by the 1.18x change), so its own limit still has to be found (next step: trace 24's slot, mode and pace cap on
the passive route, probe scripts in the orchestrator scratchpad `l8g/scripts/` (skilled.mts, dog.mts, who.mts, wound.mts; run from the tree root, copy into an untracked non-ignored dir for run.sh); passive stage is 270 s on the runner).

Seed-1 native probes (`probeRun`, skilled stage only) before the last pace change: the lane had no follower or reachability flag there, which also clears main's
`phase/breached:SLOW_FOLLOWER:7`. Seeds 2-3 are context: main flags two followers on each, the lane two on seed 2 and none on
seed 3 (all misses are 90-95 % of the group median, the usual noise band). Completion is ~2.5 min longer than main because of
the PO's harder lions and gorilla and the 12000 HP elephant (one or two arena deaths per run, each retried against the wounded
animal as L8-11 intends).

Kiting (`L8/KITING_LANDED_HITS_BELOW_2`): unchanged and identical to main, 3 windups / 0 landed in the 20 s sample (ticks
1930-3129, plaza breach). The sample is taken at the opening breach before any lane change takes effect; 982 of its 1200
frames have no pressing infected because the courier and the soldiers kill the four runners within 4 s. Clearing it would mean
a denser or flanking opening breach (L8-04/L8-06 territory) or ordinary-infected contact changes; neither is done here. Left
as main's open flag.

### Fingerprints

- L1-L7, L9, L10 `--tiers high` vs `tests/fixtures/sim-fingerprint/base.json` (main fe50f738, which already holds the re-recorded
  L4/L9): **27/27 cases identical** (empty, complete and retry for each level; remote, `test-results/l8g-fp/fp.log`).
- L8 diverges by design. The six L8 cases (high/low x empty/complete/retry) are re-recorded in `base.json` from the final tree
  (remote fingerprint run, `--levels L8 --tiers high,low`); every other case of the file is byte-identical to main's.

### Tests run

`tests/levels/L8/retry-placement.test.ts` (new), `tests/engine/l8-uat-1212.test.ts`, `tests/levels/L8/*`: 13/13 pass.
`tsc --noEmit` clean; eslint clean on changed files.

### For the TEST phase

- Full suite: y (L8 code only, but the batch needs it). Architecture: y (no new seam writers).
- Fingerprints: L8 only (high and low). Every other level was proven identical above.
- Acceptance candidates: L8 (all S/L/O rows; expect G-13 PASS on seed 1, G-22 unchanged, completion about 555 s).
- `qa:threat --levels L8`: measured above: kiting (as main) + passive `SLOW_FOLLOWER:24` (open, see above).
- Seeds 2-3 after the last pace change (context, not gating): seed 2 breached:21 (94.6 %), seed 3 breached:16 (94.0 %),
  breached:31 (91.3 %); completions 528.7 / 561.1 s; wait 5.2 / 6.5 %.

### Round 3 (12-14 morning): follower 24, bundled threat + acceptance vs main (NOT merge-ready)

Main moved to f187e028 (88 commits incl. sim speed round 2, corgi wide-gap steering) and is merged (8012f125).

**Follower 24 traced** (passive route, `scratch` probe, seed 1): a zoo resident (`npc.cashier`) picked up at tick 5190 on the
plaza-to-flamingo leg, rear slot 20, joined right at its slot and walked exactly in formation at the courier's 4.5 m/s. With
the lane's trail-centre fallback the rest of the column stayed ~1 m behind its slots and walked the 4.8 m/s base, so the one
follower in perfect formation read as 94 % of the group. Main: same 4.5 m/s, but the column median was 4.53. Experiments
(remote/local, passive seed 1): catch-up ramp from 0.75 m instead of 2 m -> worse (19 and 24 flagged); **no centre fallback ->
no passive flag, column within 97.5 %**. Commit a2de7885: L8 drops `centreFallback` (L8 back to main's trail behaviour; seam
declaration and the lane's centre-fallback test reverted). The 1.18x front-row cap stays (its old comment overstated the
cause: the passive courier walks 4.5 m/s, not 4.05; corrected).

**Bundled remote runs** (lane 8012f125 and main f187e028, same commands: `qa:threat --levels L8`,
`accept-sharded.ts --level L8 --slots 2`; outputs `test-results/l8g-r3/` and main's `test-results/l8g-main-r3/`):

| Threat flag | main | lane |
|---|---|---|
| `KITING_LANDED_HITS_BELOW_2:0.00` | yes | yes |
| `phase/breached:SLOW_FOLLOWER:7` (skilled) | yes | — |
| `phase/breached:SLOW_FOLLOWER:16` (skilled, 94.4 %) | — | **yes** |
| `phase/breached:SLOW_FOLLOWER:21` (skilled, 94.9 %) | — | **yes** |
| passive `SLOW_FOLLOWER` (5/6/24) | — | — (cleared) |
| `FOLLOWER_WAIT` / `UNREACHABLE` | — | — |

Skilled completion: main 381.05 s, lane 534.48 s. The skilled per-follower pace row is a single-seed 95 % edge on both
branches (main's own seeds 2/3 flag 21/26 and 21/26); each lane change reshuffles which IDs dip below.

| Acceptance row (machine) | main | lane |
|---|---|---|
| G-13 | FAIL | FAIL |
| **G-22** | NOT CHECKED | **FAIL**: reinforcement@29641 admitted 2 (target >= 3); the lane's longer route reaches a late reinforcement clock that main never reaches |
| **L8-06** | PASS | **FAIL**: bounded-path reachable share seeds 1/2/3 = 100 / 75 / 83 % (target >= 90, 2 of 3) |
| all other G-xx and L8-xx | NOT CHECKED | NOT CHECKED (identical) |

Open (next round): (1) L8-06 reachability on seeds 2-3: which infected are unreachable (likely retry-restored arrivals or
leg cohorts; `blockedEvidence` in the receipts); (2) G-22: the late `tunnel-reinforcement` clock admitting 2 under the
population cap on the longer route; (3) skilled-route pace edge (16/21 vs main's 7).

Fingerprints: L8 high/low re-recorded from 8012f125; every other case equals main's base.json.

### Round 4 (12-14): L8-06 reachability, G-22 cohort count, pace edge

Probe scripts (replay the acceptance low/complete run with the observer; run from the tree root with
`node --import tsx/esm`): `tools/qa/acceptance/levels/L8/probes/` — `seed.mts <seed>` (completion, deaths, bounded reach,
cohorts, breached pace rows, wait share), `reach.mts` / `stuck.mts` (one body over a tick window / at one tick: boss state,
nav grid, neighbours, physical path entry, grid path vs direct), `cap.mts` (arrival batches with the population state),
`grid.mts` (nav dump); plus the orchestrator's `skilled/dog/who/wound/p24.mts`, copied so remote runs find them.

**1. L8-06 (bounded-path reach >= 90 %, 2 of 3 seeds).** The share is the *minimum over every sample* with an infected
within 30 m, so one blocked body in one sample fails a seed. Round-3 misses, traced:
- seed 3, tick 5161 (83 %): flamingo 53 dived at the courier in the pond gate, where her group waits, and stood wedged
  between civilians 5/6, the corgi and bird 57 for 4.5 s (its walk home could not move; the 5 s fly-home cap was the only
  way out). **Fix** `0d98af92`: a bird whose walk home gains < 0.25 m in 0.5 s flies home at once (existing eased flight,
  `motionProgress` tracker). Replay: it leaves at tick ~4920 instead of standing until 5190.
- seed 2, tick 24121 (75 %): runner 158 of the east (region 4) cohort. The post-seal climb-in point (`sealedEntry`) only
  needs a walk <= 2x its distance; the chosen point lay in the fenced cell west of the service lane (x 83-92, open only to
  the north). She walked on up the lane and the runner trailed a 44.5 m path for 12.7 m direct (3.5x). Same identity
  (158@79) in round 3 and round 4 replays, so systematic. **Fix** `f03ad229`: a point with a near-direct walk (<= 1.5x)
  wins; the 2x point stays the fallback, so a cohort still comes wherever one did before (PO UAT 4 unchanged).
- Other single-sample misses seen in replays (not changed, same code as main): a monkey perched on the primate roof
  (debris thrower; a perched body has no path entry, `isSealedInL8Enclosure` needs an open start cell); an alerted
  monkey prowling inside its pen while she stands at its gate (path 3.3x for a few seconds); a lion in flank recovery
  next to a shoved prop (nav cell inflated, 2 m from her, it had just hit her). Main samples these less because its bot
  never dies (no retries) and finishes ~2.5 min sooner (51-57 bounded samples vs 84-151).

**2. G-22 tunnel-reinforcement@29641 = 2 (target >= 3).** Not the population cap (living 7 of 200). Cause: a
**measurement miscount after a retry**. The elephant trumpet (`arenaCarriers(1, 3)`) admitted 3 both at 27752 and 29641.
The death at 27224 restored the `arena-elephant` checkpoint (24570), rolling the zoo's arrival log back by the 4 rows
admitted at 24594; the L8 wave hook's cursor (`arrivals.slice(cursor)`) stayed 4 ahead, so the 27752 cohort was not seen
and the 29641 cohort counted 2 of 3. **Fix** `edb279cc` (tools only): the hook resumes at the restored end
(`min(cursor, arrivals.length)`), ledger key `tick:id`; unit test `tests/levels/L8/wave-cursor.test.ts` (old hook: [0, 2],
new: [3, 3]). L4 (`emergedIds`) and L6 (`spawnLog`) hooks use the same cursor pattern; L4's war state survives retries,
L6 was not checked.

**Seeds 1-3 after both fixes** (native `seed.mts`, remote, tree f03ad229; reinforcement cohorts all >= 3 on every seed,
including the post-retry ones):

| Seed | Completion | Deaths | L8-06 min reach | Worst sample |
|---|---|---|---|---|
| 1 | 521.2 s | 3 | 50 % | tick 11041: monkey 61 perched on the primate roof + monkey 65 prowling in its pen, she at its gate |
| 2 | 761.7 s | 3 | 80 % | tick 5041: ordinary infected 69 south of the pond's south fence, 28 m from her inside the pond (flamingo fight); no short grid path (likely an arena carrier walking round to the group; not traced further) |
| 3 | 599.3 s | 5 | 50 % | tick 12361: lion 58 in flank recovery beside a shoved prop, 2 m from her, after hitting her |
| main 1/2/3 | 381 / 405 / 383 s | 0 / 1 / 1 | 100 / 100 / 100 % | (51-57 samples) |

L8-06 therefore stays FAIL. The two misses I could attribute to a lane defect are fixed; what is left is single samples
inside the lane's harder animal fights (PO UAT monkey/lion behaviour, more deaths and retries, ~2-6 min more route).
Main's monkey-roof and reach logic is identical, so these are sampling exposure, not new rules. Candidate next steps (each
a design decision, not done here): count a perched roof harasser by its authored drop point (as the probe already does
for a monkey on its way down); give arena leaps the flamingo's nav-clear landing check; or decide whether L8-06's
"minimum over every sample" should apply to animal-boss bodies inside an engaged arena (target change: orchestrator/PO).

**3. Skilled-route pace edge (G-13, seeds 1-3, breached phase, followers below 95 % of the group median).**

| Run | Seed 1 | Seed 2 | Seed 3 | Fail 2 of 3 |
|---|---|---|---|---|
| main f187e028 (acceptance receipt) | 7 = 95.0 % (edge) | 26 = 94.8, 21 = 95.0 | 26 = 90.0, 21 = 93.2 | 21, 26 |
| lane round 3 (8012f125) | 16 = 94.4, 21 = 94.9 | invalid (group median 0; corgi stood far at boarding for 6871 ticks, wait bound 44.9 %) | 21 = 75.9, 41 = 86.9, 16 = 89.8, 31 = 91.0, 29 = 94.5 | 16, 21 |
| lane round 4 (f03ad229, probe) | 4 = 94.1, 7 = 93.9, 8 = 93.9 | 26 = 90.4 | 7 = 94.7 | 7 |

Every run, main included, has 1-3 followers within 90-95 % per seed, and the IDs reshuffle with any change; the 2-of-3
vote fails on two IDs for main and on one ID for round 4. Round 3's seed-2 corgi boarding stall and seed-3 21 = 75.9 %
did not reproduce in round 4 (no code aimed at them; trajectory change).

**Bundled verification (remote, one job, tree 5db462ee, `test-results/l8g-r4b/`, run 2519 s):** tsc clean;
`tests/levels/L8` + `tests/engine/l8-uat-1212.test.ts` 14/14; eslint clean on changed files (local).

| Check | main f187e028 | lane round 3 | lane round 4 |
|---|---|---|---|
| L8-06 reach seeds 1/2/3 | 100 / 100 / 100 PASS | 100 / 75 / 83 FAIL | 50 / 80 / 50 FAIL |
| G-22 (L8) | NOT CHECKED | FAIL (@29641 = 2) | NOT CHECKED (no failing cohort; all reinforcements 3-6) |
| G-13 pace vote (2 of 3) | FAIL: 21, 26 | FAIL: 16, 21 | FAIL: 7 |
| G-13 wait bound seeds 1/2/3 | 2.5 / 2.3 / 2.4 % | 1.7 / 44.9 / 6.4 % | 5.9 / 3.3 / 4.9 % (all <= 10) |
| Skilled completion seeds 1/2/3 | 381 / 405 / 383 s | 534 / 662 / 536 s | 521 / 762 / 599 s |
| qa:threat skilled flags | SLOW_FOLLOWER 2, 7; breach WAVE_NO_ATTACK | SLOW 2, 16, 21; breach WAVE_NO_ATTACK | SLOW 4, 7, 8; breach WAVE_NO_ATTACK |
| qa:threat passive flags | KITING 0.00, SLOW 7 | KITING, SLOW 16/21 | KITING 0.00, SLOW 4, 7, 8 |

Fingerprints: non-L8 `--tiers high` vs `base.json`: **27/27 identical**. L8 high/low re-recorded from 5db462ee (complete
and retry changed, outcomes unchanged `tick-budget`; empty unchanged); every non-L8 case equals main's base.json.

**Merge readiness: not yet.** G-22 and the G-13 pace vote are no worse than main; L8-06 is worse (main passes all three
seeds). The remaining L8-06 misses are listed above with their causes; none is a stuck body, each is one sample.

### For the TEST phase (round 4)
- Full suite: y. Architecture: y (no new seams; L8 data/code and L8 QA hook only). Nightly: renew the L8 entry of
  `tests/nightly/sim-determinism.baseline.json` if it carries L8 (sim change in L8).
- Fingerprints: L8 only (re-recorded); others proven identical.
- Acceptance: L8 (expect L8-06 FAIL as above, G-22 no FAIL, G-13 FAIL on follower 7 only).
- Observer hash changes (tools/qa/acceptance/levels/L8/waves.ts).

### Round 5 (12-14): orchestrator decisions 1-5

New probe `probes/misses.mts <seed>` prints every bounded-reach sample below 90 % (the receipt keeps only the worst), with
each blocked body's arena role; `brain.mts`, `pond.mts`, `pen.mts` trace single bodies. Raw outputs: `test-results/l8g-r5*/`.

**1. Arena landings (decision 1).** `settleLanding` (src/levels/L8/arenas/tactics.ts): a landing off the nav grid, or within
6 m of her without a body-clear nav line to her, moves to the nearest spot she can reach (`solids.find` with
`reachableFromPlayer`, 4 m search); if there is none it stays. Applied to lion pounce/flank and monkey grab (end of the
travel move), the gorilla lunge, and the non-roof traversal landings (monkey fence vault, roof drop, gorilla descents).
Unit test `tests/levels/L8/arena-landing.test.ts` (4). Seed 3's lion sample (tick 12361) no longer occurs. Commits
34273414, 94a1a76f.

**2. Perched roof monkey (decision 2).** The drop point is now a named constant `monkeyRoofDrop` (behaviour-identical).
The L8 probe measures a perched harasser from it via the existing entrance seam (`perchedDropPoint`), so it counts only
when the drop point itself has a 2.5x path to her. Unit test `tests/levels/L8/perched-drop.test.ts`: open drop point
passes, a fenced one and one behind a long fence (only a far detour) still fail. Commit a8732274.

**3. Seed-1 pen monkey 65 (traced on the round-4 trajectory, `test-results/l8g-r5/s1-65-pen-old.txt`).** Not a fence case:
the monkey entry gate was **open** (arena phase 1, not armed) and the courier stood inside the pen zone, 3 m past the gate;
monkey 65 is slot 6, which waits until phase 2 (alerted, side hops). Its path to her was 1.0x at 11010, **3.3x at
11040-11070** (she stepped behind the 2 m wall stub at the primate-house doorway, x -13..-11, z 20), and 1.3x at 11100.
Reachable via the open gate; a one-second detour round a doorway stub. No change made. On the current tree the sample is
gone (seed 1 = 100 %).

**4. Seed-2 body 69 south of the pond (traced, `test-results/l8g-r5b/`, `l8g-r5c/pond.txt`).** It is the **pond keeper**
(`pondKeeperId` 69) after the K9 beat turned him: a runner whose home is his post at (0.74, -52.66), in the keeper yard
behind the pond's far fence (x -3..3, z -47..-60). The yard is closed toward the pond (full fence at z -46 and a fence at
z -52) and opens only south onto the outer road. Knocked down at ~3100, he got up at 4763 (ordinary recovery) and was
`attracted` by her gunfire in the pond. Bounded path to her: **561 m for 28 m direct (20x)**; to the pond's west exit
547 m. His search goal is re-issued every second (shot refresh), so most samples he has no path at all, and when he gets
one (1223 cells) he walks south, away. Not a carrier routing round (the probe is right), and not stuck in place by a bug:
an ordinary infected confined to a yard whose only way to her is a 550 m loop. Main has the same post and yard (the post
moved there in 2bbca7d9, "outside the closed north fence" in that commit's -z naming); main's run did not have him up
while she was within 30 m. **Not fixed: needs a decision** (see Open).

**5. L4/L6 wave cursors.** One shared `resumeCursor` (tools/qa/threat/waveHooks.ts) now used by L4, L6 and L8. **L6 was
affected**: it restores its world on a death, so `spawnLog` shrinks to the checkpoint copy and the old cursor skipped that
many rows of every later cohort. **L4 is guarded only**: `emergedIds` grows only in war/collapse, which keep the world on a
death. Test `tests/tools/wave-cursor-resume.test.ts` (old hooks: L6 6 of 8 members, L4 missed id 5). Commit d500774e.
Observer hash changes for L4 and L6 (tools/qa only; no sim change).

**Seed traces after items 1+2 (`misses.mts`, remote, tree 34273414):**

| Seed | Completion | Deaths | L8-06 min reach | Samples below 90 % |
|---|---|---|---|---|
| 1 | 544.2 s | 4 | **100 %** | none |
| 2 | 524.4 s | 4 | 80 % | 4921, 5041: pond keeper 69 in his yard (item 4) |
| 3 | 537.5 s | 4 | 85.7 % | 4921: flamingo 53, 4 ticks into its fly-home take-off (y 1.07) |

Seed-3 flamingo 53: the entry gate was open (fight not armed), the bird walked out, dived at her, was wedged in the waiting
group (companion 2, civilians 4/5/6, infected 52 within 1-2 m) and took off home at 4917 (the round-4 wedge fix working).
At 4921 it is airborne and `perched`; the census cannot route an airborne body (its own target is itself, 2.6 m from her).
The probe already skips the primate climbers for exactly this reason (`skipBoundedSample`, "airborne, not ground bodies").

**Bundled verification (remote, one job, tree 6afcabf2, `test-results/l8g-r5e/`, run 2319 s):** tsc clean;
`tests/levels/L8` + `tests/engine/l8-uat-1212.test.ts` + `tests/tools/wave-cursor-resume.test.ts` 24/24; eslint clean on
changed files (local).

| Check | main f187e028 | lane round 4 | lane round 5 |
|---|---|---|---|
| L8-06 reach seeds 1/2/3 | 100 / 100 / 100 PASS | 50 / 80 / 50 FAIL | **100 / 80 / 85.7 FAIL (1 of 3)** |
| G-22 (L8) | NOT CHECKED | NOT CHECKED | **PASS** (every announced cohort >= 3) |
| G-13 pace vote (2 of 3) | FAIL: 21, 26 | FAIL: 7 | FAIL: 21 (s1, s2), 26 (s1, s3), 31 (s2, s3) |
| G-13 wait bound seeds 1/2/3 | 2.5 / 2.3 / 2.4 % | 5.9 / 3.3 / 4.9 % | s2 6.9 %, s3 5.5 % (<= 10) |
| Skilled completion seeds 1/2/3 | 381 / 405 / 383 s | 521 / 762 / 599 s | 544 / 524 / 538 s |
| qa:threat flags | KITING 0.00; SLOW 2, 7; breach WAVE_NO_ATTACK | KITING; SLOW 4, 7, 8; breach WAVE_NO_ATTACK | KITING 0.00; SLOW 21, 26 |

Worst pace rows this round: seed 3 follower 31 = 88.7 % (main's worst: 26 = 90.0 %). The IDs keep reshuffling with every
lane change, as in rounds 3 and 4.

Fingerprints: non-L8 `--tiers high` vs `base.json`: **27/27 identical**. L8 high/low complete and retry re-recorded from
6afcabf2 (outcomes unchanged, `tick-budget`; empty unchanged); every other case equals main's base.json.

**Open: two decisions for the orchestrator (both affect L8-06; one of them is enough for 2 of 3 seeds):**
- Pond keeper yard (seed 2). Options: (a) the census leaves out bodies in the keeper yard while she is in the pond (the yard is
  a closed service pen toward the pond, like the arena pens of the 2026-11-12 rule); (b) gameplay: a door from the keeper
  yard into the pond (layouts/D-ZOO generator change), so a turned keeper comes at her through the pond; (c) gameplay:
  move the keeper post to the route side, which moves the K9 beat. I'd pick (b): the turned keeper is then a real threat
  instead of a body walking a 550 m loop. Fixing it alone makes seeds 1 and 2 pass (2 of 3).
- Airborne flamingo (seed 3): apply the existing roof-climb skip (`skipBoundedSample`, "airborne, not ground bodies") to
  arena flights as well. It is a measurement change, so I did not make it.

**Merge readiness: not yet.** G-22 now PASSES and the threat flags are no worse than main's (KITING as main; 2 SLOW_FOLLOWER
IDs, as main; the breach WAVE_NO_ATTACK flag is gone). L8-06 is still worse than main (1 of 3 seeds against main's 3 of 3),
and G-13 fails on 3 IDs against main's 2. That is the same edge as main, but by one more ID.

### For the TEST phase (round 5)
- Full suite: y. Architecture: y (new shared export `resumeCursor` in tools/qa; no sim seam). Nightly: renew L8 in
  `tests/nightly/sim-determinism.baseline.json` if it carries L8.
- Fingerprints: L8 only (re-recorded); the other 27 cases are proven identical.
- Acceptance: L8 (expect L8-06 FAIL 100/80/86, G-22 PASS, G-13 FAIL). Observer hash changes for L4, L6 and L8 (tools/qa
  wave hooks and the L8 probe); L4/L6 receipts need a fresh run for their status sheet, with no sim change.

### Round 6 (12-14): keeper-yard door, airborne flamingo, G-13 accepted

**2. Airborne flamingo (decision 2).** `skipBoundedSample` now also skips a flamingo whose traversal is a flight (its
fly-home arc), with the same comment style as the climbing-monkey skip; a landed bird counts as before. Unit test
`tests/levels/L8/flamingo-flight-census.test.ts`: a flying bird is skipped, a grounded bird and a monkey vault are not, and a
grounded flamingo behind a fence is unreachable. Census only, no sim change. Commit fc73845d.

**1. Keeper-yard door (decision 1): tried in the D-ZOO generator, then reverted. It breaks the level instead of fixing
the sample.** Generator change: the flamingo arena's far fence (z -46) got an always-open 3.2 m door inside the keeper
yard, with the same piece count, so every placement ID kept its number and only the 12 panels of that fence moved. Two
variants, A/B against main f187e028 with `probes/pondleg.mts` (seeds 1-3, remote; outputs `test-results/pondleg-*`):

| | main | door + yard road fenced off | door only (yard road stays open) |
|---|---|---|---|
| K9 dog bites the keeper (tick) | 2058 / 1998 / 2118 | **never, on all three seeds** (the dog's only way to him was the yard road) | 2034 / 2057 / bitten by another infected, turned 2250 |
| Pond leg: ordinary infected in pond + yard | 0 / 1 / 0 | 0 / 0 / 0 | 1 / 1 / 3 (peak 2) |
| Pond leg: hits on her per minute | 3.5 / 0 / 0 | 8.7 / 3.4 / 6.4 | 0 / 0 / 4.9 |
| Keeper walks into the pond | — | — | seed 3 (tick 4470) |

The door-only variant looked fine on the pond leg, so it went into the bundled run. That run failed: L8-06 seeds 2 and 3
fell to **33 %** (seed 2 tick 9481, seed 3 tick 7321: 4 of 6 nearby infected, e.g. 27, 32, 42, 75 and 22, 42, 79, 80, on
the outer road south of the lion approach at x -59..-62, z -57..-66, while she was on the lion approach). Five deaths on
seed 2 (against 4), and the skilled threat run went past its 600 s budget (the acceptance skilled stage took 2105 s). The
door joins the outer south road to the pond, so road infected that used to stay out of the route now head for her
through the keeper yard and the pond. This is the "floods the leg" case, so I reverted it (commit 14a09aad) and did not
tune it. The A/B probe stays.

**3. G-13:** accepted as is (orchestrator decision); no change.

**Bundled verification on the final tree (remote, tree 14a09aad, `test-results/l8g-r6/`, run 1125 s):** `tests/levels/L8` +
`tests/engine/l8-uat-1212.test.ts` + `tests/tools/wave-cursor-resume.test.ts` all pass; eslint clean on changed files;
typecheck clean in the door run (the revert only restores files).

| Check | main f187e028 | lane round 6 |
|---|---|---|
| L8-06 bounded reach, low seeds 1/2/3 | 100 / 100 / 100 | **100 / 80 / 100: PASS (2 of 3)**; high 100 / 100 / 100 |
| L8-06 row | PASS | **PASS** |
| G-22 | NOT CHECKED | PASS |
| G-13 | FAIL (21, 26) | FAIL (accepted, orchestrator decision 3) |
| qa:threat flags (skilled stage) | KITING 0.00; SLOW 2, 7; breach WAVE_NO_ATTACK | KITING 0.00; SLOW 21, 26 |
| Machine verdict | FAIL: G-13, L8-06 not | FAIL: G-13 only |

Fingerprints: the sim is the round-5 sim (round 6 changed the census only; the door was reverted). L8 high/low
**6/6 identical** to base.json (`--compare`, this run). The 27 non-L8 cases are identical to main's base.json (round 5
run; nothing outside L8 changed since). Seed 2's remaining 80 % is the pond keeper in his yard (round 5, item 4); it is
one seed of three.

**Merge readiness: yes.** Every L8 machine row is no worse than main except G-13, which you accepted. The threat flags
match main's count (KITING as main; two SLOW_FOLLOWER IDs, as main), and the breach WAVE_NO_ATTACK flag is gone.

### For the TEST phase (round 6)
- Full suite: y. Architecture: y. Nightly: renew L8 in `tests/nightly/sim-determinism.baseline.json` if it carries L8
  (round-5 sim change).
- Fingerprints: L8 as re-recorded in round 5 (proven 6/6 again); the others are identical.
- Acceptance: L8 (expect L8-06 PASS 2 of 3, G-22 PASS, G-13 FAIL). The observer hash changes for L4, L6 and L8.
- D-ZOO layout: unchanged from main (door added and reverted; the generator and the baked files match main byte for byte).

## Browser QA needed (additions)

- L8 high, zoom 1.5, lion pen: after a pounce or flank leap that ends beside a shoved crate, the lion should stand on her
  side of it (a short hop of up to 4 m is possible), not wedged behind it. The same goes for monkey fence vaults that land
  next to her and for gorilla lunges.

- L8 high, zoom 1.5, pond fight: a flamingo that dives into the group at the pond gate should lift off and fly home within
  about half a second instead of standing in the crowd.
- L8, east service lane (x 94-98, z -30..60) after the gorilla: the post-seal runners should come at her up the lane,
  not trail behind the fence of the cell west of it (x 83-92).

- L8 high, zoom 1.5: die once in the elephant yard (let the bull trample her), retry. The elephant must come back with its
  wounds, the corgi must stay in the yard near the courier (not run off west), and the objective must not jump to the APC.
- L8: die once in the lion pen; after the retry no K9 dog should stand idle outside the south wall.

## Browser QA needed

No browser was started. L8, both low and high quality, zoom 1.5: inspect the escorted party through cage doors and turns, especially actor 7 (slot 4) at ticks 3300–4500 around x 0–22, z -5–63, and late recruits at ticks 13000–14000 near the gorilla approach (58,-15). Confirm blocked side slots follow the walked centre line without a rush toward the courier or visible body overlap. Inspect seed-1 opening retreat ticks 1930–3129, from (0,70) southwest, especially lunge contact around tick 2120 at approximately (-3,64.7). Also inspect melee crowd contact in other levels affected by the shared lunge correction. Check the post-elephant APC queue for regression around x 87–98, z 66–73.

## Paused 12-12 night, next steps (Opus integration lane)

State: `main` (10e4abde) is merged into lane/g-l8-globals (merge commit 309012c8). `tests/fixtures/sim-fingerprint/base.json` was resolved by taking main's file unchanged (no hand-merged hashes), so it does NOT yet contain the re-recorded lunge/trail cases; fingerprint compare on this branch is expected to fail until step 1 below. Typecheck passes on the merged tree. No remote result was obtained: the bundled job was still waiting for the runner's second slot when it was cancelled for the PO's Astra night run (both run.sh processes killed, no leftover processes on the runner). The temporary main baseline checkout was removed.

Attribution basis already established: main's batch-check at 18:58 (after astra-startcell 202463dd) reported 60/60 fingerprint cases identical against main's base.json, and the later main commits (f7ffd0c3, f792f293) touch only render/asset files. `centreFallback` on L8 is L8 data only (L7 already had it). So every case where the merged branch diverges from main's base.json is caused by the two lane changes; non-L8 divergences can only come from the ordinary-lunge spacing change.

Next steps:
1. One remote job (holds both slots): `fingerprint.ts --jobs 3 --compare tests/fixtures/sim-fingerprint/base.json --out test-results/g-l8-int/fp.json`, then `sh tools/qa/batch-check.sh --inner batch 1 none 3 L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 4`, wrapped in `bash tools/remote/timing-isolated.sh --whole-run sh -c '...'` (pull `test-results/batch-check` and `test-results/g-l8-int`). Record the list of divergent cases with their first ticks, check outcomes are unchanged, and re-record only the divergent cases from fp.json into base.json.
2. Main baseline for the A/B (a temporary detached checkout of main, same command: `accept.ts --level L1..L10 --skip-browser --maxWorkers 3`, `QA_ACCEPT_ROOT=test-results/base-accept`), queued right after step 1. The only fresh main receipts are L3/L4 (test-results/batch-check in the main checkout, 12-12 20:23); the 12-08 accept-all receipts are too old.
3. Compare per level with the scratchpad script (fresh FAIL rows, threat flags/passive flags, skilled bot completion/deaths/damage per minute, kiting attacks/min, follower/escort survival for L5/L7/L8). Then write the Integration section and the merge recommendation.
