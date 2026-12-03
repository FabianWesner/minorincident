# R8 simulation timing investigation

Status: investigation in progress. No root cause or production fix has been established. The baseline fixture is unchanged.

## Reported symptom

On e44d317e, the original parallel gate reported all six L2 cases diverging first at tick 1440, and L9 complete/retry divergence at ticks 8280/12360 plus empty full-state differences. Isolated reruns matched. These observations alone do not prove that CPU load is the cause.

## Evidence collected

- Current lane starts at e44d317e, with no production edits.
- L2 under three CPU burners: 6/6 core and full digests identical.
- Two simultaneous L2 fingerprint processes: each 6/6 identical.
- L9 under three CPU burners: 6/6 identical.
- e887b9b0 extracted source snapshot: L2 6/6 identical.
- L2 high empty with Node `--no-opt`: 1/1 identical. `--jitless` cannot run Rapier because it disables WebAssembly; it supplies no simulation evidence.
- A small L1 empty (1800 ticks) → L2 empty sequence matches the L2 baseline at every sampled tick.
- e887b9b0 in a proper temporary worktree, L2/L9 under three CPU burners alongside both full fingerprint halves: 12/12 identical. The temporary worktree was clean and removed after completion.
- Current e44d317e full fingerprint halves, started simultaneously and overlapped with the e887b9b0 pressure run: 30/30 + 30/30 identical (core and full digest, strict compare).
- L2 high empty with `--concurrent-recompilation-delay=1000`: 1/1 identical (7.9 s versus 2.3 s for the ordinary isolated case). With `--stress-maglev`: 1/1 identical (2.5 s).

## Guard

`tests/engine/sim-timing-determinism.test.ts` compares full canonical state digests of L2 and L9 through 1800 ticks between ordinary execution and execution with a delayed initialization and timer yields every 37 ticks. Both tests pass; injecting a one-point health change only in the perturbed run at tick 1440 makes both tests fail, and the injection was removed. The clean guard also passed on the remote Linux runner (2/2). It covers the reported first L2 divergence, but does not yet cover the later L9 bot/retry divergence or prove detection of the original defect.

## Open work

Reproduce the original divergence, identify and fix its cause, extend the guard to prove detection of that defect (including later L9 bot/retry paths), and commit the fix with the completed report. Do not treat the passing reproduction attempts above as proof of a fix.

## Gate evidence

Both TypeScript projects pass. Lint: 0 errors, 118 warnings; ratchet unchanged at 1 max-lines and 117 max-lines-per-function. Architecture: 10/10 pass. The first remote engine/shared run had 298 passed and one flamingo test failure because this sparse checkout omitted the tracked `assets/inf.flamingo/model.skin.glb`. The focused test passes on main; the exact file was restored from Git and matches main SHA-1 `5a7def82c1e20eea546c674fc30b4fb3cab62549`. The required full rerun after restoring the input passed: 61 files, 299 tests, exit 0 on Linux (557.09 s). Logs: `test-results/r8-determinism/`.

Commands: `npx tsc --noEmit -p tsconfig.json`; `npx tsc --noEmit -p tsconfig.sim.json`; `npm run lint`; `npx tsx tools/qa/lint-ratchet.ts --update`; `npx vitest run tests/shared/architecture.test.ts --maxWorkers=2`; both specified strict fingerprint halves; `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2`.

No production paths moved or changed, no fingerprint comparison changed, and no fixture was re-recorded. There is no before/after fix measurement because no fix has been identified. No original failing fingerprint log was found in the referenced orchestrator scratchpad.
