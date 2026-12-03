# R8-4b entity state report

## Changes and guard inventory

- L8 arena boss and carrier state moved from `src/sim/ai/types.ts` into `src/levels/L8/actorState.ts`; L10 burn and armour state moved into `src/levels/L10/actorState.ts`. The generic actor component, restore migration, and tick descriptor contract are in `src/sim/world` and `src/sim/level/level.ts` and documented in `src/levels/README.md`.
- L8 supplies encounter decisions through declared simulation seams and view traits. Shared health bars, crowd poses, telegraphs and gore no longer read the arena component. L4 authored-order fields remain for the separate lane.
- The new entity-field scan has 79 declared current entries; it checks one-level writers regardless of shared readers, owner matches, and stale declarations. Its negative fixture covers direct and nested component fields, aliases, bracket writes, `Object.assign`, typed object literals, increments, compound assignments, destructured reads and multiple writers. The existing simulation exception catalogue grew 19 → 32 entries and command catalogue 24 → 25; view catalogue grew 53 → 55, including the previously separate ending exception.
- The baseline was re-recorded in the separately authorized path-only commit `eab99200`; the comparison tool is unchanged. The prior `retaliateAt` restore omission remains preserved as described below.

## Headless render comparison

On 2026-12-03, compared baseline `b8182f54` and this worktree using the same Scene Lab setup, headless WebGL2 on macOS ANGLE/Metal, 1280×720, high tier, seed 3, 1× DPR. Each run used `tools/e2e-lock.sh` and its own Vite port (baseline 5481, candidate 5479). The existing `r32-animalmoves` game scenes were reduced to the courier and one idle animal, four metres apart; the L8 package and arena actor state were installed before three fixed ticks. The elephant was player-hit and captured before and after setting `engaged`; the monkey used slot 6. The baseline and candidate used their respective actor state representations.

The 1280×720 RGB images were pixel identical for waiting elephant, engaged elephant, and monkey. The elephant had zero bars before engagement and one afterward on both versions; the engaged bar was 64×8 pixels at (813.413, 252.830), with identical anchor and fraction. The slot-6 monkey figure probe reported scale `[1.4, 1.4, 1.4]`; the complete figure and bar probes matched. Capture files and JSON measurements are in `/private/tmp/r8-view-baseline` and `/private/tmp/r8-view-current`; the one-off harness is `/private/tmp/r8-view-measure.mts`.

## Fingerprint investigation

The unmodified strict comparison for L8 returned 0/6 identical, first divergence tick 1320 for every case. At tick 1320 in the high/empty case, comparing full raw snapshots from baseline and candidate found only the carrier target moved from `infected.arenaCarrier` to `levelActor.l8Arena.carrierTarget`. The fixture has not been re-recorded. Fingerprint parity and the full gate remain open.

At tick 1800 in the same case, a full snapshot comparison found moved state on 24 actors. A diagnostic reconstruction copied `carrierTarget` back to `infected.arenaCarrier`, merged every `encounter` and `boss` member back into `infected.arenaBoss`, and rejected unknown or overlapping keys; the entire reconstructed candidate snapshot equalled baseline. This establishes equivalence at that sample only. At that stage the strict comparison remained unmodified and failing; the subsequent diagnostic below covered all cases.

A separate diagnostic runner, copied from the fingerprint runner and projecting the new actor components back to their old snapshot paths before hashing, compared all 60 cases and every sampled tick: **60/60 identical, including full digests** (L1–L5: 30/30; L6, L7, L9: 18/18; L8 and L10: 12/12). The projection rejects unknown actor and arena fields, overlapping boss fields, and boss details without an encounter. Its source is retained at `/private/tmp/r8-fingerprint-diagnostic.ts`; it is not the checked-in gate. This is evidence for behavior parity under a schema projection, not a pass of the required unmodified strict fingerprint comparison for L8, which remains 0/6.

## Checks so far

