# R13 minors report

## Findings

- **R13-m3:** `tests/shared/level-views.test.ts` now constructs and adds the `early`, `actors`, and `setup` stages for every registered level with a stub host. The fixture supplies the district post-effect callback and entity restore epoch needed by actual stage constructors. Focused test: 2/2 passed. Negative proof: temporarily changed the host's actors getter to return `undefined`; the expanded stage test failed during L2's `early` construction while reading vehicles. The getter was restored and the focused test passed again.
- **R13-m6:** `LevelSceneViews.vehicleDamageModel()` now iterates `levelViewsFor()`, matching the other active-level view slots. Seam audit: `levelViewSeams['LevelViews.vehicleDamageModel']` declares `[9]`, and the only implementation is L9 in `src/levels/L9/views/index.ts`; no L8 implementation exists. This remains a declared L9 seam, not a new shared branch or field.

## Gates

- `npx vitest run tests/shared/level-views.test.ts`: **2/2 passed**.
- `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.sim.json`: **passed**.
- `npm run -s lint`: **0 errors** (118 existing warnings).
- `npx tsx tools/qa/lint-ratchet.ts`: could not start because tsx's IPC socket hit sandbox `listen EPERM`; equivalent `node --import tsx tools/qa/lint-ratchet.ts`: **passed**, 1 max-lines and 117 max-lines-per-function.
- `npx vitest run tests/shared/architecture`: **9 files, 27/27 passed**.
- Fingerprints, run sequentially with `node --import tsx tools/sim-runner/fingerprint.ts --levels L1,L2,L3,L4,L5 --strict-full --compare tests/fixtures/sim-fingerprint/base.json` and the corresponding `L6,L7,L8,L9,L10` command: **30/30 identical in each half**. No fingerprint fixture was changed.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared`: **not run**; no healthy Hetzner runner was available and the requested target is not eligible for local Mac fallback.
- `origin/main` is an ancestor of this branch (`bb1847ef`). `git merge origin/main` was attempted and failed because the sandbox denied writing `.git/worktrees/r13-minors/ORIG_HEAD`.

## Browser QA needed

Load both touched levels at high and low quality, then run the APC damage scene at both tiers/backends. The catalog damage fixture itself is a vehicle rendering scene; level ownership is confirmed by the registry dispatch and the L9-only declaration/implementation audit above.

```sh
npm run scene -- --inspect-level L8 --tier high --backend webgl2
npm run scene -- --inspect-level L8 --tier low --backend webgpu
npm run scene -- --inspect-level L9 --tier high --backend webgl2
npm run scene -- --inspect-level L9 --tier low --backend webgpu
npm run scene -- specs/scenes/catalog/veh-apc-damage-250.json --tier high --backend webgl2
npm run scene -- specs/scenes/catalog/veh-apc-damage-250.json --tier low --backend webgpu
```

The sandbox cannot run the browser Scene Lab checks. The shared remote suite also needs a healthy Hetzner runner before the report can be finalized and committed.
