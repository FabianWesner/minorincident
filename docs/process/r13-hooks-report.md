# R13 hooks lane report

## Changes

- **R13-m4:** Replaced seven copies of `previous`/restore hook bookkeeping across `Damage` and `InfectedSystem` with one `HookSlot<T>`. A scoped system concern hook is appropriate when L10 installs it with an active encounter and removes it at teardown; `world.hooks` remains the package-wide interface for decisions that live for the whole loaded level. The concern hooks remain declared in `src/sim/level/seams.ts`, implemented by L10, and retain their individual `ClaimPoint` request slots. `src/levels/README.md` documents the distinction. The seam scanner now follows `HookSlot.install()` to its typed preparation requests.
- **R13-m7:** Replaced the shared untyped `vehicle.floor` read with the typed `LevelCampaign.admitsZeroHealthTransportActor(EntitySnapshot)` contribution. L9 owns the armoured-floor rule and its read; the campaign contract owner is declared in `src/sim/level/seams.ts`. The existing save-progression test verifies admission of an L9 zero-health APC on its floor, rejection off the floor, and rejection of negative health. Vehicle and occupant health are independent in this fixture.
- No simulation fingerprint fixture was changed.

## Verification

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json`: passed.
- `npm run -s lint`: 0 errors (118 warnings); `node --import tsx/esm tools/qa/lint-ratchet.ts`: passed, 1 max-lines allowance and 117 max-lines-per-function allowance.
- `npx vitest run tests/shared/architecture`: 27/27 passed.
- Save validation: `tests/engine/save-progression.test.ts` focused crossing-handover case passed after fixing its fixture to keep the occupant alive independently of the vehicle.
- Fingerprints, sequential halves: L1–L5 30/30 identical; L6–L10 30/30 identical; **60/60 identical** against `tests/fixtures/sim-fingerprint/base.json`.
- Full engine/shared suite locally with `--maxWorkers=2`: 78 files / 357 tests passed; the sole failure was a tracked but absent sparse-worktree file (`assets/inf.flamingo/model.skin.glb`). Restored the exact `HEAD` blob and reran `tests/shared/render-contracts.test.ts`: 45/45 passed. Across the run and isolated rerun, all 79 files / 358 tests passed. The required remote wrapper could not run because no Hetzner runner is healthy; its Mac fallback excludes `tests/engine` and `tests/shared`.
- Fresh `git fetch origin main` succeeded after filesystem access was restored; `git merge origin/main` reported already up to date before the final gate.

## Browser QA needed

- None: this lane changes simulation hook plumbing and save validation only; it does not change rendering or level load order.

## Delivery

- Code and report committed as `245cbf77` (`fix(sim): unify level hook slots and transport save validation`).
- Follow-up audit: the helper removes duplicated restoration code, but the explicit brief requires ONE extension mechanism on these systems. Package hooks and scoped concern installers still coexist, so R13-m4 remains incomplete pending consolidation.
- Remote engine/shared gate completed on runner 91.98.42.75: 356/358 passed; two architecture tests exceeded the unchanged 30 s timeout. Isolated remote rerun of level-owned-reads passed 5/5 (first scan 28.1 s). Isolated runtime-field-owners still timed out (35.6 s). This gate remains red; local architecture remains 27/27 green. No timeout was increased.

## Consolidation follow-up

Shared Damage and InfectedSystem now use only LevelSimHooks for all seven concerns. The old public install methods
are removed, and their command catalogue entries have become named hook entries. L10 owns encounter callback state
and teardown in its own service. Bare lab fixtures bind the same package hooks. The scanner follows the typed
LevelSimHooks declaration into ClaimPoint calls. This is a declared seam conversion, not neutral data.

After consolidation, TypeScript app checking and architecture plus L10 lab regression pass (30/30 tests).
Full final gates, sequential fingerprints and remote suite must be rerun before completion.
