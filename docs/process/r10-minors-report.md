# R10 minors lane (m4, m5, m6)

Base: `0309d63d` (round-10 review). Merge: `origin/main` `b86b4853` (docs only) before the final gate. No
fingerprint fixture was re-recorded.

## R10-m4 — the owning package migrates its own legacy seam payload

`src/sim/progression/Save.ts` no longer rewrites seam payloads by field name. `migrateResumeSeams` is deleted and the
v2 -> v3 step only raises the version; the existing routing stays: the resume record goes through
`resumeCodec(level).migrate` and every package's `campaign.saveRecord.migrate` still runs.

The three payloads now live with their owners:

| Old shared rewrite | New owner | Shape |
| --- | --- | --- |
| delete `pressureTick` | L10 `migrateCureResume` (campaign resume) and `LevelTenEncounters.migrate` (checkpoint seam) | the encounter clock is always the checkpoint tick, so it is dropped |
| unwrap `boarding: { state, tick }` | L7 `migrateDeparture` (departure seam) and L8 `migrateL8Seam` (zoo seam) | the wrapped record is its plain `BoardingState`; the old seam clock is dropped |
| L8 door tuples `[id, door]` -> `{ id, door }` | L8 `migrateL8Seam`, called by `LevelEightZoo.migrate` (the L8 `SnapshotSeam`) | open doors keep their id and door record |

`tools/qa/fixture-io.ts` no longer repairs mission-resume records: `restoreSeams` already calls each owning seam's
`migrate` before the tick rebase, so a QA fixture and a campaign resume take the same owner path.

Classification per conversion (R10 common rule): these are not new one-level branches. Each is a data-shape migration
performed by the package that owns the serialized value; the shared save keeps no level vocabulary and no per-level
field test. The only shared level lookup is the existing `resumeCodec(level)` routing by the record's declared level.

Tests (per moved migration):

- `tests/engine/save-progression.test.ts` — an old L10 v2/cureResume fixture still decodes, re-encodes and resumes 120
  ticks without `pressureTick`; the L8 test injects old door tuples into a real `l8-before-gorilla` mission resume,
  restores it (door present in `world.doors.opened`), then asserts `mission.saveResume()` emits `{ id, door }` records
  and no old seam `tick`. The same test covers the L8 boarding unwrap at the seam-codec level.
- `tests/engine/boarding.test.ts` — a pre-F7 `boarding: { state, tick }` record loads through `migrateDeparture`,
  survives a JSON save round trip, and rebases its stamps like a current record.

`migrateL8Seam` unwrapping a boarding record does not by itself make a zoo boarding resume loadable: it still needs
the APC entity, exactly as a current-shape L8 boarding record does. L8 has no campaign resume codec, so this only
affects checkpoint restores and QA mission resumes, as before.

## R10-m5 — level identity out of packages and Scene Lab; lint exemption removed

- L3: `views/objectiveDistance.ts`, `views/index.ts`, `navigation.ts` no longer test `world.level?.id === 'L3'` or
  `mission.def.id === 'L3'`. The views/navigation are only constructed by the L3 package, so nothing replaced the
  branch. `world.scenario` checks (the Scene Lab scenario switch) stay.
- L4: `presentation.ts` and `views/index.ts` no longer test their own level id or mission def id; the corpse layout,
  future-vehicle prewarm and through-wall marker run unconditionally for the L4 package.
