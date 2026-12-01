# Cleanup program (PO 2026-11-30)

PO goal: stop feature work and get the core code right. Resolve every audit finding (all four phases), with
separation of concerns, no logical duplication, no level-specific logic outside the level's own package, and every
piece of code where an agent would expect it. Everything is tested and verified; Opus reviewers re-audit after changes
and the program does not end while major findings remain.

Audit sources (read before any lane): `docs/process/audit-2026-11-30/{sim-core,render-qa,missions}.md`.

## Target layout (package principles)

Dependencies point one way: `levels/* → sim/* → core`. Shared packages never import a level package.

```
src/core/            engine-agnostic: math, rng, event bus, timers (registered), ids, small helpers (dist, ticks)
src/sim/world/       SimWorld, EntityStore (restoreEpoch), SolidRegistry, NavSet (all grids, one blocker fan-out)
src/sim/ai/          infected: pool/spawn, human brain, archetype brain, perception, specials, bites, routing
src/sim/steering/    ONE move-to-target core (path cache, back-off, stuck detection, pocket escape), Unstick service
src/sim/followers/   ONE follower controller (slot provider, pace, catch-up, rejoin) used by survivors, squads, escorts, corgi
src/sim/population/  PopulationBudget (named reservations; the only cap arithmetic)
src/sim/vehicles/    vehicles + ONE boarding service (queue, cadence, stragglers, HUD status)
src/sim/missions/    mission engine: LevelController interface, registry, objectives, checkpoints, encounter kit
src/levels/L1..L10/  everything level-specific: controller, rules (LevelRules), data, set pieces/hooks, presentation, views
src/render/, src/ui/ shared views; read only LevelPresentation + registered level views; EntityCache for id-keyed state
tools/qa/gate/       `npm run gate` (single checked-in gate, JSON summary, real exit codes)
tools/qa/accept/     ONE observer + ONE evaluator, targets from `acceptance/targets.ts`, per-level receipt hashes
```

Lint guards (ratchet: may only go down): `scenario ===`/level literals and `data/lN`/`levels/*` imports are
forbidden in shared folders; `max-lines-per-function`; Prettier formatting.

## Verification rules (every lane)

- Behaviour-neutral steps (phases 1, 2): `npx tsx tools/sim-runner/fingerprint.ts --compare <baseline>` must report
  all cases identical (every level, both tiers, empty input + complete bot). Run it remotely:
  `sh tools/remote/run.sh $PWD -- npx tsx tools/sim-runner/fingerprint.ts --compare <baseline>`.
- Behaviour-changing steps (phase 3+, tier unification): planned re-baseline; acceptance re-measured for every level
  (`npm run qa:accept -- --level LN --skip-browser`, both tiers) and threat audit; no row may get worse without a
  written orchestrator decision.
- Typecheck, lint, focused unit tests; the orchestrator runs the full gate after each merge.
- No feature or tuning changes inside cleanup lanes. A bug found while refactoring is reported, not silently fixed
  inside a neutral step (it would break the fingerprint); it gets its own commit after the neutral step.

## Waves

| Wave | Kind | Lanes (parallel unless noted) |
|---|---|---|
| 0 | neutral, orchestrator alone | land the last game batches; fingerprint baseline; Prettier format of src/tests/tools in one commit; lint ratchet infra |
| 1 | neutral | A tooling (gate command, delete one-off tools, test budget = time only, split mega cases, scripts); B sim dead code + test fixtures out of SimWorld + shared helpers + comment history; C split InfectedSystem; D render dead code + GameView/Hud split + QA hooks from outside + EntityCache/restoreEpoch |
| 2 | neutral (except tiers) | E LevelController interface + registry + move level code to `src/levels/LN` (first, alone); then F LevelRules (numbers) + lint ban; G acceptance targets single source + merge accept/threat + per-level receipts; H PopulationBudget + NavSet fan-out + derived world flags (storyLock, caps); I LevelPresentation + level-view registry + one objective tracker + one vehicle occupant store; J tiers: one gameplay simulation (LOW fingerprint must equal HIGH) |
| 3 | one re-baseline | K per-entity RNG, stable stagger keys, fair path queue, per-request A* search state, platform-identical math (Mac = Linux fingerprint; one deterministic trig/hypot path, no `Math.cos` vs `deterministicCos` split); L one steering core (merge steerL1/seek/Npcs.move). Then re-measure all levels |
| 4 | per level, measured | M one follower controller; N one boarding service; O unstick service + findClear; P relative timers + factory reset; Q encounter kit; R level set pieces (group B/C) into level packages via hooks; S trim mission-graph engine, one cinematic + one marker mechanism |
| 2b | after F2 + I | T contract consolidation (review M1–M5: controller methods instead of mission hooks, delete compat, ~12 hook concepts, one world.level binding, rules without level identity, district infra out of src/levels, lint selector); U infected context narrowing (M8: module-private scratch, narrow context types, no intra-package cycles); V progression + objective/marker policy through level packages (M6); W EntityCache gaps + AudioService/side maps (review minor) |
| 5 | review loop | Opus code reviews of the whole tree against this document; fix every major finding; repeat until clean |

