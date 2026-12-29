# G-13: L8 follower line

Browser QA needed.

## Cause and change

L8 applied the natural offsets of the shared 1.2 m formation to rear rows compressed to a 0.75 m pitch. Slots 9 and 12 ended up only 0.452157 m apart, below the approximately 0.715 m body-contact distance. The authored targets therefore asked followers to overlap. The 10 m regroup override could also replace a tail slot with a near-courier target at cage turns.

The L8 plan now uses uniform 0.9 m rows without loose slot offsets, retains the 1.2 m column spacing, and regroups beyond 14 m. Both stopped rows and moving trail use this spacing. Shared follower code, pace rules, zombie counts/stats, geometry, acceptance targets and measurements are unchanged.

## Measurements

Main is ec93c736. Main low/complete seeds 1–3 were captured before edits in `test-results/accept-L8-main/receipts/L8-low-complete.json`. The exploratory main run was stopped after this receipt to reserve the two-hour budget for branch validation; high-tier main was not rerun.

Main seed 1 group median: 5.039622 m/s. Whole-window median/group ratios for ids 21/26/31/41: 0.9244 / 0.9060 / 0.9165 / 0.9064. These descriptive whole-window ratios are separate from acceptance's shared-stretch ratios. Main low seeds 1/2/3 whole-window id 21 ratios: 0.9244 / 0.8729 / 1.0296; id 31: 0.9165 / 0.9306 / 1.0515.

The first trial (blocked-slot center fallback) did not fix id 21 (seed-1 shared-stretch ratio 0.9035) and was reverted. Reducing compression while retaining loose slots improved id 21 to 0.9375 but still fell short; that trial was replaced by uniform rows.

Raw low-tier results: `test-results/accept-L8`.

Low-tier acceptance shared-stretch ratios (seeds 1 / 2 / 3):

| Follower | Main | Branch | Branch verdict |
| --- | --- | --- | --- |
| 16 | 1.0162 / 0.8800 / 1.0034 | 0.9993 / 1.0189 / 1.0160 | PASS |
| 21 | 0.9288 / 0.9039 / 0.9610 | 0.9995 / 0.9544 / 0.9316 | PASS |
| 26 | 0.9103 / 1.0677 / 1.0025 | 1.0118 / 1.0073 / 0.8996 | PASS |
| 31 | 0.9236 / 0.9739 / 0.9814 | 1.0305 / 1.0000 / 1.0000 | PASS |

Low-tier G-13 pace and wait-time clauses PASS; all 17 main low-tier L8 PASS clauses remain PASS. The unchanged acceptance uses its existing per-follower seed vote; this does not assert that every individual seed passes.

## High tier and full-command limitation

The high-tier native follower-only probe ran the existing `runSeed` observer for seeds 1–3 serially and the unchanged `followerPaceVerdict` with `stepsOnly`/`humansOnly`. Verdict: PASS, no flags. Raw seeds and verdict: `test-results/g13-high`.

| Follower | High shared-stretch ratios, seeds 1 / 2 / 3 | Verdict |
| --- | --- | --- |
| 16 | 0.9993 / 1.0189 / 1.0160 | PASS |
| 31 | 1.0305 / 1.0000 / 1.0000 | PASS |
| 21 | 0.9995 / 0.9544 / 0.9316 | PASS |
| 26 | 1.0118 / 1.0073 / 0.8996 | PASS |

The exact requested full acceptance command was started on Hetzner, but stopped during low/stationary after saving low/complete because its stationary seed runs threatened the two-hour timebox. It did **not** finish, so complete acceptance, stationary/high receipts, fixtures/checkpoints and the full no-row-regression requirement remain unqualified. The high pace probe supplies G-13 evidence, not a substitute for the full acceptance command. Browser QA needed.

## Validation

- `NODE_OPTIONS=--max-old-space-size=4096 npm run gate -- --only typecheck,lint,lint-ratchet,acceptance-doc`: PASS locally (48 s). The initial remote attempt passed typecheck/acceptance-doc, but lint exited 134 and gate summary generation could not resolve Git HEAD in the manifest snapshot; the local retry passed all four checks.
- `npx vitest run tests/levels/L8 --maxWorkers=1`: PASS, 1 test. This new regression checks actual L8 plan targets for all 28 slots in both stopped rows and the moving trail, requiring clearance above body contact.
- Browser QA needed: review the regular row spacing and the tail through cage turns, including natural movement appearance. This coding lane used no browsers.

## Outstanding at the timebox

`npx tsx tools/sim-runner/fingerprint.ts --levels L8 --out test-results/g13-fingerprint.json` was started on Hetzner. High/empty completed in 23.3 s and high/complete in 232.4 s (120 samples through tick 14400, tick-budget). It was stopped before the remaining cases because all six could not finish within the remaining two-hour budget. No partial fingerprint was installed: `tests/fixtures/sim-fingerprint/base.json` remains unchanged. The L8 fingerprint update is outstanding.

This lane is **not fully accepted**. Remaining work: finish the exact full acceptance command (including stationary/high, fixtures and checkpoints), establish the complete no-L8-row-regression result, regenerate all six L8 fingerprints and replace only those cases, and perform Browser QA. No checks remain running. No push, merge, deploy, browser use, shared sim edit, or protected-file edit was performed.
