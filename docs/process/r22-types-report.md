# R22 types lane

Status: WIP checkpoint requested by the orchestrator at the two-hour mark. Implementation is committed for recovery; final integration and gate work remain open.

## Implementation

- `LevelNumber` has a private unique-symbol brand. Registry ID/position conversion produces it; campaign progress, pending rewards, rack sizing, offers and position lookups require it. `LevelId` remains the registry's literal union. `levelPackage`, order helpers, prefetch and the other level-ID parameters accept that union. Raw save/CLI numbers are validated at the registry boundary.
- `CampaignOrder<T>` marks registry order separately from arbitrary caller-selected lists. Lint rejects numeric selection from that order by type, including aliases, computed members and derived arrays.
- `rewardedRunBefore(ownId)` and `armedRunBefore(ownId)` replace the numeric preset builders. The fold visits every preceding package and observes its reward/direct-handover policy. L2 supplies `campaign.optionalPickup`; it is a weapon value with an absent-pickup default, declared in the seam catalogue, rather than a level flag. Armed presets retain the previous pickup timing, preserving seeded upgrade selection.
- `MissionDef` defaults its ID to `LevelId`. Sandbox missions use a separate `SandboxMissionId` brand; the mission engine accepts the union through `AnyMissionDef`. Arbitrary strings cannot enter campaign mission definitions or registry lookups. The m8 probes read the actual `Mission.def.id` type.
- Guard tests build isolated in-memory TypeScript programs. They never write into `src`, and immutable dependency ASTs are reused to reduce repeated parsing. Injected imports and declarations are visible in the harness. Numeric bad-call assertions accept compiler diagnostics; residual identity assertions use typed lint.
- Tests iterate registered IDs or use the registry's last boundary. The numeric identity rule covers `tests/**` except fixtures. JavaScript tools join the typed project with `allowJs`; identity rules fail closed without a parser program.

## Lint checks removed or replaced

| Previous check | Replacement |
| --- | --- |
| Two named-export/API lists and the README API enumeration | No API list remains. Types identify positions, IDs, packages, compositions and registry order. |
| Named `levelAt`/`levelPackage` calls with numeric arguments, folded arguments and index-offset call shapes | TS2345: `number` is not assignable to `LevelNumber` or `LevelId`. This also covers aliases and `o['levelAt']`. JavaScript tools enforce branded parameter assignability because they do not enable `checkJs`. |
| Nested `nextLevel(nextLevel(...))` spelling | TS2345 for the optional intermediate result; any foreign ID produced in a level folder is also rejected by result type. |
| Three campaign-helper names plus argument-shape inspection | Foreign ID results are rejected by type. The producer's name and argument spelling are irrelevant. |
| `completedLevels`/`unlockedLevel` property-name, destructuring and alias lists | The private `LevelNumber` brand identifies the operand, including computed properties and aliases. |
| `Number`/`parseInt`/unary-plus and slice/substring/replace enumerations | Argument-taking string operations on a typed level ID are rejected, covering split, match and string comparisons as well. |
| `levelIds` name checks for indexes and method names | The `CampaignOrder` brand identifies registry order. Numeric indexes, arithmetic indexes and numeric-index method signatures are checked semantically. |
| Blanket import bans for order exports | An unused import is permitted; invalid arguments fail the compiler and foreign results fail typed lint. |

Comparisons, switch cases, numeric collection operations, constant string construction, untyped JS calls and owner boundaries remain lint responsibilities because TypeScript permits those operations. Constants use checker literal types (including imported constants and `as const` members), with folded arithmetic/string construction handled as well. Owner and adjacent numeric boundaries stay allowed. A computed import must have a provable safe source, and nonliteral level-order imports fail.

## Tool ownership repairs

- L1–L4 tour seeds now use named `campaignEntries` declarations with reasons, each validated against its destination and explicit source. The catalogue is stored in `campaignEntries.json` and included by `seams.ts`; typed lint and the architecture test read the same declarations. Campaign runtime does not import the guard catalogue.
- `tools/qa/acceptance/levels/L6/carried-save.ts` → `tools/qa/carried-save.ts`. This producer is generic and now validates three explicit caller inputs. Command: `npx tsx tools/qa/carried-save.ts L5 L6 L7`. The simulation/save loop has an **identical body**, verified against HEAD; only imports, input setup and the explanatory provenance text changed.
- Shared playtest/fixture callers supply neighboring IDs to the L8 handover observer and L9 edge fixture. Shared session dispatch checks forward adjacency before invoking the L10 handover capture. No level folder computes another level through an offset helper.
- The restart prompt uses `levelNumber` instead of extracting a number from the mission ID.

These conversions either use declared campaign entries or take IDs as parameters from shared tools. They do not add one-level flags or per-file lint exemptions.

## Verification

- `git fetch origin main && git merge origin/main`: already up to date at `cdf93c98` before the common gate.
- Both TypeScript projects pass: `npx tsc -p tsconfig.json --pretty false` and `npx tsc -p tsconfig.sim.json --pretty false`.
- Lint: 0 errors, 118 warnings. Ratchet passes at `max-lines: 1`, `max-lines-per-function: 117`.
- Focused preset/migration checks: 9 passed. The full in-memory probe suite passed 24/24; the strengthened m8/imported-member matrix passed all 8 scope cases.
- Every R22-1 review shape is asserted in source level folders, TS/MJS level tools, shared source, TS/MJS/JS shared tools and test helpers. Tests also cover missing type information and actual compiler rejection of branded position arguments. Deleted `armedRun`/`rewardedRun` imports fail TS2305 (or the typed JS export check); replacement builders reject numeric arguments with TS2345.
- Five initial combined architecture runs passed 70/70. Additional combined runs are being completed so five consecutive runs include the final strengthened m8 matrix.
- Strict fingerprints: L1–L5 30/30 and L6–L10 30/30 identical (60/60 total). The baseline file is byte-identical to HEAD and has not been re-recorded.
- The first remote engine/shared gate at four workers failed and ended with an unexpected worker exit. Affected files are being rerun individually, without timeout changes; navigation passes 4/4 in isolation. A final full gate at lower concurrency is pending.

The registry scanner/declaredSupplier, prepareLevelLayouts, L7/hooks.ts, specs and reference assets were not edited. `levelRegistry.ts` changes are limited to public identity/order types and the raw-value ID predicate.

## Browser QA needed

No rendering or level layout behavior changed. Browser listeners were not started for this lane. Optional UI/tool checks after a QA preview is available: `npm run test:smoke`; `npx tsx tools/qa/ab.ts --help`; `npx tsx tools/qa/carried-save.ts L5 L6 L7` for the moved producer (CPU simulation, writes its usual report artifacts).

Final fingerprint totals, remote results and commit evidence will replace the pending entries before completion.

## WIP checkpoint

- Current code passes both TypeScript projects and lint (0 errors, 118 warnings).
- Multiple five-run combined architecture sequences passed 70/70 per run; final integration must repeat this after merging updated main.
- The full remote gate at two workers finished with 421/423 tests passing (85/87 files); the two remaining failures need diagnosis. Isolated navigation, infected AI, save progression, and the ownership scan passed without timeout increases.
- Main has advanced to r22-registry merge `24a20ab8`; merging that update and resolving shared guard/test conflicts is the next step.
- At the three-hour limit, commit any remaining work and record unresolved items here. Do not claim completion until the common gate is green.
