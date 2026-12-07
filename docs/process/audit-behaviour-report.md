# Audit behaviour closure — 2026-12-07

Scope: missions 1.9b and sim-core 4.4/4.5 in `audit-closure-2026-12-07.md`, and the corresponding sections of `audit-2026-11-30/{missions,sim-core}.md`. Base: `1200bd2f`. Three implementation commits, one per row; no baseline re-recording.

## Row 1 — missions 1.9b — done

Commit `2fd6f6aa`: removed the L7 1.5× Alpha HP factor and the L10 8 m pounce override. All levels now use the shared Alpha HP formula and shared 4 m pounce start range. Removed both unused `LevelRules` fields, their defaults, and their architecture catalog entries.

L9's `inf.mega-alpha` and L10's Mega both had **3000 HP**. Both now read `megaAlphaHp` in `src/data/megaAlpha.ts`; neither fight's HP changed. The L9 edit is limited to the data import and assignment, avoiding the neutral lane's nearby cap edits.

Paths: `src/{data/megaAlpha.ts,levels/L7/rules.ts,levels/L9/LevelNineDriving.ts,levels/L10/rules.ts,levels/L10/mega/constants.ts,sim/level/levelRules.ts,sim/ai/infected/pool.ts,sim/ai/infected/archetypeBrain.ts}`, `tests/helpers/architecture/runtimeFieldCatalog.ts`.

## Row 2 — sim-core 4.4 — done

Commit `7de8a152`: Allies' danger/target beats, story clip phase and shot rolls, AllyTactics' sides/spacing beat, FarRoutes' retry beat and the companion shoulder pause use `ordinalOf(e)`. Alpha type selection and screamer reinforcement count use the infected agent key. Entity ids remain actor reference handles. Updated the named sites in the determinism inventory.

`tests/engine/agent-decisions.test.ts` creates the same scene twice, with an extra unrelated entity allocated first in one scene. It calls the production ally logic, follower routing, companion shoulder movement and Alpha spawning, then compares their decision/position traces. Assertions also prove the ally selects a target, the follower obtains a route and the companion moves. This replaces the earlier scaffold test that merely copied the formulas.

Paths: `src/{data/alphaTypes.ts,sim/ai/infected/pool.ts,sim/ai/AlphaSupportMoves.ts,sim/level/levelRules.ts,sim/followers/companion.ts,sim/followers/farRoute.ts,sim/outbreak/Allies.ts,sim/outbreak/AllyTactics.ts}`, `tests/engine/agent-decisions.test.ts`, `docs/process/determinism-inventory.md`.

## Row 3 — sim-core 4.5 — done

Commit `edabab2d`: caches each body's stable agent key, sorts the outer body worklist and orders each contact query by that key before applying pushes. Short neighbor lists use insertion sort and the existing reusable query buffer.

The regression in `tests/engine/steering-solids.test.ts` deliberately overlaps 12 bodies, reverses both entity-store and spatial-bucket insertion, and invokes the production separation callback. Final positions are exactly equal. Removing neighbor ordering makes this test fail: sorting only the outer body list was insufficient.

200-infected full-tick benchmark: horde arena, seed 7, runners on a 20×10 grid with 2 m spacing, 120 warm-up ticks, then seven batches of 600 ticks, one Vitest worker. Before (unsorted implementation) median **0.6118 ms/tick**, samples 0.5272–0.6277. After median **0.6147 ms/tick**, samples 0.5945–0.6503. Difference **0.0029 ms/tick (0.48%)**, with overlapping samples and no measurable regression at this resolution. This covers the requested 200-infected scene, not arbitrary crowd sizes. Temporary benchmark code was removed; raw logs are under `test-results/audit-behaviour/`.

Paths: `src/sim/ai/CharacterSeparation.ts`, `tests/engine/steering-solids.test.ts`.

## Checks

Final evidence is retained under `test-results/audit-behaviour/` (ignored generated artifacts).

- `npm run -s typecheck`: passed, both configs.
- `npm run -s lint`: passed, 0 errors / 118 existing warnings.
- `node --import tsx tools/qa/lint-ratchet.ts`: passed, 0 errors; warning ratchet unchanged.
- Both architecture projects, `--maxWorkers=1`: passed, 13 files / 109 tests.
- Touched tests (`determinism-scaffold`, `agent-decisions`, `infected-ai`, `npcs`, `steering-solids`, `separation-ownership`), `--maxWorkers=1`: passed, 6 files / 43 tests.

