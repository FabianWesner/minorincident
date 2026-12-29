# Remote runner pool (Hetzner)

The Mac is the bottleneck for heavy tests. `tools/remote/` runs a command for your worktree on Hetzner `cx33` servers
(4 shared vCPU, 8 GB, Ubuntu 24.04, Node 26.0.0, Playwright Chromium + deps, FFmpeg for the existing audio measurements, 4 GB swap), named `mi-runner-2..4` (`mi-runner-1` was handed to another project on 2026-12-11 and is excluded via `MI_RETIRED`; never touch it),
all labelled `project=minor-incident`. Each runner has 2 job slots (like `sim-lock.sh`).

Lanes run focused tests plus `npm test`. The orchestrator runs the full suite plus `npm run test:nightly` once per merge batch. Use the pool for CPU suites (unit, levels and sim; at most four Vitest workers). The deploy browser gate stays local with at most two GPU browsers. Remote SwiftShader browser runs are opt-in through `npm run scene:matrix:remote` and `npm run test:e2e:remote`; the full remote matrix is too slow for the gate. See [deploy gate](../qa/deploy-gate.md).

## Use (lanes)
```sh
# unit / sim / levels
sh tools/remote/run.sh $PWD -- npx vitest run tests/levels/L2.test.ts --maxWorkers=2
# Timing budgets: reserve both runner slots for the measured gate command.
sh tools/remote/run.sh "$PWD" -- bash tools/remote/timing-isolated.sh --whole-run npm test
# result files back to your worktree (paths relative to the repo root; pulled even when the command fails)
sh tools/remote/run.sh $PWD --pull test-results/playwright/results.json -- sh -c 'npm run build && npx playwright test tests/e2e/smoke.spec.ts --project=chromium --workers=2'
# extra env / paths that are normally not synced
sh tools/remote/run.sh $PWD --env FOO=1 --with epics-pipeline/refs -- <command>
sh tools/remote/status.sh        # servers, slots, queue, load, price
```
* Do NOT wrap in `sim-lock.sh` / `e2e-lock.sh` (they are Mac locks; on the runner the slot limit does that). Use `--maxWorkers=2` / `--workers=2`.
* The exit code is the command's. Output streams live. Dispatch is FIFO across lanes; the queue and local slot appear in `status.sh`.
* If no remote runner has a free slot (or the pool is unreachable), supported CPU suites may use the Mac fallback: `tests/unit`, `tests/sim`, `tests/levels`, `npm test`, and `test:nightly`. It admits one local job only when no browser reservation/Chrome GPU process or quiet-run is active, load is below 6, and at least 4 GB RAM is free. Vitest commands are capped at four workers and wait for browser/quiet-Mac admission before starting. The known `bash tools/remote/timing-isolated.sh [--whole-run|--all]` wrapper is expanded to its CPU command locally; remote slot locks are unnecessary on the Mac. Other shell wrappers, non-Vitest scripts (including the bot-based `npm run test:levels`), and browser/perf commands are ineligible for Mac fallback. Use direct `npx vitest run tests/levels/...` for focused level tests.
* The Mac uses the worktree argument as its working directory, resolves Vitest from that worktree’s installed dependencies, applies `--env`, and streams the normal Vitest reporters/exit code. `--pull` results are already in that worktree; `--with` needs no copy locally. No dependency installation or browser launch happens on the Mac fallback.
* New files wait whenever a GPU/browser reservation or `quiet-run` starts. Current files finish; the job retains its single local slot and resumes without rerunning finished files. Vitest's public threads-pool API gates each file's run message, including sequential timing projects. Paused coordinators advertise `mi-local-cpu-yielded`; active files advertise Vitest so both quiet-run preflights wait for them to drain. This adapter targets the pinned Vitest 5 API; rerun the focused checks on upgrades.
* Admission uses lane-infra's `tools/browser-busy.sh` when available, including the main checkout's merged helper. Until then it probes the actual legacy locks, pooled GPU/exclusive reservations, and Chrome processes. The RAM threshold counts free physical pages, excluding inactive caches, compressed memory and swap. Unavailable samples refuse admission.
* FIFO tickets live under `$TMPDIR/minor-incident-remote-queue/` (override `MI_LOCAL_QUEUE` only for isolated checks). Dead owners are removed. Remote slots go strictly in arrival order: the oldest ticket whose owner is still polling (every ~3 s) is the head; a head that has not polled for 60 s (hung or suspended `run.sh`) is skipped, not reordered, and is head again as soon as it polls. The head dispatches remote-first, holding its place through sync until actual remote slot admission. The local Mac slot goes to the oldest polling ticket whose command the Mac can run, once the pool is full or unreachable (an older remote-only command does not keep it idle). Until 2026-12-12 a waiting head was moved behind younger tickets every 60 s, so whoever was head when a slot freed got it; all lanes need this `local-slot.py` for strict order (older clients still write the ignored `dispatchNs`). `status.sh` shows each waiting lane and local running/yielded phase with active file count. All lanes must use this runner version and the same TMPDIR for machine-wide FIFO ordering.
* `run.sh` reports three waits: `[remote] queue Ns` (Mac FIFO until a runner slot is free), `sync Ns` (rsync, manifest, job copy) and at the end `runner queue Ns, run Ns` (runner-side slot wait from `exec.sh`, then the command). Before 2026-12-12 the single `sync` figure included the FIFO wait (a '6316 s sync' was queueing).
* Each admission appends one locked JSON line to `$TMPDIR/mi-waits.jsonl`: `{lane, lock:"remote"|"local", waitMs, ts}`. Wait covers queue entry through slot acquisition, including remote sync. Set `MI_LANE` to name the lane; the default is the worktree basename. `MI_LOCAL_FALLBACK=0` disables only Mac dispatch.
* `timing-isolated.sh` reserves both runner slots in order. Its default mode releases the extra slot when Vitest reaches functional tests. Add `--whole-run` for gate/nightly wall-time measurements so another CPU job cannot distort either the 4/6 ms budgets or the measured duration. Existing jobs finish before admission; locks release when the command exits. Queue/sync time is separate from test execution time.
* Playwright needs a build first: put `npm run build &&` in the command (`dist/` is not synced). Linux uses SwiftShader (no GPU), the config handles that.
* Synced: tracked + untracked-not-ignored files. Not synced: `node_modules`, `dist`, `.git`, `test-results/`, `initial-drafts/`, `experiment/`, `references/`, `drafts-pipeline/`, `epics-pipeline/`, `folio-2025/`, and `assets/**/*.{blend,wav,ogg,mp3,webm,mp4}`. Use `--with <path>` to add one.
* `node_modules` is installed with `npm ci` only when `package.json`/`package-lock.json` changed (cached by hash on the runner, hardlinked into each workspace).
* The remote workspace is a commit-less git repo (index only), because some tests call `git ls-files`. `git log/diff` do not work there.
* Per-worktree sync cache: `/srv/mi/ws/<worktree>-<hash>`. The first sync of a new worktree seeds from the newest cache (hardlinks); later syncs send only changes. The cache is only written by rsync and the manifest update, under a local sync lock.
* Before each sync, `run.sh` removes caches unused for more than 2 hours, then removes oldest eligible caches if `/` has less than 15 GB free, stopping at 15 GB. It protects the cache being synced and caches whose corresponding job directory contains a live process. Set `MI_GC_DRY=1` to print the proposed removals without deleting them.
* Every run gets its own job dir `/srv/mi/jobs/<worktree>-<hash>-<pid>-<time>`: a full `cp -a` of the cache (about 270 MB of source, a few seconds). Parallel runs from the same worktree therefore never write into each other's files. Results (`--pull`) are copied back first, then the job dir is deleted, even when the command fails. Job dirs older than 24 h left by a dropped run are removed at the next sync.
* The job runs detached on the runner (`setsid`, log `<job>.run/log`, exit code `<job>.run/exit`), so a dropped ssh does not kill it. `run.sh` follows the log with a reconnecting loop that resumes at the last byte offset (no duplicated output) and returns the remote exit code; a local SIGINT/SIGTERM kills the remote job.
* ssh and rsync use `ServerAliveInterval=15`, `ServerAliveCountMax=8`. The sync steps (connect, rsync, manifest, job copy) are retried up to 3 times when ssh exits 255; the follow loop retries up to 10 times with backoff. The remote command itself is never retried.
* Never put secrets in the command or `--env`. The runner has no `.env`.

