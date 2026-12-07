# R25 upgrades lane report

## Changes

R25-3 moves the vehicle-family unlock policy to L3. `LevelCampaign.unlocksUpgradeFamilies` is declared in the campaign seam catalogue with L3 as its owner and a specific reason; L3 supplies `vehicle`. Shared upgrade eligibility asks `declaredSupplier` for the declared value and its owner, then checks the campaign boundary. The upgrade data uses the `upgrade-family.vehicle` prerequisite instead of encoding a level ID. The existing `level.*` prerequisite path parses a branded `LevelId` and rejects malformed values.

This is a declared campaign hand-over: the policy is intentionally specific to L3 and is supplied by its owning level package, rather than neutral data shared by every level. The shop continues to use the same eligibility path, so its unlock state follows this boundary.

m6 hardens `sandboxMissionId` to throw when passed a campaign `LevelId`; the sandbox assembly test covers `L3` and preserves the `scene-lab` path.

## Behaviour and tests

- Vehicle tier 1 is ineligible before L3 completion and eligible after it.
- Malformed level prerequisites are rejected. L10 is rejected before completion and accepted after completion; the existing replay-after-finale regression test passes.
- `sandboxMissionId('L3')` throws.
- Strict fingerprint comparisons: L1–L5 and L6–L10 each passed 30/30 identical. Halves ran sequentially. The baseline fixture was not changed.
- `npm run -s verify:level-position-offset`: passed; 40 campaign/save tests and both shifted strict fingerprint halves passed, 30/30 identical in each half.
- `npm run -s typecheck`: passed.
- `npm run -s lint`: passed with 0 errors (118 existing warnings); lint ratchet passed at `{"max-lines":1,"max-lines-per-function":117}`.
- `npx vitest run tests/shared/architecture`: passed (13 files, 91 tests) under the architecture project's declared budget.
- Focused upgrade and sandbox tests passed (3 tests); finale replay test passed (1 test).
- Remote engine/shared suite could not run: retried after the latest main update; no healthy Hetzner runner was available, and the local Mac fallback rejects these suite paths.

## Integration

The requested local `main` advanced from `2fa8dcb6` to `71953e70` during this lane. Both sets of changes are incorporated in the committed worktree, including the r25-registry shared campaign seam/scanner/test updates and the architecture Vitest project with its declared 120-second whole-repo budget. Git could not update `ORIG_HEAD` for `git merge main` because writes to that Git metadata path are denied by the sandbox, so the commit has the lane base as its parent rather than claiming merge ancestry. All worktree changes are committed on `lane/r25-upgrades` as `13c9b14a`.

## Browser QA needed

The sandbox has no browser listener, so verify manually in the browser after launching the app:

1. `npm run dev -- --host 127.0.0.1 --port 3301`
2. Start a campaign and open the upgrade shop before completing L3; confirm vehicle tier 1 is locked.
3. Complete L3, reopen the upgrade shop, and confirm vehicle tier 1 is unlocked.
4. Complete the finale, replay L10, and confirm the replay does not advance campaign completion.