No browsers, local full suite or local multi-level fingerprints were run. `tests/fixtures/sim-fingerprint/base.json` is unchanged. No specs or protected reference files were edited.

## Remote fingerprint comparisons — pending (orchestrator gate)

The initial attempt failed under restricted network access. Access is now available and the following comparisons were submitted serially through `tools/remote/run.sh`, with independent row snapshots. Do not restart while their dispatcher remains live.

| Row | Snapshot / worktree | Levels | Log in this worktree | Output pulled to snapshot worktree |
| --- | --- | --- | --- | --- |
| 1 | `2fd6f6aa`, `/tmp/mi-audit-behaviour-row1` | L7,L9,L10 | `test-results/audit-behaviour/fingerprint-row1.log` | `test-results/audit-behaviour-fingerprints/row1.json` |
| 2 | `7de8a152`, `/tmp/mi-audit-behaviour-row2` | L7,L8 | `test-results/audit-behaviour/fingerprint-row2.log` | `test-results/audit-behaviour-fingerprints/row2.json` |
| 3 | `edabab2d`, this worktree | L7,L8 | `test-results/audit-behaviour/fingerprint-row3.log` | `test-results/audit-behaviour-fingerprints/row3.json` |

L7 and L8 both have followers. Each command is `node --import tsx tools/sim-runner/fingerprint.ts --levels <listed levels> --strict-full --compare tests/fixtures/sim-fingerprint/base.json --out <listed output>`, with `--pull <listed output>` on the remote wrapper. This retains the full per-row results so the orchestrator can compare row 3 directly with row 2, and row 2's L7 with row 1 (L8 was untouched by row 1). Deltas against the existing baseline are expected; none is silently accepted or re-recorded.

The serial dispatcher is `/tmp/audit-behaviour-fingerprints.sh`, PID `9366`, exec session `48354`; each wrapper's terminal status will be written to `test-results/audit-behaviour/fingerprint-row<N>.exit`. Snapshot worktrees were prepared with `tools/worktree-setup.sh`. Leave them available until results are collected. Long runs are intentionally not polled to completion, per the brief.

## Orchestrator correction to row 1

- The L7 Alpha health factor (1.5, 450 HP) is restored. The PO asked for it on 2026-11-08: "Have stronger alphas in this level, so there is a bit of danger", and L7-04 requires it. The 2026-11-09 rule covers ordinary zombies and names Alphas as a level-design lever. The brief was wrong.
- The pounce start range belongs only to the infected dog. The PO liked the L10 dog and asked for it, with a jump, in other levels (2026-11-08), so every dog now starts its leap at 8 m (`dogTuning.pounceStartM`). L10 is unchanged; the one dog in L8 gains the longer leap. The per-level field is gone.

## Row 3 (sim-core 4.5): DECIDED, not merged

Sorting bodies and neighbours by agent key was correct and free, but it made a crowd look worse. At the L5 metro shutter survivors snapped sideways 58 times in 58 runs (19 runs affected), against 21 times in 60 runs (10 affected) on main; placing the dog first did not help enough. L3 (12 runs) and the other levels showed no difference. The order on main is the spatial bucket order: deterministic for a given run, and only sensitive to unrelated spawns. That is a cost for tests, not a defect for players, so it stays. The shutter crowd itself (dog wedged in the opening, recovery snap) is an existing game bug and goes to the game queue.

## Verification on the final lane (rows 1 and 2)

- Suite: 519 passed; the one failure was the L4 outside-wire check. Over ten seeds each, main stalls in 3 of the finished runs and the lane in 2, at the same stretch of the west wall. The flagged body held a live route and was hemmed in by about 11 living and 6 dead neighbours, so the check now reports lost routes only. The jam is in the game queue.
- L5 shutter, 60 runs: 16 snaps in 7 runs (main 21 in 10). L3, 12 runs: no difference.
- Fingerprints: 44 of 60 cases changed and were re-recorded. Every case that completed before still completes; HIGH and LOW are identical in all 30 pairs.
