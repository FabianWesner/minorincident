# r9-claims report — R9-m2

Base: `1d14bd0c` (merge of lane/r9-vehicles). `git fetch origin main` reports `origin/main` at the same commit, so no
merge was needed. Branch: `lane/r9-claims`.

## Result

- One generic primitive, `ClaimPoint<K, V>` (`src/sim/core/ClaimPoint.ts`), replaces all **15** hand-rolled
  emit-then-read-back claim slots: the `Set<id>`, single-id scalar, boolean-flag and supplied-value variants.
- `InfectedSystem.steppedActors` is gone; its one remaining writer (`setCombatHold({ holdBrain })`) now calls the one
  public claim command `holdBrain`, which claims through the point.
- The architecture guard discovers veto events through `ClaimPoint.ask` + `ClaimPoint.claim` (aliases and helper calls
  followed by resolved signature) and rejects any hand-rolled slot that writes a `this` field before an emit and reads it
  back after it. The existing negative fixtures stay green; a new fixture proves the ClaimPoint path and a hand-rolled
  slot is rejected.
- Behaviour identical: strict fingerprints **60/60**, `tests/fixtures/sim-fingerprint/base.json` untouched.
- Gate green: both `tsc` projects, lint 0 errors, lint ratchet, architecture + scanner suites, local `npm test`
  (357/357) and the remote `tests/engine tests/shared` run (332/332, exit 0).

## 1. The primitive (`src/sim/core/ClaimPoint.ts`)

```ts
export class ClaimPoint<K, V = true> {
  private readonly claims = new Map<K, V>();
  claim(key: K, value: V = true as V): void;          // the owner claims the observation
  ask(key: K, observe: () => void): V | undefined;    // drop stale, emit, consume; undefined = unclaimed
}
```

`ask` clears a stale claim, runs the observation synchronously, then consumes the claim. `undefined` means no owner
claimed it; a plain veto/claim slot therefore reads `ask(...) === true`, a value slot uses `?? fallback`. The write is
one place (`Map.set`), so a slot has exactly one writer.

## 2. Conversions (15 claim points)

| File | Old idiom | New point |
|---|---|---|
| `InfectedSystem.ts` | `steppedActors: Set` written by `holdBrain` **and** `setCombatHold` | `humanStep`; `setCombatHold` delegates to `holdBrain`, the only claim writer |
| `InfectedSystem.ts` | `heldOrderActor: number` scalar | `orderInterruption` |
| `InfectedSystem.ts` | `flowCandidate: number` scalar | `scriptedFlow` |
| `InfectedSystem.ts` | `acquiredAlphas: Set` | `acquiredAlphas` |
| `Npcs.ts` | `heldFacing: Set` | `allyFacing` |
| `Npcs.ts` | `heldGrounding: Set` | `grounding` |
| `Npcs.ts` | `AllyOrdersEvent.completed` mutable event flag | `allyOrders` + `completeAllyOrders(actorId)` (new declared command, L3) |
| `CivilianSteps.ts` | `steppedActors: Set` (4 commands) | `stepped` |
| `Companion.ts` | `steppedActors: Set` (3 asks) | `stepped` |
| `Companion.ts` | `rejectedRejoin: boolean` | `rejoinVeto` |
| `Companion.ts` | `followGoals: Map` value slot | `followRequest` |
| `Player.ts` | `motorHeld: boolean` | `motorHold` |
| `Player.ts` | `respawnPlaced: boolean` | `respawnPlacement` |
| `Combat.ts` | `loadoutFrame?: InputFrame` value slot | `loadoutRequest` |
| `Combat.ts` | `carriedInput?: { frame, enabled }` value slot | `carriedRequest` |

All public command names that levels already use (`holdBrain`, `completeAlphaAcquisition`,
`setOrderInterruptionHeld`, `setScriptedFlowAllowed`, `holdFacing`, `holdGrounding`, `rejectRejoinCandidate`,
`holdMotor`, `completeRespawnPlacement`, `overrideLoadoutInput`, `useCarriedInput`, …) are kept and delegate to the
primitive, so the existing seam commands, capability inventory and level call sites are unchanged. The one new command
is `npcs.completeAllyOrders` (replacing `event.completed`), declared in `levelSeams.commands` for L3.

The old reset-then-read-back semantics are preserved exactly: stale claim dropped before the observation, owner writes
during synchronous dispatch, claim consumed on read. Multi-listener last-write-wins is preserved by `Map.set`.

## 3. Guard (`tests/helpers/levelSeamScanner.ts`)

