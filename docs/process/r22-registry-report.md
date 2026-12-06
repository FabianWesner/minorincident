# R22 registry report

Scope: R22-2, m2, m4, m5, m6 and m7 in review-2026-12-06-round22.md.

## Changes

- `levelRegistry.declaredSupplier(member, reader)` checks all registered packages, rejects zero/multiple suppliers, validates the supplier against the catalogue's `levels`, and delivers only to `readingLevels`. `prepareLevelLayouts` uses it. This is the existing declared L5 → L7 campaign seam, not a new neutral-data conversion.
- The scanner resolves declared reader-bearing `LevelPackage` property symbols. It checks shared source, Campaign, tools, tests and helpers, including property access, indexed access and destructuring. Only the resolver body is exempt. The old aggregation guard still excludes Campaign's ordinary policy searches; singleton reads in Campaign are checked by the new scan. Removed the reduction-spelling recognizer.
- In-memory negative fixtures cover all ten review/R21 shapes, plus indexed access and destructuring. No fixture is written to src.
- L7 reads a required `LayoutReaderContext`; its duplicate throw and optional context access are removed. Reader discovery iterates every catalogue member declaring `readingLevels`.
- L5's generator exports pure `scenes()` data; its CLI writes that data only when invoked directly. The architecture test imports the function and inspects references/output names directly, without regex surgery or vm evaluation. Scene construction bodies are unchanged apart from nesting inside `scenes()` and collecting the output.
- README reflects the banned order APIs and the L5-owned aftermath layout supplied only to L7. The seams header documents runtime reader dispatch.
- The common gate reproduced m1's transient `__r21Fixture.ts` race. The ESLint fixture harness now supplies an in-memory TypeScript program instead of writing/deleting a source file. Its existing fixture declarations and rule assertions are preserved.

## Validation

- `git merge origin/main`: already up to date before the final gate.
- Both `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: pass.
- `npm run -s lint`: 0 errors, 118 warnings. `npx tsx tools/qa/lint-ratchet.ts`: pass, unchanged baseline (1 max-lines, 117 max-lines-per-function).
- `npx vitest run tests/shared/architecture --maxWorkers=2`: 13 files, 59 tests pass on final source. Supplier test passes separately. All twelve scanner fixture forms reject in shared source, Campaign, TS/JS tools and test helpers, including `Readonly<LevelPackage>` mapped symbols.
- Pure generator comparison: all 16 scene objects deeply identical to committed JSON.
- Fingerprints: L1–L5 30/30 identical, then L6–L10 30/30 identical, run sequentially with `--strict-full --compare tests/fixtures/sim-fingerprint/base.json`: **60/60 identical**.
- Full remote gate: `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2` passed **87 files / 412 tests**, exit 0 (815.77 s). Earlier attempts exposed fixture races, dependency-program memory overhead and contention timeouts. Isolated save-progression (24 tests) and navigation (4 tests) retries passed without timeout changes. The final gate uses two workers and `--env NODE_OPTIONS=--max-old-space-size=4096` (runner default heap ~2 GB, ~7 GB available RAM). An isolated retry proved the scanner passes in 18 seconds after prefiltering unrelated property names and index key types before symbol resolution; all candidate accesses still resolve through the checker. No timeout was increased. Fixture programs load only ES2019 standard declarations and dependency ASTs are cached by the lint harness.

No fingerprint baseline was re-recorded. No changes to level.ts, Campaign.ts, presets, level-number lint rules, specs or reference assets.

## Browser QA needed

No listener was running on port 3300, and this lane changes no rendering or GameView construction. When the shared dev server is available, run `npm run test:smoke` with headless Playwright and at most two workers. Do not start a second server on 3300. WebGPU remains a manual check under the repository rules.
