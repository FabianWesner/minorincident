# R14 Test API lane report

## Findings closed

- **R14-2 shared test API:** `SSTestApi` now exposes level-owned browser behavior through `levelTool(key)`. L1 NPC/audio helpers, L8 boarding, and the L10 pursuit seed anchor are registered from their owning level view packages. Removed the shared `l1Outbreak`, `l1Stats`, `l8Boarding`, and `l1Bot` members, the L1 audio type import, and all test API `Object.assign`/spread merges of level tools. `getState()` uses ordinary snapshot composition and keeps the existing optional district/render fields. The smoke caller uses `levelTool('zoo-boarding-api')`.
- **R14-2 shared QA reads:** the six named shared tools now use the per-level QA contribution contract: seed anchor, checkpoint boss snapshot, pursuit routing, physical-path exclusion, health-bar fixtures, and proof fixture actor lookup. Added two further contributions for asset audits exposed by the expanded tools lint (`probe-baseline`, `trapped-glass`, L6 civilian models, and L10 encounter asset slots). L10 seed sequencing remains load → pause/teleport → step → introduce; the page callback calls only `window.__SS__` and does not close over a Node import.
- **R14-m5:** moved bot dispatch into `src/debug/bot/registry.ts`; the shared tools module now re-exports the debug registry for native QA callers. The architecture cycle suite passes.
- **R14-m6:** `EntityAssetsDiagnostics` is read-only. `seat()` and `updatePassengers()` are available through `GameView.labControls()` and the L7 evacuation fixture now uses those controls.
- **Lint coverage:** level-named method signatures are checked; `no-level-identifier` and the `src/levels/LN` import-path rule now cover shared tools and `src/debug`, with per-level QA tool folders exempted. Added fixtures for method signatures, abstract methods, shared tool imports, and per-level import allowance.

## Ownership and seams

Each level-specific behavior remains in its owning package: browser tools use the keyed `LevelBrowserTools` registry; native QA reads use optional `LevelProbe` / package policy callbacks. Shared consumers invoke those declared callbacks and contain no level service imports. These are tooling/browser seams, not sim behavior changes. The bot registry is debug-owned; per-level bot policy implementations remain in per-level QA packages. No fingerprint fixture was re-recorded.

## Verification

- `npm run typecheck` — passed (browser and sim TypeScript projects).
- Rechecked `npm run typecheck` and the lint ratchet on the committed lane after the checkpoint-only seed correction; both passed, with 0 lint errors and 118 warnings.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx/esm tools/qa/lint-ratchet.ts` — passed, 1,961 files; ratchet `{ max-lines: 1, max-lines-per-function: 117 }`. The documented `npx tsx` wrapper cannot open its IPC socket in this sandbox, so the same script ran through `tsx/esm` directly.
- After merging guard commit `235b5df1`, `npx vitest run tests/shared/architecture --maxWorkers=4` passed: 11 files, 35/35 tests. The corrected guard accepts the ordinary `getState()` spread.
- L10 anchor resolver unit test — passed as part of the architecture suite. It checks authored checkpoint resolution, explicit anchor selection, missing checkpoint, and unknown anchor. The page-side introduce order was verified against the prior seed flow by inspection.
- Restored checkpoint-only seed resolution after a follow-up review: the owning diagnostics resolves the checkpoint or explicit anchor before serialization, and the page invokes the keyed pursuit action after teleport and step. `npx tsc --noEmit -p tsconfig.json` and the anchor resolver test passed after this correction.
- Fingerprints, run sequentially: L1–L5 30/30 identical; L6–L10 30/30 identical.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — 81 files, 363/363 passed before restoring the ordinary `getState()` spread. The first run exposed the sparse worktree omission of tracked `assets/inf.flamingo/model.skin.glb`; restoring that exact `HEAD` blob made the isolated render-contract file pass 45/45, then the full suite passed. The final architecture rerun has the two guard failures above.
- Required remote suite after guard integration: `sh tools/remote/run.sh "$PWD" --with assets/inf.flamingo -- npx vitest run tests/engine tests/shared --maxWorkers=2` passed 81 files and 366/366 tests. L4 outside-wire passed in 294 s; runtime-field-owners passed in 28 s. The asset was restored from its tracked blob because sparse checkout omitted it.
- `npx vitest run tests/shared/architecture/runtime-field-owners.test.ts --maxWorkers=1` — passed locally in 8.15 s on the committed implementation after the remote timeout.
- Merged `origin/main` (`ebacb574`) by fast-forward.

## Browser QA needed

These commands require the preview/browser listeners that are unavailable in this sandbox; run headless with the listed private ports:

```sh
sh tools/e2e-lock.sh node --import tsx/esm tools/playtest/seed.ts "$ORIGIN" "$PROFILE_DIR" female L10-default weapons cure-disperse-ready cure-console
E2E_PORT=4761 npm run playtest -- --levels L1,L8 --quality low --no-skip
E2E_PORT=4761 npx playwright test tests/e2e/smoke.spec.ts --project=chromium --workers=1
npm run scene:hat-eye
SCENE_PORT=3367 npm run qa:evac-buses
```

## Remaining environment actions

The guard lane is merged and all common automated gates pass on the merged source. Browser QA remains listed above for the orchestrator.
