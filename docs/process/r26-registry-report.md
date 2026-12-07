# Round 26 registry lane report

## Changes

- **R26-2:** changed registry scanning to reject early exits, captured writes, copied/selected package collections, destructuring, helper passing, mutators and generators unless the registry call is the single call owned by its declared fold. Typed package collection consumption also requires the catalogue entry. Anchored package lookups require a reader declaration. Added must-fail fixtures for all six reviewer shapes plus shift, mapped-id helper calls, direct lookup callbacks, IIFEs and typed helper total folds. Declared the live district decor, save validation and resume-key folds in `levelSeams.campaignFolds`.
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
- `node --experimental-strip-types tools/qa/lint-ratchet.ts` — pass, 1,991 files; `tsx` could not open its IPC socket under the sandbox.
- Targeted architecture/engine tests — 45 passed across registry scanner, sim seams, sandbox assembly, upgrades and missions.
- Full `npx vitest run tests/shared/architecture` — 100 passed after the scanner’s catalogue-only fold enforcement.
- Fingerprints: L1–L5 and L6–L10 each compare **30/30 cases identical** to `tests/fixtures/sim-fingerprint/base.json`. Some long levels report the runner's 14,400-tick budget for both the current and fixture outcomes; the strict comparison still passes.
- `git diff --check` — pass.
- Remote engine/shared suite completed: **463 passed, 4 failed, 1 skipped**, 92 files, exit 1. Three failures in `level-policy-scanner.test.ts` require fixture updates for registry violation counts and registered package hook roots. One in `mission-id-lint.test.ts` needs the registered-id source in its isolated fixture. Final post-merge gates remain pending.

## Browser QA needed

- `npm run test:smoke` — not run in this sandbox because no browser listener is available. The lane changes are confined to simulation boundaries and architecture checks.

## Open items

Sandbox authorship is retained in core and checked by simulation boundaries, covering direct scenario assignment, mission loading, composition loading and assembleLevel. The four remote fixture failures have been corrected and their focused suites pass (48 tests). Final main merge and common gate remain pending.
