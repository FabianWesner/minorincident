# R12 Mega state

Scope: R12-1, R12-m3, R12-m7 and R12-m8. Source frozen at 93129e2a after merging origin/main (53f4833e), including the other round-12 minor fixes. The two conflicts retained this lane’s grouped policy hooks; the remaining claim observations retain main’s no-listener fast path.

## Implementation

- The seven fields retain their serialized names but are declared by L10 in src/levels/L10/mega/actorState.ts. The three absolute deadlines are contributed through the package tick-descriptor fold; shared entityTicks.ts names none of them. Relative weak ticks remain relative. The stale MegaPursuit ownership comment is gone.
- The read guard resolves checker declarations, including module augmentations, mapped members, optional chains, destructuring, constant bracket keys and in checks. Shared-declared entity fields with a sole level writer require a declared invocationFile. Neutral initializers and tick descriptors do not inflate owners; shared runtime updates and collection aliases are discovered. No field-name allowlist was introduced.
- The current scanner was run against throwaway archives of the original main base (e24c08b8) and the merged main (53f4833e) with a shared reader of the seven original fields. All seven reads were rejected in each probe. The strict live level-declaration read count went from 237 to zero after the ownership conversions. The archives were removed; merged-main evidence is in main-read-probe.json and main-read-probe.log in the current evidence directory below. Fixtures also prove the neutral-default and mapped-descriptor cases and reject unregistered/arbitrary preparation helpers.
- Damage's twelve claim commands now sit behind three declared concern hooks: response, admission and crowd/knockdown handling. InfectedSystem has four concern hooks: lifecycle, separation, projectile and special/targeting policy. Policy stays in L10 and calls existing shared steps. A source audit confirms 12 Damage and 14 InfectedSystem requests use distinct ClaimPoint slots. Alpha-special and support admission are separate, with a nested-request regression test. Internal observation fan-out is removed; gameplay events remain.
- One bindL10LabFixture installs movement hooks and actor presentation for both the bare Mega fixture and the health-bar fixture. L10 also owns Mega sampling, reference captures and fixture camera/configuration interpretation.

## Other ownership conversions required by the strict guard

| Conversion | Classification and reason |
| --- | --- |
| Event envelopes/provenance, route geometry, offline fixture records and timed audio cues | Neutral shared contracts. Existing event identities/positions, sampled geometry and cue times retain their values and are consumed uniformly. L4 and L5 implement the shared offline fixture contract. No level switch or padding value was added. |
| L9 durability HUD, model selection, smoke, engine audio, credits and headlight acceptance | Explicit catalogue seams implemented by L9. Shared deformation, low/high engine playback and ordinary formatting are reused. Bare durability fixtures bind the owner without replacing their rules/hooks. |
| L1 blast-to-alarm binding | Explicit L1 world-install seam calls the existing shared alarm API; the one-level shared flag is removed. |
| L3 army-boom fixture admission and clearance | Explicit tool seam implemented by L3, retaining the original fixed-tick behavior and report timestamps. |
| L5 territory return | Explicit L5 actor hook calls the exported shared leash step, retaining authored decisions. |
| Existing single-owner entity-field consumers | Explicit field seams now name their invocation files for exit opening, board spacing, territory, APC stage, traffic yielding, civilian path indexing and companion/contact permissions. The duplicate contact comparison is one shared physical consumer. |
| L10 lab sampling, references and camera | Explicit tool seams implemented by L10; shared Scene Lab invokes the catalogue capabilities without interpreting L10 fixture state. |
| Common view/QA plumbing | The view-slot scanner checks callability so numeric frame samples cannot count as callbacks. View construction order is unchanged. |

## Final validation

- `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: passed.
- `npm run -s lint`: 0 errors, 118 warnings. `npx tsx tools/qa/lint-ratchet.ts`: passed (1 max-lines, 117 max-lines-per-function warnings).
- `npx vitest run tests/shared/architecture.test.ts tests/shared/architecture --maxWorkers=2`: 27/27 passed, including the read guard fixtures and concern-hook fixtures.
- Main-source probe: 7/7 reads rejected on both original and merged main; distinct-slot source audit: 12/12 Damage and 14/14 Infected requests.
- Strict full fingerprint comparison against `tests/fixtures/sim-fingerprint/base.json`, L1–L5 followed sequentially by L6–L10: **30/30 + 30/30 identical (60/60)**, both exit 0. No re-record.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2`: **72 files, 355/355 tests passed**, exit 0 (91.98.42.75; 662.34 s Vitest). See `remote-restored-asset.log`.
- The L10 actor-state regression keeps all seven serialized fields and rebases only the three absolute deadlines. The full remote gate also covers actual L10 save/resume and old-save migration.
- An earlier full run timed out on L4 outside-wire at the unchanged 300 s limit; the required isolated complete-file rerun passed 11/11. The fresh merged-source full run passed that case in 262.9 s. An initial post-merge upload lacked the sparse-checkout flamingo GLB; that run was stopped, the exact tracked blob (`de519f6f868d8a3ed6afc5c4f6288595e118b8e3`) restored, and the full gate restarted. No asset edit or timeout increase was committed.

Evidence: `/private/tmp/r12-final-93129e2a.Z6cvVs/` (current source); `/private/tmp/r12-final-a9a3b267.9apXdh/` (pre-merge results and isolated L4 rerun).

The fingerprint baseline was not re-recorded or modified. No specs, folio-2025, references, initial-drafts or experiment files were changed.

## Browser handoff

These commands are for the orchestrator before merge; this lane did not open listeners or claim browser validation:

    E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/inf-mega-arrival.json --backend webgl2 --tier high --out <mega-dir>
    E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/inf-mega-arrival.json --backend webgl2 --tier low --out <mega-low-dir>
    E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/qa-l3-closed-boom.json --backend webgl2 --tier high --out <boom-dir>
    E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/qa-l3-finale.json --backend webgl2 --tier high --out <finale-dir>
    E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/veh-apc-damage-250.json --backend webgl2 --tier high --out <apc-high-dir>
    E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/veh-apc-damage-250.json --backend webgl2 --tier low --out <apc-low-dir>
    npm run scene:gate

No scene specification was edited. WebGPU remains a manual orchestrator check.
