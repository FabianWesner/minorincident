# R10-m10 — Mega pursuit ownership

Status: implementation and headless validation complete. Pursuit ownership is under L10; strict fingerprints are 60/60 identical without re-record. Remote timing failures are closed by the required isolated reruns below. The merge-gate follow-up browser check is requested from the orchestrator; no browser result is claimed here.

## Ownership and moves

- `src/sim/ai/{MegaPursuit,PursuitGraph,pursuitTypes,megaPhaseReset}.ts` → `src/levels/L10/mega/` (`phaseReset.ts` for the reset).
- The pursuit is split into route planning, arena movement, state/tick descriptors, installation, actor setup, attack start/update, physical resolution, support selection, targeting, separation, projectile policy and damage policy. `MegaPursuit.ts`: 916 → 798 physical lines; the source-size ceiling was not raised.
- `L10Services` owns the live pursuit and its checkpoint adapter, publishes the existing `megaPursuit` snapshot key and disposes the owner on world reset. The shared `SimWorld.systems` slot, getState presence test, reset/dispose branch and checkpoint tail entry are removed. The pursuit listener also owns its historical `SimPhase.ai - 0.05` order locally; `TickSlot.megaPursuit` is removed. Scene Lab and QA callers use `l10PursuitOf`.
- `LevelRules.mega`, `LevelSimHooks.mega` and shared `MegaArena` are removed. Profiles, arena binding, trail gap, introduction and respawn decisions live in L10.
- Shared algorithms remain shared: steering, hit admission, status stacking, actor motion, collision sweeps, attack records/telegraphs, support geometry, roar buff application, loadout replacement and hit interruption. L10 calls those operations rather than copying their implementation.

## Per-item data versus seam decisions

New pursuit-specific behavior seams are individually declared with owner `[10]` in `src/sim/level/seams.ts`; L10 also implements the existing multi-level controller contract. Actor timer/history writes are separately inventoried in `entityFields` / `runtimeFieldSeams.ts`.