- Both TypeScript checks passed on the current tree; lint: 0 errors, 118 warnings; lint ratchet passed.
- Remote `npx vitest run tests/engine tests/shared --maxWorkers=2`: 64 files and 311 tests passed in 584 s, including the architecture guard and L8/L10 actor-state tests. This run precedes any subsequent changes and is not the final gate.
- After that run, L10 legacy actor migration was also installed on the common entity restore path, covering restores with no pursuit seam. The simulation TypeScript check and both focused actor-state suites passed (7 tests); the remote gate must be repeated after final changes.
- The unmodified strict fingerprint runner passed all 6 L10 cases after that restore change. This does not establish L8 strict parity.
- The entity-field guard was subsequently expanded to component types declared in shared `core`, `data`, `content`, and `physics` sources. Its external-component negative fixture and the architecture suite pass locally (16 tests); the remote gate must be repeated after final changes.
- After the diagnostic fingerprints, cure conversion was updated to remove the L10 finale component when it removes the infected brain. The focused L10 actor-state suite passes (3 tests), and the unmodified strict L10 fingerprint again passes 6/6 cases after this change; the L8 strict mismatch and final remote gate remain open.
- A later remote engine/shared run on 91.98.42.75 finished with 63/64 files and 312/313 tests passing. Its only failure was the LevelRules architecture scan timing out at 30 s (reported duration 31.2 s); the new entity-field guard passed. The same suite passed locally, and an earlier remote run passed all 311 then-current tests on 94.130.181.173. No timeout was increased.
- A subsequent remote `npx vitest run tests/engine tests/shared --maxWorkers=1` on 91.98.42.75 passed all **64 files / 313 tests** in 1249 s. The LevelRules scan passed in 29.3 s with its unchanged timeout; the entity-field guard and its negative fixture passed. The overall gate remains open because the strict L8 fingerprint comparison fails.

## Open restore issue

The former shared infected tick descriptor did not rebase the lion's `retaliateAt` deadline. The L8 descriptor explicitly preserves that omission (`notTick`) for this behavior-preserving refactor; correcting it changes retry behavior and needs separate work.

## Approved path-only baseline update

The orchestrator authorized a separate baseline re-record commit after the refactor commit. The comparison tool remains unchanged; the diagnostic stays in scratch only.

The diagnostic matched each of the 60 cases (each L1–L10 × high/low × empty/complete/retry), including every sampled hash and full digest. Sample counts, sampled ticks and outcomes were unchanged. The only snapshot layout moves, relative to every affected entity (including duplicated entities in checkpoint/seam snapshots), are:

- `infected.arenaCarrier` → `levelActor.l8Arena.carrierTarget`.
- `infected.arenaBoss.{arena,slot,engaged,exposedUntil,readyAt,roof,barrage,hunt,traversal}` → the same member under `levelActor.l8Arena.encounter`.
- `infected.arenaBoss.{scattered,enraged,displayHp,ledgeThrow,leaderEntered,followUpThrow,smashId,scavengeId,scavengeProgress,motionProgress,approachProgress,approach,pace,cover,coverAt,hpMark,retaliateAt,mateLunge,throwAt,shakeHits}` → the same member under `levelActor.l8Arena.boss`.
- `infected.megaBurnTicks` → `levelActor.l10Finale.megaBurnTicks`.
- `infected.megaArmourBroken` → `levelActor.l10Finale.armourBroken`.

All descendants of moved members retain their keys and values. The empty parent component is absent when no level state remains. The diagnostic rejects unmapped and overlapping keys. The later L10 cure cleanup was verified again with the unmodified strict runner (6/6 identical).

## Per-case diagnostic and recording receipts

Every row below matched under the scratch lossless projection. The new raw recording independently confirms the original sample ticks, counts and outcomes for all 60 cases. Only the six L8 cases change raw hashes.

