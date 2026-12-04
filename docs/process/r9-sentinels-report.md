# r9-sentinels report — R9-2 (+ R9-m9)

Base: `475f1123` (round-9 review commit). `git fetch origin main` confirms `origin/main` is the same commit, so no
merge was needed. Branch: `lane/r9-sentinels`.

## Result

- `ruleSentinels()` now catches every relational/equality comparison on a rule leaf whose other operand is a neutral
  literal (`0`, `1`, `null`, `undefined`, `Infinity`), in both operand orders, plus `!leaf` on a number and the existing
  `Number.isFinite`/`null`/`Infinity` checks.
- The two known live switches are gone without an allowlist entry or exemption:
  `civilians.survivorPickupM <= 0` and `followers.startDelayScale <= 0`.
- The widened scan found two more shared sites the review's four-file probe could not see; both are converted:
  `followers.idleTurnRadS <= 0` (L7-only mode) and `director.fallbackFrameScale > 1` (L10-only dilation). The two
  numeric-switch `scannerExemptions` for `followers.swayM`/`briskSwayM` are removed and the branch is now naturally
  neutral.
- R9-m9's four `levelRules.ts` doc drifts are fixed.
- Strict fingerprints: **60/60 identical**, no re-record (`tests/fixtures/sim-fingerprint/base.json` untouched).
- Gate green: both `tsc` projects, lint 0 errors, lint ratchet, architecture test, scanner tests, local `npm test`
  (353/353) and the remote `tests/engine tests/shared` run (328/328).

## 1. Guard (`tests/helpers/ruleSentinels.ts`)

The old binary-expression branch detected only `leaf === 0`, `leaf !== 0`, `leaf > 0` and `0 < leaf`. It now:

- treats `===`, `!==`, `==`, `!=`, `>`, `>=`, `<`, `<=` as comparisons (`comparison`);
- recognises a neutral literal on either side (`sentinel`): numeric `0` **and `1`**, `null`, `undefined`, `Infinity`,
  parenthesised; both `leaf op neutral` and `neutral op leaf` are reported (`neutralRight` picks the leaf side);
- keeps the existing object/nullable type filter (nullable-object leaves only count when their presence is tested);
- reports `!leaf` for a `NumberLike` leaf as a zero test (`!leaf` ≡ `leaf === 0`), in addition to the existing
  nullable/object cases;
- keeps the existing `Number.isFinite(leaf)` / `Infinity` call detection (including an aliased `const finite =
  Number.isFinite`).

The local `zero()` helper (used only by the removed `>`/`<` special cases) is deleted.

### Negative fixtures (`tests/shared/level-policy-scanner.test.ts`)

New test: `every relational, neutral-literal and negated comparison on a rule leaf is a sentinel`. It plants one line
per shape and asserts the exact `[path, code]` list, then asserts the guard is non-empty (each shape independently
fails the empty-guard contract):

`> 0`, `>= 0`, `< 0`, `<= 0`, `=== 0`, `!== 0`, `0 < x`, `0 >= x`, `=== 1`, `!== 1`, `< 1`, `1 >= x`,
`Number.isFinite(x)`, `=== Infinity`, `Infinity === x`, `< Infinity`, `Infinity > x`, `!x`, `!(x > 0)`,
a local alias (`alias <= 0`), a destructured alias (`renamed >= 0`), a nested leaf (`nested.limit > 1`,
`!nested.limit`). Two controls (`x > 12`, `x === 12`) must stay out of the findings. Test file: 14/14 pass.

## 2. Conversions

### `civilians.survivorPickupM` — plain distance

`src/sim/combat/Pickups.ts:40` keeps the leaf as the loop's distance threshold
(`dHypot(...) > reachM`, line 65) and drops the `if (reachM <= 0) return false` branch. With the default `0` a
candidate is only reachable at zero distance, so non-L5 levels behave as before; fingerprints confirm it. The doc now
says "0 reaches only an item underfoot" instead of describing an off switch.

### `followers.startDelayScale` — zero scale produces a zero delay

`src/sim/followers/goal.ts:123-127`: the guard moves off the leaf. `startDelayTicks(e, scale)` yields
`Math.round(base * scale)`, so scale 0 yields delay 0; `if (delay <= 0) return false` then returns **before** the
`stirAt` write, exactly like the old leaf guard. (Dropping the guard entirely would write `stirAt` and change the
full-state digest, which R9-2 explicitly flags; keeping the derived-delay return preserves behaviour and needs no
re-record.)

### `followers.idleTurnRadS` — L7's no-glance mode is a declared seam (found by the widened scan)

The review's probe read four shared files; `src/sim/locomotion/AgentMotion.ts` was not one of them. Its
`if (turnRadS <= 0) return` was a third live one-level switch (only L7 set `idleTurnRadS: 0`, to skip idle glances and
their `restAt`/`stirAt` bookkeeping). Dropping the branch would change L7's stored rest state, so the mode becomes a
declared hook:

- `LevelFollowerHooks.idleGlances?` (`src/sim/level/level.ts:226`);
- catalogue entry `hooks.followers.idleGlances` → L7 (`src/sim/level/seams.ts`);
- L7 implementation `idleGlances: () => false` (`src/levels/L7/hooks.ts:22`);
- `AgentMotion.idleSurvivor` returns early on `idleGlances(...) === false` (`AgentMotion.ts:237`);
- L7 no longer overrides `idleTurnRadS` (the shared 1.8 rad/s rate applies when the hook is absent); the rule doc no
  longer advertises "0 disables".

