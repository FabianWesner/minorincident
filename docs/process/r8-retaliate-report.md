# R8 retaliateAt restore report

## Finding and fix

The shared entity restore path rebases every absolute tick field through each component's `TickFields` descriptor
(`src/sim/world/rebase.ts` → `src/core/ticks.ts`). The L8 actor descriptor in `src/levels/L8/actorState.ts` declared the
lion's `retaliateAt` as `notTick`, with a comment saying the old infected descriptor had preserved that omission. The
field is an absolute deadline: `L8BossArenas.ts:246` writes `w.tick + 300` and `:245` compares it with `w.tick`. A
checkpoint restore therefore left it unshifted, so a restored lion retaliated `delta` ticks earlier than the
uninterrupted world.

`retaliateAt` is now declared `'tick'` in `l8ActorTicks`. This is the one restore path that owns the field: no
per-level restore branch, patch, or special case was added. Fix commit `f3599d87`.

## Sibling audit

Every other tick-named field in the same level actor state was checked, and the other `notTick` declarations in the
codebase were reviewed for the same mistake:

- L8 boss details: `scavengeProgress.at`, `motionProgress.at`, `approachProgress.at`, `cover.until`, `coverAt`,
  `hpMark.at` are `tick`. L8 encounter: `hunt.until`, `traversal.start`, `exposedUntil`, `readyAt` are `tick`.
  Non-tick numeric fields are IDs/counts/health/coordinates (`carrierTarget`, `slot`, `displayHp`, `scavengeId`,
  `barrage`, `shakeHits`, `pace`, `cover.hold`).
- `L10/LevelTenEncounters.ts` `nextAssaultAt`/`lastAssaultAdmission` count on the separate assault clock
  (`assaultTicks`), not the sim clock, so `notTick` is correct.
- `Search` `doubleBackAt`/`next` are probe indices, `ChunkResidency` `tick` is a sleep-record clock restored from its
  own sleep tick, and `MegaPursuit` `tick` is snapshot metadata (its `routeAt` is `tick`).
- No sibling omission was found. The new round-trip test below confirmed this empirically for L8: under the old
  descriptor, `retaliateAt` was the only field in the whole level-actor subtree whose value did not survive restore.

## Tests (failing before the fix)

Added to `tests/engine/l8-actor-state.test.ts`: a legacy boss record now includes `retaliateAt: 100`, and
`rebaseEntity(..., 30)` must yield `130`. Before the fix:

```
FAIL tests/engine/l8-actor-state.test.ts > upgrades and rebases legacy boss timers on entity restore
AssertionError: expected 100 to be 130
```

Added to `tests/engine/tick-fields.test.ts`, `level actor state round trip`: it plants every declared L8 level-actor
field on a live actor with observable ages, captures a real checkpoint, advances 301 ticks, restores, and compares the
whole subtree recursively (`levelActorDiffs`): every tick-named leaf must keep its age, every other leaf and key must
be identical, and dropped/unexpected keys fail. Before the fix it reported exactly one difference:

```
levelActor.l8Arena.boss.retaliateAt: 671 -> 671 (expected 972)
```

After the fix both suites pass: 32/32 focused tests, including all `tick-fields` coverage and per-level round trips.

## Fingerprint evidence

The fix changes no fingerprint case. Compared against `tests/fixtures/sim-fingerprint/base.json` with the unmodified
runner and `--strict-full`, sequentially:

- L1–L5: **30/30 cases identical** (core hashes and full digests).
- L6–L10: **30/30 cases identical** (core hashes and full digests).

A fresh recording of all 60 cases was then written to `test-results/sim-fingerprint/re-record-r8-retaliate-postmerge.json`
and is byte-identical to the committed baseline; both have SHA-256
`40e9294bb094604324a6d795170d906f60be7d649820ddbdd4eee57403ab3229`. Because no byte changes, the separate receipt
commit `bdea9e8d fingerprint: re-record after retaliateAt restore fix` is intentionally empty. The baseline content
was re-recorded upstream in `15e12387` by lane r8-l4flags for its own level-actor path migration; this fix adds
nothing to it.

### Why no retry case changes

The fingerprint retry input kills the courier at tick 3000. A probe of the real L8 complete run showed the restore
that follows at tick 4937 uses checkpoint `arena-flamingo` (captured at tick 4690); the captured entities carry no
`retaliateAt`:

```
restore arena-flamingo tick 4937 cp.tick 4690 checkpoints [sanctuary,start,breach,sealed,arena-flamingo]
  captured retaliateAt []
  live retaliateAt []
```

The lion deadline is only set during the later lion arena, after the last checkpoint that a retry restores, so the
fixture's retry cannot carry it. The behaviour fix is covered by the direct rebase assertion and the
capture/advance/restore round trip instead. If a checkpoint is captured while a lion deadline is set, the round trip
proves the restored deadline keeps its remaining time.

No case changed, so the per-case delta table is empty by construction: L1–L7, L9 and L10 do not load the L8 actor
descriptor; all six L8 cases (high/low × empty/complete/retry) match, including full digests.

## Gate

After merging `origin/main` `d1ccf635` (merge commit `26bcafbe`):

- `tsc -p tsconfig.json` and `tsc -p tsconfig.sim.json`: pass.
- `npm run -s lint`: 0 errors, 118 warnings; `npx tsx tools/qa/lint-ratchet.ts`: pass.
- `npx vitest run tests/shared/architecture.test.ts`: 16/16 pass.
- Focused suites (`l8-actor-state`, `tick-fields`, `architecture`): 48/48 pass.
- Remote engine on 91.98.42.75, one worker: 47 files / 227 tests passed (1127.74 s).
- Remote shared on 91.98.42.75, one worker: 18 files / 100 tests passed (114.77 s).
- Fingerprint halves: 30/30 + 30/30 identical, including full digests, against the current baseline.
- No timeout was increased.

The worktree had the tracked `assets/inf.flamingo/model.skin.glb` marked skip-worktree and absent, which made the
first remote shared run fail its render contract. Restoring that tracked file (`git update-index --no-skip-worktree`
plus `git checkout --`) made the run pass; it is not part of any commit here.

## Commits

- `f3599d87` fix: rebase retaliateAt on checkpoint restore (descriptor, rebase assertion, full round-trip test).
- `26bcafbe` merge of `origin/main` `d1ccf635`.
- `bdea9e8d` fingerprint receipt (empty; recording byte-identical).
- Report commit follows.
