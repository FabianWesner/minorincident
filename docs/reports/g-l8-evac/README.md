# L8 post-elephant evacuation remeasurement

Runtime baseline: main `a4fe5318637c318df0c587033b0f0290fa14ca93`. No gameplay code, specifications, or fingerprints changed.

## Confirmed measurements

The historical diagnostic was recovered from `c305f41c` (deleted in `a2a05ccd`), updated for current APIs, and placed in the L8 QA package to comply with architecture lint. Its original 545–600 s sampling window no longer reaches these runs: all three finish before 390 s.

| Seed | Native completion | Elephant cleared tick | Departure tick | Longest queue-head pause after elephant             |
| ---- | ----------------: | --------------------: | -------------: | --------------------------------------------------- |
| 1    |          381.05 s |                 21606 |          22384 | 6.07 s, actor 2, ticks 21958–22322, (94.67, 70.26)  |
| 2    |          389.17 s |                 22091 |          22871 | 2.75 s, actor 71, ticks 22643–22808, (95.32, 66.29) |
| 3    |          382.67 s |                 21685 |          22481 | 3.00 s, actor 71, ticks 22237–22417, (95.58, 66.14) |

Queue-head pauses measure time between movement of more than 0.1 m or advancement of the queue, after all arenas clear. The historical ~75 s corpse jam is gone for seeds 1–3; every measured pause is below 10 s. Departure includes the designed 10 s driver-seat wait.

### Moving-passive follower pace: gone

Measured the same 210 s window as the native threat stage with `SimObserver`'s followers-only observation. All qualified followers exceed the brief's 92% floor in both `step/escape` and `phase/breached`:

| Seed | Slowest actor | Samples | Median m/s | Matching group median m/s |  Ratio |
| ---- | ------------: | ------: | ---------: | ------------------------: | -----: |
| 1    |            10 |      51 |    4.40072 |                   4.53427 | 97.05% |
| 2    |            14 |      53 |    4.38640 |                   4.72560 | 92.82% |
| 3    |             7 |      38 |    4.44579 |                   4.59041 | 96.85% |

Each run ended at the intended 210 s tick budget. These are moving-passive measurements; the stationary acceptance receipts have no qualifying walking samples and were not substituted.

### Historical zebra carrier wait: gone

No legacy `arena.carrier` entity was observed in any seed through zebra phase 2. Phase-2 ticks were 11992, 12219, and 11644 for seeds 1–3. This is absence of that carrier path, not a measured zero-second pause of a moving actor. Current `arenas/fight.ts` infects all healthy arena animals at the breach before enclosure engagement, so the old healthy-animal carrier dependency is not reached. The historical attracted runner at (-10, -26) no longer holds the paddock for ~74 s. Zebra engagement ticks are 9928, 10283, and 10175.

All three requested historical defects are gone at this baseline. No simulation fix was made. This does not claim that every unrelated attracted infected actor anywhere in L8 was traced.

## Acceptance evidence

Ran on Hetzner, one worker, no browser:

`node --import tsx/esm tools/qa/accept.ts --level L8 --skip-browser --maxWorkers 1`

Both tier labels completed seeds 1–3 at the times above (quality is now a QA label with no sim effect). Both fixture sets: 4 clauses, 0 errors. Both checkpoint sets: 15 clauses, identical uninstrumented control, 0 errors. Summary: 0 fresh failing level rows; 10 incomplete review/browser rows.

Acceptance is **not clean on this main baseline**: global rows G-13 and G-22 are FAIL. Threat flags include `KITING_LANDED_HITS_BELOW_2:0.00` and `phase/breached:SLOW_FOLLOWER:7`. Exit 1 must not be presented as a pass. Seed-1 moving-passive actor 7 is 99.39% of its group median; its skilled ratio is 94.96%, below the tool's 95% threshold but above this brief's 92% floor. Skilled seed 3 also measures actor 26 at 89.97%; this is distinct from the requested moving-passive phase.

Raw receipts and logs are retained under ignored `test-results/g-l8-evac/`, not committed. Remote snapshot report generation emits missing-Git-history warnings (`manifest-only`); simulation and checkpoint checks completed.

## Browser QA needed

L8, normal gameplay quality and zoom: inspect the elephant corpse/APC approach around ticks 21606–22481 (roughly x 87–96, z 66–71), watch the queue head and crowd, and confirm smooth boarding. Inspect zebra carrier motion during the paddock engagement. No browser was started in this coding lane.

## Validation and reproduction

`npm run typecheck` passed. Focused ESLint on all three added diagnostic sources passed. No runtime change means no fingerprint or nightly trace renewal is needed.

The boarding diagnostic is restored under `tools/qa/acceptance/levels/L8/boarding-queue.ts`; run with `[seed] [fromSeconds] [toSeconds]` (defaults 1, 0, 1200). `passive-pace.ts` runs the three bounded passive seeds; `carrier-stall.ts` observes the historical primary-carrier field through zebra phase 2. Use `node --import tsx/esm <path>` through `tools/remote/run.sh`, one check at a time, and pull logs explicitly.

Two diagnostic attempts required correction: moving queued files invalidated the runner's early file manifest, and the generic follower-seed helper used a 1200 s budget rather than L8's 210 s threat window. The failed sync never ran a simulation; the oversized pace attempt was stopped and its output was not used. All published pace results come from the corrected bounded run.
