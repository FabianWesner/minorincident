# L8 globals investigation — blocked before fresh reproduction

Baseline worktree: `dac8092b` (main, including g-l8-evac). No gameplay, targets, seeds, specifications or fingerprints changed. **The requested acceptance goal is not verified and no fix is claimed.**

## Evidence available

The adjacent g-l8-evac worktree retains native receipts under ignored `test-results/g-l8-evac/`. These are historical leads, not current validation: retained low complete source hash is `b72692b4b61c779bfe5ffe807fac5fb38dfb1fb053ed9b6dd175baf140fab6dc`, whereas this worktree reports `355ea9bf2d399b13acc794d57d25821fc0ecb13df39b6d4b003bb35e08de24a2`.

- Retained stationary seed-1 breach: 25 admitted members; first player attack 13.3333 s after announcement; no wave flags. This opening satisfies the numeric G-22 cohort clauses.
- Retained skilled seed-1 actor 7: median 4.505 m/s versus matching human group median 4.744 m/s (94.96%). Retained skilled seed-3 actor 26: 4.278 versus 4.755 m/s (89.97%). These remain real measured threshold violations pending a movement trace; no classification as gameplay or measurement defect is proven.
- Retained threat kiting sample: 20 s, 3 attack starts, 0 landed hits, 39.9477 m movement. Zero hits is below the unchanged 2/min floor. This is a separate threat-audit result, not evidence that the opening cohort misses G-22's first-attack deadline.
- Running current `evaluate()` on the retained low complete, low stationary and high complete receipts produced **no failing G-13 or G-22 clauses**. Current acceptance voting considers each follower across seeds, whereas the ordinary L8 threat verdict retains seed-1 phase pace flags. Do not equate that voted result with every follower passing every seed.
- The retained `final-baseline/L8.json` summary contains older actor IDs (355+) and `test-results/v3-accept-b/` receipt paths. Its G-22 singleton/two-member reinforcement failures must not be used as fresh evidence for the retained 2026-12-12 receipts. Global review decisions also cite other levels (G-13 L5/L7; G-22 L4); review freshness and individual clauses need inspection in a fresh report.

## Fresh reproduction blocked

Queued the requested command through `tools/remote/run.sh`, with one worker, `NODE_OPTIONS=--max-old-space-size=4096`, a fresh `QA_ACCEPT_ROOT=test-results/g-l8-globals/baseline`, and explicit `--pull` for that directory:

```sh
sh tools/remote/run.sh "$PWD" \
  --pull test-results/g-l8-globals/baseline \
  --env QA_ACCEPT_ROOT=test-results/g-l8-globals/baseline \
  --env NODE_OPTIONS=--max-old-space-size=4096 \
  -- node --import tsx/esm tools/qa/accept.ts --level L8 --skip-browser --maxWorkers 1
```

The job never reached simulation: only runner-2 was active, both slots occupied by L4 jobs, with the main-checkout suite ahead in FIFO. After about half an hour of waiting, the existing pool scaling mechanism failed with placement errors in nbg1/fsn1 and `Primary IP limit exceeded` in hel1. No runner was created. Pending acceptance and pool-selection processes were cancelled and collected (exit 130/143); no check was left running. Runner-1 was never contacted. Initial queued attempt was also cancelled before execution to correct the output pull directory.

## Diagnostic prepared

`tools/qa/acceptance/levels/L8/globals-trace.ts [seed]` runs the ordinary complete route with the production follower observer and emits 2 Hz positions, speeds, locomotion, survivor slots, mode, path lengths and courier gaps, plus final phase pace receipts. It does not call `zoo.plan()` because that public planner can advance boarding. Run remotely, separately for seeds 1–3, redirect raw stdout to ignored captures. The trace itself has **not** executed remotely.

## Validation and open work

Typecheck, full `npm run lint`, focused ESLint for the trace, and the existing `tests/levels/L8/follower-spacing.test.ts` (one worker) passed. The spacing test covers straight-line slot clearance, not native motion through turns. No new behavioral test is claimed.

Outstanding: fresh baseline; actor/contact and attack traces; causal commit identification; gameplay/measurement classification; causal fix and regression tests; remote acceptance after the fix; all-level fingerprint comparison. No before/after improvement exists. No fixture was re-recorded because simulation is unchanged; the requested fingerprint comparison is still outstanding.

## Browser QA needed

No browser was started. Once a causal fix exists, inspect L8 at normal quality, zoom 1.5: actor 7 and nearby formation during breached travel, and seed-3 actor 26 after recruitment. Exact failure tick/position must come from the pending trace. Inspect opening breach contact around 20–40 s and moving retreat around ticks 1930–3129 (historical kiting sample). Also inspect cage turns and boarding for any routing/spacing change. These are QA targets, not claims of a reproduced visual defect.
