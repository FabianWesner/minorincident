# R10-m10 — Mega pursuit ownership

Status: implementation committed at `11081c16`; final strict fingerprints and remote suite are running.

## Ownership and moves

- `src/sim/ai/{MegaPursuit,PursuitGraph,pursuitTypes,megaPhaseReset}.ts` → `src/levels/L10/mega/` (`phaseReset.ts` for the reset).
- The pursuit is split into route planning, arena movement, state/tick descriptors, installation, actor setup, attack start/update, physical resolution, support selection, targeting, separation, projectile policy and damage policy. `MegaPursuit.ts`: 916 → 798 physical lines; the source-size ceiling was not raised.
- `L10Services` owns the live pursuit and its checkpoint adapter, publishes the existing `megaPursuit` snapshot key and disposes the owner on world reset. The shared `SimWorld.systems` slot, getState presence test, reset/dispose branch and checkpoint tail entry are removed. The pursuit listener also owns its historical `SimPhase.ai - 0.05` order locally; `TickSlot.megaPursuit` is removed. Scene Lab and QA callers use `l10PursuitOf`.
- `LevelRules.mega`, `LevelSimHooks.mega` and shared `MegaArena` are removed. Profiles, arena binding, trail gap, introduction and respawn decisions live in L10.
- Shared algorithms remain shared: steering, hit admission, status stacking, actor motion, collision sweeps, attack records/telegraphs, support geometry, roar buff application, loadout replacement and hit interruption. L10 calls those operations rather than copying their implementation.

## Per-item data versus seam decisions

All behavior seams below have owner `[10]` and individual reasons in `src/sim/level/seams.ts`. Actor timer/history writes are separately inventoried in `entityFields` / `runtimeFieldSeams.ts`.

| Conversion | Decision and implementation |
| --- | --- |
| Global movement and local notice | Seam: `hooks.actorPursuit`; L10 selects its courier target and coordinates close support with global movement. |
| Attack start and update | Seams: `special.starting`, `special.updating`; L10 orchestrates pursuit policy using exported common lifecycle steps. |
| Recovery, cancelled cooldowns and held-courier release | Seams: `special.recovering`, `special.cancelling`; L10 writes existing actor deadlines and releases its held courier before cancellation. |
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
| Spawn subtype and rider unseating | L10 clears the normal Alpha subtype after spawn; the shared rider rule already uses the Alpha archetype's unseating trait. |
| Checkpoint attack identity | Seam: `loadout.sequence.preparing`; L10 keeps restored attack IDs above its retained rocket history. |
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
| `grabbedId`, `grabReleaseTick`, `obstructionUntil` | Declared attack-field seams: L10 owns its close-grab identity, held actor, release and wall-impact recovery. Existing snapshot names are retained; all policy readers/writers are in L10. |

`src/data/megaAlpha.ts` → `src/levels/L10/mega/constants.ts`; the Mega-only move rosters also moved there from `src/data/alphaTypes.ts`. QA and Scene Lab import the owning package's constants. Profiles, Mega-only attack metadata (`megaGrabM`, rage/throw/extended/rubble selection, custom bands/radius) and the pipe-bomb rearm interval moved to L10. Their shared definition members were removed; common Alpha definitions contain only common behavior. `src/data/megaPresentation.ts` remains shared because the L9 staged model, L10, HUD/model/audio code and debug specimens consume its model recognition and proximity presentation table. Its model predicate no longer reads the pursuit component.

| Presentation conversion | Decision and implementation |
| --- | --- |
| Mandatory/wider health bar | Declared seams `ActorPresentation.mandatoryBar` and `barDimensions`; L10 owns pursuit exclusion and dimensions. |
| Courier intersection and inspection distance | Declared seams `occlusionRadius`, `occludesCourier`, `threatDistance`; L10 selects its persistent actor. The pure segment/body intersection is common arithmetic in `src/presentation/courierIntersection.ts`. |
| Physical grab pose and Alpha animation suppression | Declared seams `physicalAttack`, `usesAlphaMoves`; L10 selects its authored pursuit motion. Shared `AlphaMoves.clear` only clears its ordinary animation cache. |
| Grab telegraph, pounce landing ring, lane shape and length | Declared seams `telegraphKind`, `landingRing`, `telegraphShape`, `telegraphLength`; L10 supplies the pursuit policy. |
| Close-grab telegraph voice | Declared seam `telegraphSound`; L10 selects its held-courier grab voice, and shared audio only recognizes the common model cue. |
| Roar effects | Declared seam `attackCue`; L10 evaluates attack stage/timing and calls the generic effect capabilities of `ActorCueHost`. |
| Scene Lab setup | L10's fixture binds its actor presentation while retaining the world's rules/hooks and installed profile (roaming for a bare fixture); production installation explicitly selects the armoured-trail profile. |

The synthetic fixture binding is separately declared as `SimWorld.level` in `runtimeFieldSeams.ts`. Every presentation callback has owner `[10]` and its own reason in `src/render/levelViewSeams.ts`. No shared simulation or render policy reads `infected.pursuit`, `megaPhase` or `rules.mega`. Existing actor serialization fields remain individually declared for backward-compatible saves, rather than being renamed into replacement flags.

## Guard counts and validation

Only the five Mega exemption entries were changed in `tests/shared/architecture.test.ts`: scanner entries 13 → 8, exempted occurrences 37 → 14 (23 removed: 17 pursuit + 6 armour occurrences). No other architecture assertions were edited. Both values were counted against merged main `39861743`.

- WIP saved at `054915c2`; merged `origin/main` at `39861743` with merge commit `260e78ab` before the final gates. Implementation committed in `11081c16`, with local tick-order and fixture-profile follow-ups `7ccfb00c` and `1a63a9bf`.
- `npx tsc --noEmit -p tsconfig.json` and `-p tsconfig.sim.json`: pass; receipts `/tmp/r10-mega-final-tsc9.log` and `/tmp/r10-mega-final-tsc-sim9.log`.
- `npm run -s lint`: 0 errors / 118 existing warnings, `/tmp/r10-mega-final-lint9.log`.
- `npx tsx tools/qa/lint-ratchet.ts`: pass, 1910 files; max-lines 1, max-lines-per-function 117, unchanged. `/tmp/r10-mega-final-ratchet9.log`. The pursuit stays within the existing 800-line source ceiling.
- `npx vitest run tests/shared/architecture.test.ts tests/engine/infected-ai.test.ts --maxWorkers=2`: 24/24 pass (including 19 architecture checks), `/tmp/r10-mega-final-architecture9.log`. Render contracts also pass. Direct Scene Lab smoke checks: bare roaming profile and retained campaign profile both pass, `/tmp/r10-mega-fixture-smoke2.log`.
- Pending: final sequential L1–L5 then L6–L10 strict fingerprint comparisons and the remote engine/shared suite. No baseline re-record or timeout increase.

Baseline SHA-256: `47342ff5cbe23504364bd75d90f024932ac3cc0437debc93496fb7460072f14e`. The fixture file has no lane commits and no working-tree diff.
