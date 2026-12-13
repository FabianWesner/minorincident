# g-test-flow-2: sharded acceptance, a TEST phase that does not hold both slots, BUILD/TEST docs (2026-12-13)

Follow-up to [g-test-flow](../g-test-flow/README.md). Brief: acceptance dominated the TEST phase (L1 25 min, L4
70–85 min); make it much faster without dropping or loosening any row, prove identical outcomes, target all-level
acceptance under ~60 min on one runner (+ the Mac when GREEN).

## 1. Sharded acceptance (`tools/qa/accept-sharded.ts`)

Where the time went (`[qa:accept:time]` logs, new): `qa:accept` ran every level's parts one after another in one process;
only the threat-stage pool was parallel. Per level the parts are: threat stages, the low/complete receipt (built from the
skilled stage), the low/stationary probe, **seed extras** (every native receipt re-runs the whole route for seeds 2 and
3 inside `addSeedReceipts`: L4 complete 585 s = three routes), fixtures per tier (single tasks up to 1,800 runner-s:
L2/L3 production batteries, L1 spread census) and checkpoints.

Design: every part is a unit — `accept.ts --only stages|native|fixtures|checkpoints` (+ `--stages <id>`, `--seed 2|3`,
`--fixtures <task>`) — running as its own process into one `QA_ACCEPT_ROOT`; then one assembling run
`--reuse --stage-cache --sharded` recomputes nothing and writes the reports, indexes and the threat view. The same code
computes the same receipts; only the process boundary moves. Dependencies follow the serial order: complete after its
stages and seed units; fixtures after complete (L6/L7 fixtures read `<level>-<tier>-complete.json`); checkpoints after
complete; assembly last. Critical-path list scheduling over N slots; measured unit costs in
`tools/qa/accept/shard-costs.json` (`--record`); fixture tasks measured ≥ 45 s run alone, cheap ones share a process.
Fixture part receipts merge in plan order; a task that replaces `result.observations` (L3 batteries) merges as a
replacement. Several machines: `--groups runner=4,mac=2@2.5 --group <name>` gives each machine whole levels (no
cross-machine dependency), `--assemble-from <roots>` builds the reports from all receipts.

Why not checkpoint segments (the brief's suggestion): the rows are measured over continuous routes (phase rows,
announced waves, follower medians, reach windows, state hashes at the end); restarting from a checkpoint snapshot would
change what is measured unless every observer's state were snapshotted too. Part-level sharding needs no observer
change and its equality is mechanical. The longest single units now are whole tasks (L2 production batteries 1,800
runner-s), not segments of one route; splitting those batteries is the next lever (see open items).

### Proof: same rows

`node --import tsx/esm tools/qa/accept-sharded.ts --compare [--level L1,L4] <serial root> <sharded root>` compares every
row, global, clause value/status, policy error, threat flag and machine verdict (receipt paths and timestamps excluded).

| Comparison | Result |
|---|---|
| L1,L4 serial `qa:accept` vs sharded, same runner, same source (`tools/qa/accept-proof.sh L1,L4`) | identical |
| L1,L4 serial (runner) vs the final all-level split run (L1 on the runner, **L4 on the Mac**) | identical |
| L1 serial on the Mac vs serial on the runner | identical |
| L3,L6 serial vs sharded, same runner, 4 slots (after the dependency fixes): 4,317 s → 2,153 s | identical (incl. the L6 high fixture policy error, which the serial run has too) |
| L3,L6 serial (runner) vs the split run (L3, L6 on the **Mac**) | same statuses and verdicts; one value differs: L6-13 fists-only route, the maneuver samples drift from a yaw difference in the 14th digit (Mac vs Linux floating point, the known cross-machine divergence) |

### Numbers

