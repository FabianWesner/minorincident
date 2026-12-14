# Deploy gate (PROD batches)

## Level-position refactor backstop

The `level-position-offset` and `level-order-pad` steps in `npm run gate` run campaign/save tests and both strict fingerprint halves with their respective test perturbation; each half must match `tests/fixtures/sim-fingerprint/base.json`. `tools/sim-runner/fingerprint-gate.ts` owns the split and runs the halves in parallel with isolated evidence. The pad prepends one inert entry to the single runtime order, shifting ID and package iteration together. The campaign suite includes an outer-counter-over-levelIds regression; campaign failures stop the gate before fingerprints start. Save decoding and writing translate stable stored boundaries only in `src/sim/progression/levelNumberCodec.ts`.

The orchestrator runs this on `main` before every PROD deploy (PO rules 10-07 / 10-09; long bot batteries are not part of it). Which test lives where: [test strategy](test-strategy.md).

## Where the gate sits (BUILD / TEST phases, 2026-12-13)

1. BUILD (~12 h): lanes test only what they changed (`npm run test:changed`), no gate steps, no browsers.
2. TEST (3–6 h, from 22:00): `sh tools/qa/test-phase.sh <lanes>` integrates every lane branch onto a temporary
   branch from main and runs two one-slot remote jobs side by side (full Vitest suite | fingerprints with per-lane
   attribution and sharded native acceptance for the levels whose fingerprints changed; `--mac 2` adds Mac slots for
   acceptance when mac-ok.sh is GREEN). Start it when the runner queue is empty (`sh tools/remote/status.sh`); lane
   jobs then only share, never block, it. `test-results/test-phase/<stamp>/summary.md` names the owner of
   every failing test and changed fingerprint; lanes are resumed for those fixes; clean lanes are merged.
3. Before PROD: this gate on merged main (below). The `unit`/`batch` runner steps then re-run the suite the TEST phase
   already ran; on an unchanged merge result the TEST-phase report may stand in for them (orchestrator decision, note it in
   the deploy log).

Acceptance outcomes are kept apart everywhere (`tools/qa/accept/outcome.ts`): machine rows and policy errors fail the
`acceptance` step, threat-view flags fail the `threat` step, open review rows (browser/PO checklist) are counted and
never fail.

## `npm run gate`

One checked-in command (`tools/qa/gate/run.ts`) runs every gate step with real exit codes and writes `test-results/gate/summary.json` (commit, dirty flag, per step: status, exit code, seconds, attempts, note, log path) plus one log per step (`test-results/gate/<step>.log`). It ends with a one-screen table and exits 0 only when every selected step passed.

```
npm run gate                              # everything
npm run gate -- --only typecheck,lint,unit
npm run gate -- --skip threat,scene
npm run gate -- --list                    # step ids
```

| Step             | What                                                                                                                                                                                                                       | Where                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `typecheck`      | `tsc --noEmit` for `tsconfig.json` and `tsconfig.sim.json`                                                                                                                                                                 | Mac                   |
| `lint`           | ESLint over src, tests, tools, functions, configs; errors fail; writes `test-results/gate/eslint.json`                                                                                                                     | Mac                   |
| `lint-ratchet`   | per-rule warning counts against `tools/qa/lint-baseline.json`; a rising count fails (needs `lint`)                                                                                                                         | Mac                   |
| `acceptance-doc` | `npx tsx tools/qa/acceptance/check-doc.ts`: every target in `tools/qa/acceptance/targets.ts` matches its row text in `docs/qa/level-acceptance.md` (a number changed in one place only fails)                              | Mac                   |
| `unit`           | `npm test` (engine/shared/tools Vitest, 240 s wall-time budget)                                                                                                                                                            | Hetzner, Mac fallback |
| `interactions`   | `tests/nightly/mission-interactions.test.ts`                                                                                                                                                                               | Hetzner               |
| `batch`          | `npm run test:batch`: the four slow engine files (l4-contact, determinism, vehicles, tick-fields) that `npm test` leaves out; same runner lane as `interactions` | Hetzner, Mac fallback |
| `build`          | `npm run build` (public build, QA-hook check); copied to `test-results/gate/dist-public`                                                                                                                                   | Mac                   |
| `level-position-offset` | Campaign/save tests and fingerprint halves with `LEVEL_POSITION_OFFSET=1`                                                                                                                                             | Mac                   |
| `level-order-pad` | Campaign/save tests and fingerprint halves with one inert package prepended                                                                                                                                             | Mac                   |
| `smoke`          | `npm run test:smoke` with `SMOKE_PUBLIC_DIST` = the build above, so the public build is not built twice (needs `build`)                                                                                                    | Mac, 1 GPU browser    |
| `scene`          | `npm run scene:gate`: curated rows in `specs/scenes/gate-list.json`, then `qa:vehicle-motion` (vehicle-contact fixtures) and `qa:vehicle-campaign-motion` (native L9/L7/L4 windows); ~10 min idle, ~28 min under lane load | Mac, 1 GPU browser    |
| `threat`         | `qa:threat` in two shards + merge; also fails when any level's skilled route is not complete                                                                                                                               | Mac                   |

