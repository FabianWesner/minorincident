# Round 21 guard lane

Status: complete; the common gate is green with the isolated retries documented below.

Scope: R21-2 and m1–m4 in review-2026-12-06-round21.md. Branch: lane/r21-guard.

## Changes

- Level order API references are inspected through TypeScript parser services and resolved declarations, including aliased imports and namespace members. Untyped level modules reject imports of the order/registry modules.
- Numeric identity checks fold numeric constants and arithmetic, inspect destructured/computed progress reads, detect embedded template prefixes and bare-L concatenation, and inspect LevelId receiver types for numeric conversions. Ordinary actor string IDs remain valid.
- Guard tests write real temporary TypeScript files and remove them after linting. Real probe.ts and performanceFixture.ts files retain project type information. Exact virtual test filenames use allowDefaultProject.
- Scene reference file matching resolves from the configuration directory; crop checks every referenced ID. Scene tests capture every generated filename without writing files and check its existence and all foreign layout.level references in qa-lN JSON specs against the catalogue. The catalogue's placement is documented.
- level.ts owns lastLevel(); progressedSeed delegates to it. The browser worker uses lastLevelNumber. Numeric at(-1) no longer has a special allowance.
- campaign-handover-time derives both output filename level IDs through levelAt at the shared tool owner.

No gameplay behavior was moved or converted to data/seams. Fingerprint baseline and specs are unchanged. The excluded layout/progression/codec files were not edited.

## Validation

- origin/main fetched and merged: already up to date at 48d7cf40.
- Both TypeScript projects pass.
- Full lint: 0 errors, 118 warnings; ratchet passes (1 max-lines, 117 max-lines-per-function).
- Full architecture directory: 13 files, 58 tests pass; with mission-ID syntax fixtures, 14 files / 62 tests pass.
- Review probe matrix and ordinary-string/unrelated-symbol negative checks pass in level, tool-level, shared source, shared tools and helper scopes.
- Sequential fingerprint halves: 30/30 + 30/30 cases identical (60/60).
- Baseline proof: eight representative review bypasses are lint-clean under the original configuration; the new probe matrix rejects them (baseline-probes.log).
- Remote engine/shared suite: initial full run covered 86 files / 406 tests, with 74 files green and 12 files requiring retries. Timeout files were rerun individually with one worker and unchanged timeouts. The split probe test adds four tests (410 total coverage). All failures recovered: ten files passed the first isolated retry; cross-level references passed after limiting its helper to the asserted rule, and the final L4 outside-wire retry passed in 268 seconds on runner 91.98.42.75. Its other ten tests passed in the prior isolated run. Across the full run and retries all 86 files / 410 current tests have passing evidence.
- Syntax-only mission-ID test instances explicitly disable project parsing for virtual snippets; no production parser exclusions were added.
- The cross-level architecture helper uses lintFiles for real sources and runs only the configured rule whose results it asserts, avoiding unrelated rule work and project snapshot replacement.

No timeout was raised. The first runner also had an unrelated CPU-bound test-budget process alive for over ten days; it was reported to the orchestrator and not modified by this lane.

Gate logs: test-results/r21-guard/ (untracked test evidence).

## Browser QA needed

No rendering or gameplay changes. The common browser smoke remains for the orchestrator when listeners are available: `npm run test:smoke`.
