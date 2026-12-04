# R11 guard lane report

## Scope and changes

- Extended [sharedRuntimeOwners.ts](../../tests/helpers/sharedRuntimeOwners.ts) from boolean-only values to per-field boolean, null/undefined, number literal, and string literal tracking. Shared registry defaults and class initializers are excluded; `Partial<T>` object overrides are counted at their literal supply sites.
- Added negative fixtures for padded null, 0/1 multiplier and literal-union values, plus positional arguments to a shared factory, an untyped alias pushed into a shared array, and Reflect.set on a shared record. The production architecture scan rejects any unattributable write; the live scan found none.
- Added the temporary test-local `PENDING_R11_GATE_VIEW` list for the in-flight gate-view conversion. The scan currently reports `render.hinge`, `render.yScale`, and `render.asset` as L6-only non-default suppliers; the lane must remove them, and the orchestrator deletes the list at merge. No hinge/yScale catalog entries were added.
- The scan reports `attackCooldownTicks` as L6-only. It remains neutral arithmetic data: shared combat adds it as a cooldown floor to the common attack-cycle timing. Added a field-specific reason to `sharedRuntimeData`. The same inventory documents `braceHeightFactor` as arithmetic geometry data.
- Updated the existing `render.skip` seam owner to L4 only, since the registry default `false` is excluded and L4 alone supplies its non-default `true` value.

## Validation

- `tsc -p tsconfig.json`: pass.
- `tsc -p tsconfig.sim.json`: pass.
- `npm run -s lint`: 0 errors (118 warnings).
- `lint-ratchet.ts`: pass, 118 warnings within the 117-function/1-file ratchet (max-lines: 1; max-lines-per-function: 117).
- `tests/shared/architecture.test.ts`: 20/20 pass.
- `tests/engine tests/shared` on the Mac at 2 workers: 66/66 files, 336/336 tests pass. The remote wrapper could not start because no Hetzner runner was healthy; its local fallback rejects the combined command, so the equivalent Vitest command was run directly.
- Fingerprints, sequential halves: L1–L5 30/30 identical; L6–L10 30/30 identical; total 60/60 identical to `tests/fixtures/sim-fingerprint/base.json`.
- The requested `origin/main` merge was a no-op by state: HEAD and `origin/main` both resolve to `6b81d8daeaae47e680378f60a0a22c4ae91fd8b8`. A literal merge command could not update the worktree `ORIG_HEAD` lock because `.git` is read-only in this environment.

## Open merge coordination

The temporary gate-view list is intentionally present until r11-gate-view lands. Remove it when that lane's conversion is merged, then rerun the architecture test and final gates.

## Follow-up audit

Registry default discovery now follows objects used by shared fallback expressions, spreads and class initializers, independently of their names. A renamed fixture exercises this path. This wider scan found motion response limits, follower timing/sway/trail spacing and boarding timing/speed. They are arithmetic tuning used by shared calculations; their individual reasons are recorded in the neutral-data inventory. The architecture suite passes 20/20 after this change.

The subsequent remote suite ran but six tests in five files timed out under load (infected AI, L4 outside-wire, navigation, save progression and architecture). Rerun those files alone and rerun the final gate before treating the remote result as green. The 60/60 fingerprint result above predates this follow-up, which changes test helpers and documentation only.

After merging main at 39861743, the sequential fingerprint halves again matched 30/30 each. A subsequent remote run passed 335/336 tests, including the L4 outside-wire test; the remaining render-contract test could not open the tracked flamingo model, which was absent from the sparse checkout and hence omitted from the remote sync. The exact HEAD blob was restored locally for the next run. The guard now also detects nonliteral non-null values in nullable fields; its fixture uses a function returning string. The scan found the vault record, whose geometry and climber list feed the shared traversal calculation, and records its rationale in the neutral-data inventory.

With the asset restored, the remote engine and shared suite passed 66/66 files and 336/336 tests at one worker. The untyped-alias fixture now covers both a shared record's array property and an imported shared array variable.

The Reflect write guard also rejects deletion, prototype changes and prevention of extensions on shared records; a negative fixture exercises `Reflect.deleteProperty` alongside `Reflect.set`.

Null and undefined padding are treated as the same absent value when the shared default is absent; the fixture supplies undefined against a null default and verifies that the non-null owner remains L2.

Final remote gate at `fee1ad49`: 66/66 files and 336/336 tests passed with one worker, including L4 outside-wire. Both TypeScript configurations, the lint ratchet (0 errors, 118 warnings), and the architecture suite (20/20) passed on this revision. The simulation inputs remain those of the merged revision whose sequential fingerprints matched 60/60.

Performance audit remains open: five warmed scans in the same process on this Mac took 436–447 ms for the 6b81d8da helper and 575–580 ms for the extended helper, approximately 31% slower, exceeding the 20% limit. The benchmark invoked both helpers against the same cached TypeScript program. Further optimization and a repeat measurement are required.

Combining default discovery with the main AST walk reduced the warmed scan to 533–539 ms against 440–444 ms for the baseline (median 537 vs 442 ms, about 21.5% slower). This is close but still exceeds the limit; the performance gate remains open.

Caching the shared record inventory per immutable TypeScript program avoids rebuilding it for repeated scans and the architecture test's subsequent inventory lookup. Five warmed scans measured 418–424 ms versus 443–454 ms for the baseline (median 420 vs 445 ms). The architecture suite passed 20/20, application typecheck passed, and the lint ratchet remained at 0 errors and 118 warnings after this change.

Final verification on `85bf7541`: both TypeScript configurations, lint ratchet and architecture suite passed; the remote engine/shared suite passed 66 files and 336 tests. The last sequential 60/60 fingerprint comparison was on the same merged simulation sources; the subsequent commits change test helpers, fixtures and this report only.

