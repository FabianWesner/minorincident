# R22 types lane

Status: complete. Implementation is committed as `73a4588f` and `5b143d28`; main is merged and the full common gate is green. R22-1, m1, m3 and m8 are addressed.

## Implementation

- `LevelNumber<Id>` has a private unique-symbol brand carrying its registry ID (or the initial null boundary). Registry ID/position conversion produces it; campaign progress, pending rewards, rack sizing, offers and position lookups require it. `LevelId` remains the registry's literal union. `levelPackage`, order helpers, prefetch and the other level-ID parameters accept that union. Raw save/CLI numbers are validated at the registry boundary. Adjacent position helpers preserve that ID tag through aliases, so a second step outside the owner’s allowed adjacent boundary is rejected without recognizing a nested call shape. `LevelPackage<Id>` preserves each package’s own literal ID, and the registry’s mapped type verifies key/ID agreement.
- `CampaignOrder<T>` marks registry order separately from arbitrary caller-selected lists. Lint rejects numeric selection from that order by type, including aliases, computed members and derived arrays.
- `rewardedRunBefore(ownId)` and `armedRunBefore(ownId)` replace the numeric preset builders. The fold visits every preceding package and observes its reward/direct-handover policy. L2 supplies `campaign.optionalPickup`; it is a weapon value with an absent-pickup default, declared in the seam catalogue, rather than a level flag. Armed presets retain the previous pickup timing, preserving seeded upgrade selection.
- `MissionDef` defaults its ID to `LevelId`. Sandbox missions use a separate `SandboxMissionId` brand; the mission engine accepts the union through `AnyMissionDef`. Arbitrary strings cannot enter campaign mission definitions or registry lookups. The m8 probes read the actual `Mission.def.id` and `Mission.state.id` types. Briefing/completion events retain that same campaign-or-sandbox identity union instead of widening it to string.
- Guard tests build isolated in-memory TypeScript programs. They never write into `src`, and immutable dependency ASTs are reused to reduce repeated parsing. Injected imports and declarations are visible in the harness. Numeric bad-call assertions accept compiler diagnostics; residual identity assertions use typed lint.
- Tests iterate registered IDs or use the registry's last boundary. The numeric identity rule covers `tests/**` except fixtures. JavaScript tools join a dedicated typed project (`tsconfig.lint-js.json`) with `allowJs`; identity rules fail closed without a parser program. The project includes the actual JS implementation even where a neighboring `.d.mts` exists, including main’s pure L5 scene generator.

## Lint checks removed or replaced

| Previous check | Replacement |
| --- | --- |
| Two named-export/API lists and the README API enumeration | No API list remains. Types identify positions, IDs, packages, compositions and registry order. |
| Named `levelAt`/`levelPackage` calls with numeric arguments, folded arguments and index-offset call shapes | TS2345: `number` is not assignable to `LevelNumber` or `LevelId`. This also covers aliases and `o['levelAt']`. JavaScript tools enforce branded parameter assignability because they do not enable `checkJs`. |
| Nested order-helper spelling | TS2345 for an optional ID passed directly to an ID-only helper. Foreign ID results are rejected by type. Branded scalar helpers retain the position’s ID through aliases; owner checks read that tag rather than nested-call syntax. |
| Three campaign-helper names plus argument-shape inspection | Foreign ID results are rejected by type. The producer's name and argument spelling are irrelevant. |
| `completedLevels`/`unlockedLevel` property-name, destructuring and alias lists | The private `LevelNumber` brand identifies the operand, including computed properties and aliases. |
| `Number`/`parseInt`/unary-plus and slice/substring/replace enumerations | Argument-taking string operations on a typed level ID are rejected, covering split, match and string comparisons as well. |
| `levelIds` name checks for indexes and method names | The `CampaignOrder` brand identifies registry order. Numeric indexes, arithmetic indexes and numeric-index method signatures are checked semantically. Local aliases and spread copies retain their initializer’s registry provenance when built-in array methods erase the brand. |
| Blanket import bans for order exports | An unused import is permitted; invalid arguments fail the compiler and foreign results fail typed lint. |

Comparisons, switch cases, numeric collection operations, constant string construction, untyped JS calls and owner boundaries remain lint responsibilities because TypeScript permits those operations. Constants use checker literal types (including imported constants and `as const` members), with folded arithmetic/string construction handled as well. Owner and adjacent numeric boundaries stay allowed. A computed import must have a provable safe source, and nonliteral level-order imports fail.

## Tool ownership repairs

- L1–L4 tour seeds now use named `campaignEntries` declarations with reasons, each validated against its destination and explicit source. The catalogue is stored in `campaignEntries.json` and included by `seams.ts`; typed lint and the architecture test read the same declarations. Campaign runtime does not import the guard catalogue.
- `tools/qa/acceptance/levels/L6/carried-save.ts` → `tools/qa/carried-save.ts`. This producer is generic and now validates three explicit caller inputs. Command: `npx tsx tools/qa/carried-save.ts L5 L6 L7`. The simulation/save loop has an **identical body**, verified against HEAD; only imports, input setup and the explanatory provenance text changed.
- Shared playtest/fixture callers supply neighboring IDs to the L8 handover observer and L9 edge fixture. Shared session dispatch checks forward adjacency before invoking the L10 handover capture. No level folder computes another level through an offset helper.
- The restart prompt uses `levelNumber` instead of extracting a number from the mission ID.

