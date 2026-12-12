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
- All-level fingerprint comparison is queued after acceptance, with the same heap setting. No fingerprint case has been re-recorded yet.

Earlier queued attempts never started simulation; they were cancelled to refresh output paths and the source manifest. Original runner scarcity and failed pool placement are recorded in `b6be7a85`; this continuation has acquired a slot. Runner-1 was never contacted.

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

## Browser QA needed

No browser was started. L8, both low and high quality, zoom 1.5: inspect the escorted party through cage doors and turns, especially actor 7 (slot 4), and late recruits around the gorilla approach. Confirm blocked side slots follow the walked centre line without a rush toward the courier or visible body overlap. Inspect seed-1 opening retreat ticks 1930–3129, from (0,70) southwest, especially lunge contact around tick 2120 at approximately (-3,64.7). Also inspect melee crowd contact in other levels affected by the shared lunge correction. Check the post-elephant APC queue for regression around x 87–98, z 66–73.
