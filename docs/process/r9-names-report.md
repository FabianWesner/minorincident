# R9 names and Scene Lab report

- L6 supplies the service-gate archetype trait; shared barricade, AI and interaction rendering read it instead of `props.serviceGate`. Existing entity archetype IDs remain unchanged.
- Scanner exemptions now bind file, leaf, expression and occurrence count. Negative fixtures reject an extra duplicate or a different expression on the same leaf.
- `zooMoves` → `animalMoves`, `ZooSpecies` → `EnclosureSpecies`, and the animal view trait is `enclosureAnimal`. `zoo` civilian routine → `enclosure`; save decoding migrates the old value in current and checkpoint bodies, covered by save progression tests.
- Scene Lab calls registered `scene-ally` contributions from L2/L3/L4 and `scene-shutter-pose` contributions from L5. Level-owned setup numbers and order are retained. The sim sweep retains domain terms (vehicle crashes, authored asset IDs, zoo as a location in comments, and legacy save keys).

## Validation and fingerprint evidence

Against origin/main 1d14bd0c, strict fingerprints matched 54/60: all L1–L7 and L9–L10 cases, with six L8 cases changed. L8 empty first differs at tick 1; complete and retry at tick 120. A diagnostic cloned each sampled state and changed only `routine: enclosure` back to `zoo` before both hashes: all six L8 cases matched every baseline sample (6/6). New L8 samples retain 16/120/120 counts for empty/complete/retry on both tiers and all four bot outcomes remain tick-budget. The table below preserves all 40 complete/retry baseline outcomes; all counts and outcomes were unchanged in the comparison. The migration test preserves the animal and other state while upgrading the routine. The baseline update is isolated in a separate commit.

| Level | Tier | Input | Samples | Outcome (old and new) |
| --- | --- | --- | ---: | --- |
| L1 | high | complete | 57 | complete |
| L1 | high | retry | 65 | complete |
| L1 | low | complete | 57 | complete |
| L1 | low | retry | 65 | complete |
| L2 | high | complete | 85 | complete |
| L2 | high | retry | 92 | complete |
| L2 | low | complete | 85 | complete |
| L2 | low | retry | 92 | complete |
| L3 | high | complete | 109 | complete |
| L3 | high | retry | 120 | tick-budget |
| L3 | low | complete | 109 | complete |
| L3 | low | retry | 120 | tick-budget |
| L4 | high | complete | 120 | tick-budget |
| L4 | high | retry | 120 | tick-budget |
| L4 | low | complete | 120 | tick-budget |
| L4 | low | retry | 120 | tick-budget |
| L5 | high | complete | 106 | complete |
| L5 | high | retry | 113 | complete |
| L5 | low | complete | 106 | complete |
| L5 | low | retry | 113 | complete |
| L6 | high | complete | 98 | complete |
| L6 | high | retry | 120 | tick-budget |
| L6 | low | complete | 98 | complete |
| L6 | low | retry | 120 | tick-budget |
| L7 | high | complete | 89 | complete |
| L7 | high | retry | 81 | complete |
| L7 | low | complete | 89 | complete |
| L7 | low | retry | 81 | complete |
| L8 | high | complete | 120 | tick-budget |
| L8 | high | retry | 120 | tick-budget |
| L8 | low | complete | 120 | tick-budget |
| L8 | low | retry | 120 | tick-budget |
| L9 | high | complete | 88 | complete |
| L9 | high | retry | 120 | tick-budget |
| L9 | low | complete | 88 | complete |
| L9 | low | retry | 120 | tick-budget |
| L10 | high | complete | 120 | tick-budget |
| L10 | high | retry | 120 | tick-budget |
| L10 | low | complete | 120 | tick-budget |
| L10 | low | retry | 120 | tick-budget |

L8 high acceptance: one fresh failing row, L8-02; the same command on a clean origin/main worktree also reports L8-02 and no other failing rows. All 15 checkpoint controls pass in both. Generated acceptance files were restored.

Application and sim TypeScript checks pass. Lint: 0 errors, 118 warnings; ratchet passes (1 max-lines, 117 max-lines-per-function). Architecture: 17/17. Remote engine/shared: 66 files, 331/331 tests. The first remote run lacked tracked `assets/inf.flamingo/model.skin.glb` in this sparse checkout (330 passed, one ENOENT); restoring the file from HEAD and rerunning produced the green result. No timeout increases.

After the separate baseline commit, strict comparison was repeated sequentially: L1–L5 30/30 and L6–L10 30/30 identical (60/60 total).
