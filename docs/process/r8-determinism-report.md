# R8 simulation fingerprint investigation

The reported load-dependent divergence was stale gate evidence. The Dec 3 simulation gate actually passed both halves. No simulation defect was demonstrated, so simulation code and `tests/fixtures/sim-fingerprint/base.json` remain unchanged. The fix is a checked-in fingerprint gate that isolates each invocation's evidence and records completion and both child exit codes.

## Cause and proof

The orchestrator launched the main e44d317e gate at **2026-12-03 10:31:41Z** as background task `br0ggvtwx`. Its command ran both TypeScript projects, lint, ratchet and architecture **before** starting the fingerprint children. Those children redirected to reused `scratchpad/fpA.log` and `fpB.log` paths.

At **10:31:53Z**, a progress command read those shared paths while the new gate's own task output was still empty. At **10:31:58Z**, another command grepped their old divergence messages. The brief was then written at **10:42:01Z**, before the actual gate completed. The old files were overwritten by the current fingerprints only at **10:48:27Z / 10:48:38Z** (11:48 local).

The stale output can be identified independently of file timestamps:

- It says `wrote .../fpA.json` / `fpB.json` and `tiers-equal: all cases equal`. The Dec 3 command supplied neither `--out` nor `--tiers-equal`.
- It reports L2 complete with 74 baseline samples versus 75 new samples, and retry with 85 versus 78. The current baseline has 85 complete and 92 retry samples.
- The same messages, including tick 1440 for L2, 8280/12360 for L9 and L9 empty full-only differences, are preserved in **Dec 2** task `b1qr5szcr.output`. Its `fpA.json` and `fpB.json` also have Dec 2 timestamps and the old sample counts.
- The actual **Dec 3** task `br0ggvtwx.output` ends with **30/30 + 30/30 identical**, **297 remote tests passed**, and exit 0.

Sources are under `/private/tmp/claude-501/-Users-wesner-Workspace-minorincident/80ad2360-311d-4d06-a844-c0ced149d4ee/`: `tasks/b1qr5szcr.output`, `tasks/br0ggvtwx.output`, and `scratchpad/fpA.json`, `fpB.json`, `fpA.log`, `fpB.log`. The session's tool records establish the launch and premature reads: `toolu_011ewbmQVx82t3SbVSHP5mNC`, `toolu_01JXT4oJadKjRHyYGgEA2yUz`, `toolu_013J6mHY3d5cK7VrFXYoQrKe` in `/Users/wesner/.claude/projects/-Users-wesner-Workspace-minorincident/80ad2360-311d-4d06-a844-c0ced149d4ee.jsonl`.

The prerequisites left a window in which old evidence could be read. CPU load may extend that window, but the observed logs did not establish that seed + input produced different simulation output. The earlier speculation about retry backoff was unsupported and prompted no production change.

## Fix and guards

- New `tools/sim-runner/fingerprint-gate.ts`, invoked by `npm run sim:fingerprint`, runs the exact two strict fingerprint halves in parallel, once each. It creates a unique `run-*` directory, publishes `summary.json` as `running` / `ok: false` before starting children, and records the starting commit, dirty state, baseline SHA-256, log paths and both exit codes. Only after both children exit does it publish `complete`; either nonzero child code fails the command. No output comparison was loosened and no retries were added.
- `docs/process/cleanup-lane-rules.md` now names that command and requires the current invocation's completed summary. This replaces the ad hoc shared-log recipe used by the failing observation.
- New `tests/tools/fingerprint-gate.test.ts`: three process-level checks seed a stale `DIVERGED L2 ... 1440` log, hold the new children pending, assert no completed/pass verdict can appear, and verify separate run directories plus failure propagation from either half.
- `tests/engine/sim-timing-determinism.test.ts` (commit 9febb124): L2/L9 full state digests through tick 1800 match under delayed initialization and timer yields every 37 ticks. Negative control: a one-point health change only in the perturbed run at tick 1440 makes both tests fail; the injection was removed. This guard covers the reported first L2 sample. It does not claim coverage of every later L9 bot/retry path; both full fingerprint halves cover those native paths.

## Reproduction numbers

| Experiment                                                                          | Result                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Stale log incorrectly treated as current evidence                                   | L2 24/30; L9 half 26/30 plus full-only differences            |
| Actual original Dec 3 gate                                                          | 30/30 + 30/30 identical                                       |
| Initial isolated L2 comparison                                                      | 6/6 identical                                                 |
| Two simultaneous L2 fingerprint processes                                           | 6/6 each identical                                            |
| Initial isolated L9 comparison                                                      | 6/6 identical                                                 |
| e887b9b0, L2/L9 under three CPU burners alongside the full current halves           | 12/12 identical                                               |
| Current e44d317e full halves under that overlap                                     | 30/30 + 30/30 identical                                       |
| L2 high empty, Node `--no-opt` / delayed concurrent compilation / `--stress-maglev` | 1/1 identical each                                            |
| L1 empty 1800 ticks then L2 empty in one process                                    | Every sampled L2 hash identical                               |
| Async timing perturbation, local and remote                                         | 2/2 pass; injected divergence 2/2 rejected                    |
| New gate fixture with stale divergence evidence                                     | Current run stays pending; old log unchanged; fresh runs pass |
| New gate fixture with either child failing                                          | Whole gate fails with each child's actual code preserved      |

The initial sandboxed pressure attempts reported `nice(5)` permission errors, so their pressure level is not asserted here. The later unrestricted e887b9b0 run used three Node CPU burners successfully.

The one temporary e887b9b0 worktree was initialized with `tools/worktree-setup.sh`, checked clean, and removed after its process completed. `--jitless` cannot run Rapier because it disables WebAssembly; that attempt supplies no simulation evidence.

## Validation

Final gate is green:

- `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: pass.
- `npm run lint`: 0 errors, 118 warnings. `npx tsx tools/qa/lint-ratchet.ts --update`: unchanged at 1 max-lines and 117 max-lines-per-function.
- Architecture plus fingerprint-gate process tests: 13/13 pass (10 architecture, 3 gate fixtures).
- `npm run sim:fingerprint`: 30/30 + 30/30 identical, both child exit codes 0. `test-results/sim-fingerprint/gate/run-oaQAeA/summary.json` records `complete` / `ok: true`, 11:27:33Z → 11:39:34Z. The same summary was observed as `running` / `ok: false` both with two pending children and with one successful child and one pending child.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared tests/tools/fingerprint-gate.test.ts --maxWorkers=2`: 62 files, 302 tests passed, exit 0 on Linux (620.90 s). Includes the clean timing perturbation guard and all three gate process tests.

The earlier checkpoint's first remote run lacked the tracked flamingo model in this sparse checkout; restoring the exact Git file (SHA-1 `5a7def82c1e20eea546c674fc30b4fb3cab62549`, same as main) fixed that missing input before its full green rerun. No asset content changed.

Logs: `test-results/r8-determinism/`. No gameplay changes, path moves, fixture re-recording, fingerprint exclusions, or acceptance deltas. The cause was observation of an unfinished gate through reused paths; the evidence lifecycle is now explicit and guarded.
