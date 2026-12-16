import { concealedAt } from '../targeting/concealment';
/**
 * The simulation's composition root: SimWorld owns one world's entity store, physics and every sim system, installs
 * them in their tick phases and is the object every system receives. It sits above all other sim packages (it imports
 * the systems; they only take `SimWorld` as a type), while sim/world keeps the leaf types and stores.
 */
import { SolidRegistry } from '../world/SolidRegistry';
import { Destruction } from '../destruction/Destruction';
import { cloneData } from '../../core/clone';
import { ChunkResidency } from '../world/ChunkResidency';
import { layoutTerrainChunks } from '../world/TerrainChunks';
import { TrapRescue } from '../steering/TrapRescue';
import { isWorldTier, type Tier } from '../../content/districts/types';
import { WeatherSystem } from '../weather/WeatherSystem';
import { LightPower } from '../lighting/LightPower';
import type { TownAftermath } from '../district/continuity';
import { ControlIntent } from '../entities/ControlIntent';
import { installCampaignNpcs, rebuildNpcNavigation } from './npcSystems';
import { Npcs } from '../npc/Npcs';
import { npcTable } from '../../data/npcs';
import { InfectedSystem } from '../ai/infected/InfectedSystem';
import { Mission } from '../missions/Mission';
import { isLevelId, levelPackage } from '../level/levelRegistry';
import { hooksOf, rulesOf, type LevelRules } from '../level/levelRules';
import type { LevelId, LevelPackage, LevelSimHooks, LevelWorldServices } from '../level/level';
import { sandboxMissionId, type AnyMissionDef, type SandboxMissionId } from '../missions/types';
import { Vehicles } from '../vehicles/Vehicles';
import { runScenarioSetup } from '../world/scenarioSetups';
import { survivor } from '../../data/survivor';
import { Combat } from '../combat/Combat';
import { MountedGun } from '../combat/MountedGun';
import { VehicleGun, type VehicleGunMount } from '../combat/VehicleGun';
import type { GunPlacement } from '../../data/minigun';
import { Interactables } from '../interact/Interactables';
import { Toys } from '../interact/Toys';
import { Hazards } from '../interact/Hazards';
import { Explosions } from '../combat/Explosions';
import { Pickups } from '../interact/Pickups';
import { Barricades } from '../interact/Barricades';
import { PropSystem } from '../interact/PropSystem';
import { Status } from '../status/Status';
import { Player } from '../entities/Player';
import { EventBus } from '../../core/EventBus';
import { SimPhase, TickSlot } from '../../core/SimPhase';
import { Rng } from '../../core/Rng';
import type { Lifecycle } from '../../core/Lifecycle';
import { DistrictWorld } from '../world/DistrictWorld';
import type { DistrictLayout, LevelComposition } from '../../content/districts/types';
import { loadScenarioDefinition, type InteractionPlacements } from '../district/loader';
import { Physics } from '../../physics/Physics';
import { SpatialHash } from '../spatial/SpatialHash';
import { EntityStore } from '../world/EntityStore';
import {
  emptyInput,
  type EntityFilter,
  type EntitySnapshot,
  type GameEvent,
  type GameStateSnapshot,
  type InputFrame,
  type ProgressionSystem,
  type Transform,
} from '../world/types';
import type { Difficulty } from '../progression/Campaign';
import { dHypot } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';
import { Followers } from '../followers/Followers';
import { Doors } from '../world/Doors';
import { Knockback } from '../combat/knockback';
import { prepareLevelLayouts } from '../level/prepareLevelLayouts';

/** Headless composition root: survivor gameplay and the preserved E01/E02 cube fixtures. */