- `vetoInventory(program)` builds, once per program, the level listeners' mutations per event (existing
  `mutationEffects`) **and** the events whose level handler claims through a `ClaimPoint.claim`, following handlers by
  resolved signature (local helpers, aliases, method references; `claimPointCall` keys on the declaration's class).
- `typedVetoEvents` now adds an event as a veto when its emit runs inside the inline observer of a `ClaimPoint.ask`
  (`insideClaimAsk`) and a level handler for that event claims. The legacy read-back path remains for non-claim
  observable events, so the pre-existing negative fixtures stay green unchanged.
- `handRolledClaimSlots` reports any emit **not** inside `ask()` whose enclosing function writes a `this` field before
  the emit and reads the same field back after it, where a level listener for that event mutates that field. This is
  exactly the old hand-rolled veto shape (`Set.delete`/`add`, scalar assignment/compare, boolean flag, value get/clear).
- `architecture.test.ts` asserts `handRolledClaimSlots()` is empty in the real tree.

Guard numbers after the change: 27 veto events discovered, all declared (unchanged declaration set apart from the new
L3 command), 0 hand-rolled claim slots. The claim path alone discovers the 20 events at the 15 ask points; the
remaining seven (`brains.ready`, `outbreak.bite`, `sim.tick`, `survivor.wait`, `preparing`, `actor.perceiving`,
`ally.travel.ready`) are the pre-existing mutating-observer events caught by the retained read-back path.

### Negative fixtures (`tests/shared/level-policy-scanner.test.ts`)

The fixture contract gains a local `ClaimPoint` plus a `Claims` service:

- `Claims.claimKeyed` emits `claim-keyed` inside `slot.ask`; the L1 handler calls `slot.claim(1)`. The fixture asserts
  `claim-keyed` is discovered by `typedVetoEvents`, proving the primitive-keyed path independently of read-back.
- `Claims.handRolled` uses a plain `Set` (`handSlot.delete → emit → handSlot.delete`); the L1 handler calls
  `holdHandRolled()` (writes `handSlot`). `handRolledClaimSlots` returns exactly that one finding and the test asserts
  it, so a hand-rolled slot outside `ClaimPoint` fails the guard.

All previous fixture expectations (including the nine read-back veto events) still pass.

## 4. Behaviour proof

| Check | Result |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | pass |
| `npx tsc -p tsconfig.sim.json --noEmit` | pass |
| `npm run -s lint` | 0 errors, 118 warnings (baseline) |
| `npx tsx tools/qa/lint-ratchet.ts` | `ok: {"max-lines":1,"max-lines-per-function":117}` |
| `npx vitest run tests/shared/architecture.test.ts tests/shared/level-policy-scanner.test.ts` | 32/32 pass |
| `npx vitest run tests/engine/{combat,npcs,player,infected-ai,infected-package,shared-correctness}.test.ts` | 43/43 pass |
| Fingerprint L1–L5, `--strict-full --compare` | **30/30 identical** |
| Fingerprint L6–L10, `--strict-full --compare` | **30/30 identical** |
| `npm test` | 72 files, 357/357 pass (235.1 s, budget 240 s) |
| remote `sh tools/remote/run.sh $PWD -- npx vitest run tests/engine tests/shared --maxWorkers=2` | 66 files, 332/332 pass, exit 0 (runner 91.98.42.75, 630 s) |

No fingerprint delta and no re-record: `tests/fixtures/sim-fingerprint/base.json` is unchanged.
`assets/inf.flamingo/model.skin.glb` is absent from this sparse-checkout worktree (`/assets/**/*.glb` is excluded);
it was restored from `HEAD` for the local suite exactly as the r9-sentinels lane documented (still skip-worktree,
`git status` unchanged). No asset is part of the commit.

## 5. Files changed

- `src/sim/core/ClaimPoint.ts` — new primitive.
- `src/sim/ai/infected/InfectedSystem.ts`, `src/sim/npc/Npcs.ts`, `src/sim/outbreak/CivilianSteps.ts`,
  `src/sim/npc/Companion.ts`, `src/sim/entities/Player.ts`, `src/sim/combat/Combat.ts` — conversions.
- `src/levels/L3/index.ts` — completes the officer step through the claim command instead of mutating the event.
- `src/sim/level/seams.ts` — declared `npcs.completeAllyOrders` (L3).
- `tests/helpers/levelSeamScanner.ts` — ClaimPoint-keyed veto discovery + hand-rolled check.
- `tests/shared/architecture.test.ts` — the no-hand-rolled-slots assertion.
- `tests/shared/level-policy-scanner.test.ts` — positive claim-keyed fixture + hand-rolled negative fixture.
- `docs/process/r9-claims-report.md` — this report.