| Conversion | Decision and implementation |
| --- | --- |
| Snapshot and disposal | L10-owned `LevelWorldServices.seams` / `stateSnapshot` adapters; the generic `LevelWorldServices.dispose` callback is a declared seam, owner `[10]`. The existing `LevelController.seams` hook publishes the pursuit adapter after world services, preserving checkpoint order without a new shared ordering field. Shared reset invokes it without a pursuit slot or presence check. |
| Global movement and local notice | Seam: `hooks.actorPursuit`; L10 selects its courier target and coordinates close support with global movement. |
| Attack start and update | Seams: `special.starting`, `special.updating`; L10 orchestrates pursuit policy using exported common lifecycle steps. |
| Recovery and cancelled cooldowns | Seam: `special.recovering`; L10 writes existing actor deadlines. Generic held-actor release remains shared because ordinary Alpha grabs also use it. |
| Support selection and close Alpha roster | Seams: `support.considering`, `alpha.special.considering`; L10 owns its roster, bands and sequence. |
| Provocation, smoke and outrunning | Seam: `targeting.considering`; L10 retains its global target. |
| Separation pose and cumulative shift | Seams: `separation.pose.considering`, `separation.shift.considering`; L10 owns the per-tick displacement map. |
| Projectile pickup, launch, contact, hit, impact and settling | Individually declared `projectile.*` seams; L10 owns rubble, range/radius tuning, height envelope, damage and landing effects. |
| Projectile range/radius and attack area/damage | Neutral data: every common/arena projectile or attack carries meaningful distances, directions and hit strength, consumed arithmetically by common motion/contact/hit operations. No pursuit flag replaces them. |
| Stun/pin application | Seam: `status.applying`; L10 converts stuns and consumes pins. |
| Chunk ownership and respawn threat clearing | Seams: `residency.considering`, `respawn.threat.considering`; L10 retains its persistent actor and fairness-gap placement. |
| Solid repair and high-platform corpse contact | Seams: `solid.repairing`, `corpse.solidity.considering`; L10 owns capped repair and staged-platform eligibility. |
| Alpha move distance bands | Neutral data: L10 passes the same numeric min/max/above distance shape used by ordinary Alpha definitions to common range arithmetic. Its typed field ownership is declared separately. |
| Corpse radius | Neutral model geometry: all Alpha looks supply a measured corpse radius, including L9's staged model. Shared code reads the radius without a Mega presence test. |
| Population retirement and quota exclusions | Removed redundant pursuit filters: the existing Alpha protection and authored variant quota data already cover the production actor. |
| Spawn subtype and rider unseating | L9 clears its staged model subtype and L10 clears its pursuit subtype after ordinary spawn; the shared rider rule already uses the Alpha archetype's unseating trait. |
| Checkpoint attack identity | Seam: `loadout.sequence.preparing`; L10 keeps restored attack IDs above its retained rocket history. |
| Armour and rear vulnerability | Declared `hooks.damageScale` seam; L10 evaluates its armour profile, phase, facing and weakness window. Shared damage multiplies by the returned numerical scale. |
| Damage amount, mortality and rocket deduplication | Seams: `damage.amount.preparing`, `damage.screening`, `damage.admitting`; L10 owns rocket fractions, health-floor damping, cure mortality and history. |
| Faction admission, poise, knockdown and crowd impacts | Individually declared damage seams; L10 owns landing provenance and pursuit responses. Landing provenance is declared in L10's `damageEvents.ts`, not read by shared code. |
| Pipe-bomb cooldown | Seams: `damage.floor.considering`, `damage.flooring`; the ordinary floor reaction stays shared. |
| Capped interruption and reaction feedback | Individually declared interruption/stagger/reaction/flinch/heavy seams; per-hit bookkeeping is a L10-owned WeakMap. Shared damage results carry no Mega flags. |
| Score proximity | Declared view seam `LevelMusic.pursuit.band` in `levelViewSeams.ts`; shared audio no longer reads a world pursuit slot. |
| `infected.pursuit`, `proximityNotice` | Declared actor-field seams: L10 selects its persistent actor and owns local notice. Shared snapshot infrastructure retains the existing serialized fields; shared policy never tests their presence. |
| `megaPhase`, `megaWeakTicks` | Declared actor-field seams: L10 owns finale phases and its timed vulnerability window. |
| `megaRocketIds` | Declared actor-field seam: L10 owns bounded deduplication history and restore sequencing. |
| `megaStaggerReady`, `pipeBombReady` | Declared actor-field seams: L10 owns the interruption and pipe-bomb cooldowns. Shared tick descriptors only rebase saved deadlines. |
| `megaCloseGrab` | L10-owned attack module augmentation in `mega/movePolicy.ts`; its saved name is retained. The shared reader moved to the declared `telegraphSound` seam, so the shared field declaration and obsolete shared-reader ownership entry are removed. |
| `grabbedId`, `grabReleaseTick` | Neutral identity/deadline data shared by ordinary Alpha and pursuit grabs. Generic `releaseHeldActor` clears the held actor and its matching deadline; it has no pursuit presence test. |
| `obstructionUntil` | Declared attack-field seam: L10 supplies its wall-impact recovery deadline; common recovery consumes the deadline with `Math.max`. The saved name is retained. |

`src/data/megaAlpha.ts` → `src/levels/L10/mega/constants.ts`; the Mega-only move rosters also moved there from `src/data/alphaTypes.ts`. QA and Scene Lab import the owning package's constants. Profiles, Mega-only attack metadata (`megaGrabM`, rage/throw/extended/rubble selection, custom bands/radius) and the pipe-bomb rearm interval moved to L10. Their shared definition members were removed; common Alpha definitions contain only common behavior. `src/data/megaPresentation.ts` remains shared because the L9 staged model, L10, HUD/model/audio code and debug specimens consume its model recognition and proximity presentation table. Its model predicate no longer reads the pursuit component.

