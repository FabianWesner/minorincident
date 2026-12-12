# g-test-capacity: fewer and bundled runner jobs (2026-12-12)

PO 12-12: "Can you improve that by doing less tests or bundle them, instead of doing one by one sequentially". One cx33 runner (4 vCPU, 8 GB, 2 slots), no more IPs.

## Before / after (wall times on mi-runner-2)

| Check | Before | After | Source |
|---|---|---|---|
| Full suite, 1 worker (`default`+`architecture`) | 1617 s | split: `default` per merge, `batch` (4 files, 818 s single-worker) per batch | suite-ev.log 12-12 |
| Per-merge `npm test` (default project), beside another runner job, 3 workers | over budget (4 slow files inside) | still over: 240 s with 75/101 files done | this lane, `batch-check --fast` |
| Per-merge `npm test`, whole runner, 4 workers | – | expected ~170–200 s (≈600 CPU-s); not measured, the runner was never free | estimate |
| Architecture projects, 1 worker | ~200 s inside the 1617 s | 228 s (13 files, 109 tests, pass) | this lane |
| Fingerprints, all levels, 1 process | 4779 s (60 cases) | 30 runs instead of 60 (dedup) → ~2390 CPU-s; with `--jobs 3` → expected ~900–1000 s (subset scaled) | fin2-cmp.log 12-12; subset below |
| Fingerprints L4,L8,L10, `--jobs 3` | 1986 s (sum of the 18 cases in fin2-cmp.log) | **457 s, 18/18 identical** (one slot, beside another job) | this lane |
| L4 native acceptance (`qa:accept --skip-browser`) | 4151 s / 5098 s | high complete + stationary + checkpoints are relabelled copies: expected ~45 % less (not measured, queue) | accept-final-fixes-L4.log, accept-l4-07-measure-L4.log |
| run.sh "sync" | "6316 s" | split: `queue 3485s, sync 16s, runner queue 0s, run 480s` (this lane's own job) | run.sh output |

Queueing, not testing, dominated: my first measurement job waited 3485 s in the FIFO behind two full 60-case fingerprint runs (one from another lane, one from the orchestrator), each ~80 min, each running the same simulation twice for the two tier labels.

## What changed (commits on lane/g-test-capacity)

1. **Tier dedup** (`tools/sim-runner/fingerprint.ts`, `tools/qa/accept.ts`, `tools/qa/accept/tierLabel.ts`). The fingerprint's tier label never even reached the simulation (`LevelRunHooks.quality` has no reader), so its high/low cases were the same run twice. Now one run per (level, input), written under both labels: same `base.json` format and case order, record and compare unchanged (`--each-tier` restores separate runs; local check: `--each-tier` output byte-identical to the deduplicated output). `qa:accept` runs native routes and checkpoint probes on low and writes the high receipts as relabelled copies (`--tier-runs each` runs both). Evidence: the 12-07 receipts of all ten levels, relabelled low vs separately run high, differ only in `generatedAt` and the state hashes (the state stores `campaign.settings.quality`); the one other 12-07 difference (L3 objective timeline, 1 tick) is gone on current main: an L3 210 s complete run low vs high gives identical tier-neutral hashes at all 207 samples. Fixture receipts still run per tier (some read per-tier browser evidence such as draw-call proofs).
   Guard: `tests/shared/tier-accessor.test.ts` new case, an L1 bot run (12 s) with campaign quality low vs high, same state every second apart from the stored setting (4 s). The fingerprint tools are no longer part of the acceptance observer hash.
2. **`--jobs N`** for fingerprints: (level, input) units in N child processes, deterministic order; local check L1+L6 × empty+complete: `--jobs 2` output byte-identical to sequential.
3. **`batch` Vitest project**: `l4-contact`, `determinism`, `vehicles`, `tick-fields` (818 s of 1617 s) leave `npm test`, run in `npm run test:batch` (900 s budget), in the deploy gate (new step `batch`, runner lane `interactions`) and in `batch-check.sh`. No assertion changed. They are not redundant with fingerprints (perturbation, restore and replay checks); the 258 s outside-wire test is a whole L4 route and cannot be shortened without losing its point.
4. **`tools/qa/batch-check.sh [L4,L8]`**: one `run.sh` job holding both slots: default+batch+architecture projects, all-level fingerprint compare `--jobs 3`, native acceptance for the levels; one summary (`test-results/batch-check/summary.md`). `--fast`: `npm test` with 4 workers, plus architecture only when an import line changed vs main.
5. **FIFO fairness** (`tools/remote/local-slot.py`): confirmed bug: a polling head was moved behind younger tickets every 60 s (`dispatchNs`), so the slot went to whoever was head when it freed. Now strict arrival order; only a head that stopped polling for 60 s is skipped, and it regains its place when it polls. The Mac slot goes to the oldest ticket the Mac can run. New check `test_polling_head_keeps_its_place_over_younger_tickets` fails on the old code, passes now (`python3 -I tools/remote/check.py --unit`: 27 run, 3 skipped, OK).
6. **run.sh timing**: `queue`, `sync`, `runner queue`, `run` separately.
7. Docs: `docs/tools/remote-runner.md` ("Fast and batch checks", FIFO), `docs/qa/test-strategy.md`, `docs/qa/deploy-gate.md`, lesson in `docs/process/lessons-learned.md`.

## Validation
- `npx tsc --noEmit` clean; eslint clean on touched TS files; prettier clean on new/edited files that were clean before.
- `npx vitest run tests/shared/tier-accessor.test.ts` 3/3 (local).
- Remote `batch-check --fast` (before the 4-worker fix): architecture 109/109 pass in 228 s; `npm test` hit the 240 s budget beside another job (no failing test, 75/101 files done).
- Fingerprint compare vs `base.json`: subset below; full 60/60 compare not run (queue).

## Subset measurement
`sh tools/remote/run.sh "$PWD" -- sh -c 'npx tsx tools/sim-runner/fingerprint.ts --levels L4,L8,L10 --jobs 3 --compare tests/fixtures/sim-fingerprint/base.json'` on mi-runner-2, one slot, beside another lane's fingerprint job (load ~3.5): **457 s, 18/18 cases identical to `base.json`** (before: 1986 s for the same 18 cases, sequential, quiet runner). 4.3x faster: 2x from the tier dedup, the rest from 3 children; per-unit times were 5–40 % slower than on the quiet runner because of the neighbour job. Wait: queue 465 s, sync 14 s.

## Risks / open items
- `npm test` fits 240 s only with the whole runner (4 workers). With another job beside it, it does not; `batch-check --fast` therefore holds both slots. If that is too blocking, the next candidates for `batch` are save-progression (55 s), navigation (39 s), combat/missions (35 s each), which would cut per-merge coverage further: PO/orchestrator decision.
- The orchestrator's full-suite command must now include `--project batch` (and `architecture-fixtures`, which the 12-12 command also left out); `batch-check.sh` does.
- All lanes need the new `local-slot.py` (merged main) for strict order; old clients still rotate their own view.
- Changing `tools/qa/accept/probe.ts` (observer-hash exclusion) changes the observer hash once: existing acceptance receipts are re-measured at the next run.
- Not measured end to end: the full `batch-check.sh` (expected ~35–45 min holding both slots: suite ~9 min, architecture ~4 min, fingerprints ~15 min, L4 acceptance ~25 min) and post-change L4 acceptance. Run it once in a quiet window: `sh tools/qa/batch-check.sh L4`.
- Optional further cut: the three L8 locality tests in `determinism.test.ts` each rerun the same 1800-tick baseline (3 × 35 s); one shared baseline would save ~70 s of batch CPU.

## Browser QA needed
None (tooling only).