## Changed-only checks and the TEST phase (PO 12-13)

* Lanes, during BUILD: `npm run test:changed` runs only the Vitest files the diff vs main can reach (import graph, level
  names, name matches; budget 120 runner-s), locally with `--maxWorkers=1` after `mac-ok.sh`; never waits (exit 75 =
  deferred). `--plan` prints the plan and the "For the TEST phase" block (deferred files, full suite yes/no,
  architecture yes/no, fingerprint levels, acceptance candidates). `--remote` sends the chosen + deferred files as ONE
  run.sh job.
* Orchestrator, TEST phase: `sh tools/qa/test-phase.sh [--mac 2] <lane branch>...` merges the lanes onto a temporary
  integration branch (one /tmp worktree, removed afterwards) and runs two one-slot remote jobs side by side (no
  both-slot wait): the suite (2 workers + architecture) and the simulation part (fingerprints for the union of reachable
  levels with per-lane attribution, sharded acceptance for diverged levels; with `--mac N` the acceptance levels are
  split between the runner and N Mac slots when mac-ok.sh is GREEN). Report: `test-results/test-phase/<stamp>/summary.md`.
  Details and numbers: docs/reports/g-test-flow/README.md, docs/reports/g-test-flow-2/README.md.
* Sharded acceptance: `node --import tsx/esm tools/qa/accept-sharded.ts --level L1,L4|all [--slots 3]` runs every
  acceptance part (threat stage, seed extra, native receipt, fixture task, checkpoints) as its own `accept.ts --only`
  process into one root and assembles the reports with `--reuse --sharded`; same rows as `qa:accept --skip-browser`
  (`--compare <rootA> <rootB>` proves it). `--groups runner=4,mac=2@2.5 --group mac` runs one machine's whole levels;
  `--assemble-from <roots>` builds the reports from several machines' receipts. Costs: tools/qa/accept/shard-costs.json
  (`--record` refreshes them).