| Presentation conversion | Decision and implementation |
| --- | --- |
| Mandatory/wider health bar | Declared seams `ActorPresentation.mandatoryBar` and `barDimensions`; L10 owns pursuit exclusion and dimensions. |
| Courier intersection and inspection distance | Declared seams `occlusionRadius`, `occludesCourier`, `threatDistance`; L10 selects its persistent actor. The pure segment/body intersection is common arithmetic in `src/presentation/courierIntersection.ts`. |
| Physical grab pose and Alpha animation suppression | Declared seams `physicalAttack`, `usesAlphaMoves`; L10 selects its authored pursuit motion. Shared `AlphaMoves.clear` only clears its ordinary animation cache. |
| Grab telegraph, pounce landing ring, lane shape and length | Declared seams `telegraphKind`, `landingRing`, `telegraphShape`, `telegraphLength`; L10 supplies the pursuit policy. |
| Close-grab telegraph voice | Declared seam `telegraphSound`; L10 selects its held-courier grab voice, and shared audio only recognizes the common model cue. |
| Roar effects | Declared seam `attackCue`; L10 evaluates attack stage/timing and calls the generic effect capabilities of `ActorCueHost`. |
| Scene Lab setup | L10's fixture binds its actor presentation while retaining the world's rules/other hooks and installed profile (roaming for a bare fixture); production installation explicitly selects the armoured-trail profile. |

The synthetic fixture binding is separately declared as `SimWorld.level` in `runtimeFieldSeams.ts`. Every presentation callback has owner `[10]` and its own reason in `src/render/levelViewSeams.ts`. No shared simulation or render policy reads `infected.pursuit`, `megaPhase` or `rules.mega`. Existing actor serialization fields remain individually declared for backward-compatible saves, rather than being renamed into replacement flags.

## Guard counts and validation

Only the five Mega exemption entries were changed in `tests/shared/architecture.test.ts`: scanner entries 13 → 8, exempted occurrences 37 → 14 (23 removed: 17 pursuit + 6 armour occurrences). No other architecture assertions were edited. Both values were counted against merged main `39861743`.