| Run | Wall | Notes |
|---|---|---|
| L1+L4 serial `qa:accept --skip-browser`, runner | 3,406 s | stage pool 3 workers |
| L1+L4 sharded, runner 3 slots (first version) | 1,588 s | 2.1x; critical path L4 stages → complete (3 routes) |
| all levels sharded, runner 4 slots (first version) | 10,060 s | wasted 8,880 runner-s (seed units ran the stage pool) and 777 s (assembly re-ran L6 fixtures); fixed |
| **all levels, runner 4 slots + Mac 2 slots (fixed)** | **runner 3,550 s, Mac 2,670 s (started 6 min later, waiting for GREEN), assembly 28 s on the Mac → ~60 min** | 160 units; runner L1,L2,L8,L9,L10 (sum 14,186 runner-s); Mac L3–L7 (sum 5,338 s; one Mac slot ≈ 2.4 runner slots) |
| all levels, runner only, 4 slots (planned from measured costs) | ~7,060 s | sum 28,100 runner-s |
| L3+L6 serial vs sharded (4 slots), runner | 4,317 s → 2,153 s | 2.0x; bound by L3's production batteries (990 runner-s per tier) |
| serial all levels (estimate from the same costs) | ~6–7 h | never run whole in one go |

Per-level outcome of the split run (current main + this lane): machine rows failing G-13; policy error L6 high
controlled-fixtures (trajectory observer final-state hash); threat flags L3-02 stream, L4 war-0 first attack, L6 retreat
attack rate, L7 stuck chasers (corridor, encounters), L8 kiting hits and slow follower; 63 open review rows. These are
verdicts of the game, not of the sharding (see the L3,L6 proof row).

## 2. TEST phase without the both-slot wait

`test-phase.sh` now starts two one-slot jobs side by side (one sync): `suite` (default + batch with 2 workers, then
architecture) and `sim` (fingerprints, attribution, sharded acceptance with 3 parallel parts). Each takes the next free
slot in the runner FIFO; a lane job in the other slot slows them but never blocks them (12-13: the old single job waited
~63 min for the second slot). `--mac N`: acceptance runs after the sim job, split by whole levels between the runner (3
slots) and N Mac slots when mac-ok.sh is GREEN, assembled on the Mac. Start rule (docs/qa/deploy-gate.md): start the
TEST phase when `sh tools/remote/status.sh` shows an empty queue. `tools/qa/changed/timings.json` refreshed from the
12-13 TEST-phase run (`--record-timings` now strips runner job paths).

## 3. Docs

`docs/qa/test-strategy.md` (BUILD/TEST phase table), `docs/qa/deploy-gate.md` (where the gate sits, acceptance outcome
split, two-job TEST phase), `docs/tools/remote-runner.md`; lane usage block in
`epics-pipeline/briefs/_rules-1213-flow.md` (git-ignored).

## Also fixed (coordinator bug report)

`npm run test:changed` could not start Vitest in a slimmed Agent worktree (fixed path `node_modules/vitest/vitest.mjs`).
`tools/qa/changed/vitestEntry.ts` resolves it through Node's lookup from the worktree (walks up to the main checkout for
`.claude/worktrees/*`), then the main checkout via the git common dir; remote runs keep the job-local path. Test in
`tests/tools/test-changed.test.ts`; verified in this worktree with its node_modules link removed (5 files, 31 tests pass).

## Validation

- `tests/tools/accept-shards.test.ts` (6: plan/dependencies, scheduling, partition, fixture-part merge, root compare),
  `tests/tools/test-changed.test.ts` (11) pass locally; `npx tsc --noEmit -p .` clean; eslint clean on touched files.
- Remote jobs: L1,L4 proof (4,996 s), all-level first version (10,068 s), split runner part (3,556 s), L3,L6 proof (6,472 s).

## Open items

- Runner-only all-level acceptance is ~2 h; under 60 min needs the Mac (2 slots, GREEN). The runner's critical work is
  L2's production batteries (1,800 runner-s per tier, one fixture task). Splitting batteries into per-battery tasks (level
  QA code under tools/qa/acceptance/levels/L2,L3) would cut the runner share by ~25 min; not done (level-specific).
- `--mac` in test-phase.sh is wired but was exercised only through the standalone split run, not through a full
  test-phase.sh run.
- A Mac acceptance share competes with Astra for CPU; it only starts on GREEN and uses 2 slots.
- Mac shares give the same verdicts but not always bit-identical values (L6-13 drifted in the 14th digit of a yaw):
  Mac and Linux floating point differ. For a gate run whose numbers must match the runner's receipts exactly, keep
  `--mac 0` (runner only, ~2 h for all levels); for a fast TEST-phase verdict use `--mac 2` (~1 h).

## Browser QA needed
None (tooling only).
