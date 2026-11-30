/**
 * Infected crowd facade. Owns the shared state (pool, active list, nav grids, budgets, RNG streams), wires event
 * subscriptions in the constructor and runs the per-tick pipeline in `update()`. The behaviour lives in the modules of
 * this folder, which take the system as their first argument; fields are therefore shared with them, and callers
 * outside src/sim/ai/infected use only the methods.
 */
import { catalog as actionCatalog, mountedActions } from '../../../data/actions/catalog';
import { l3BaseCollision } from '../../../levels/L3/collision';
import { regularInfectedModels } from '../../../data/crowdAppearance';
import { installAgentMotion } from '../../locomotion/AgentMotion';
import { installCharacterSeparation } from '../CharacterSeparation';
import { type InfectedSpecialMove, validateInfected } from '../../../data/infected';
import { isOutbreakDistrict } from '../../../levels/districts/types';
import type { HumanTargetQuery } from '../../outbreak/types';
import { Perception } from '../Perception';
import { Rng } from '../../../core/Rng';
import type { SimWorld } from '../../world/SimWorld';
import type { EntitySnapshot } from '../../world/types';
import type { ScenarioDefinition } from '../../../levels/loader';
import { DistrictNavigation } from '../DistrictNavigation';
import { inCorn } from '../../../levels/L10/farm';
import { AlphaSupportMoves } from '../AlphaSupportMoves';
import { PropThrows } from '../PropThrows';
import { SpawnDirector } from '../SpawnDirector';
import { NavGrid } from '../NavGrid';
import type { InfectedState } from '../types';
import { perchFor, spawn, release, settle, settleBodies, type InfectedSpawn } from './pool';
import { provoke, hearNoise, alert, pursueTarget, noticeDuringApproach, partyMember, perceiveTargets } from './perception';
import { heldOrDead, pursuitOrVault, farCrowdSlot, followScript, roarOrPinHold, l10HangarBoundary, obstacleOf } from './gates';
import { updateArchetype, attackObstacle } from './archetypeBrain';
import { barricadeDamage } from './melee';
import { depenetrate, down, loseLeg, hitFlock } from './bodies';
import { configureHumanBrain, updateHuman, l1PrepareForecourt } from './humanBrain';
import { rush, press, distraction, holding } from './humanSearch';
import {
  startSpecial,
  specialHit,
  finishSpecial,
  cancelSpecial,
  updateSpecial,
  releasePin,
  playerPinned,
  struggleLion,
  playerSpeedScale,
} from './specials';
import { seek } from './routing';
export { type InfectedSpawn } from './pool';
export { heightRouteWaypoint } from './routing';