- Scene Lab: the L10 sampling logic moved behind registered level tools.
  - `src/levels/L10/labFixtures.ts` now owns `sampleCure` (charge hold, cure front, mist, epilogue/title/credits,
    machinery fan and Mega distance), registered as `scene-cure-sample`.
  - `src/levels/L10/labFixtures.ts` owns the encounter staging (`encounterTool.actors/place/spawned`, including the
    129/17 spot-search attempts and the assault's chase state), registered as `scene-encounter`. The mission-state
    literals (`charge-active`, `cure-released`, `charge-ticks`, `steps.hold`) and slot radii are now in L10.
  - `LabSampling.sampleFinale` calls every registered `scene-cure-sample`; `SceneLab` appends the registered
    encounter actors and uses its `place`/`spawned` hooks. `withCureEncounter` and `sampleCure` are gone from
    `src/debug`.
  - The debug spec field `cureEncounter` is now the L10-declared `authoredEncounter`; the seven L10 scene catalogs
    updated.
- `eslint.config.js`: a separate `src/debug/**/*.ts` block applies `level/no-mission-state-literal`; the other level
  rules keep their existing ignore set. `npx eslint src/debug` is clean.

Classification: the Scene Lab move is (b) a declared level-tool capability, which is the existing debug-only seam for
level-owned staging (the same shape r9-names used for `scene-ally`/`scene-shutter-pose`). It is not read by shared sim
code. The L3/L4 removals delete a redundant self-test rather than moving a switch.

## R10-m6 — neutral names

- `zooBoss` -> `enclosureBoss` (`render/crowd/shared.ts`, `CrowdBatches.ts`, `CrowdMaterials.ts`).
- `updateArmyBoom` -> `updateBoomGates` (`DistrictView`, `DistrictMechanisms`, L3 view, Scene Lab), with the
  per-placement pose key `armyBoomPose` -> `boomGatePose`. The now one-caller view command is declared as
  `DistrictView.updateBoomGates` (owner L3) in `levelViewSeams.ts`.
- `braceServiceGate` -> `braceGate`, `closeServiceGate` -> `closeGate`, `prewarmServiceGates` -> `prewarmGates`
  (`Barricades`, `InteractionView`, L6 calls, the view-seam key and the capability descriptions). The service-gate
  *behaviour* work (archetype data, `barricadeTraits.ts`, `seams.ts`) stays with the R10-1b lane; this lane only
  renamed the shared methods.
- Comments: `MegaPursuit` "D-CURE ... R6/R7" -> the route's own delivery approach; `level.ts` "resolves D-CURE
  itself" -> resolves its district anchors itself; `Bicycle` "depot" comments -> the parcel stop.
- `SceneLab cureEncounter` -> `authoredEncounter` (see R10-m5).

## Validation

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.sim.json` | clean |
| `npm run -s lint` | 0 errors, 118 warnings |
| `npx tsx tools/qa/lint-ratchet.ts` | ok `{ "max-lines": 1, "max-lines-per-function": 117 }` (unchanged) |
| `npx vitest run tests/shared/architecture.test.ts` | 18/18 |
| Fingerprints L1-L5 strict-full vs `base.json` | 30/30 identical |
| Fingerprints L6-L10 strict-full vs `base.json` | 30/30 identical |
| Remote `npx vitest run tests/engine --maxWorkers=2` | 47 files, 230/230 |
| Remote `npx vitest run tests/shared --maxWorkers=4` | 19 files, 104/104 |
| Local `npx vitest run tests/tools` | 6 files, 25/25 |
| `tests/engine/boarding.test.ts` + `save-progression.test.ts` | 15/15 |

The first remote engine run at 4 workers timed out two files under contention (`l4-contact` outside-wire 300 s,
`save-progression` 30 s). Both pass alone: `l4-contact` + `save-progression` with `--maxWorkers=1` = 24/24
(outside-wire 224 s). The final full engine run at 2 workers is green above. The remote shared run initially lacked
the sparse-checkout-excluded `assets/inf.flamingo/model.skin.glb`; restoring that tracked file from HEAD in the
worktree (not a commit) produced the green 104/104 above.

Fingerprints were run on the lane commit; the later `origin/main` merge touched only `docs/process/lessons-learned.md`.
No behaviour or fixture changed after the fingerprint run.

## Open / notes

- R10-m6's service-gate archetype work (R10-1b) is not in this lane; if that lane renames the same methods again it
  should keep `braceGate`/`closeGate`/`prewarmGates`.
- L1/L2/L5-L9 view packages still carry their own level-id self checks; out of this lane's scope (r9-view covered
  L1/L10, this lane L3/L4).