export class SimWorld implements Lifecycle {
  readonly allyCallouts = { last: -1e9, lines: new Map<string, number>() };
  /** Debug modes the QA build sets (src/debug/Inspection.ts); all off for every normal game and bot run. */
  readonly debug = { /** Debug-only safety and targeting policy installed by src/debug. */ inspectionGhost: false, god: false };
  /** s178 campaign difficulty: 'simple' is byte-identical to the pre-difficulty sim; 'hard' turns auto-healing
   * and friendly fire on (set by applyCampaign from the campaign save, 'simple' for every bare fixture load). */
  difficulty: Difficulty = 'simple';
  /** Live protection ring from the last respawn. Derived on respawn, not restored from the discarded checkpoint. */
  respawnRing: { x: number; z: number; radius: number; until: number } | null = null;
  readonly physics = new Physics();
  readonly solids = new SolidRegistry(this);
  // The fixed-tick record contains only type/tick. Keep every logged record,
  // while avoiding structured serialization for this 60 Hz scalar variant.
  readonly events = new EventBus<GameEvent>(event => (event.type === 'sim.tick' ? { ...event } : cloneData(event)));
  readonly entities = new EntityStore();
  readonly spatial = new SpatialHash();
  /** Optional simulation services assembled by level composition. */
  readonly systems = {
    districts: null as DistrictWorld | null,
    chunks: null as ChunkResidency | null,
    player: null as Player | null,
    combat: null as Combat | null,
    infected: null as InfectedSystem | null,
    npcs: null as Npcs | null,
    interactables: null as Interactables | null,
    hazards: null as Hazards | null,
    props: null as PropSystem | null,
    missions: null as Mission | null,
    vehicles: null as Vehicles | null,
    progression: null as ProgressionSystem | null,
    aftermath: null as TownAftermath | null,
    toys: null as Toys | null,
    lightPower: null as LightPower | null,
    pickups: null as Pickups | null,
    explosions: null as Explosions | null,
    mountedGun: null as MountedGun | null,
    /** A roof minigun the driver of its vehicle fires (a vehicle weapon; see VehicleGun). */
    vehicleGun: null as VehicleGun | null,
    destruction: null as Destruction | null,
    weather: null as WeatherSystem | null,
    barricades: null as Barricades | null,
  };
  /** Decay is baked during loading, before its first objective can fire. */
  readonly preparedDistricts = new Map<number, DistrictWorld>();
  /** The follower controller (survivors, allies, escorts, companion, level followers). */
  readonly followers = new Followers(this);
  /** PO #15 pushable small props (dynamic Rapier bodies); null outside district compositions. */
  carriedSurvivors: readonly EntitySnapshot[] | undefined;
  /** World services a level installs before its Mission (encounters/departure, finale encounters); see LevelPackage.installWorld. */
  levelServices: Partial<Record<LevelId, LevelWorldServices>> = {};
  /** Scenario setup boundary for systems that are required by a fixture. */
  requireCombat(): Combat {
    if (!this.systems.combat) throw new Error('This scenario needs combat');
    return this.systems.combat;
  }
  /** Scenario setup boundary for fixtures that tune the infected director. */
  requireInfected(): InfectedSystem {
    if (!this.systems.infected) throw new Error('This scenario needs infected');
    return this.systems.infected;
  }
  /** Places the mounted rotary minigun (needs combat); a second call replaces the first and keeps nothing of its heat. */
  installMountedGun(placement: GunPlacement): MountedGun {
    if (!this.systems.combat) throw new Error('The mounted gun needs combat');
    return (this.systems.mountedGun = new MountedGun(this, placement));
  }
  /** Bolts a driver-fired minigun onto a vehicle (needs combat); a second call replaces the first. */
  installVehicleGun(carId: number, mount: VehicleGunMount): VehicleGun {
    if (!this.systems.combat) throw new Error('The vehicle gun needs combat');
    return (this.systems.vehicleGun = new VehicleGun(this, carId, mount));
  }
  /** Borrowed input before controls resolve it; shared browser/headless bot policies use this. */
  get deviceInput(): InputFrame {
    return this.input;
  }
  get inputFrame(): InputFrame {
    return this.effectiveInput;
  }
  /** Attach a validated mission after scenario/composition assembly. */
  /** Trap-pocket safety net of the loaded mission (null without districts). */
  trapRescue: TrapRescue | null = null;
  private stopTrapRescue: (() => void) | null = null;
  loadMission(def: AnyMissionDef): Mission {
    if (!this.level) this.level = levelPackage(def.id) ?? null;
    const next = new Mission(this, def);
    this.systems.missions?.dispose();
    this.systems.missions = next;
    this.stopTrapRescue?.();
    this.stopTrapRescue = null;
    this.trapRescue = null;
    // Any objective anchor counts as a goal: a level whose last objective is unreachable on foot early (the cellar) must not strand-rescue the player.
    const goals = [...new Set(def.steps.map(s => s.anchor))].map(a => def.anchors[a]).filter(Boolean);
    if (this.systems.districts && goals.length) {
      const rescue = (this.trapRescue = new TrapRescue(this, goals));
      this.stopTrapRescue = this.events.on('sim.tick', () => rescue.update(), SimPhase.missions);
    }
    return next;
  }
  /** The sim clock starts at 1: tick 0 is never a real stamp, so 0 can mean "unset" in every tick field (src/core/ticks.ts). */
  tick = 1;
  seed = 1;
  private scenarioName: LevelId | SandboxMissionId | null = null;
  /**
   * The loaded level package, the one binding through which shared systems read a level (`rules`, `hooks`). It follows
   * `scenario` (loadScenario, loadComposition, and fixtures that pose as a level by setting `scenario`); a sandbox world
   * without a level takes the package of the level mission loaded into it.
   */
  level: LevelPackage | null = null;
  get scenario(): LevelId | SandboxMissionId | null {
    return this.scenarioName;
  }
  set scenario(name: LevelId | SandboxMissionId | null) {
    this.scenarioName = name;
    this.level = levelPackage(name) ?? null;
  }
  /** The loaded level's rules, else the defaults of a world without a level. */
  get rules(): LevelRules {
    return rulesOf(this.level);
  }
  /** The loaded level's decisions inside the shared systems (none without a level). */
  get hooks(): LevelSimHooks {
    return hooksOf(this.level);
  }
  previousPlayer: Transform | null = null;
  readonly controls = new ControlIntent(this);
  private effectiveInput = emptyInput();
  private input = emptyInput();
  /** Story beats (E19 PO UAT): while set, player input is replaced by `scripted` (or nothing); any press
   * (click, key, tap, move) marks `skip` for the beat owner to fast-forward. */
  storyLock: { scripted: InputFrame | null; skip: boolean } | null = null;
  /** Building doors standing open (src/sim/world/Doors.ts). */
  readonly doors = new Doors(this.events, () => this.tick);
  /** Authored shoves swept against cover, solids and the walk grid (src/sim/combat/knockback.ts). */
  readonly knockback = new Knockback(this);
  private storyHeld = false;
  private readonly drivingCombatInput = emptyInput();
  private scheme: import('../../core/InputFrame').Scheme = 'mouse-only';
  private rng: Rng | null = null;
  async init(): Promise<void> {
    await this.physics.init();
  }
  loadScenario(name: string, seed = 1): void {
    const definition = loadScenarioDefinition(name);
    if (!Number.isSafeInteger(seed)) throw new RangeError('Seed must be a safe integer');
    this.reset();
    this.seed = seed;
    this.scenario = isLevelId(name) ? name : sandboxMissionId(name);
    this.rng = new Rng(seed, 'fixture');
    this.systems.weather = new WeatherSystem(this, seed, definition.weatherTimeline);
    this.events.on('sim.tick', () => this.systems.weather?.update(), TickSlot.weather);
    this.physics.load(definition);
    this.entities.create({
      kind: 'player',
      archetype: definition.survivor ? 'player.survivor' : 'player.stub',
      transform: { ...this.physics.playerBody!.translation(), yaw: this.rng.next() * Math.PI * 2 },
      health: { current: 100, max: 100 },
      faction: 'survivor',
    });
    if (definition.survivor)
      this.systems.player = new Player(this.entities.get(1)!, this.physics, this.events, () => this.difficulty === 'hard');
    this.previousPlayer = { ...this.entities.get(1)!.transform };
    this.spatial.set(1, definition.player.x, definition.player.z);
    if (this.systems.player) this.systems.interactables = new Interactables(this);
    if (definition.combat) this.systems.combat = new Combat(this, definition);
    if (this.systems.player) this.systems.hazards = new Hazards(this);
    if (this.systems.player) this.systems.explosions = new Explosions(this);
    if (this.systems.player) this.systems.pickups = new Pickups(this);
    if (this.systems.player) this.systems.barricades = new Barricades(this);
    if (definition.survivor) this.systems.vehicles = new Vehicles(this);
    if (this.systems.player) {
      this.systems.lightPower = new LightPower(this);
      this.events.on('sim.tick', () => this.systems.lightPower?.update(), SimPhase.input);
    }
    this.registerInputHandlers();
    this.events.on('sim.tick', () => this.systems.combat?.effects.moveListeners(), SimPhase.ai);
    if (definition.infected) {
      this.systems.infected = new InfectedSystem(this, definition);
      this.events.on('sim.tick', () => this.systems.infected!.update(), SimPhase.ai);
    }
    if (definition.infected) {
      this.systems.npcs = new Npcs(this);
      this.events.on('sim.tick', () => this.systems.npcs?.update(), SimPhase.ai);
      if (definition.npcs) {
        this.systems.npcs.configure(npcTable(definition.npcs.level ?? 1), definition.npcs.ambient);
        if (definition.npcs.companion) this.systems.npcs.companion.spawn();
      }
    }
    this.placeInteractions(definition);
    if (definition.physicsProps) {
      this.systems.props = new PropSystem(this);
      for (const [i, p] of definition.physicsProps.entries())
        this.systems.props.spawn({
          id: `fixture-${i}`,
          assetId: p.assetId,
          position: [p.x, 0, p.z],
          yaw: p.yaw ?? 0,
          scale: [1, 1, 1],
          minTier: 0,
          maxTier: 5,
          allowRoad: true,
          lightGroup: '',
          visualAabb: { min: [0, 0, 0], max: [1, 1, 1] },
        });
      this.systems.props.settle();
      this.events.on('sim.tick', () => this.systems.props?.prePhysics(), SimPhase.ai);
      this.events.on('sim.tick', () => this.systems.props?.postPhysics(), SimPhase.physics);
    }
    for (const slot of definition.barricadeSlots ?? []) this.systems.barricades!.spawn(slot);
    this.registerPhysicsHandlers();
    runScenarioSetup(this, name);
    this.events.emit({ tick: 0, type: 'scenario.loaded', name, seed });
  }
  /** Scenario tick handlers of the input and intent phases: story-lock input, vehicles, combat intent and the courier's pre-physics step. */
  private registerInputHandlers(): void {
    this.events.on(
      'sim.tick',
      () => {
        let raw = this.input;
        // A press is an edge: a key or stick already held when the beat starts (walking into it) does not skip it.
        const pressed =
          raw.left.down ||
          raw.right.down ||
          raw.interact ||
          raw.pause ||
          !!raw.moveTarget ||
          !!raw.attackTarget ||
          dHypot(raw.move.x, raw.move.z) > 0.5;
        const press = pressed && !this.storyHeld;
        this.storyHeld = pressed;
        if (this.storyLock) {
          if (press) this.storyLock.skip = true;
          raw = this.storyLock.scripted ?? emptyInput();
        }
        if (this.entities.get(1)!.pendingAdmission) raw = emptyInput();
        const resolved = this.controls.resolve(raw),
          frame = this.systems.mountedGun?.intent(raw, resolved) ?? resolved;
        this.effectiveInput = this.systems.vehicles?.bicycle.filter(frame) ?? frame;
      },
      SimPhase.input,
    );
    this.events.on('sim.tick', () => this.systems.vehicles?.prePhysics(this.effectiveInput, this.scheme), SimPhase.input);
    this.events.on(
      'sim.tick',
      () => {
        const input = this.effectiveInput;
        if (this.hooks.infected?.struggle?.(this, input.interact || input.left.down || input.right.down)) return;
        if (this.systems.combat && !this.systems.mountedGun?.mounted) this.systems.combat.prepareIntent(input);
      },
      SimPhase.input,
    );
    this.events.on(
      'sim.tick',
      () => {
        const body = this.physics.playerBody!;
        const player = this.entities.get(1)!;
        if (player.pendingAdmission) {
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setTranslation(player.transform, true);
          return;
        }
        if (this.systems.vehicles?.active != null || this.systems.mountedGun?.mounted || this.systems.player?.prepareMotor(this.tick))
          return;
        if (this.systems.player) {
          Object.assign(this.previousPlayer!, player.transform);
          this.systems.player.locomotion.speedScale =
            this.systems.player.progressionSpeed *
            (this.systems.props?.pushSpeed(this.effectiveInput) ?? 1) *
            (this.systems.vehicles?.bicycle.speedScale ?? 1) *
            (this.systems.weather?.modifiers.playerSpeed ?? 1) *
            Status.speed(player) *
            (this.systems.combat?.effects.speedMultiplier ?? 1) *
            (this.systems.infected?.playerSpeedScale() ?? 1) *
            // Concealing cover (crops) slows the courier.
            (concealedAt(this, player.transform.x, player.transform.z) ? 0.85 : 1) *
            (player.speedBuff && this.tick < player.speedBuff.until ? player.speedBuff.multiplier : 1);
          this.systems.player.locomotion.cornerSlip = !(this.systems.vehicles?.bicycle.riding ?? false);
          this.systems.player.prePhysics(
            this.effectiveInput,
            this.tick,
            !Status.stunned(player, this.tick) && !(this.systems.infected?.playerPinned() ?? false),
          );
          return;
        }
        this.previousPlayer = { ...player.transform };
        // Deliberately only a cube input fixture, no survivor controller (E04).
        body.setLinvel({ x: this.effectiveInput.move.x * 5, y: body.linvel().y, z: this.effectiveInput.move.z * 5 }, true);
      },
      SimPhase.intent,
    );
  }
  /** Scenario tick handlers from physics to the solids commit: knockback slides, combat, missions-phase systems and the courier's post-physics step. */
  private registerPhysicsHandlers(): void {
    this.events.on('sim.tick', () => this.physics.update(), SimPhase.physics);
    this.events.on(
      'sim.tick',
      () => {
        for (const entity of this.entities.iterate()) if (entity.knockbackSlide) this.knockback.slide(entity);
      },
      TickSlot.knockback,
    );
    this.events.on(
      'sim.tick',
      () => {
        this.systems.vehicles?.postPhysics();
        this.systems.props?.clearArmoredHull();
        if (this.systems.combat) {
          if (!this.entities.get(1)!.pendingAdmission) {
            const position = this.physics.playerBody!.translation();
            Object.assign(this.entities.get(1)!.transform, position);
            this.spatial.set(1, position.x, position.z);
          }
          this.systems.infected?.props.update();
          this.systems.combat.update(
            this.systems.vehicles?.active != null || this.systems.mountedGun?.mounted ? this.drivingCombatInput : this.effectiveInput,
          );
          this.systems.mountedGun?.update();
          this.systems.vehicleGun?.update(this.effectiveInput, this.scheme);
        }
      },
      SimPhase.combat,
    );
    this.events.on(
      'sim.tick',
      () => {
        if (this.systems.player && !this.systems.player.entity.pendingAdmission)
          Object.assign(this.systems.player.entity.transform, this.physics.playerBody!.translation());
        this.systems.hazards?.update();
        this.systems.pickups?.update();
        this.systems.barricades?.update();
        this.systems.interactables?.update(this.effectiveInput);
      },
      SimPhase.missions,
    );
    this.events.on(
      'sim.tick',
      () => {
        if (
          this.entities.get(1)!.pendingAdmission ||
          this.systems.vehicles?.active != null ||
          this.systems.mountedGun?.mounted ||
          this.systems.player?.prepareMotor(this.tick)
        )
          return;
        if (this.systems.player) {
          this.systems.player.postPhysics(this.tick);
          this.spatial.set(1, this.systems.player.entity.transform.x, this.systems.player.entity.transform.z);
          return;
        }
        const p = this.physics.playerBody!.translation();
        Object.assign(this.entities.get(1)!.transform, p);
        this.spatial.set(1, p.x, p.z);
      },
      SimPhase.cleanup,
    );
    this.events.on('sim.tick', () => this.solids.commit(), TickSlot.solidsCommit);
  }
  /** E10 composition hook; missions/controllers continue to use their existing scenario lifecycle. */
  loadComposition(
    composition: LevelComposition,
    layouts: DistrictLayout[],
    seed = 1,
    aftermath: TownAftermath | null = null,
    carriedSurvivors?: readonly EntitySnapshot[],
    carriedCompanion?: EntitySnapshot,
    reservedIds?: readonly number[],
  ): void {
    const pkg = levelPackage(composition.id);
    const rules = rulesOf(pkg);
    const districts = new DistrictWorld(
      composition,
      pkg ? prepareLevelLayouts(pkg.id, layouts, aftermath) : layouts,
      seed,
    );
    this.loadScenario('survivor', seed);
    if (rules.world.reservesCarriedIds && carriedSurvivors) this.entities.reserveIds(carriedSurvivors.map(e => e.id));
    if (carriedCompanion) this.entities.reserveIds([carriedCompanion.id]);
    // The transport (APC + occupants) is restored after the dressed crossing has spawned its props; keep its IDs free.
    if (reservedIds?.length) this.entities.reserveIds(reservedIds);
    this.carriedSurvivors = carriedSurvivors;
    this.scenario = composition.id;
    this.systems.districts = districts;
    this.systems.aftermath = aftermath;
    this.systems.weather = new WeatherSystem(this, seed);
    this.systems.hazards?.installFieldFire();
    this.systems.lightPower?.install(districts);
    // Relative to the feet: a courier under a raised deck (finale platform) must not be lifted through it.
    this.systems.player!.locomotion.groundHeight = (x, z) =>
      this.systems.districts?.groundBelow(x, z, (this.entities.get(1)?.transform.y ?? 0.7) - 0.7) ?? 0;
    this.systems.interactables!.nav = districts.nav;
    const { min, max } = districts.nav;
    // Respect the authored floor at load; relative grounding can then keep bodies below overhead decks.
    const spawnY = districts.playerStartHeight + survivor.height / 2 + 0.005;
    this.physics.load({
      name: composition.id,
      survivor: true,
      ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
      player: { x: districts.playerStart[0], y: spawnY, z: districts.playerStart[1] },
    });
    Object.assign(this.entities.get(1)!.transform, { x: districts.playerStart[0], y: spawnY, z: districts.playerStart[1] });
    this.previousPlayer = { ...this.entities.get(1)!.transform };
    this.systems.player!.setCheckpoint(this.entities.get(1)!.transform);
    this.spatial.set(1, districts.playerStart[0], districts.playerStart[1]);
    const streamed = districts.districts.find(d => d.layout.terrainChunks?.length);
    if (streamed) {
      this.systems.chunks = new ChunkResidency(
        this,
        layoutTerrainChunks(streamed.layout, streamed.origin),
        streamed.layout.terrainChunks![0].size,
      );
      this.systems.chunks.update();
      this.events.on('sim.tick', () => this.systems.chunks?.update(), TickSlot.chunks);
    } else {
      for (const d of districts.districts)
        for (const aabb of d.decay.colliders.map(c => c.aabb).concat(d.blockers)) this.physics.addStatic(aabb, d.origin);
    }
    // The authored perimeter is a level invariant, including empty outer
    // verges beyond the streamed art tiles. It must not unload with a chunk.
    for (const boundary of districts.boundaries) this.physics.addStatic(boundary, [0, 0]);
    this.systems.props = new PropSystem(this);
    this.systems.props.install(
      districts,
      this.systems.aftermath?.props.filter(p => districts.districts.some(d => d.pushables.some(q => `${d.id}/${q.id}` === p.id))),
      // Fresh assembly: carried poses from an earlier level pass the road reset and the set-piece exclusions (PO 2026-12-16:
      // an L1 bench carried onto the L2 fire engine's apron held the truck). Only rebuilds keep gameplay poses as they are.
      false,
    );
    this.events.on('sim.tick', () => this.systems.props?.prePhysics(), SimPhase.ai);
    this.events.on('sim.tick', () => this.systems.props?.postPhysics(), SimPhase.physics);
    this.physics.world!.step();
    for (const d of districts.districts) {
      this.placeInteractions(d.gameplay.interactions ?? {}, d.origin);
    }
    for (const slot of districts.level?.hooks?.layout?.barricades?.slots?.(districts) ?? []) this.systems.barricades!.spawn(slot);
    for (const d of districts.districts)
      for (const slot of d.gameplay.barricades ?? [])
        this.systems.barricades!.spawn({
          ...slot,
          a: { x: slot.a.x + d.origin[0], z: slot.a.z + d.origin[1] },
          b: { x: slot.b.x + d.origin[0], z: slot.b.z + d.origin[1] },
        });
    installCampaignNpcs(this, { aftermath, carriedSurvivors, carriedCompanion });
    if (districts.districts.some(d => d.decay.placements.some(p => p.destruction))) {
      this.systems.destruction = new Destruction(this);
      this.events.on('sim.tick', () => this.systems.destruction?.update(), TickSlot.destruction);
    }
    pkg?.installWorld?.(this, { aftermath, carriedSurvivors, carriedCompanion });
    if (districts.level?.installToys) {
      this.systems.toys = new Toys(this);
      this.systems.toys.install(districts.level.installToys);
      this.events.on('sim.tick', () => this.systems.toys?.update(), SimPhase.missions);
    }
    if (this.systems.aftermath && this.systems.toys) this.systems.toys.carryOver(this.systems.aftermath);
    this.events.on(
      'sim.tick',
      () => {
        if (this.tick % 60 !== 0 || this.debug.inspectionGhost || worldFlag(this, 'hostilesCalmed')) return;
        const player = this.entities.get(1)!;
        for (const fire of this.systems.districts!.fires)
          if ((player.transform.x - fire.x) ** 2 + (player.transform.z - fire.z) ** 2 <= fire.radius ** 2)
            this.systems.player!.damage(fire.damagePerSecond, this.tick);
      },
      SimPhase.combat,
    );
  }
  /** Scripted encounters use the loaded town colliders, never the fixture arena grid. */
  enableInfected(): void {
    if (this.systems.infected || !this.systems.districts) return;
    const { min, max } = this.systems.districts.nav;
    const walls =
      this.systems.chunks?.walls ??
      this.systems.districts.districts.flatMap(d =>
        d.decay.colliders
          .filter(c => !c.walkable)
          .map(c => c.aabb)
          .concat(d.blockers)
          .map(a => ({
            ...(a.navBlocker ? { navBlocker: true } : {}),
            ...(a.navOnly ? { navOnly: true } : {}),
            ...(a.navFootprint
              ? { navFootprint: { ...a.navFootprint, x: a.navFootprint.x + d.origin[0], z: a.navFootprint.z + d.origin[1] } }
              : {}),
            y: (a.min[1] + a.max[1]) / 2,
            halfY: (a.max[1] - a.min[1]) / 2,
            x: (a.min[0] + a.max[0]) / 2 + d.origin[0],
            z: (a.min[2] + a.max[2]) / 2 + d.origin[1],
            halfX: (a.max[0] - a.min[0]) / 2,
            halfZ: (a.max[2] - a.min[2]) / 2,
          })),
      );
    if (this.systems.combat) {
      (this.systems.combat.query.walls as import('../combat/HitQuery').CoverWall[]).push(
        ...walls.filter(w => !(w as { navOnly?: boolean }).navOnly),
      );
      this.systems.combat.query.invalidate();
    }
    this.systems.infected = new InfectedSystem(
      this,
      {
        name: 'districts',
        infected: true,
        ground: this.systems.chunks?.bounds() ?? {
          width: max[0] - min[0],
          depth: max[1] - min[1],
          center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 },
        },
        player: this.entities.get(1)!.transform,
        walls: this.systems.chunks?.walls ?? walls,
      },
      this.systems.chunks ? (x, z) => this.systems.chunks!.resident(x, z) : null,
    );
    this.systems.infected.population.levelCap = 15;
    this.events.on('sim.tick', () => this.systems.infected!.update(), SimPhase.ai);
  }
  /** Mission script integration: rebuild decay collision/nav once on a tier change. */
  setTier(tier: Tier): void {
    if (!isWorldTier(tier)) throw new RangeError('Tier must be W0…W6');
    const previous = this.systems.districts;
    if (!previous || previous.composition.tier === tier) return;
    const next =
      this.preparedDistricts.get(tier) ??
      new DistrictWorld(
        { ...previous.composition, tier },
        previous.districts.map(d => d.layout),
        this.seed,
      );
    this.systems.districts = next;
    this.systems.lightPower?.install(next);
    const { min, max } = next.nav,
      player = this.entities.get(1)!,
      props = this.systems.props?.snapshot();
    this.physics.load({
      name: next.composition.id,
      survivor: true,
      ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
      player: player.transform,
    });
    for (const d of next.districts)
      for (const aabb of d.decay.colliders.map(c => c.aabb).concat(d.blockers)) this.physics.addStatic(aabb, d.origin);
    for (const boundary of next.boundaries) this.physics.addStatic(boundary, [0, 0]);
    this.systems.props?.install(next, props, true);
    this.systems.vehicles?.rebuild(true);
    this.systems.hazards?.debris.reset(true);
    this.systems.explosions?.reset(true);
    this.systems.interactables?.rebuildBlockers(next.nav, true);
    this.systems.barricades?.rebuild();
    this.systems.missions?.rebuildGates();
    this.systems.player!.locomotion.reset();
    this.physics.world!.step();
    rebuildNpcNavigation(this);
    this.systems.destruction?.rebuild(true);
  }
  setInput(patch: Partial<InputFrame>): void {
    const next = { ...this.input, ...structuredClone(patch) };
    for (const vector of [next.move, next.aim, next.aimPoint, next.moveTarget])
      if (vector && (!Number.isFinite(vector.x) || !Number.isFinite(vector.z))) throw new RangeError('Input vectors must be finite');
    this.input = next;
  }
  /** World-space E11 gameplay placements. Static Blender geometry remains owned by E10. */
  private placeInteractions(data: InteractionPlacements, origin: [number, number] = [0, 0]): void {
    const pos = (p: { x: number; z: number }) => ({ x: p.x + origin[0], z: p.z + origin[1] });
    for (const d of data.devices ?? []) this.systems.interactables!.spawn(d.kind, pos(d.position), d.options);
    for (const h of data.hazards ?? []) this.systems.hazards!.spawn(h.kind, pos(h.position), h.options);
    for (const p of data.pickups ?? []) this.systems.pickups!.spawn(p.kind, pos(p.position), p.item);
  }
  /** Device frames are borrowed for this tick; snapshots are independently copied. */
  applyInput(frame: InputFrame, scheme: import('../../core/InputFrame').Scheme): void {
    this.input = frame;
    this.scheme = scheme;
  }
  clearInput(): void {
    this.controls.reset();
    this.effectiveInput = emptyInput();
    this.input = emptyInput();
    this.scheme = 'mouse-only';
  }
  update(): void {
    if (!this.scenario) return;
    if (this.systems.missions?.state.phase === 'cinematic') {
      this.systems.missions.advanceCinematic(this.input);
      return;
    }
    if (this.systems.missions && this.systems.missions.state.phase !== 'playing') return;
    this.events.emit({ type: 'sim.tick', tick: ++this.tick });
    // Retained ash is fixed even if a later movement system writes to its body.
    for (const e of this.entities.iterate())
      if (e.ashDeath) {
        const a = e.ashDeath,
          t = e.transform;
        a.x ??= t.x;
        a.y ??= t.y;
        a.z ??= t.z;
        a.yaw ??= t.yaw;
        if (t.x !== a.x || t.y !== a.y || t.z !== a.z || t.yaw !== a.yaw) {
          t.x = a.x;
          t.y = a.y;
          t.z = a.z;
          t.yaw = a.yaw;
          this.spatial.set(e.id, t.x, t.z);
        }
        delete e.knockbackSlide;
        delete e.corpseBlast;
        delete e.corpseThrown;
      }
  }
  getEntity(id: number): EntitySnapshot | null {
    return structuredClone(this.entities.get(id) ?? null);
  }
  query(filter: EntityFilter): EntitySnapshot[] {
    const nearby = filter.within ? new Set(this.spatial.query(filter.within)) : null;
    return structuredClone(
      this.entities
        .values()
        .filter(
          e =>
            (!filter.detectable || !e.infected?.hidden) &&
            (!filter.kind || e.kind === filter.kind) &&
            (!filter.archetype || e.archetype === filter.archetype) &&
            (!nearby || nearby.has(e.id)),
        ),
    );
  }
  getState(): GameStateSnapshot {
    const entities = this.query({});
    const controls = this.controls.snapshot();
    return {
      ...(this.systems.destruction ? { destruction: this.systems.destruction.snapshot() } : {}),
      collision: this.solids.snapshot(),
      ...(this.systems.chunks ? { chunks: this.systems.chunks.snapshot(), chunkResidency: this.systems.chunks.stats() } : {}),
      ...this.systems.missions?.controller?.stateSnapshot?.(),
      ...Object.assign({}, ...Object.values(this.levelServices).map(services => services.stateSnapshot())),
      weather: this.systems.weather?.snapshot() ?? null,
      ...(controls ? { controls } : {}),
      ...(this.systems.infected ? { ai: structuredClone(this.systems.infected.snapshot()) } : {}),
      ...(entities.some(e => e.interactable || e.hazard || (e.pickup && 'kind' in e.pickup) || e.destructible)
        ? {
            interactions: {
              activeId: this.systems.interactables?.activeId ?? null,
              debris: this.systems.hazards?.debris.snapshot() ?? [],
              hazards: this.systems.hazards?.snapshot() ?? null,
            },
          }
        : {}),
      ...(this.systems.combat ? { combat: structuredClone(this.systems.combat.snapshot()) } : {}),
      ...(this.systems.props?.items.length ? { props: this.systems.props.snapshot() } : {}),
      tick: this.tick,
      input: { scheme: this.scheme, frame: structuredClone(this.input) },
      seed: this.seed,
      scenario: this.scenario,
      player: this.getEntity(1),
      entities,
      mission: structuredClone(this.systems.missions?.state ?? null),
      progression: this.systems.progression?.snapshot() ?? null,
      rng: this.rng ? [this.rng.snapshot()] : [],
      perf: {
        entities: this.entities.size,
        bodies: this.physics.bodyCount,
        colliders: this.physics.colliderCount,
        listeners: this.events.listenerCount,
      },
    };
  }
  reset(): void {
    this.allyCallouts.last = -1e9;
    this.allyCallouts.lines.clear();
    this.solids.reset();
    // Reachability belongs to the departing mission's grid, including during the next level's pickup assembly.
    this.stopTrapRescue?.();
    this.stopTrapRescue = null;
    this.trapRescue = null;
    this.systems.chunks?.dispose();
    this.systems.chunks = null;
    this.debug.inspectionGhost = false;
    this.debug.god = false;
    this.systems.weather = null;
    this.systems.lightPower = null;
    this.difficulty = 'simple';
    this.respawnRing = null;
    this.systems.vehicles?.dispose();
    this.systems.vehicles = null;
    this.carriedSurvivors = undefined;
    for (const service of Object.values(this.levelServices)) service.dispose?.();
    this.levelServices = {};
    this.systems.mountedGun = null;
    this.systems.vehicleGun = null;
    this.storyLock = null;
    this.systems.missions?.dispose();
    this.systems.missions = null;
    this.systems.progression = null;
    this.systems.infected = null;
    this.systems.npcs = null;
    this.systems.pickups = null;
    this.systems.hazards = null;
    this.systems.explosions = null;
    this.systems.props = null;
    this.systems.destruction = null;
    this.systems.barricades = null;
    this.systems.toys = null;
    this.systems.interactables = null;
    this.systems.combat = null;
    this.systems.player = null;
    this.physics.reset();
    this.entities.reset();
    this.spatial.reset();
    this.events.reset();
    this.preparedDistricts.clear();
    this.tick = 1;
    this.systems.districts = null;
    this.systems.aftermath = null;
    this.scenario = null;
    this.previousPlayer = null;
    this.rng = null;
    this.clearInput();
    this.doors.opened.clear();
  }
  dispose(): void {
    this.reset();
  }
}
