# R7-3 registry audit

Audit in progress; the main fingerprint baseline remains restored. No replacement baseline is approved yet.

## Corrected unintended regression

The original move accidentally removed `levelOne.installToys` from `src/levels/L1/index.ts` along with the population fields. This disabled the bicycle and toy installation and removed 11 entities from the initial L1 world (707 on main versus 696 in the lane). This was not an intended R7-3 change. The field has been restored.

A fresh origin/main worktree at 8b896df5 produced 6/6 strict L1 matches against main's baseline. The broken lane completed L1 in 65 samples and retried in 60; after restoring toy installation the lane again completes in 57 samples and retries in 65, on both tiers, matching main. Hashes still differ because serialized schedule anchor strings changed from `l1/*` to `civ/*`; further state comparison must prove that these are the only remaining L1 differences before re-recording.

Evidence: `/private/tmp/r7-audit-main-L1.json`, `/private/tmp/r7-audit-fixed-L1.json` and corresponding `.log` files. Both runs use seed 1 and the full 240 second bot budget.

## Integration

Reverted timeout-increase commit 6aaa7a0b in 0efaac4c. Restored main's fingerprint baseline in a9617285. Merged origin/main (r7-seams and r7-minors) without conflicts. The sentinel lane was not on origin/main at the latest fetch.

## Remaining verification

Trace and document every diverging level, prove remaining L1 differences, run the two full fingerprint halves sequentially, perform acceptance comparisons for intended behavior changes, and complete the full gate before the dedicated fingerprint commit.