/** Fixed-step infected brain. Entities and path storage are prewarmed and reused, without Rapier bodies. */
export class InfectedSystem {
  gore: 'Full' | 'Reduced' | 'Off' = 'Full';
  navigation: DistrictNavigation;
  readonly props: PropThrows;
  readonly alphaSupport: AlphaSupportMoves;
  readonly director: SpawnDirector;
  nav: NavGrid;
  admissionNav?: NavGrid;
  /** L4 only: the walk grid baked for wide bodies (brute, butcher: radius .6). The admission grid (clearance .35) still offers 1 m alleys
   * that these bodies cannot enter; routing them there left them standing at the first wall (nightly war-waves, r37). */
  wideNav?: NavGrid;
  /** Wide-body searches run on their own per-tick allowance so they neither starve nor are starved by the shared `budget`. */
  wideBudget = 0;
  /** Infected steering, separation and impulses share this collision registry. Humans retain `nav`. */
  get infectedNav(): NavGrid {
    return this.admissionNav ?? this.nav;
  }
  /** L6 may seal crowd-only service-lane edges for infected while keeping the escort grid open. */
  setInfectedWalls(walls: readonly NonNullable<ScenarioDefinition['walls']>[number][]): void {
    const nav = this.nav;
    this.admissionNav = new NavGrid(nav.ground, walls, nav.clearance, nav.center, nav.mask, nav.cellSize);
    this.admissionNav.movementCost = nav.movementCost;
    this.navigation = new DistrictNavigation({ ...this.definition, walls: [...walls] }, this.admissionNav);
    for (const [id, wall] of this.world.props?.navWalls ?? []) {
      this.admissionNav.setBlocker(id, wall, true);
      for (const district of this.navigation.districts) district.grid.setBlocker(id, wall, true);
    }
    for (const wall of this.world.interactables?.walls ?? [])
      if (wall.entityId !== undefined) {
        this.admissionNav.setBlocker(wall.entityId, wall, true);
        for (const district of this.navigation.districts) district.grid.setBlocker(wall.entityId, wall, true);
      }
  }
  /** A closable L6 hatch changes infected routing/collision but leaves the friendly escort floor connected. */
  setInfectedBlocker(id: number, wall: NonNullable<ScenarioDefinition['walls']>[number], blocked: boolean): void {
    this.infectedNav.setBlocker(id, wall, blocked);
    for (const district of this.navigation.districts) district.grid.setBlocker(id, wall, blocked);
    for (const entity of this.active) {
      entity.infected!.goal = -1;
      entity.infected!.path.length = 0;
      if (entity.infected!.l1) entity.infected!.l1.directTick = -1;
    }
  }
  excludeInfected(walls: readonly import('../../combat/HitQuery').CoverWall[]): void {
    const n = this.nav;
    this.admissionNav = n.withClearance(['L1', 'L2', 'L4'].includes(this.world.scenario ?? '') ? 0.35 : n.clearance);
    for (const [i, wall] of walls.entries()) this.admissionNav.setBlocker(910_300 + i, wall, true);
    if (this.world.scenario === 'L4') {
      this.wideNav = n.withClearance(0.7);
      for (const [i, wall] of walls.entries()) this.wideNav.setBlocker(910_300 + i, wall, true);
    }
    this.navigation = new DistrictNavigation(
      {
        name: 'infected-admission',
        ground: n.ground,
        player: this.world.entities.get(1)!.transform,
        walls: [...n.walls, ...walls],
        navigation: this.navigation.districts.map(d => d.definition),
      },
      this.admissionNav,
    );
  }
  readonly rng: Rng;
  readonly active: EntitySnapshot[] = [];
  readonly pool: EntitySnapshot[] = [];
  readonly spawnModelCounts = new Map<string, number>(regularInfectedModels.map(model => [model, 0]));
  readonly counters = { allocated: 0, reused: 0, released: 0 };
  readonly perches: NonNullable<ScenarioDefinition['perches']>;
  readonly crowd: { transform: EntitySnapshot['transform']; radius: number }[] = [];
  readonly neighbors: number[] = [];
  readonly physicalNeighbors: number[] = [];
  readonly physicalQuery = { x: 0, z: 0, r: 4 };
  readonly physicalDirection = { x: 0, z: 0 };
  readonly physicalOrigin = { x: 0, z: 0 };
  readonly barricades: EntitySnapshot[] = [];
  readonly query = { x: 0, z: 0, r: 2 };
  readonly hearing: Perception;
  sequence = 0;
  l3HumanSpawns = 0;
  budget = 0;
  routes = 0;
  readonly forecourtPursuers = new Set<number>();
  forecourt: { x: number; z: number } | null = null;
  readonly lureTarget = { x: 0, z: 0 };
  readonly waypoint = { x: 0, z: 0 };
  constructor(
    readonly world: SimWorld,
    readonly definition: ScenarioDefinition,
    mask: NavGrid['mask'] = null,
  ) {
    this.hearing = new Perception(world);
    this.perches = definition.perches ?? [];
    installCharacterSeparation(world);
    installAgentMotion(world);
    validateInfected();
    this.rng = new Rng(world.seed, 'infected');
    this.nav = new NavGrid(
      definition.ground,
      definition.walls ?? [],
      definition.navigationClearance ?? 0.65,
      definition.ground.center,
      mask,
    );
    this.navigation = new DistrictNavigation(definition, this.infectedNav);
    if (world.scenario === 'L3') this.excludeInfected(l3BaseCollision);
    // Grove porches and L4's posed convoy have body-clear passages that the
    // civilian/player bake closes. Regular infected route at their own radius.
    if (['L1', 'L2', 'L4'].includes(world.scenario ?? '')) this.excludeInfected([]);
    if (world.scenario === 'L10') {
      const cost = (x: number, z: number) => (inCorn(world, [x, z]) ? 1 / 0.85 : 1);
      this.nav.movementCost = cost;
      for (const district of this.navigation.districts) district.grid.movementCost = cost;
    }
    this.director = new SpawnDirector(this);
    if (world.scenario === 'L10') this.director.strict = true;
    this.props = new PropThrows(world);
    this.alphaSupport = new AlphaSupportMoves(this);
    for (let i = 0; i < 350; i++) {
      const brain: InfectedState = {
        state: 'idle',
        pathGrid: -1,
        grabNextTick: 0,
        combo: 0,
        targetId: 0,
        activeUntil: 0,
        speed: 0,
        until: 0,
        cooldown: 0,
        attackId: 0,
        special: '',
        hidden: false,
        deadAt: -1,
        recoverAt: -1,
        downs: 0,
        revived: false,
        reviveUsed: false,
        legLost: false,
        detached: false,
        pack: 0,
        packIndex: 0,
        birds: 0,
        birdPositions: new Array(60).fill(0),
        birdAlive: new Array(20).fill(0),
        scatterUntil: 0,
        variant: '',
        path: [],
        pathIndex: 0,
        goal: -1,
        dx: 0,
        dz: 0,
        grabHits: 0,
        grabUntil: 0,
        grabX: 0,
        grabZ: 0,
        perched: false,
        staggerReady: 0,
      };
      this.pool.push({
        id: 0,
        kind: 'infected',
        archetype: '',
        faction: 'infected',
        health: { current: 0, max: 0 },
        transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
        infected: brain,
        combat: { radius: 0.35, armor: 0, shield: false, staggerUntil: 0, attacking: false, damageMultiplier: 1, statuses: [] },
      });
      this.counters.allocated++;
    }
    for (const [id, wall] of world.props?.navWalls ?? []) {
      this.nav.setBlocker(id, wall, true);
      this.admissionNav?.setBlocker(id, wall, true);
      this.wideNav?.setBlocker(id, wall, true);
      for (const d of this.navigation.districts) d.grid.setBlocker(id, wall, true);
    }
    for (const wall of world.interactables?.walls ?? [])
      if (wall.entityId !== undefined) {
        this.nav.setBlocker(wall.entityId, wall, true);
        this.admissionNav?.setBlocker(wall.entityId, wall, true);
        this.wideNav?.setBlocker(wall.entityId, wall, true);
        for (const d of this.navigation.districts) d.grid.setBlocker(wall.entityId, wall, true);
      }
    world.events.on('world.blocker.changed', event => {
      if (event.type !== 'world.blocker.changed') return;
      this.nav.setBlocker(event.id, event.wall, event.blocked);
      this.admissionNav?.setBlocker(event.id, event.wall, event.blocked);
      this.wideNav?.setBlocker(event.id, event.wall, event.blocked);
      for (const district of this.navigation.districts) district.grid.setBlocker(event.id, event.wall, event.blocked);
      for (const entity of this.active) {
        entity.infected!.goal = -1;
        entity.infected!.path.length = 0;
        if (entity.infected!.l1) entity.infected!.l1.directTick = -1;
        delete entity.infected!.birdMotion;
        delete entity.infected!.birdVertical;
      }
    });
    world.events.on('noise', event => {
      if (event.type === 'noise') hearNoise(this, event.position, event.radius, event.radius >= 25, event.sourceId);
    });
    world.events.on('outbreak.distraction', event => {
      if (event.type === 'outbreak.distraction') distraction(this, event);
    });
    if (/^L(?:[1-9]|10)$/.test(world.scenario ?? '') || world.districts?.districts.some(d => isOutbreakDistrict(d.id)))
      configureHumanBrain(this);
    world.events.on('combat.hit', event => {
      if (event.type !== 'combat.hit' || event.amount <= 0) return;
      const target = world.entities.get(event.targetId);
      if (target?.infected) {
        provoke(this, target, event.sourceId);
        target.infected.grabHits++;
        if (target.infected.arenaBoss && event.damageType === 'melee')
          target.infected.arenaBoss.shakeHits = (target.infected.arenaBoss.shakeHits ?? 0) + 1;
        const special = target.infected.specialAttack;
        if (
          target.infected.alphaType &&
          special &&
          ((special.move === 'alpha.roar' && special.stage === 'telegraph') ||
            (special.move === 'alpha.grab-human' && special.stage !== 'recovery' && event.damageType === 'bullet'))
        )
          cancelSpecial(this, target.id);
        const source = world.entities.get(event.sourceId);
        if (
          (target.archetype === 'infected.lion' || target.archetype === 'infected.lioness') &&
          target.infected.grabUntil > world.tick &&
          (source?.companion || source?.civilian?.ally)
        )
          releasePin(this, target);
        if ((target.infected.special === 'pin' || target.infected.alphaType === 'leaper') && target.infected.grabHits >= 2)
          releasePin(this, target);
      }
    });
    world.events.on('ally.attack', event => {
      if (event.type === 'ally.attack' && event.from) this.hearing.shot(event.sourceId);
    });
    world.events.on('combat.attack', event => {
      if (event.type !== 'combat.attack' || event.sourceId !== 1) return;
      if ((actionCatalog[event.actionId] ?? mountedActions[event.actionId])?.category === 'ranged') this.hearing.shot();
      for (const e of this.active)
        if (e.infected!.grabUntil > world.tick) {
          if (e.infected!.arenaBoss?.arena === 'monkey') continue;
          if (e.infected!.special === 'cling') e.infected!.grabUntil = 0;
          else if ((e.infected!.special === 'pin' || e.infected!.alphaType === 'leaper') && ++e.infected!.grabHits >= 2)
            releasePin(this, e);
        }
    });
  }

