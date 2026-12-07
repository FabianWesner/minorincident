# Round 26 registry lane report

## Changes

- **R26-2:** changed registry scanning to reject early exits, captured writes, copied/selected package collections, destructuring, helper passing, mutators and generators unless the registry call is the single call owned by its declared fold. Typed package collection consumption also requires the catalogue entry. Anchored package lookups require a reader declaration. Added must-fail fixtures for all six reviewer shapes plus shift, mapped-id helper calls, direct lookup callbacks, named helper callbacks, IIFEs and typed helper total folds. Callback declarations are followed through resolved symbols rather than call spelling. Declared the live district decor, save validation and resume-key folds in `levelSeams.campaignFolds`.
- **m1:** added `assertSandboxMissionId` at the registry boundary and routed explicit sandbox scenario, mission, composition and `assembleLevel` paths through it. Core retains the set of authored sandbox IDs because the string brand erases at runtime; simulation boundaries reject any such ID that is also registered. Added overlap coverage for direct assignment, missions, compositions and assembly.
- **m3:** typed package unlocks and the campaign fold with `UpgradeFamily`; replaced the string-prefix prerequisite with `{ kind: 'family', family }` and validate the family catalogue.
- **m6:** shared registered-level-id detection between lint, registry scanner and sim-seam tests; it throws if the level-id declaration cannot be read.
- **m7:** removed the duplicate `finaleReader`; credits resolve the reader from `readingLevels`. Reader tests derive their member and reader expectations from the catalogue.
- **m12:** resolve each hook initializer through `src/levels/registry.ts` and the registered package object. A fixture exports an earlier decoy Hooks object and proves it is ignored.

No simulation behavior or fingerprint fixture is intentionally changed. No render/view code changed.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors, 118 warnings; within the existing ratchet.
- `npx tsx tools/qa/lint-ratchet.ts` — pass, 1,991 files, 0 errors and 118 warnings on the current committed tree. Earlier sandbox runs used Node type stripping because tsx could not open its IPC socket.
- Targeted architecture/engine tests — 45 passed across registry scanner, sim seams, sandbox assembly, upgrades and missions.
- Full `npx vitest run tests/shared/architecture` — 106 passed after the scanner’s catalogue-only fold enforcement and added reviewer fixtures (142.89 s).
- Fingerprints: L1–L5 and L6–L10 each compare **30/30 cases identical** to `tests/fixtures/sim-fingerprint/base.json`. Some long levels report the runner's 14,400-tick budget for both the current and fixture outcomes; the strict comparison still passes.
- `git diff --check` — pass.
- Remote engine/shared rerun: **473 passed, 1 skipped**, 91 passing files and 1 skipped file, exit 0 (830.95 s). Command: `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. This supersedes the earlier four fixture failures. Final post-merge gates remain pending.

## Browser QA needed

- `npm run test:smoke` — not run in this sandbox because no browser listener is available. The lane changes are confined to simulation boundaries and architecture checks.

## Open items

Sandbox authorship is retained in core and checked by simulation boundaries, covering direct scenario assignment, mission loading, composition loading and assembleLevel. The four remote fixture failures have been corrected and their focused suites pass (48 tests). Local typechecks, lint, ratchet, full architecture (106 tests), and the remote engine/shared suite (473 tests) now pass. Final identity-first main merge and post-merge fingerprint/perturbation gates remain pending.

Latest scanner follow-up: named callback consumption of the registry is rejected; focused registry/scanner tests pass (49 tests) and focused lint passes. The previously recorded full gate predates this guard-only follow-up; rerun the common gate after the identity merge.