These conversions either use declared campaign entries or take IDs as parameters from shared tools. They do not add one-level flags or per-file lint exemptions.

## Main integration and guard performance

- WIP recovery commit: `9e378996`, made immediately at the orchestrator’s two-hour checkpoint using explicit paths.
- Main integration: `bd381b14` merges local main at `24a20ab8` (r22-registry). A fresh `git fetch origin main` confirms origin/main at `cdf93c98` is also an ancestor. The declared-supplier resolver, scanner and pure L5 scene generator from main are retained.
- `levelOwnedReads.ts` caches immutable type metadata per TypeScript Program with a WeakMap. It does not cache ownership verdicts or seam permissions. This removes repeated traversal of the same type graph; the previously slow scan then passed all 11 assertions without increasing a timeout.
- The numeric order guard recognizes the actual registry `declaredSupplier` declaration as the trusted single-supplier selection boundary. Its index zero follows the enforced exactly-one supplier check; it is not a campaign position. A regression verifies that a local function with the same name receives no permission. The protected resolver body is unchanged.
- The mission-ID lint temp project copies the new campaign-entry catalogue alongside its config, so it tests the real configuration in isolation.
- Relative to `24a20ab8`, the registry scanner, `declaredSupplier` implementation, `prepareLevelLayouts`, and `L7/hooks.ts` are unchanged. Lane changes in `levelRegistry.ts` are limited to public identity/order signatures and raw-value ID validation. Specs and reference assets were not edited.

## Verification

- Both TypeScript projects pass: `npx tsc -p tsconfig.json --pretty false` and `npx tsc -p tsconfig.sim.json --pretty false`.
- Final lint: 0 errors, 118 warnings. Ratchet passes at `max-lines: 1`, `max-lines-per-function: 117` (`/tmp/r22-final-supplier-boundary-lint.log`, `/tmp/r22-final-supplier-boundary-ratchet.log`).
- The in-memory probe suite passed 25/25, including every R22-1 shape in source level folders, TS/MJS level tools, shared source, TS/MJS/JS shared tools and test helpers. The harness asserts that the prelude is clean before each bad expression; injected declarations/imports are visible. Missing type information is an error. Actual mission definition/state ID reads and imported/as-const constants are included.
- An independent in-memory compiler check confirms TS2345 for raw literals, imported constants, arithmetic results, computed namespace calls and invalid registry IDs (`/tmp/r22-independent-brand-proof.log`). Deleted `armedRun`/`rewardedRun` imports produce TS2305 (or the typed JS export check); replacements require LevelId. Comparison, switch, collection and string-extraction probes fail typed lint because TypeScript permits those operations.
- The alias regression was first run red (`/tmp/r22-alias-bound-red.log`), then passed after position tags replaced the nested-call check (`/tmp/r22-generic-number-probes.log`). The original 24-probe suite was already green before this additional regression. A final audit also ran a sliced-order alias regression red (`/tmp/r22-array-alias-red.log`); initializer provenance closes the lost-array-brand case without another API-name list.
- Five consecutive complete architecture runs on the final source passed **71/71 in 13 files per run** (`/tmp/r22-final-alias-arch-{3..7}.log`). Durations: 55.70, 51.98, 52.23, 51.75 and 51.97 seconds. All five began after the final resolved-boundary guard change. Earlier merged sequences also passed five consecutive times.
- Strict sequential fingerprints: merged L1–L5 and L6–L10 each passed 30/30 identical, **60/60 total** (`/tmp/r22-merged-fp-first.log`, `/tmp/r22-merged-fp-second.log`). The baseline is byte-identical to main and has not been re-recorded. All final type-tag/annotation changes in `level.ts`, `Campaign.ts`, mission types and mission events produce byte-identical transpiled JavaScript to the merged commit.
- The merged full remote gate passed **423/423 tests in 87/87 files**, exit 0, in 801.81 s (`/tmp/r22-merged-remote.log`); the repeat with position-tag aliases passed **424/424**, exit 0, in 798.65 s (`/tmp/r22-final-remote.log`). Command: `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. The final run including sliced-array alias provenance and the resolved supplier boundary passed **424/424 tests in 87/87 files**, exit 0, in **830.98 s** (`/tmp/r22-final-guard-remote.log`). Superseded intermediate runs were terminated after the final snapshot started.
- Earlier remote runs at four workers and then two workers/default heap failed under load. L4’s slow outside-wire test passed in isolation (11/11 file, 289.81 s) and subsequently in the complete merged gate. Missing temp-project catalogue data was fixed. No timeout was increased.

## Browser QA needed

No rendering or level-layout behavior changed. Browser listeners were not started for this lane. Optional preview smoke after a QA preview is available: `npm run test:smoke`.

## Open items

None for the requested lane or common gate. Optional browser smoke remains as described above; it is not part of this non-rendering lane’s gate. All checks have exited, the fingerprint baseline is unchanged, and the final report is committed before the three-hour limit.
