# R8-2 — typed seam ownership guards

R8-2 replaces spelling-based discovery with TypeChecker member symbols and fixes the level behavior exposed by the stronger inventory. Integrated `origin/main` through `d1ccf635` before the final gate, including r8-entitystate and r8-l4flags actor state/baselines and r8-catalog's neutral rule data. This lane does not change or re-record `base.json`.

## Guards and negative fixtures

All architecture measurements use the cached program and parsed source files from `tests/helpers/architectureProgram.ts`. Its target and libraries match the application config. Hot walks bind TypeScript's exported predicates once, avoiding repeated CommonJS getter calls; symbol, call-signature, mutation-summary and fixed-point argument caches avoid repeated checker work. Member-name indexes are derived from the declarations and namespace aliases; the checker symbol still decides ownership. `levelSeamScanner.ts` inventories the real public world service, solids and host member declarations, including nested services. Mapped properties from `Readonly`, `Pick` and `Partial` resolve to their original checker symbols. Command detection uses return types (`void`, optional void and asynchronous void); it has no command verb list. Generic read-only results are queries.

`tests/shared/level-policy-scanner.test.ts` plants violations within its existing 13 cases and asserts that each nonempty finding fails the empty-guard assertion. Typed world/host fixtures first assert zero semantic diagnostics, so invalid fixture code cannot provide false confidence.

| Shape                                  | Negative evidence                                                                                                                                                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renamed world receivers                | Separate commands behind `w`, `this.w`, destructured systems, helper parameters, optional receivers, nested destructuring, destructured method parameters and a readonly projection.                              |
| Arbitrary command names and references | `directFollow` and nested destructured function references are discovered; non-void query controls remain excluded.                                                                                               |
| Fields and nested service aliases      | Direct and partial-projection single-writer fields are discovered; reassigning a local scalar copy is excluded.                                                                                                   |
| Vetoes                                 | Referenced listeners (including inferred/typed arrow variables and tuple bindings), overloads, helper chains, mutually recursive helpers and mapped actor-focus writes match fields read after shared emission.   |
| Preparation methods                    | Inferred boolean arrow members and referenced functions expose their emitted event names without explicit return annotations.                                                                                     |
| Event names                            | Const/enum names resolve; a widened string produces an unresolved-name violation. Destructured and namespace-aliased EventBus operations remain discoverable.                                                     |
| Sentinels                              | Loose null comparison, nullable-number truthiness/negation, finite checks and aliased finite functions fail; namespace-exported rule aliases, generic forwarding and mapped/destructured parameters are retained. |
| Registry searches                      | First-wins `for..of`, `.find` and an exported registry-function alias fail; the fold-all control passes.                                                                                                          |
| Hosts and services                     | HUD references, destructuring and helper parameters are found by member symbol; non-callable host data and service queries have explicit controls.                                                                |
| Owner policy location                  | A shared implementation of a declared owner policy fails the location assertion.                                                                                                                                  |

The entity-field scanner from r8-entitystate remains active. Its hot walk now resolves writes rather than every property read and avoids unrelated object literals; discovered fields and owners remain identical.

## Runtime ownership changes

| Finding                               | Resolution                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L3 `farBrainEveryTicks`               | Uses the existing declared `setFarBrainCadence` operation.                                                                                                                                                                                                                                                                                                          |
| L8 `holdSpecial`                      | The arena chooses projectile positioning in `L8/arenas/moves.ts`; the shared hold operation no longer branches on arena selection. Ordinary trajectory positioning is a public geometry capability.                                                                                                                                                                 |
| L8 `completeInfection`                | Classified as the ordinary infection lifecycle capability. The existing `infection.started` veto remains declared and level-owned.                                                                                                                                                                                                                                  |
| L6 blocker/walls/player mask commands | Classified as generic spatial geometry capabilities, as R8-2b requires. No level behavior branch was added to the catalogue.                                                                                                                                                                                                                                        |
| L8 `climbHeightM`                     | Owned by `LevelEightZoo`; enclosure routine code moved from Outbreak to `L8/enclosureRoutine.ts` at `civilian.ready`, reusing shared movement, facing, contact and noise queries. The listener resolves the current outbreak after rebuilds.                                                                                                                        |
| L8 `flowFromM`                        | Owned by `LevelEightZoo`; its travel strategy supplies neutral numeric goal data consumed by shared routing. Prepare, breach and restore writes retain their timing.                                                                                                                                                                                                |
| L3 `officerStepMs` (new finding)      | L3 owns its pacing state and completes officer steps through declared `ally.orders.preparing`, reusing the ordinary step operation.                                                                                                                                                                                                                                 |
| L9 `setFloorPolicy`                   | Removed. `L9/durability.ts` owns stage cues, speed arithmetic, zero-health driving, exit eligibility, crash absorption, contact ledgers, boarder recovery and hull/prop clearing through declared `systems.vehicles.durability`. Shared vehicle/prop code invokes the typed owner service. Scene Lab installs the same implementation through L9's registered tool. |
| First-wins registry loops             | `levelTool` collects contributions and rejects duplicates; `districtDecor` combines every contributor.                                                                                                                                                                                                                                                              |
| One-level HUD members                 | The true L1 `suppressBark` veto is declared. Ordinary text, marker, vehicle and widget operations are reviewed generic presentation capabilities.                                                                                                                                                                                                                   |