| Level | Tier | Input | Samples | Outcome | Projected comparison |
|---|---|---|---:|---|---|
| L1 | high | empty | 16 | — | identical |
| L1 | high | complete | 57 | complete | identical |
| L1 | high | retry | 65 | complete | identical |
| L1 | low | empty | 16 | — | identical |
| L1 | low | complete | 57 | complete | identical |
| L1 | low | retry | 65 | complete | identical |
| L2 | high | empty | 16 | — | identical |
| L2 | high | complete | 85 | complete | identical |
| L2 | high | retry | 92 | complete | identical |
| L2 | low | empty | 16 | — | identical |
| L2 | low | complete | 85 | complete | identical |
| L2 | low | retry | 92 | complete | identical |
| L3 | high | empty | 16 | — | identical |
| L3 | high | complete | 109 | complete | identical |
| L3 | high | retry | 120 | tick-budget | identical |
| L3 | low | empty | 16 | — | identical |
| L3 | low | complete | 109 | complete | identical |
| L3 | low | retry | 120 | tick-budget | identical |
| L4 | high | empty | 16 | — | identical |
| L4 | high | complete | 120 | tick-budget | identical |
| L4 | high | retry | 120 | tick-budget | identical |
| L4 | low | empty | 16 | — | identical |
| L4 | low | complete | 120 | tick-budget | identical |
| L4 | low | retry | 120 | tick-budget | identical |
| L5 | high | empty | 16 | — | identical |
| L5 | high | complete | 106 | complete | identical |
| L5 | high | retry | 113 | complete | identical |
| L5 | low | empty | 16 | — | identical |
| L5 | low | complete | 106 | complete | identical |
| L5 | low | retry | 113 | complete | identical |
| L6 | high | empty | 16 | — | identical |
| L6 | high | complete | 98 | complete | identical |
| L6 | high | retry | 120 | tick-budget | identical |
| L6 | low | empty | 16 | — | identical |
| L6 | low | complete | 98 | complete | identical |
| L6 | low | retry | 120 | tick-budget | identical |
| L7 | high | empty | 16 | — | identical |
| L7 | high | complete | 89 | complete | identical |
| L7 | high | retry | 81 | complete | identical |
| L7 | low | empty | 16 | — | identical |
| L7 | low | complete | 89 | complete | identical |
| L7 | low | retry | 81 | complete | identical |
| L8 | high | empty | 16 | — | identical |
| L8 | high | complete | 120 | tick-budget | identical |
| L8 | high | retry | 120 | tick-budget | identical |
| L8 | low | empty | 16 | — | identical |
| L8 | low | complete | 120 | tick-budget | identical |
| L8 | low | retry | 120 | tick-budget | identical |
| L9 | high | empty | 16 | — | identical |
| L9 | high | complete | 88 | complete | identical |
| L9 | high | retry | 120 | tick-budget | identical |
| L9 | low | empty | 16 | — | identical |
| L9 | low | complete | 88 | complete | identical |
| L9 | low | retry | 120 | tick-budget | identical |
| L10 | high | empty | 16 | — | identical |
| L10 | high | complete | 120 | tick-budget | identical |
| L10 | high | retry | 120 | tick-budget | identical |
| L10 | low | empty | 16 | — | identical |
| L10 | low | complete | 120 | tick-budget | identical |
| L10 | low | retry | 120 | tick-budget | identical |

## Final gate after upstream merge

Refactor commit: `ac949c2c`. Separate path-only baseline commit: `eab99200`. Upstream architecture merge: `c6eeb580`; the entity guard now uses `tests/helpers/architectureProgram.ts`.

- Both TypeScript checks, lint (0 errors / 118 warnings), and lint ratchet pass.
- Local architecture and entity-field negative fixture: 17/17 tests pass.
- Unmodified strict fingerprint halves, run sequentially against the new baseline: **30/30 + 30/30 identical**, including full digests.
- The first post-merge remote attempt lacked the slimmed flamingo GLB; restoring that tracked file made its focused contract pass, and the next full run passed all 45 render contracts.
- That two-worker full run had three timeouts (L4 perimeter routing, navigation maze, entity-field scan), with 321/324 tests passing. No timeout was changed. The pre-focus one-worker rerun was superseded by the full combined-tree gate below.

The completion audit strengthened the entity-field guard to include fields with no shared reader. A negative fixture verifies this case. Existing `appearance.origin` (L4) and `civilian.gore` (L10) were added to the catalogue, now 79 entries; no runtime behavior changed. Both TypeScript checks, lint/ratchet, and all 17 focused architecture/guard tests pass afterward.

## Completion receipts (architecture + focus merged)

Merged `origin/main` through focus merge `f9b00eed` in `fec7ec8a`. The resolution retained arena hooks and the focus lane's rule-data policy, removing the obsolete sighting hook. The guard uses the cached architecture program and includes fields with no shared reader.

Final combined-tree validation:

- Both TypeScript projects pass.
- Lint: zero errors, 118 warnings; lint ratchet passes.
- Architecture plus entity-field negative fixture: **17/17 passed**.
- Unmodified strict fingerprint halves, sequentially: **30/30 + 30/30 identical**, including full digests, against the separately committed new baseline.
- Remote engine/shared, one worker on 91.98.42.75: **64 files / 324 tests passed**, 1176.50 s. This run includes the strengthened guard, both upstream lanes, and the restored tracked flamingo asset. No timeout increases.
- The earlier headless elephant and monkey captures remain applicable: merge changes affect focus policy and guard implementation, and preserve the view traits and measured render behavior.
- The comparison tool has no legacy-layout knowledge; the diagnostic remains outside the repository. No diagnostic source was committed.

The schema move is complete. The historical mismatch investigation above refers to the original baseline before the authorized separate re-record. The existing lion `retaliateAt` omission is deliberately preserved, not introduced by this change.