- WIP saved at `054915c2`; merged `origin/main` at `39861743` with merge commit `260e78ab` before the final gates. Final implementation: `b74815c0` (including fidelity fixes `8b4c564c` and the bound health-bar fixture `9883dac5`).
- `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: pass; receipts `/tmp/r10-mega-final-tsc14.log` and `/tmp/r10-mega-final-tsc-sim14.log`.
- `npm run -s lint`: 0 errors / 118 existing warnings, `/tmp/r10-mega-final-lint14.log`.
- `npx tsx tools/qa/lint-ratchet.ts`: pass, 1910 files; max-lines 1, max-lines-per-function 117, unchanged. `/tmp/r10-mega-final-ratchet14.log`. The pursuit stays within the existing 800-line source ceiling.
- `npx vitest run tests/shared/architecture.test.ts tests/engine/infected-ai.test.ts --maxWorkers=2`: 24/24 pass (including 19 architecture checks), `/tmp/r10-mega-final-architecture9.log`. Render contracts also pass. Direct Scene Lab smoke checks: bare roaming profile and retained campaign profile both pass, `/tmp/r10-mega-fixture-smoke2.log`.
- Final architecture + audio/core: 29/29 pass, `/tmp/r10-mega-final-audio-tests2.log`; this also verifies removal of the obsolete shared-reader declaration for the L10-owned saved grab identity.
- Strict L1–L5: 30/30 identical, exit 0, `/tmp/r10-mega-final-fingerprint-first7.log` (completed before starting the second half).
- Full remote engine/shared batch: 66 files / 335 tests, initially 331 passed and 4 failed (`/tmp/r10-mega-final-remote5.log`). The failures were two wall-clock timeouts, an unbound Mega health-bar fixture, and the checkpoint ordering fixture. The bar fixture now explicitly supplies L10 presentation; assertions are unchanged. The snapshot adapter now uses the existing controller seam hook for its historical restore order.
- Required isolated remote reruns: L4 contact 11/11, exit 0 (`/tmp/r10-mega-final-contact-remote.log`); navigation + checkpoint ownership 5/5, exit 0 (`/tmp/r10-mega-final-navigation-remote2.log`). Thus all 335 tests are covered by passing runs; the aggregate batch was not rerun. No timeout increases.
- Final controller-hook implementation: architecture, checkpoint ownership and save/progression 33/33, `/tmp/r10-mega-final-controller-tests.log`; L10 strict fingerprints 6/6 identical, `/tmp/r10-mega-final-controller-fingerprint.log`. The pursuit checkpoint adapter is published by the existing `LevelController.seams` hook; no new shared ordering flag remains.
- Final remote controller validation: architecture + checkpoint ownership passed; its save test exceeded the existing 30 s limit while grouped with the guard. The required save-file-only rerun passed 13/13, exit 0 (`/tmp/r10-mega-final-save-remote.log`); grouped receipt `/tmp/r10-mega-final-controller-remote.log`.
- Initial second-half fingerprint found L7 empty and all L9 cases diverging. Exact-state comparison against a clean main `39861743` checkout identified generic grab release and the staged L9 actor subtype. The fixes restore exact L7 tick-480 and L9 tick-1 states; the temporary main checkout was removed. No baseline re-record.
- Strict L6–L10: 30/30 identical, exit 0, `/tmp/r10-mega-final-fingerprint-second12.log`. The halves ran sequentially. Combined result: **60/60 identical**, with an additional 6/6 L10 check after publishing the adapter through the existing controller hook.

Baseline SHA-256: `47342ff5cbe23504364bd75d90f024932ac3cc0437debc93496fb7460072f14e`. The fixture file has no lane commits and no working-tree diff.

Original lane closure: no open code items or running checks. The full remote batch and its isolated reruns are reported separately above; no aggregate rerun or timeout increase was used to hide a failure. The later merge-gate follow-up is recorded below.

## Merge-gate follow-up: bare Scene Lab arrival

The bare fixture bound L10 actor presentation but retained the sandbox hooks unchanged. The pursuit's tick listener updated route/state; actual movement runs through the declared `hooks.actorPursuit` seam. Without that hook the actor stayed coarse and barely moved. `setupMegaAlpha` now installs the existing L10 `drivePursuer` hook while retaining the sandbox rules and other hooks. This uses the existing declared owner `[10]` seam; no shared slot, presence test or new policy field was added.

`tests/engine/l10-lab-pursuit.test.ts` exercises the real fixture installer in a bare sandbox with the arrival row's spawn, courier and resident box. It runs 1500 ordinary world ticks and requires coarse → detailed movement, residency entry and close-range arrival. It failed before the fix and passes after it. Focused test + architecture: 21/21, `/tmp/r10-mega-fix-focused.log`.

Merged `origin/main` through `189bd84b`, including ancestor `db44b73b`, in `57a6a3dd`. Both independent sets of neutral-data catalogue entries were retained in the merge conflict.

Browser verification was requested from the orchestrator via scheduler note for fix `5377341e`, with output directory `/tmp/r10-mega-fix-inf-mega-arrival`. This lane does not open listeners and has not run the browser check. Exact requested command template:

```sh
E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/inf-mega-arrival.json --backend webgl2 --tier high --out <dir>
```

Follow-up gate evidence after the main merge:

- Both TypeScript projects pass: `/tmp/r10-mega-fix-tsc.log`, `/tmp/r10-mega-fix-tsc-sim.log`.
- Lint: 0 errors / 118 existing warnings, `/tmp/r10-mega-fix-lint.log`; ratchet passes, 1913 files, max-lines 1 / max-lines-per-function 117, `/tmp/r10-mega-fix-ratchet.log`.
- Architecture plus focused regression: 21/21 pass, `/tmp/r10-mega-fix-architecture.log`.
- Strict L1–L5: 30/30 identical, exit 0, `/tmp/r10-mega-fix-fingerprint-first.log`; L6–L10 also passed 30/30 identical, exit 0, `/tmp/r10-mega-fix-fingerprint-second.log`. Halves ran sequentially: **60/60 identical without re-record**.
- Full remote engine/shared batch: 68 files / 339 tests, 337 passed with navigation (30 s) and L4 outside-wire (300 s) timing out, `/tmp/r10-mega-fix-remote-hydrated.log`. The new regression test passed in this run. Required isolated navigation rerun: 4/4 pass, exit 0, `/tmp/r10-mega-fix-navigation-remote.log`; isolated L4 rerun: 11/11 pass, exit 0, `/tmp/r10-mega-fix-contact-remote.log`. All 339 tests are covered by passing runs; no timeout was increased.
- The first remote attempt was stopped after finding that the worktree omitted tracked `assets/inf.flamingo/model.skin.glb` under `skip-worktree`. It was hydrated from HEAD with a verified identical Git blob hash before the full run above; all 45 render-contract tests then passed. No asset content changed.

No scene specification, threshold, timeout or fingerprint baseline was changed. Browser result remains delegated to the orchestrator.

Follow-up closure: fix `5377341e` and its regression test are committed. All headless checks finished. External browser result is pending the orchestrator, using the exact command above.