The runner steps (`unit`, `interactions` then `batch`) start at once and run beside the local steps; locally the static steps run first, then the browser lane (build, smoke, scene) next to the threat audit. Ports: `GATE_PORT_BASE` (default 4860; smoke +1, scene +2).

**Flake policy.** A failing step is retried once automatically only when its log shows a known transient signature; the retry and the matched text are recorded in the step's `note` and `attempts`. Anything else fails at once.

- `smoke`: closed browser/context, failed browser launch, refused preview connection, tests failing in 0-1 ms (stale browser pool), or the 240 s smoke budget overrun under load.
- `scene`: `Execution context was destroyed` (navigation race in the Scene Lab client), closed browser/context, refused connection.
- `unit`: when the remote run ends without a Vitest verdict (runner timeout, queue or SSH failure; no `FAIL`/`AssertionError`/failed counts), the suite runs once locally instead. A real test failure is never retried.
- Timing assertions are not functional gates: the 200 ms frame limit runs in the perf window (`tools/perf/frame-hitch.ts`).

Add a signature only with evidence (log of the flake and of the passing rerun) and never for an assertion message.

## Also before PROD

Once per merged batch (not per lane): `npm run test:nightly:remote` (≤ 20 min): the seed-1 L1 → credits campaign bot with real handovers, the content ratchets (LOD fidelity of every static asset, decoration surfaces, support seams, placement vs solids, and ground cover against road lanes/paved surfaces across L1–L10; backlogs in `tests/nightly/*.baseline.json`), the Node sim budget and the headless QA invariants. Plus the regression gate (`docs/qa/regression-gate.md`: `npm run qa:invariants`, visual A/B, PO-style QA). Native frame budgets: `npm run test:perf` and `tools/perf/frame-hitch.ts` in a quiet window.

Scene Lab for touched areas beyond the curated gate rows, **both quality tiers and both zooms**: `npm run scene:catalog -- --matrix --filter '<area>*'` (L9 crash site: `--filter 'l9-crash-*'`; L9 drive/damage/handover QA: `--filter 'qa-l9-*,l9-enc-*,veh-apc-*,area-l9-*'`, on both `--backend webgl2` and `webgpu`; night route read E31-AC16 / L10 R1-R6: `--matrix --filter 'night-read-*'`, nav contrast gate (typical >= 2.5, floor 2.0), see scene-lab.md "Night navigation contrast"). Open the sheets (`test-results/scene-gate/<batch>/<row>/sheet.jpg`). Gate rows: one tier x one zoom (0.5/1/1.5) x one backend each, alternating webgl2/webgpu, in batches inside the 10-min browser cap; triaged known failures are listed under `known` in the gate list and reported, not failed; add a row when a PO finding needs a visual check. L8 animal bosses and the L10 Mega have curated zoo/night rows at zoom 1.5 on both backends and tiers; their flat-silhouette gate records per-actor crop luminance standard deviation and distinct 5-bit RGB buckets per crop pixel (floors: luminance standard deviation 14, bucket share 0.005 for body bounds diagonals ≥ 2 m; daylight references in `night-calibration-*-day`). Run only these rows with `SCENE_PORT=4912 E2E_UNITS=1 npm run scene:gate -- --filter 'night-*'`. The full 2,000+-row matrix (`npm run scene:matrix`, ~5 h; filter shared in `tools/scenelab/matrix-filter.json`, selected with `--filter @matrix`) is not a gate: it runs as `npm run scene:matrix:nightly` on an idle machine (12-row chunks under the cap, resumable with `--resume`, `--shard i/n` to split across machines, summary in `test-results/scene-nightly/summary.md`). L10 cure-\* scenes also gate `lodPlaceholderFramesMax: 0`; `--throttle 4` slows the CPU to expose load-dependent races, and `tools/qa/lod-pop-probe.ts --walk` samples `placeholderDraws` while walking a streamed level.