Serialized enclosure activity and vehicle floor marks retain their existing field paths through level-owned type augmentation. The baseline hashes prove no simulation deltas in this refactor. Redundant L9 population strictness assignment was removed because the shared constructor already supplies it.

The merged catalogue contains 87 entity fields, 33 events, 26 commands, one public owner-service field and 28 hooks. The separate neutral inventory contains 48 ordinary capabilities, 29 data fields and 13 HUD capabilities.

`tests/helpers/levelCapabilities.ts` records reviewed generic operations and plain data, with a reason per member and no level owners. Unknown one-caller members still fail. The README explicitly forbids using these classifications to hide a shared branch selected for one level. Genuine newly discovered events were already implemented in level packages and are now declared with their actual subscriber sets. Removed stale generic command and incorrect field catalogue entries.

Root-symbol canonicalization exposed two additional omissions: L4's coffee-prop authoring writes `entity.droppedProp`, and the `preparing` callbacks publish contact geometry (L5/L7) or residency pins (L9/L10). Their choices already live in the level packages; both are now declared with the real owners. No shared level-specific branch was added to the catalogue.

## Validation

- Both TypeScript configurations passed. Full lint passed with **0 errors / 118 existing warnings**; the lint ratchet passed at its original budget (1 file-length warning, 117 function-length warnings).
- Local architecture, entity-field fixture and policy-scanner fixtures: **30/30 passed** after the final alias and callback hardening. The existing policy fixture file still has 13 test cases.
- Strict fingerprints ran sequentially against the new `d1ccf635` baseline: L1–L5 **30/30 identical**, then L6–L10 **30/30 identical**, both exit 0. Logs: `/private/tmp/r8-guards-d1cc-gate.poq5n1yc/`. The baseline blob is `87d73f885a70be014235dce30a66ecea8e9e5b3a`, identical to HEAD. Subsequent changes were confined to guard/test code and the seam catalogue, which has no runtime imports; simulation runtime code did not change after the comparison.
- Performance-only changes retained the discovery inventories byte-for-byte. After mapped-symbol hardening, the final inventory contains the same 104 commands, 45 writable fields, 60 subscriptions, 16 HUD members and zero registry violations; its additional veto is the newly visible `preparing` event (26 → 27). Root-symbol entity discovery also adds the authored coffee-prop field. The full sentinel inventory still matches the pre-optimization scanner (**32 findings**, including test-local data exemptions).
- Final isolated remote engine/shared suite: **65/65 files, 326/326 tests passed**, exit 0. The architecture file took **17.72 s** (JSON interval 17.715756 s), below the 20 s requirement. Full run: 516.53 s. Receipt: `test-results/r8-guards-final-verified.json`.

The final command uses the repository's timing isolation so competing jobs do not distort the wall-clock budget:

```sh
MI_RUNNER_IP=94.130.181.173 sh tools/remote/run.sh "$PWD" \
  --pull test-results/r8-guards-final-verified.json -- \
  bash tools/remote/timing-isolated.sh --all npx vitest run tests/engine tests/shared \
  --maxWorkers=2 --reporter=default --reporter=json \
  --outputFile=test-results/r8-guards-final-verified.json
```

The first merged-tree remote attempt was stopped after its flamingo rig test failed on a missing sparse-checkout fixture. Restored `assets/inf.flamingo/model.skin.glb` from HEAD and verified its blob hash (`de519f6f868d8a3ed6afc5c4f6288595e118b8e3`); it is unchanged tracked content. The final gate uses a fresh snapshot with that fixture present.

No timeout or lint-budget baseline was raised. No specs or fingerprint fixtures were edited.
