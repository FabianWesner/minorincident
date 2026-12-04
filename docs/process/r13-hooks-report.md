# R13 hooks lane report

## Changes

- **R13-m4:** Replaced seven copies of `previous`/restore hook bookkeeping across `Damage` and `InfectedSystem` with one `HookSlot<T>`. A scoped system concern hook is appropriate when L10 installs it with an active encounter and removes it at teardown; `world.hooks` remains the package-wide interface for decisions that live for the whole loaded level. The concern hooks remain declared in `src/sim/level/seams.ts`, implemented by L10, and retain their individual `ClaimPoint` request slots. `src/levels/README.md` documents the distinction. The seam scanner now follows `HookSlot.install()` to its typed preparation requests.
- **R13-m7:** Replaced the shared untyped `vehicle.floor` read with the typed `LevelCampaign.admitsZeroHealthTransportActor(EntitySnapshot)` contribution. L9 owns the armoured-floor rule and its read; the campaign contract owner is declared in `src/sim/level/seams.ts`. The existing save-progression test now verifies that an L9 zero-health APC on its floor is admitted.
- No simulation fingerprint fixture was changed.

## Verification

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json`: passed.
- `npm run -s lint`: 0 errors (118 warnings); `node --import tsx/esm tools/qa/lint-ratchet.ts`: passed, 1 max-lines allowance and 117 max-lines-per-function allowance.
- `npx vitest run tests/shared/architecture`: 27/27 passed.
- Save validation: `tests/engine/save-progression.test.ts` focused crossing-handover case passed after fixing its fixture to keep the occupant alive independently of the vehicle.
- Fingerprints, sequential halves: L1–L5 30/30 identical; L6–L10 30/30 identical; **60/60 identical** against `tests/fixtures/sim-fingerprint/base.json`.
- Full engine/shared suite locally with `--maxWorkers=2`: 78 files / 357 tests passed; the sole failure was a tracked but absent sparse-worktree file (`assets/inf.flamingo/model.skin.glb`). Restored the exact `HEAD` blob and reran `tests/shared/render-contracts.test.ts`: 45/45 passed. The required remote wrapper reported no healthy Hetzner runner; its local fallback does not admit `tests/engine tests/shared`. No runner was provisioned.
- `origin/main` is already an ancestor of this worktree (`git merge-base --is-ancestor origin/main HEAD` passed). `git fetch origin main` could not update shared Git metadata (`FETCH_HEAD: Operation not permitted`).

## Browser QA needed

- None: this lane changes simulation hook plumbing and save validation only; it does not change rendering or level load order.

## Remaining

- Run the final gates after the last edit.
- Commit this report and the lane changes, then verify the worktree is clean.