Lanes run `npm run test:changed` during BUILD (no gate steps); the orchestrator integrates all lanes in the TEST phase with `sh tools/qa/test-phase.sh` (suite, fingerprints, acceptance in one remote job, findings per lane) and runs the full gate on merged main before PROD. CPU test commands use `sh tools/remote/run.sh "$PWD" -- <command>` and may fall back to one admitted Mac slot when the remote pool is full.

Details and the reasoning behind each guard: `docs/tools/scene-lab.md`, section "Quality x zoom matrix".

## Browser admission (2026-10-23)

`tools/e2e-lock.sh`, direct Scene Lab clients, and Playwright start/discover the local browser pool automatically. The pool runs **one GPU/Metal Chrome**, shared by WebGL2 and WebGPU, with **N=4 functional contexts**; SwiftShader is a separate optional process capped at two contexts. Playwright remains headless and limited to two workers per command. Use distinct private `E2E_PORT`/`SCENE_PORT` values; this pool's service and measurement tools use ports 4321–4329, never 3300. These limits are based on the fixed-set [pool measurements](../reports/browser-pool/README.md), with large-mission capacity explicitly unproven.

Each test/spec/capture group has its own context and storage. Scene Lab CLI/catalog, QA A/B, playtests, and the Mac invariant runner use the pool. Playtest profiles have portable storage per profile, and live sessions release after 60 seconds without input/capture even if monitoring/autofight continues. An inactive context closes after 60 seconds without a client action; in-flight actions can finish. Idle Chrome processes close after another 60 seconds, releasing all legacy browser locks. The daemon can remain running. A client losing the pool after admission fails safely instead of starting an unguarded GPU process.

The daemon reserves legacy slots 0–3 before launching Chrome, samples WindowServer CPU over ten seconds, and backs shared admission off above 60%. Three consecutive samples below 30% restore one context; a missing/invalid sample reduces capacity to one. A fresh GPU launch also uses the existing guard with a one-GPU-root cap. Unmigrated callers keep using the legacy locks and can run when idle Chrome releases them. When the pool is down, wrappers retain the existing guarded launch path and 30-minute admission deadline. During a coordinated one-GPU fallback window, use one Playwright worker and reserve both legacy units; do not run another GPU lane concurrently.

Native timing and uncapped probes use `tools/perf/quiet-run.sh` directly. It starts the pool when needed, requests exclusive admission, blocks new shared steps, and waits for current contexts to close or expire. It retains load < 3, no foreign headless Chrome, no local Vitest/Blender/build, the one-minute cooldown and 30-minute admission deadline; the held command is capped at 10 minutes including cleanup. Native channel/launch flags can restart Chrome after draining; Playwright fixtures reconnect per test context. Set `E2E_LEGACY=1` only for a command that must use legacy admission. Report unmeasured timing whenever quiet admission is unavailable.

The `npm run scene:matrix` filter (`tools/scenelab/matrix-filter.json`), WebGPU coverage and `E2E_UNITS=2` declaration stay valid: pooled admission counts contexts, and the declaration remains useful in fallback. See [pool operation and lifecycle validation](../../tools/browser-pool/README.md).

Hetzner handles CPU work (unit, levels and sim, at most four Vitest workers). Browser runs there are opt-in: `npm run scene:matrix:remote` uses WebGL2/SwiftShader with the same scene filter; `npm run test:e2e:remote` uses one worker and excludes WebGPU, `@perf` and `@gpu` titles. Remote scene artifacts are copied back even on failed row gates; select a distinct `--out` directory when comparing backends. Software-rendered runs are unsuitable as the deploy gate or native timing evidence. The attempted full remote matrix was stopped after 13/1,026 rows in about 50 minutes. See the [final report](../reports/gpu-offload/README.md).
