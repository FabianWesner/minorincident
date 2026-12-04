# R10-m10 — Mega pursuit ownership

Status: implementation in progress; final gates and commit receipt pending.

## Ownership and moves

- `src/sim/ai/{MegaPursuit,PursuitGraph,pursuitTypes,megaPhaseReset}.ts` → `src/levels/L10/mega/` (`phaseReset.ts` for the reset).
- The pursuit is split into route planning, arena movement, state/tick descriptors, installation, actor setup, attack start/update, physical resolution, support selection, targeting, separation, projectile policy and damage policy. `MegaPursuit.ts`: 916 → 798 physical lines; the source-size ceiling was not raised.
- `L10Services` owns the live pursuit and its checkpoint adapter, publishes the existing `megaPursuit` snapshot key and disposes the owner on world reset. The shared `SimWorld.systems` slot, getState presence test, reset/dispose branch and checkpoint tail entry are removed. Scene Lab and QA callers use `l10PursuitOf`.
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
| Corpse radius | Neutral model geometry: all Alpha looks supply a measured corpse radius, including L9's staged model. Shared code reads the radius without a Mega presence test. |
| Population retirement and quota exclusions | Removed redundant pursuit filters: the existing Alpha protection and authored variant quota data already cover the production actor. |
| Spawn subtype and rider unseating | L10 clears the normal Alpha subtype after spawn; the shared rider rule already uses the Alpha archetype's unseating trait. |
| Checkpoint attack identity | Seam: `loadout.sequence.preparing`; L10 keeps restored attack IDs above its retained rocket history. |
| Damage amount, mortality and rocket deduplication | Seams: `damage.amount.preparing`, `damage.screening`, `damage.admitting`; L10 owns rocket fractions, health-floor damping, cure mortality and history. |
| Faction admission, poise, knockdown and crowd impacts | Individually declared damage seams; L10 owns landing provenance and pursuit responses. Landing provenance is declared in L10's `damageEvents.ts`, not read by shared code. |
| Pipe-bomb cooldown | Seams: `damage.floor.considering`, `damage.flooring`; the ordinary floor reaction stays shared. |
| Capped interruption and reaction feedback | Individually declared interruption/stagger/reaction/flinch/heavy seams; per-hit bookkeeping is a L10-owned WeakMap. Shared damage results carry no Mega flags. |
| Score proximity | Declared view seam `LevelMusic.pursuit.band` in `levelViewSeams.ts`; shared audio no longer reads a world pursuit slot. |
| Existing serialized actor fields | Existing snapshot names and tick descriptors are retained for exact fingerprint/save compatibility. Their pursuit policy readers/writers are in L10 and catalogued; shared snapshot infrastructure only copies/rebases them. |

`src/data/megaAlpha.ts` → `src/levels/L10/mega/constants.ts`; the Mega-only move rosters also moved there from `src/data/alphaTypes.ts`. QA and Scene Lab import the owning package's constants. Profiles, Mega-only attack metadata (`megaGrabM`, rage/throw/extended/rubble selection, custom bands/radius) and the pipe-bomb rearm interval moved to L10. Their shared definition members were removed; common Alpha definitions contain only common behavior. `src/data/megaPresentation.ts` remains shared because the L9 staged model, L10, HUD/model/audio code and debug specimens consume its model recognition and proximity presentation table. Its model predicate no longer reads the pursuit component.

| Presentation conversion | Decision and implementation |
| --- | --- |
| Mandatory/wider health bar | Declared seams `ActorPresentation.mandatoryBar` and `barDimensions`; L10 owns pursuit exclusion and dimensions. |
| Courier intersection and inspection distance | Declared seams `occlusionRadius`, `occludesCourier`, `threatDistance`; L10 selects its persistent actor. The pure segment/body intersection is common arithmetic in `src/presentation/courierIntersection.ts`. |
| Physical grab pose and Alpha animation suppression | Declared seams `physicalAttack`, `usesAlphaMoves`; L10 selects its authored pursuit motion. Shared `AlphaMoves.clear` only clears its ordinary animation cache. |
| Grab telegraph, pounce landing ring, lane shape and length | Declared seams `telegraphKind`, `landingRing`, `telegraphShape`, `telegraphLength`; L10 supplies the pursuit policy. |
| Roar effects | Declared seam `attackCue`; L10 evaluates attack stage/timing and calls the generic effect capabilities of `ActorCueHost`. |
| Scene Lab setup | L10's fixture binds its actor presentation while retaining the synthetic world's rules/hooks and roaming profile; production installation explicitly selects the armoured-trail profile. |

The synthetic fixture binding is separately declared as `SimWorld.level` in `runtimeFieldSeams.ts`. Every presentation callback has owner `[10]` and its own reason in `src/render/levelViewSeams.ts`. No shared simulation or render policy reads `infected.pursuit`, `megaPhase` or `rules.mega`. Existing actor serialization fields remain individually declared for backward-compatible saves, rather than being renamed into replacement flags.

## Guard counts and evidence so far

Only the five Mega exemption entries were changed in `tests/shared/architecture.test.ts`: scanner entries 13 → 8, exempted occurrences 37 → 14 (23 removed: 17 pursuit + 6 armour occurrences). No other architecture assertions were edited.

- WIP saved at `054915c2`; merged `origin/main` at `39861743` with merge commit `260e78ab` before the final gates.
- Both TypeScript projects pass; lint has 0 errors / 118 existing warnings; lint ratchet passes (max-lines 1, max-lines-per-function 117).
- Architecture: 19/19. Focused infected AI + save progression + architecture: 37/37; steering-solids coverage also passed.
- Latest strict L10 comparison: 6/6 identical, exit 0, `/tmp/r10-mega-l10-fingerprint24.log`. No baseline re-record.
- Pending: render boundary audit, final sequential 30+30 fingerprint comparison, remote engine/shared suite, final source-matched gate receipt and report commit.