## Known pre-existing failures (exist on b2c3f1e9, before the cleanup; not caused by refactors)
- `tests/qa/invariants/contract.test.ts` nightly: "L6/low/32: no seat (npc-sit)" (LOW-only seated pose without support) → tier-unification lane J.
- Native vehicle motion `l4-tank` LOW: hull-ground foot slide 18.3 cm (actors 358/219) → wave 3/4 steering + foot contact.
- qa:threat: L4-07 first attack 10.33 s (LOW standing courier), L8 SLOW_FOLLOWER 356/392 → follower controller (wave 4 M) / tier unification.
- L7-05 reach (bounded path 83 %): `step/corridor` minimum bounded-path reachable share 83.3 % < 90 % (passive policy). Surfaced on 2026-12-01 when the threat view adopted the bounded-path measurement (orchestrator decision); not a refactor regression.
- Mac vs Linux sim divergence (L4 low / L5 high / L8 high complete bot) → wave 3 platform-identical math.

## Wave-3 re-baseline: per-level bug-fix flags to make unconditional (review M4, lane T)
These `LevelRules` switches only gate fixes that would be right everywhere; at the wave-3 re-baseline make each
unconditional and delete the switch: `followers.corpseDetour`, `followers.corpsePathSearch`, `followers.sweptEscapeStep`,
`world.playerSupportWhenDisabled`, `contact.emergingSolid`, `contact.column`.

## Lane T outcome (contract consolidation, 2026-12-01)
- One decision home: `LevelSimHooks` (15 concepts, see src/levels/README.md); the controller keeps lifecycle, checkpoints,
  vehicles/interactions. One binding: `world.level` (`world.rules`, `world.hooks`; `DistrictWorld.level` while assembling).
  Compat layer deleted; typed accessors `lNOf(mission)`, `l7EncountersOf/l7DepartureOf/l10EncountersOf(world)`.
- District art contract (`src/render/districtArt.ts`): shared views read no level code (render/ui/audio count 0).
- Moved out of src/levels: districts + compositions + fairhavenCellar -> src/content; loader, continuity, lawnFire,
  barrierJoints, groundCoverRoads, placementClearance, layouts -> src/sim/district; missions.ts ->
  src/sim/missions/campaignMission.ts. Lint selector: shared folders may not import anything under src/levels.
- Open (counted by the ratchet, 3): `src/sim/world/DistrictWorld.ts` imports `src/levels/decor.ts` (per-district decor of
  L6/L7/L10: becomes a `layout.decor` hook or district art); `src/sim/world/SimWorld.ts` imports
  `src/levels/barricadeSlots.ts` (per-level rails + the L4 line: becomes a `layout` hook); `src/sim/district/continuity.ts`
  imports L2 data (`clearOfL2Script`: belongs to the L2 package / progression lane V).
- Open (M4, not done): `weather.nightExitFog` ('night-exit' anchor), `props.clearsGarageExit` ('garage-door'),
  `mega.arenaLeashM` ('cure-console') still name anchors in shared code -> anchor names into the rule data;
  `combat.megaArmour/megaAlwaysStaggers/megaStaggerFloorTicks/mountedGunShield` and `mega.finalePursuit` -> a Mega profile on
  the Mega data; `world.npcTableLevel` -> the package passes its civilian table. `src/content/districts/staticCollision.ts`
  imports L3/L5 level modules (content -> level dependency). `LevelCarryIn.aftermath` is still typed `L1Aftermath`
  (now from src/sim/district/continuity, no package cycle).