* Acceptance in `batch-check.sh`/`test-phase.sh`: the `acceptance` step fails only on machine rows or policy errors; the
  `threat` step lists threat-view flags; open review rows are counted, never a FAIL (`tools/qa/accept/outcome.ts`).

## Fast and batch checks (one job, not one job per suite)
The pool is one cx33 runner (2 slots; Hetzner refuses more IPs), so every separate `run.sh` call queues and syncs again. Bundle:

```sh
sh tools/qa/batch-check.sh --fast            # per merge: npm test, 3 workers, both slots (+ architecture projects only if an import line changed vs main)
sh tools/qa/batch-check.sh L4,L8             # per batch: default + batch + architecture projects, all-level fingerprint compare
                                             # (--jobs 3), native acceptance for L4,L8; both modes hold both slots (--shared: one slot, 3 workers)
sh tools/qa/batch-check.sh --fingerprints L4 --fast   # per merge plus one level's fingerprints
```
One `run.sh` job (one sync, one ticket), steps run one after another and never stop the bundle; results in `test-results/batch-check/` (`summary.md`, `summary.json`, one log per step, acceptance receipts under `acceptance/` via `QA_ACCEPT_ROOT`). Exit 0 only when every step passed. Both slots by default because `npm test` beside another runner job does not fit its 240 s budget (12-12: 75 of 101 files after 240 s next to a fingerprint run); the default project is ~600 CPU-s, so it needs the whole 4-vCPU runner.

* **`npm test` vs `npm run test:batch`.** The Vitest project `batch` holds the four engine files that replay long real-level runs: `tests/engine/l4-contact.test.ts` (one test runs the whole L4 route, 258 s), `determinism.test.ts` (three 1800-tick L8 locality pairs, 70 s each), `vehicles.test.ts` and `tick-fields.test.ts` (every level loaded several times). 818 of the 1617 s single-worker suite. They are not covered by fingerprints (those hash one route; these perturb, restore and replay), so they stay, unchanged, but run once per batch: in `batch-check.sh`, in the deploy gate (`batch` step) and in `npm run test:batch` (900 s budget). The full suite is `--project default --project batch --project architecture --project architecture-fixtures`; `--project default` alone no longer contains these files.
* **Tiers.** LOW and HIGH never differ in the simulation (PO rule). `tools/sim-runner/fingerprint.ts` runs each (level, input) once and writes it under both tier labels (same `base.json` format and order, so compare and record are unchanged); `--each-tier` runs them separately. `qa:accept` runs the native routes and checkpoint probes once (low) and writes the high receipts as relabelled copies (`tools/qa/accept/tierLabel.ts`; `--tier-runs each` runs both); fixture receipts still run per tier because some read per-tier browser evidence. Guards: `tests/shared/tier-accessor.test.ts` (no sim tier field, and an L1 bot run with campaign quality low vs high gives the same state apart from the stored setting).
* **Parallel fingerprints.** `--jobs N` runs the (level, input) units in N child processes (default 1; batch-check uses 3 on the 4-vCPU runner). Output is identical byte for byte to a sequential run; the longest unit (L8 complete/retry, ~260 s) bounds the wall time.

