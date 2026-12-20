# ds-final-b248 — final checks for batch248 + L4 breach-north regression

Branch `lane/ds-final-b248`, base `d7296049a` (main = combat package + `lane/ds-test-b248` + `lane/combat-body-2`).
Remote runner only (`tools/remote/run.sh`, Hetzner runner `91.98.42.75`; the local Mac stayed low until 2026-12-20 11:00).
No source, test, audit target or per-level zombie stat was loosened; natural knockdown/get-up timings are unchanged.

## Result table

| Step | Result | Evidence |
|---|---|---|
| L4 threat audit (`--levels L4`) | **0 game flags** | `L4/passive/1`: breach-west 9.95 s, breach-south 8.45 s, **breach-north 7.42 s** (3 sprinter members), L4-07 5.20 s; the only `--report` flag was the provenance meta-flag `BASELINE_MAIN_SOURCE_NOT_VERIFIED` of the ad-hoc run |
| Fingerprint record (remote runner) | **PASS** | 30 high cases, raw JSON written to `tests/fixtures/sim-fingerprint/base.json` (`platform` node v26.0.0 / linux / **x64**); final L6 fix re-record: 1049 s remote, only the two L6 cases changed |
| Fingerprint compare (remote runner) | **PASS** | **30/30 cases identical** against the new baseline (final bundle, final source); earlier `d729` compare also 30/30 |
| Typecheck (local) | **PASS** | `npm run typecheck` (`tsc --noEmit` + `tsconfig.sim.json`) clean |
| Full suite (`default` + `batch`) | **PASS** | **243 files / 1067 passed, 1 skipped (1068 tests)**, 2680.7 s remote on the final commit |
| Architecture + fixtures | **PASS** | **13 files / 109 tests passed**, 329.5 s remote on the final commit |
| Threat audit L1–L10 | **PASS** | **0 fail flags**, all 10 levels 0 passive flags; **L8 0** (≤ 2), **L4 0** (breach-north 7.42 s); 2774.2 s remote, direct run without the 600 s `test-budget` wrapper |
| Complete bot all levels | **PASS** | all 10 levels `completed: true` (seed 1): L1 115.1 s/0 deaths, L2 161.8 s/0, L3 231.2 s/1, L4 163.8 s/1, L5 223.3 s/0, L6 189 s/0, L7 106 s/0, L8 452 s/2, L9 131 s/0, L10 1202 s/0; body share L4 1.14 %, L10 0.18 % |
| Final bundle | **PASS** | one remote run on commit `9e071f0f8`: all five steps exit 0 (`run.sh` 6538 s) |

## L4 breach-north regression: cause and trace

Baseline trace on `efd85b290` (combat package before `lane/combat-body-2`), passive L4 seed 1:

- `breach-north` opens at tick 7999 (133.32 s). Its first three arrivals (ids 336, 337, 338) are the
  `infected.sprinter` spearhead, spawned at 136.17–137.83 s from the north approach `(-15.55, -20.4)`.
- All three lose their 45 HP to army fire around 10–15 m from the courier and go down at t+7 s / t+9 s / t+11 s
  (`(-16.34, -9.98)`, `(-16.89, -8.15)`, `(-17.79, -8.61)`). None reaches a windup on the courier before dying, so
  the passive audit records no attack in 20 s (`WAVE_NO_ATTACK_WITHIN_20_SECONDS`).
- The courier is not knocked down during the passive window (`kd=none` at every sampled second; the guard is never
  exercised here), so the flag was not caused by the longer natural knockdown/get-up or by guard back-off applying to
  the wave. The north spearhead simply never got an attack off; it was intercepted en route by army fire.

On current main (`d7296049a`, including `lane/combat-body-2`'s whole-lying-body fall model / solids clearance and
`lane/ds-test-b248`'s fixes) the same passive run opens north at 131.05 s. The three sprinters spawn at 131.33,
131.33 and 132.17 s; id 324 reaches the courier at `(-22.78, -1.74)` (2.47 m away) and telegraphs its lunge at
138.47 s (**+7.42 s**); id 326 follows at 140.18 s (+9.13 s). The `breach-north` cohort (3 members) passes the
audit with 0 flags, verified on the remote runner without touching `waves.ts`, the guard, the natural timings or the
audit. No further source change was needed for item 1; the fingerprint baseline and final bundle below lock that in.

## Other final-bundle findings fixed here

All three were recorded by the first full bundle on `d7296049a` (no checks or targets were changed):

1. **Full suite: 3 files failed only because this worktree uses the repo's sparse checkout** (all `assets/**/*.glb`
   are skip-worktree), and `tools/remote/run.sh` only syncs files present in the worktree. Materialised the 119 tracked
   collision-catalogue / test GLB inputs from `HEAD` in the worktree (still skip-worktree, no tracked diff) so the
   remote full suite sees the same assets as `main`. Re-run in the final bundle.
2. **Architecture guard: 9 new shared runtime fields from the L2 firetruck merge had no explicit declaration**
   (`tests/shared/architecture/runtime-field-owners.test.ts`). Added explicit neutral-data declarations with
   justifications in `tests/helpers/architecture/runtimeFieldCatalog.ts` for `AudioGraph.PlayOptions` (`fadeIn`,
   `fadeOut`, `smooth`, `velocity`), `AudioCue.loop` and `VehicleBody.wheels.{rotation,steer,suspension}`. Focused guard
   test passes; full architecture re-run in the final bundle.
3. **L6 G-13 `step/exit:SLOW_FOLLOWER:2` and `phase/exit:SLOW_FOLLOWER:2`** (the only two game flags in the full
   L1–L10 threat audit): in L6 passive seed 1 the human follower walks the exit column at median 2.392 m/s (13 samples
   for the corgi, group median in its window 2.522 m/s) while the companion's `followPhase` rule
   `{ baseMs: 2.2, capMs: 8 }` used the base speed alone (`ratio 0.883`). The column plan uses the same 2.2 m/s base
   plus a 0.4 m/s per-metre catch-up ramp past 1 m; give the companion phase the same ramp, capped at 1.2× its base
   pace (2.64 m/s) so it closes with the walking group after the courier pause without sprinting after her. Verified
   on the remote runner: corgi median 2.640 m/s vs group median 2.522 m/s, ratio 1.047 (human 2.392 m/s, ratio 1.0),
   both exit rows PASS. The L6 complete/retry fingerprint cases are updated in the re-recorded baseline.
