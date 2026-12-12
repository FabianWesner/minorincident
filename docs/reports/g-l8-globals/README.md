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

## Browser QA needed

No browser was started. L8, both low and high quality, zoom 1.5: inspect the escorted party through cage doors and turns, especially actor 7 (slot 4) at ticks 3300–4500 around x 0–22, z -5–63, and late recruits at ticks 13000–14000 near the gorilla approach (58,-15). Confirm blocked side slots follow the walked centre line without a rush toward the courier or visible body overlap. Inspect seed-1 opening retreat ticks 1930–3129, from (0,70) southwest, especially lunge contact around tick 2120 at approximately (-3,64.7). Also inspect melee crowd contact in other levels affected by the shared lunge correction. Check the post-elephant APC queue for regression around x 87–98, z 66–73.

## Paused 12-12 night, next steps (Opus integration lane)

State: `main` (10e4abde) is merged into lane/g-l8-globals (merge commit 309012c8). `tests/fixtures/sim-fingerprint/base.json` was resolved by taking main's file unchanged (no hand-merged hashes), so it does NOT yet contain the re-recorded lunge/trail cases; fingerprint compare on this branch is expected to fail until step 1 below. Typecheck passes on the merged tree. No remote result was obtained: the bundled job was still waiting for the runner's second slot when it was cancelled for the PO's Astra night run (both run.sh processes killed, no leftover processes on the runner). The temporary main baseline checkout was removed.

Attribution basis already established: main's batch-check at 18:58 (after astra-startcell 202463dd) reported 60/60 fingerprint cases identical against main's base.json, and the later main commits (f7ffd0c3, f792f293) touch only render/asset files. `centreFallback` on L8 is L8 data only (L7 already had it). So every case where the merged branch diverges from main's base.json is caused by the two lane changes; non-L8 divergences can only come from the ordinary-lunge spacing change.

Next steps:
1. One remote job (holds both slots): `fingerprint.ts --jobs 3 --compare tests/fixtures/sim-fingerprint/base.json --out test-results/g-l8-int/fp.json`, then `sh tools/qa/batch-check.sh --inner batch 1 none 3 L1,L2,L3,L4,L5,L6,L7,L8,L9,L10 4`, wrapped in `bash tools/remote/timing-isolated.sh --whole-run sh -c '...'` (pull `test-results/batch-check` and `test-results/g-l8-int`). Record the list of divergent cases with their first ticks, check outcomes are unchanged, and re-record only the divergent cases from fp.json into base.json.
2. Main baseline for the A/B (a temporary detached checkout of main, same command: `accept.ts --level L1..L10 --skip-browser --maxWorkers 3`, `QA_ACCEPT_ROOT=test-results/base-accept`), queued right after step 1. The only fresh main receipts are L3/L4 (test-results/batch-check in the main checkout, 12-12 20:23); the 12-08 accept-all receipts are too old.
3. Compare per level with the scratchpad script (fresh FAIL rows, threat flags/passive flags, skilled bot completion/deaths/damage per minute, kiting attacks/min, follower/escort survival for L5/L7/L8). Then write the Integration section and the merge recommendation.
