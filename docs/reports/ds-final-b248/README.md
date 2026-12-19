# ds-final-b248 — final checks for batch248 + L4 breach-north regression

Branch `lane/ds-final-b248`, base `d7296049a` (main = combat package + `lane/ds-test-b248` + `lane/combat-body-2`).
Remote runner only (`tools/remote/run.sh`, Hetzner runner `91.98.42.75`; the local Mac stayed low until 2026-12-20 11:00).
No source, test, audit target or per-level zombie stat was loosened; natural knockdown/get-up timings are unchanged.

## Result table

| Step | Result | Evidence |
|---|---|---|
| L4 threat audit (`--levels L4`) | **0 game flags** (1 meta-flag only when `--report` provenance is omitted) | `L4/passive/1`: breach-west 9.95 s, breach-south 8.45 s, **breach-north 7.42 s** (3 sprinter members), L4-07 5.20 s; report's fail list was only `BASELINE_MAIN_SOURCE_NOT_VERIFIED` |
| Fingerprint record (remote runner) | **PASS** | 30 high cases, written raw to `tests/fixtures/sim-fingerprint/base.json` (`platform` node v26.0.0 / linux / **x64**); 921 s remote |
| Fingerprint compare (remote runner) | **PASS** | **30/30 cases identical** against the new baseline; 948 s remote |
| Typecheck (local) | **PASS** | `npm run typecheck` (`tsc --noEmit` + `tsconfig.sim.json`) clean |
| Full suite (`default` + `batch`) | _pending_ | `vitest run --project default --project batch --configLoader runner --maxWorkers=2 --testTimeout=180000` |
| Architecture + fixtures | _pending_ | `vitest run --project architecture --project architecture-fixtures --maxWorkers=1` |
| Threat audit L1–L10 | _pending_ | 0 fail flags; L8 ≤ 2 |
| Complete bot all levels | _pending_ | `tools/qa/combat-body-run.ts` |

## L4 breach-north regression: cause and fix

Baseline trace on `efd85b290` (combat package before `lane/combat-body-2`), passive L4 seed 1:

- `breach-north` opens at tick 7999 (133.32 s). Its first three arrivals (ids 336, 337, 338) are the
  `infected.sprinter` spearhead, spawned at 136.17–137.83 s from the north approach `(-15.55, -20.4)`.
- All three lose their 45 HP to army fire around 10–15 m from the courier and go down at t+7 s / t+9 s / t+11 s
  (`(-16.34, -9.98)`, `(-16.89, -8.15)`, `(-17.79, -8.61)`). None reaches a windup on the courier before dying, so
  the passive audit records no attack in 20 s (`WAVE_NO_ATTACK_WITHIN_20_SECONDS`).
- The courier is not knocked down during the passive window (`kd=none` at every sampled second; her guard is never
  exercised here), so the flag was not caused by the longer natural knockdown/get-up or by guard back-off applying to
  the wave. The north spearhead simply never got an attack off; it was intercepted en route by army fire.

On current main (`d7296049a`, including `lane/combat-body-2`'s whole-lying-body fall model / solids clearance and
`lane/ds-test-b248`'s fixes) the same passive run opens north at 131.05 s. The three sprinters spawn at 131.33,
131.33 and 132.17 s; id 324 reaches the courier at `(-22.78, -1.74)` (2.47 m away) and telegraphs its lunge at
138.47 s (**+7.42 s**); id 326 follows at 140.18 s (+9.13 s). The `breach-north` cohort (3 members) passes the
audit with 0 flags, verified on the remote runner on this commit without touching `waves.ts`, the guard, the natural
timings or the audit. No further source change was needed for item 1; the fingerprint baseline and final bundle below
lock that result in.