  /** The director validates the same authored perch that spawn will use. */
  perchFor(id: string, position: { x: number; z: number }, perched?: boolean): { x: number; z: number; y: number } | undefined {
    return perchFor(this, id, position, perched);
  }
  /** A conversion borrows the initialized record, then admits its existing
   * actor ID in Outbreak.rise; the temporary ID never needs a second position. */
  spawn(id: string, position: { x: number; y?: number; z: number }, opts: InfectedSpawn = {}, conversion = false): number {
    return spawn(this, id, position, opts, conversion);
  }
  release(entity: EntitySnapshot): void {
    return release(this, entity);
  }
  /** Keep the existing frozen death figure while returning its simulated slot to the replenishment pool. */
  settle(entity: EntitySnapshot): void {
    return settle(this, entity);
  }
  /** Hearing ignores facing; sight uses a 110° cone and collider line of sight. */
  noise(position: { x: number; z: number }, radius: number, loud = false, sourceId?: number): void {
    return hearNoise(this, position, radius, loud, sourceId);
  }
  alert(entity: EntitySnapshot): void {
    return alert(this, entity);
  }
  /** Mission-authored assaults can begin with actors outside perception range. Start an ordinary pursuit after their entrance route. */
  pursueTarget(id: number, targetId: number, focusBiasM?: number, authoredAssault = false): boolean {
    return pursueTarget(this, id, targetId, focusBiasM, authoredAssault);
  }
  /** One brain tick per active infected, in `active` order: pre-brain gates, pursuit/vault, far-crowd slot, script, perception,
   * special moves, roar/pin holds, then the L1 or archetype brain. Every phase returns true when it consumed the actor's tick. */
  update(): void {
    if (
      this.world.progression?.campaign?.world?.infectionCleared &&
      this.world.scenario !== 'L10' &&
      this.world.missions?.state.id !== 'L10'
    )
      for (const e of this.active) this.world.combat?.damage.cure(e);
    const courier = this.world.entities.get(1)!;
    // L9's authored roadblock cohort can issue several fresh scripted routes
    // together. Cap one tick's shared A* work lower there so the searches carry
    // their frontier across ticks instead of synchronously consuming a full
    // 2,000-cell budget during the convoy passage.
    this.budget = this.world.scenario === 'L9' ? 500 : 2000;
    this.wideBudget = 12000;
    this.routes = 0;
    this.director.update();
    this.approachParty.length = 0;
    if (!this.world.inspectionGhost)
      for (const human of this.world.entities.iterate()) {
        if (human.hidden || human.health.current <= 0 || human.infection || human.infected) continue;
        if (partyMember(human)) this.approachParty.push(human);
      }
    l1PrepareForecourt(this, courier.transform);
    this.barricades.length = 0;
    for (const e of this.world.entities.iterate()) if (e.kind === 'barricade' && e.health.current > 0) this.barricades.push(e);
    if (this.active.length > 20) this.navigation.flow(courier.transform, 1500);
    this.crowd.length = 0;
    for (const e of this.active) {
      if (e.pendingAdmission && e.health.current > 0) continue;
      this.world.solids.wrote(e, 'infected.update');
      const b = e.infected!;
      if (heldOrDead(this, e, b, courier)) continue;
      if (b.arenaCarrier && this.world.missions?.l8?.bosses.controlCarrier(e)) continue;
      if (b.arenaBoss && this.world.missions?.l8?.bosses.control(e)) continue;
      if (l10HangarBoundary(this, e, courier)) continue;
      if (pursuitOrVault(this, e, b)) continue;
      if (farCrowdSlot(this, e, b, courier)) continue;
      if (
        !b.specialAttack &&
        !e.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick) &&
        (this.world.tick + e.id) % 3 === 0 &&
        !e.emerging &&
        !b.perched &&
        !b.hidden &&
        b.grabUntil <= this.world.tick
      )
        depenetrate(this, e);
      noticeDuringApproach(this, e, courier);
      if (followScript(this, e, b)) continue;
      if (perceiveTargets(this, e, b)) continue;
      if (updateSpecial(this, e)) continue;
      if (roarOrPinHold(this, e, b)) continue;
      if (b.l1) updateHuman(this, e, b, b.l1);
      else updateArchetype(this, e, b);
    }
    settleBodies(this);
    // The player consumes borrowed transform references, never renderer state.
    for (const e of this.active) if (e.health.current > 0) this.crowd.push(obstacleOf(this, e));
    if (this.world.player) this.world.player.locomotion.crowd = this.crowd;
  }
  readonly hangarWaypoint = { x: 0, z: 0 };

  readonly approachParty: EntitySnapshot[] = [];

  /** Authored Alpha jobs reuse the ordinary, telegraphed E26 strike rather than forcing another type's special. */
  attackObstacle(sourceId: number, targetId: number): boolean {
    return attackObstacle(this, sourceId, targetId);
  }

  readonly obstacles = new WeakMap<EntitySnapshot, { transform: EntitySnapshot['transform']; radius: number }>();

  playerSpeedScale(): number {
    return playerSpeedScale(this);
  }
  releasePin(source: EntitySnapshot): void {
    return releasePin(this, source);
  }
  playerPinned(): boolean {
    return playerPinned(this);
  }
  /** L8 lion pins accept discrete struggle presses even while knockdown blocks attacks. */
  struggleLion(pressed: boolean): boolean {
    return struggleLion(this, pressed);
  }

  /** Id of the infected whose attack last struck the courier (lunge miss detection). */
  struck = 0;

  /**
   * PO "Infected recover": called by Damage on the hit that drops an infected to 0 HP. Returns the tick it gets up, or -1
   * when it is dead for good (explosives, a lethal burn, a bursting bloater, a crow flock, an already settled corpse).
   * The down time is a deterministic per-entity draw (seed, id, knockdown count) that never consumes a shared stream.
   */
  down(e: EntitySnapshot, permanent: boolean): number {
    return down(this, e, permanent);
  }

  /** Gameplay conversion is independent of gore; renderer reads only the detached flag. */
  loseLeg(id: number, gore: 'Full' | 'Reduced' | 'Off'): void {
    return loseLeg(this, id, gore);
  }
  /** Individual blast/cone/ray bird damage, with survivors scattered for five seconds. */
  hitFlock(
    e: EntitySnapshot,
    origin: { x: number; z: number },
    direction: { x: number; z: number },
    radius: number,
    spread: number,
  ): number {
    return hitFlock(this, e, origin, direction, radius, spread);
  }
  // ---- L1 v2 brain: vision and close hearing, closest human, chase/lunge/bite,
  // randomised search, wander, attracted by deliberate distractions, speed tiers. All randomness from `l1Rng`.
  /** Shared campaign vision, LOS blockers and human query; optional in isolated arenas. */
  l1: Perception | null = null;
  l1Rng: Rng | null = null;
  readonly tierStart = { frail: 0, average: 0, athletic: 0 };
  readonly tierCount = { frail: 0, average: 0, athletic: 0 };
  /** Enables the shared human brain for future spawns; native campaign compositions enable it automatically. */
  configureHumanBrain(humans?: HumanTargetQuery): Perception {
    return configureHumanBrain(this, humans);
  }

  /** Infected currently holding `civilianId` in a bite grab, or 0. Lane D freezes the victim while this is set. */
  holding(civilianId: number): number {
    return holding(this, civilianId);
  }
  /**
   * Sends an L1 infected running to a point, then searching around it until `untilTick` (distractions, accident exits,
   * director steering). Ignored while it chases or bites. `completeApproach` retains a finite authored entrance
   * through long street detours and herd headings; visible humans still take priority.
   */
  rush(id: number, point: { x: number; z: number }, untilTick: number, completeApproach = false): boolean {
    return rush(this, id, point, untilTick, completeApproach);
  }
  /** Director pressure: direct an arrival at a human, retaining its archetype's movement and attacks. */
  press(id: number, targetId: number, untilTick: number, focusBiasM?: number, authoredAssault = false): boolean {
    return press(this, id, targetId, untilTick, focusBiasM, authoredAssault);
  }

  /** Civilians (never the survivor) within 18 m of a point: wander drifts toward populated blocks. */
  readonly crowdAt = (x: number, z: number): number => {
    let count = 0;
    for (const h of this.l1!.humans.within({ x, z }, 18)) if (h.kind === 'civilian') count++;
    return count;
  };
  /** First 90 s after the accident exits: wander follows the "panic flow" toward the densest civilian blocks. */
  flowUntil = -1;
  flowTick = -1;
  readonly flowCells = new Map<number, { x: number; z: number; n: number }>();

  /** Preserve unique ids even after restoring entity records from a checkpoint. */
  nextAttackId(): number {
    return ++this.sequence;
  }
  /** L8 telegraphs share the monotonic infected attack identity and normal VFX event contract. */
  arenaAttackId(): number {
    return this.nextAttackId();
  }
  /** Rebase serialized timers when a checkpoint is restored at a later world tick. */
  restoreSpecialTimers(b: InfectedState, delta: number): void {
    if (b.arenaBoss?.scavengeProgress) b.arenaBoss.scavengeProgress.at += delta;
    if (b.arenaBoss?.approachProgress) b.arenaBoss.approachProgress.at += delta;
    if (b.arenaBoss?.motionProgress) b.arenaBoss.motionProgress.at += delta;
    if (b.arenaBoss?.hunt) b.arenaBoss.hunt.until += delta;
    if (b.arenaBoss?.traversal) b.arenaBoss.traversal.start += delta;
    if (b.arenaBoss) {
      b.arenaBoss.exposedUntil += delta;
      b.arenaBoss.readyAt += delta;
    }
    this.sequence = Math.max(this.sequence, b.attackId, b.specialAttack?.attackId ?? 0, b.roar?.attackId ?? 0);
    if (b.proximityNotice) b.proximityNotice.until += delta;
    if (b.alphaSpecialStarted !== undefined) b.alphaSpecialStarted += delta;
    if (b.pressureTarget) b.pressureTarget.until += delta;
    if (b.l8ShotRefreshAt !== undefined) b.l8ShotRefreshAt += delta;
    if (b.megaStaggerReady !== undefined) b.megaStaggerReady += delta;
    if (b.pipeBombReady !== undefined) b.pipeBombReady += delta;
    if (b.staggerReady !== undefined) b.staggerReady += delta;
    if (b.specialAttack?.grabReleaseTick !== undefined) b.specialAttack.grabReleaseTick += delta;
    if (b.roar) {
      b.roar.until += delta;
      if (b.roar.speedUntil !== undefined) b.roar.speedUntil += delta;
    }
    if (b.specialAttack?.projectile) {
      b.specialAttack.projectile.started += delta;
      if (b.specialAttack.projectile.physics) b.specialAttack.projectile.restoreVelocity = true;
    }
    for (const flight of b.specialAttack?.barrageProjectiles ?? []) {
      flight.started += delta;
      if (flight.physics) flight.restoreVelocity = true;
    }
    if (b.specialAttack?.barrageNextTick !== undefined) b.specialAttack.barrageNextTick += delta;
    if (b.specialAttack?.impactTick !== undefined) b.specialAttack.impactTick += delta;
    if (b.specialAttack?.obstructionUntil) b.specialAttack.obstructionUntil += delta;
    if (b.specialRecoveryUntil) b.specialRecoveryUntil += delta;
    if (b.specialCooldowns) for (const move of Object.keys(b.specialCooldowns) as InfectedSpecialMove[]) b.specialCooldowns[move]! += delta;
    const a = b.specialAttack;
    if (a) {
      a.startTick += delta;
      a.activeTick += delta;
      a.cooldownExpiry += delta;
      if (a.recoveryUntil) a.recoveryUntil += delta;
    }
  }
  /** The move resolver chooses a visible/last-seen target. This copies and locks its position. */
  startSpecial(
    sourceId: number,
    move: InfectedSpecialMove,
    target: { id: number; x: number; z: number },
    area: { x: number; z: number; radius: number; dx: number; dz: number },
    follower = false,
  ): boolean {
    return startSpecial(this, sourceId, move, target, area, follower);
  }

  /** Active resolvers call this before each target effect, never during the windup. */
  specialHit(sourceId: number, targetId: number): boolean {
    return specialHit(this, sourceId, targetId);
  }
  finishSpecial(sourceId: number): boolean {
    return finishSpecial(this, sourceId);
  }
  cancelSpecial(sourceId: number): void {
    return cancelSpecial(this, sourceId);
  }

  /** Stable test/debug surface, including RNG and pool/director counters needed for deterministic replay. */
  snapshot() {
    return {
      sequence: this.sequence,
      specials: this.active
        .filter(e => e.infected!.specialAttack || e.infected!.specialCooldowns)
        .map(e => ({
          sourceId: e.id,
          attack: structuredClone(e.infected!.specialAttack),
          cooldowns: { ...e.infected!.specialCooldowns },
          recoveryUntil: e.infected!.specialRecoveryUntil ?? 0,
        })),
      rng: this.rng.snapshot(),
      pool: { ...this.counters, available: this.pool.length },
      cap: this.director.cap,
      count: this.director.count,
      queued: this.director.queue.map(q => ({
        archetype: q.archetype,
        position: q.position,
        options: q.options,
        turning: q.turning ?? false,
      })),
      migrations: this.director.migrations.map(m => ({
        started: m.started,
        arrived: m.arrived,
        expectedSeconds: m.expectedSeconds,
        members: m.members,
      })),
    };
  }
  /** E26 uses the same authored attack damage when resolving barricades. */
  barricadeDamage(sourceId: number, base: number): number {
    return barricadeDamage(this, sourceId, base);
  }
  /**
   * L1 steering under the motion limits: straight when the goal is in clear view (re-checked every 6 ticks or when the
   * goal moved), else a budgeted A* route (at most 4 new routes per tick; moving goals re-route every 0.25 s), or the
   * shared flow field when chasing the survivor in a crowd. `pursue` keeps full speed onto a moving human.
   */
  readonly ringPoint = { x: 0, z: 0 };

  seek(e: EntitySnapshot, target: { x: number; y?: number; z: number }, specialSpeed?: number): void {
    return seek(this, e, target, specialSpeed);
  }
}