## Pool and scaling
`run.sh` asks `pool.py try` for an already-free slot before doing sync work. Queued remote jobs and actual held slot locks count against capacity, including a single timing job that reserves both slots. When all are busy/unreachable it can admit an eligible local CPU suite; otherwise it waits in the shared FIFO queue. It never scales the pool while waiting. The pool cap is three existing-size runners; there is no limit-increase request. Provisioning remains an explicit orchestrator operation.
Runners other than `mi-runner-2` are deleted after 4 h without any job (`MI_IDLE_HOURS`); `run.sh` triggers that check after every run, and `sh tools/remote/scale.sh watch` does it every 10 min.

Orchestrator commands: `sh tools/remote/provision.sh [name]` (add one), `provision.sh --snapshot` (refresh the base snapshot from mi-runner-2), `sh tools/remote/scale.sh add|reap|watch`,
`sh tools/remote/teardown.sh <name>|--all [--snapshots]`. Pricing: `python3 tools/remote/pool.py cost` (cx33 gross about 0.0162 EUR/h, 10.10 EUR/month per runner; billed hourly, delete rather than stop).

## Setup (already done once)
The API token `HETZNER_API_KEY` is read from the main checkout's `.env` (never printed). SSH key `~/.ssh/mi-runner` (ed25519), firewall `mi-runner-fw` (inbound TCP 22 only),
`~/.ssh/config` has `Host mi-runner` for runner-1 (manual `ssh mi-runner`); the tools use their own ssh options and `~/.ssh/known_hosts_mi-runner`.

## Differences on Linux
* Browsers run SwiftShader, not Metal: slower rendering, `--use-angle=swiftshader` (see `playwright.config.ts`). Visual goldens captured on macOS may differ in pixels; run golden/visual specs on the Mac.
* x86_64 vs arm64: Node/V8 uses its own math library, sim results are expected identical (checked by comparing test results).
* The runner is about 2x slower per job than an idle-ish Mac core (measured: unit suite 122 s vs 60 s, story-bots 166 s vs 74 s with the Mac at load 7), so use it for throughput and to keep the Mac free, not for a single quick run. Very long files (tests/levels/L1.test.ts ran > 60 min at 100% of one core) stay slow either way.

## Focused checks and throughput demo

```sh
python3 -I tools/remote/check.py --unit
# Full focused check (real Vitest fixture files, four-worker cap, GPU lock drain/resume):
sh tools/remote/run.sh "$PWD" -- python3 -I tools/remote/check.py
# In an orchestrator-scheduled idle window, against a worktree with cleanup's gate tags:
python3 tools/remote/benchmark.py <worktree> before test-results/mac-runner-demo
python3 tools/remote/benchmark.py <worktree> after test-results/mac-runner-demo
```

The benchmark runs four complete `npm test` commands per phase. It holds both slots on each remote runner via `timing-isolated.sh --whole-run` (`RUNNER_SLOTS=2`), disables local fallback for the baseline, then enables it for the comparison. It retains each command, raw log, JSON test receipt, wall time and timestamped admission/finish events. The after phase requires observed overlap of three remote jobs and one local job, corroborated by overlapping test-file intervals in all four Vitest JSON receipts (hosts must have synchronized clocks). Sync, pull, cleanup and gaps while the local job yields cannot establish that proof. A busy Mac is never overridden to manufacture the result. Cancelled or failing attempts return nonzero. Compare equal revision/package hashes and test counts, and report any failures and competing workload alongside wall times.

## No runner, unprovisioned runner (r28-tools)
* A runner takes jobs only when it is running, reachable by ssh and provisioned: `/srv/mi` writable plus `node`, `git`, `rsync`, `flock`, `bash` present (`pool.py state()['provisioned']`). `status.sh` shows an unprovisioned runner as `NOT PROVISIONED ... takes no jobs` instead of slots. `pool.py try` exits 0 (free slot), 3 (healthy runners, all full), 4 (pool API unreachable) or 5 (no healthy runner).
* With no healthy runner (exit 4/5) `run.sh` no longer waits for one: an eligible CPU suite goes to the local Mac slot at once (the waiting reason, e.g. load or a browser reservation, is printed once), and a command the Mac slot cannot run (browser/Playwright/Blender, non-macOS, `MI_LOCAL_FALLBACK=0`) exits 69 with a message, so it never holds the FIFO head.
* `pool.py create` removes a stale `known_hosts_mi-runner` entry for the (recycled) IP, creates `/srv/mi` with sudo and exits non-zero with "NOT provisioned" when the check still fails. After `scale.sh add`, run one tiny job (`sh tools/remote/run.sh $PWD -- npx vitest run tests/unit/<small>.test.ts`) before relying on it.
