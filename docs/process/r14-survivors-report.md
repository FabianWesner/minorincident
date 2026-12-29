# R14 survivors lane — R14-3, R14-m2, R14-m3, R14-m4

Branch: `lane/r14-survivors` (base `30013653`, `git merge origin/main` already up to date before the final gates).

## Findings

### R14-3 — one finale survivor roster and one healthy-survivor predicate

**Fixed.**

- `LevelCampaign.handedOverSurvivors(save)` replaces `creditsSurvivors`. It returns the actor roster a level hands
  to the finale (`readonly EntitySnapshot[] | undefined`). L8 returns `results.L8.escapedSurvivors`; L9 returns
  `crossingHandover.shelteredPassengers` when the crossing committed and no longer reads L8's result.
- `finaleRoster(save)` in `src/sim/progression/Campaign.ts` folds the declared contributions in reverse
  `levelPackages()` order. The catalogue reason and the function comment say **the highest level number with a
  contribution wins**; `creditsSurvivors` is now just the roster's living, named keys.
- L10 story, epilogue and ending view each call the one `finaleRoster(save)` instead of three inline
  `crossingHandover ?? L8 ?? …` fallbacks.
- `isHealthySurvivor(e)` (`src/sim/npc/types.ts`, beside the civilian types) is the one shared
  `alive && !infected && !infection` predicate. It replaces the eight listed copies plus the L9 `alive` export and the
  L8/L9 call sites that used the same condition (the L9 driving submodules now import the shared predicate too).
- Design classification per the lane rule: `handedOverSurvivors` is a **declared seam implemented in L8/L9** (the two
  endings genuinely hand over different rosters) and shared code invokes it by catalogue name. The predicate and the
  narrow save view below are shared neutral logic, not a new one-level field.

**Removed fallbacks / intended edge-case wording.** The L10 story's extra `?? results.L7.escapedSurvivors` fallback is
gone because the finale roster now has exactly two declared contributors (L8 escape, L9 committed crossing). There is no
level ending between L7 and the finale that relies on it; normal L10 saves have `crossingHandover` or L8 results.
Credits also drop unnamed escapees instead of synthesising `survivor-<id>` keys; the credits display only knows the
authored survivor roster, so no visible line changes.

### R14-m2 — dead `vehicle.feedback.floor`

**Fixed.** Deleted the `floor?: boolean` field from the `vehicle.feedback` event
(`src/sim/world/types.ts`), the `vehicle.floor = event.floor` copy (`src/render/vfx/Vfx.ts`), and the now-dead
`feedback.floor` read. That read was the third argument of `VehiclePresentation.damageEffects`; the callback is now
`damageEffects(entity, ordinary)`, with L9 checking only the live entity's own floor
(`src/levels/L9/presentation.ts`) and `VfxEnvironment` passing the authored callback through unchanged.

### R14-m3 — credits fold wording

**Fixed by R14-3.** The old "later registered levels override" comment is gone; the seam reason and the fold comment
state "highest level number wins" (the order is `levelIds`/`levelPackages()` order).

### R14-m4 — narrow typed view for zero-health transport admission

**Fixed.** `LevelCampaign.admitsZeroHealthTransportActor` now receives `CarriedActorView`
(`{ archetype: string; vehicle?: Readonly<Record<string, unknown>>; health: { current; max } }`) instead of an
`EntitySnapshot`. `Save.ts` builds that view from the shared-validated fields (string archetype, numeric health, a
record vehicle component) before calling the level seam. The `e as unknown as EntitySnapshot` double cast is gone; L9
reads its own `vehicle.floor` from the narrowed vehicle record.

## Changed paths

- `src/sim/level/level.ts` — `handedOverSurvivors`, `CarriedActorView`, narrow admission signature.
- `src/sim/level/seams.ts` — `handedOverSurvivors` seam row.
- `src/sim/progression/Campaign.ts` — `finaleRoster`, `creditsSurvivors` keys.
- `src/sim/progression/Save.ts` — validated narrow view; no double cast.
- `src/sim/npc/types.ts` — `isHealthySurvivor`.
- `src/levels/L8/index.ts` — escape-roster contribution.
- `src/levels/L9/index.ts`, `src/levels/L9/crossingHandover.ts` — committed-crossing contribution; deleted
  `crossingCreditSurvivors`.
- `src/levels/L8/{LevelEightZoo,speaker,zoo/escape,zoo/gates,arenas/fight}.ts` and
  `src/levels/L9/{LevelNineDriving,LevelNineCrash,driving/evacuation,driving/bus,driving/course}.ts` — shared predicate.
- `src/levels/L10/{LevelTenStory,LevelTenEpilogue,views/LevelTenEndingView}.ts` — `finaleRoster` + shared predicate.
- `src/sim/world/types.ts`, `src/render/vfx/Vfx.ts`, `src/presentation/levelPresentation.ts`,
  `src/levels/L9/presentation.ts`, `src/render/vfx/effects/VfxEnvironment.ts` — dead feedback floor removal.
- `tests/engine/campaign-credits.test.ts` — L8/L9/L10 roster and precedence tests.
- `tests/engine/level-audio.test.ts` — authored damage-effects signature (no feedback floor).

## Gates

- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `npx tsx tools/qa/lint-ratchet.ts` — ok `{"max-lines":1,"max-lines-per-function":117}` (1,953 files).
- `npx vitest run tests/shared/architecture` — 10 files, 30/30 passed.
- Fingerprints, sequential halves, no baseline change:
  - `--levels L1,L2,L3,L4,L5` — 30/30 identical.
  - `--levels L6,L7,L8,L9,L10` — 30/30 identical.
- Remote `sh tools/remote/run.sh $PWD --with assets/inf.flamingo/model.skin.glb -- npx vitest run tests/engine tests/shared`
  — exit 0, 80 files, 363/363 tests. The `--with` only restores the tracked Flamingo GLB that this sparse worktree
  omits; the first run failed solely on that missing file (`assets/inf.flamingo/model.skin.glb`), not on code.
- Focused: `campaign-credits` + `level-audio` 12/12; `save-progression` 13/13; L8/L10 actor/camera/pursuit 24/24.

No fingerprint or save-fixture baseline was re-recorded.

## Browser QA needed

The sandbox cannot open the Scene Lab listener. The touched render paths are the L9 damage-effects callback, the L10
ending cast, and the shared `vehicle.feedback` consumer:

- `npm run scene:gate`
- Headless WebGL2 Scene Lab load of `tests/scenes/catalog/l10-e1-crash.json` and an L9 crossing fixture at high and low
  tiers (`E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts <spec> --backend webgl2 --tier high|low`).

## Open items

- None for the four findings. The orchestrator still owns the Scene Lab loads above before merge.