The architecture test discovers the new hook and its L7-only owner; no other level implements it.

### `director.fallbackFrameScale` — unit frame is the natural identity (found by neutral `1` detection)

`src/sim/ai/SpawnDirector.ts` used `frameScale > 1` / `scale > 1` to decide whether to dilate the camera-space point.
The first attempt (a branch-free `(value * scale + focus * (scale - 1)) / scale` form) is **not** bit-identical at
scale 3: the L10 fingerprint diverged at tick 120/240 in all six cases. That attempt was reverted and the original
arithmetic is kept, gated on the derived extra scale:

```ts
const dilation = frameScale - 1;   // 0 = unit frame
if (p && dilation > 0) { x = p.x + (x - p.x) / frameScale; ... }
```

The leaf is still the source of `frameScale` (`widestScale()` = camera radius ratio or the level fallback), but the
comparison is now on the extra scale (a naturally neutral 0), not on the rule value's neutral literal. L10's scale-3
path computes exactly the old expression; scale 1 is the untouched identity. L10 fingerprints are 6/6 identical.

### `followers.swayM` / `briskSwayM` — zero amplitude is naturally a zero offset

`src/sim/followers/goal.ts:147`: `swayOffset` multiplies by the amplitude, so amplitude 0 returns exactly `0`/`-0`.
The function now short-circuits on `offset === 0` (the goal is already the target, and the wander's own zero crossings
take the same early return) instead of `amplitude === 0`. This removes the two numeric-switch exemptions
`goal.ts:followers.swayM` and `goal.ts:followers.briskSwayM` from `scannerExemptions`, and avoids the nav queries the
branch used to skip.

## R9-m9 doc drift (`src/sim/level/levelRules.ts`)

1. Orphan "Every nth regular spawn is a sprinter; null = …" above `pressInterruptM` — removed.
2. `concealedSightM` said "null = no cover-specific limit" on a `number` — now "Infinity = no cover-specific limit"
   (consumer `awareness.ts:62-66` uses `Math.min`).
3. `leadMovingS` mentioned "contact yield delay" (L5 hook since R8) — now "Moving lead time (s) for the companion."
4. `focusRetention` listed three behavioural cases as if they were variants — now names the two type variants
   (`'never'` drops focus; `'authored-or-same-target'` keeps authored assignments, the same target, or completed
   approaches).

## Scanner state after the change

The only remaining `ruleSentinels` findings in `src` (levels excluded) are the five existing test-local exemptions,
none of them a numeric switch:

- `src/render/InteractionView.ts:491`, `src/sim/interact/Barricades.ts` and `src/sim/ai/infected/humanBrain.ts:205` —
  `props.serviceGate` null/presence tests (R9-m3's behaviour-key issue, out of this lane);
- `src/sim/ai/MegaPursuit.ts:357,375` — `mega.arena.radiusM` inside a nullable arena object;
- `src/sim/ai/MegaPursuit.ts:179` — `mega.profile.entryBehindM > 0`, a shared profile table value.

Apart from those five documented rule-data exemptions, no level-owned numeric rule leaf is tested against a neutral
literal any more.

## Validation (all run in this worktree after the final edits)

| Check | Result |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | pass |
| `npx tsc -p tsconfig.sim.json --noEmit` | pass |
| `npm run -s lint` | 0 errors, 118 warnings (baseline) |
| `npx tsx tools/qa/lint-ratchet.ts` | `ok: {"max-lines":1,"max-lines-per-function":117}` |
| `npx vitest run tests/shared/architecture.test.ts tests/shared/level-policy-scanner.test.ts` | 30/30 pass |
| `npx tsx tools/sim-runner/fingerprint.ts --levels L1..L5 --strict-full --compare …/base.json` | 30/30 identical |
| same, `--levels L6..L10` | 30/30 identical |
| `npm test` | 71 files, 353/353 pass (230.8 s, budget 240 s) |
| remote `sh tools/remote/run.sh $PWD -- npx vitest run tests/engine tests/shared` | 65 files, 328/328 pass, exit 0 |

Worktree note: this sparse-checkout worktree excludes `assets/**/*.glb`, so the tracked
`assets/inf.flamingo/model.skin.glb` was absent and `render-contracts.test.ts` failed with `ENOENT` on the first run.
The file was restored from `HEAD` (still skip-worktree, `git status` unchanged); the local and remote suites then
passed. No asset is part of the commit.

Fingerprint baseline untouched: `git status` shows only the twelve source/test files plus this report; no
`base.json` change and no re-record commit.

## Files changed

- `tests/helpers/ruleSentinels.ts` — widened detection.
- `tests/shared/level-policy-scanner.test.ts` — per-shape negative fixtures.
- `tests/shared/architecture.test.ts` — removed the two `swayM` exemptions.
- `src/sim/combat/Pickups.ts` — distance arithmetic.
- `src/sim/followers/goal.ts` — derived delay, offset guard.
- `src/sim/locomotion/AgentMotion.ts`, `src/sim/level/level.ts`, `src/sim/level/seams.ts`, `src/levels/L7/hooks.ts`,
  `src/levels/L7/rules.ts` — `idleGlances` seam for L7.
- `src/sim/ai/SpawnDirector.ts` — dilation decided by the extra scale.
- `src/sim/level/levelRules.ts` — R9-m9 docs + the two converted leaf docs.
