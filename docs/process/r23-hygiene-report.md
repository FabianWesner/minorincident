# R23 hygiene lane report

## Changes

- **R23-3 / m10:** `carriedSaveArtifactFor` now hashes the shared producer at `tools/qa/carried-save.ts`. The producer accepts only a consumer ID and derives the preceding two levels with registry order helpers. Added path-existence coverage and a fixture receipt that exercises the L7-02 PASS calculation, including a stale producer-hash negative case. Grep confirms no executable source still names the deleted per-level producer path.
- **m2:** Added `levelPackageOf(string | null | undefined)` as the validated boundary for widened scenario IDs and replaced the repeated `isLevelId(x) ? x : undefined` expressions outside `Campaign.ts`.
- **m3:** Removed unvalidated `as LevelId` assertions in `src/` and `tools/`; string/environment/composition inputs now use `parseLevelId` or the `isLevelId` type guard.
- **m4:** Geometry strategy callbacks are function properties. L7’s aftermath callback has its own `AftermathLayoutContext` signature and the `prepareWithAftermath` seam is declared in the shared catalogue.
- **m5:** `declaredSupplier` returns for non-readers before validating supplier count and ownership. Tests cover a non-reader with zero and multiple suppliers, as well as a valid L7 reader.
- **m6:** `architectureProgram` now builds one cached whole-project program with `src`, `tests`, `tools`, and JavaScript roots. Its cache is shared across architecture guard module instances within a worker. `levelSeamSurfaceScanner` and `sim-seams.test.ts` use that program instead of creating parallel whole-repo programs. The architecture gate asserts the worker heap stays below 3.6 GiB.

Peak RSS measured with `/usr/bin/time -l npx vitest run <file> --maxWorkers=1`, same worktree and test files, restoring the original program factory/scanner/test helpers for the before runs. All six file runs passed. Logs: `/tmp/r23-{before,after}-{packages-and-cycles,sim-seams,runtime-field-owners}.log`.

| Architecture test file | Before peak RSS (bytes) | After peak RSS (bytes) |
| --- | ---: | ---: |
| packages-and-cycles | 3,878,436,864 | 3,119,611,904 |
| sim-seams | 2,322,251,776 | 2,001,485,824 |
| runtime-field-owners | 1,678,458,880 | 2,128,429,056 |

The highest per-file peak fell **19.6%**, from **3.61 GiB to 2.91 GiB**. Runtime-field ownership alone grew because its program now includes tools/tests; the combined registry and seam guards no longer keep additional whole-repo programs. The gate asserts worker heap below 3.6 GiB; RSS measurements remain external because `resourceUsage().maxRSS` aggregates worker threads.
## Validation

- `npm run typecheck` — passed (both TypeScript projects).
- `npm run lint` — passed with 0 errors; 118 existing warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed, 1,977 files, 0 errors; ratchet within limits.
- `npx vitest run tests/shared/architecture --maxWorkers=1` — passed, 71/71 tests in 13 files; RSS assertion below 3.6 GiB.
- `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run tests/engine tests/shared --maxWorkers=2` — passed, 426/426 tests in 88 files. The initial remote attempt had no healthy runner. The final prescribed remote command subsequently passed **426/426 tests in 88 files**, exit 0, on `91.98.42.75` in **795.35 s**: `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. Job: `/srv/mi/jobs/r23-hygiene-e1881b-30397-1796579291`.
- Strict fingerprints against `tests/fixtures/sim-fingerprint/base.json`, sequentially: L1–L5 **30/30 identical**; L6–L10 **30/30 identical**. Baseline unchanged.
- Focused carried-save and supplier tests — passed, 3/3. The invalid `L2 L9 L4` producer invocation was also verified to reject with a usage error.
- `git diff --check` — passed.

## Browser QA needed

The lane changes L7 layout preparation. Run these headless checks when the browser listeners are available:

- `npm run scene -- --inspect-level L7 --backend webgl2 --tier high`
- `npm run scene -- --inspect-level L7 --backend webgl2 --tier low`
- `npm run scene:gate`
- `npm run test:smoke`
- Manually load L7 under WebGPU.

`origin/main` was already an ancestor of the starting commit (`2a24a829`), so no merge was needed before the final gate. No fingerprint fixture, `Campaign.ts`, level presets, save-record codecs, level brand types, or ESLint numeric rules were changed.

## Git state

All lane changes and this report are included in the lane commit. No paths were moved or deleted.
