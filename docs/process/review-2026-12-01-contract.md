# Review 2026-12-01: level-package contract on main 3c1e8408 (Opus, read-only)

Status: M1–M3 fixed, M5 mostly fixed by lane T (2026-12-01); M4 and the M5 leftovers are listed in cleanup-program.md. Each finding gets fixed in the lane named; the next review round re-checks.

## Major
- **M1 Mission hooks duplicate LevelController and depend on compat getters.** Mission-bound hooks forward to the
  controller via `world.missions?.lN` (19 reads inside src/levels; outside readers: Mission.l8 32, l9 39, l7Departure 16,
  l7Encounters 9). Fix: mission-bound hooks become optional LevelController methods (`world.missions?.controller?.x?.()`),
  world hooks become LevelWorldServices methods; packages reach their controller via a typed local accessor; delete
  `src/levels/missionCompat.ts` + `LN/compat.ts` when outside readers are gone.
- **M2 Hook soup (47 hooks, 38 single-implementer).** Duplicates: crewProtected≡ignoredByInfected; companionBoarding≡
  companionOverride; prepareLayouts≡districtLayout (+ destructionRollout). Consolidate to ~12 decision concepts:
  companionGoal, drivesActor('pose'|'move'|'all'), protection{untargeted,staysHuman,immune}, residency{…}, admitSpawn
  ('ok'|'defer'), contactPolicy, courierMode, mega policy on Mega data, layout prep, respawn, damage, sight.
- **M3 Four lookup bindings** (worldRules/missionRules/compositionRules/levelHooks) and paired fields
  (followers.missionSpeedClamp vs speedClamp; squad.routesSquad vs followers.routeFollowers). Fix: one
  `world.level: LevelPackage | null` resolved in loadComposition (fixtures set it); merge paired fields.
- **M4 Rules that encode level identity.** npcTableLevel, weather.nightExitFog ('night-exit'), props.clearsGarageExit
  ('garage-door'), followers.rejectedMomentumStep ('departure'), mega.arenaLeashM ('cure-console'), mega.finalePursuit
  (5 behaviours); enum values named after levels (FollowerTracking, catchUp); Mega/gun flags on the level instead of
  archetype data; per-level bug-fix flags (corpseDetour, corpsePathSearch, sweptEscapeStep, playerSupportWhenDisabled,
  emergingSolid, column) → make unconditional at the wave-3 re-baseline.
- **M5 Lint hole + package cycle.** destructionRollout.ts, barricadeSlots.ts, decor.ts in src/levels branch on levels and
  are imported by shared sim; src/levels also holds shared infra (districts, loader, continuity) that sim imports →
  cycle; contract carries L1Aftermath. Fix: per-level parts into LN packages; district infra to src/sim/district (or
  src/content); opaque carry-in; widen the lint selector.
- **M6 Unowned shared files:** objectiveText.ts (23), markerAnchor.ts (12), interaction.ts (4), progression
  (Campaign 7, cureSave 3, apply 2, arsenal 1, crossingHandover 1), world/types.ts GameStateSnapshot.l7/l8/l9 keys.
- **M7 Shared human brain named after L1** (InfectedState.l1, L1Brain ×38, sys.l1/l1Rng, 77 outside reads). Rename to
  HumanBrain / e.infected.human / sys.humanPerception / sys.humanRng; keep RNG label 'infected-l1'.
- **M8 InfectedSystem is a god object across files** (~45 public mutable fields incl. per-module scratch; 13/14
  modules take the whole `sys`; value-import cycles perception↔archetypeBrain, humanBrain→melee→bites→humanBrain,
  humanBrain→humanSearch→routing→humanBrain; perceive/courierStill misplaced; Perception.ts vs infected/perception.ts
  name clash). Fix: module-private scratch, narrow context types, move perceive/courierStill, rename glue to awareness.ts.

## Minor
- Encounter kit not yet the single implementation: gunfire copies in L2 (slot formula ×8) and L6; corpse copy in L8;
  medkits in L7; helpers split between kit/ and missionHelpers.ts; Survivors imports follower geometry from missions.
- Two ring searches with different trig (ringSearch Math.cos vs findClearPoint deterministicCos); L4 snap uses the
  non-deterministic one; ~12 hand-rolled ring loops remain (wave 3 K).
- Two `ticks()` (round vs ceil in data/actions/schema.ts), 32 inline Math.ceil(x*60); 479 inline hypot vs dist.
- isLiveInfected barely adopted (4 importers vs ~39 variants); "living or recovering" variant missing; sim-domain code in core.
- director.reserved absolute vs delta conventions; L10 re-implements SlotReservation (→ PopulationBudget).
- level.ts imports InfectedSpawn from the implementation (move type to ai/types.ts).
- Shared comments still name levels (Companion.ts:420/509/516, Npcs.ts:148-151, levelRules.ts:146).
- L8/hooks.ts lookoutCache module-level WeakMap outside checkpoint seams; stale after restore to an earlier tick
  (`world.tick - cached.tick < 30` negative → true). Real latent bug.
- EntityCache: delete/clear don't sync; set over a different owner skips onDrop; side maps outside the cache
  (VehicleView occupants/variants…, InteractionView occluder/lods, StaticCorpses identity, AudioService.individualVocals);
  EntityStore.replace() changes identity without an epoch bump (CureFront.ts:57).
