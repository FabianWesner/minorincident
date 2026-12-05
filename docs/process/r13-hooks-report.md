# R13 hooks lane report

## Findings fixed

**R13-m4 — one shared extension mechanism.** Damage and InfectedSystem now invoke all seven encounter concerns through `world.hooks` (`LevelSimHooks`), just like their other level decisions. Their public `installHitResponse`, `installHitAdmission`, `installCrowdImpact`, `installLifecycle`, `installSeparation`, `installProjectilePolicy` and `installSpecialPolicy` methods and shared callback storage are gone. This is the existing package hook mechanism an agent finds for level behavior. Each concern remains separately named, owned by L10 and justified in `src/sim/level/seams.ts`; each request retains its own ClaimPoint.

L10 owns the narrower encounter lifetime: its service stores the callbacks using one local `HookSlot<T>` helper, and pursuit disposal releases them. No install/restore boilerplate remains in shared systems. L10's package hooks dispatch to that state. Bare pursuit fixtures bind the same hooks through `bindL10LabFixture`; infected-AI and building-overlap fixtures were updated accordingly. The typed preparation scanner recognizes LevelSimHooks declarations executed inside ClaimPoint. `src/levels/README.md` documents the single mechanism.

**R13-m7 — typed L9 save admission.** Shared Save.ts no longer reads `vehicle.floor` from an untyped record. It folds the declared `LevelCampaign.admitsZeroHealthTransportActor(EntitySnapshot)` contribution; L9 implements the armoured-floor rule and owns the typed field read. The campaign contract catalogue declares L9 as its owner. The existing save-progression test proves admission at zero health on the floor, rejection off the floor, and rejection of negative health. The vehicle and driver have independent health records.

Both conversions are explicitly declared seams with behavior in `src/levels/LN`, rather than one-level flags disguised as neutral data.

## Final verification

Fresh `git fetch origin main` succeeded and `git merge origin/main` reported already up to date before the final gates.

- App and sim TypeScript checks: passed (`npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`).
- Lint: 0 errors, 118 warnings. Lint ratchet passed (max-lines 1, max-lines-per-function 117; unchanged).
- Architecture: 27/27 passed. Architecture plus L10 lab regression: 30/30 passed.
- Fingerprints run sequentially after consolidation: L1–L5 30/30 identical, then L6–L10 30/30 identical, strict full comparison. **60/60 identical**, no baseline changes.
- Remote engine/shared suite (`sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=1`): initial run 354/358 passed. Two infected-AI failures exposed bare fixtures missing package hook binding; fixed and rerun remotely, 5/5 passed. L4 outside-wire and runtime-field-owner audit exceeded unchanged timeouts under load; both rerun as isolated files per common rules. Runtime ownership passed 1/1; L4 passed 11/11 on runner 91.98.42.75 (282.48 s file duration). All 79 files / 358 tests have passing remote evidence across the full run and isolated reruns. No timeout increases.
- Corrected infected-AI suite locally: 5/5 passed. TypeScript, lint ratchet and architecture rerun after fixture edits: passed.

Final gate logs are in ignored `test-results/r13-hooks-final/`: `lint.log`, `fingerprint-a.log`, `fingerprint-b.log`, `remote.log`, `remote-owners-retry.log`, `remote-infected-retry.log`, and `remote-l4-retry2.log`. Earlier failed retry logs are retained for transparency.

## Browser QA needed

None. No rendering, view construction, or level load order changed.

## Delivery

Implementation commits: `245cbf77`, `0f93d934`, `a55aba88`; final fixture-binding correction and this report follow in the final lane commit. No specs or fingerprint baselines edited. No open finding remains.
