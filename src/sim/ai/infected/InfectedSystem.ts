/**
 * Infected crowd facade. Owns the shared state (pool, active list, nav grids, budgets, RNG streams), wires event
 * subscriptions in the constructor and runs the per-tick pipeline in `update()`. The behaviour lives in the modules of
 * this folder, which take the system as their first argument; fields are therefore shared with them, and callers
 * outside src/sim/ai/infected use only the methods.
 */
import { catalog as actionCatalog, mountedActions } from '../../../data/actions/catalog';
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
import { missionRules, worldHooks, worldRules, type LevelRules } from '../../missions/levelRules';
import type { LevelController, LevelSimHooks } from '../../missions/level';
import { AlphaSupportMoves } from '../AlphaSupportMoves';
import { PropThrows } from '../PropThrows';
import { SpawnDirector } from '../SpawnDirector';
import { NavGrid } from '../NavGrid';
import type { InfectedState } from '../types';
import { perchFor, spawn, release, settle, settleBodies, pooledInfected, type InfectedSpawn } from './pool';
import { provoke, hearNoise, alert, pursueTarget, noticeDuringApproach, partyMember, perceiveTargets } from './perception';
import { heldOrDead, pursuitOrVault, farCrowdSlot, followScript, roarOrPinHold, obstacleOf } from './gates';
import { updateArchetype, attackObstacle } from './archetypeBrain';
import { depenetrate, down, loseLeg, hitFlock } from './bodies';
import { configureHumanBrain, updateHuman } from './humanBrain';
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
import { restoreSpecialTimers } from './restore';
export { type InfectedSpawn } from './pool';
export { heightRouteWaypoint } from './routing';
/** Fixed-step infected brain. Entities and path storage are prewarmed and reused, without Rapier bodies. */
export class InfectedSystem {
  // ---- Shared state (read and written by the modules in this folder)
  gore: 'Full' | 'Reduced' | 'Off' = 'Full';
  navigation: DistrictNavigation;
  readonly props: PropThrows;
  readonly alphaSupport: AlphaSupportMoves;
  readonly director: SpawnDirector;
  readonly hearing: Perception;
  readonly rng: Rng;
  /** Base walk grid (humans and the infected unless an admission grid exists). */
  nav: NavGrid;
  /** Infected-only grid at the infected body clearance (and with crowd-only walls). */
  admissionNav?: NavGrid;
  /** L4 only: the walk grid baked for wide bodies (brute, butcher); the admission grid offers alleys they cannot enter. */
  wideNav?: NavGrid;
  readonly active: EntitySnapshot[] = [];
  readonly pool: EntitySnapshot[] = [];
  readonly counters = { allocated: 0, reused: 0, released: 0 };
  readonly spawnModelCounts = new Map<string, number>(regularInfectedModels.map(model => [model, 0]));
  readonly perches: NonNullable<ScenarioDefinition['perches']>;
  /** Living bodies handed to the player controller as obstacles each tick. */
  readonly crowd: { transform: EntitySnapshot['transform']; radius: number }[] = [];
  readonly obstacles = new WeakMap<EntitySnapshot, { transform: EntitySnapshot['transform']; radius: number }>();
  readonly barricades: EntitySnapshot[] = [];
  readonly approachParty: EntitySnapshot[] = [];
  /** Monotonic attack id; restored with the snapshot. */
  sequence = 0;
  /** Shared per-tick A* allowance (cells) and new-route count. */
  budget = 0;
  routes = 0;
  /** Wide-body searches run on their own per-tick allowance so they neither starve nor are starved by the shared `budget`. */
  wideBudget = 0;
  /** Id of the infected whose attack last struck the courier (lunge miss detection). */
  struck = 0;
  // Human brain: shared campaign vision, LOS blockers and human query (null in isolated arenas); all randomness from `l1Rng`.
  humanPerception: Perception | null = null;
  humanRng: Rng | null = null;
  readonly tierStart = { frail: 0, average: 0, athletic: 0 };
  readonly tierCount = { frail: 0, average: 0, athletic: 0 };
  /** First 90 s after the accident exits: wander follows the "panic flow" toward the densest civilian blocks. */
  flowUntil = -1;
  flowTick = -1;
  readonly flowCells = new Map<number, { x: number; z: number; n: number }>();
  /** Civilians (never the survivor) within 18 m of a point: wander drifts toward populated blocks. */
  readonly crowdAt = (x: number, z: number): number => {
    let count = 0;
    for (const h of this.humanPerception!.humans.within({ x, z }, 18)) if (h.kind === 'civilian') count++;
    return count;
  };
  /** Runner/sprinter spawns so far (the level's sprinter cadence, `rules.sprinterEvery`). */
  humanSpawns = 0;
  // Scratch objects reused every tick (no allocation in the hot path).
  readonly neighbors: number[] = [];
  readonly physicalNeighbors: number[] = [];
  readonly physicalQuery = { x: 0, z: 0, r: 4 };
  readonly physicalDirection = { x: 0, z: 0 };
  readonly physicalOrigin = { x: 0, z: 0 };
  readonly query = { x: 0, z: 0, r: 2 };
  readonly lureTarget = { x: 0, z: 0 };
  readonly waypoint = { x: 0, z: 0 };
  readonly ringPoint = { x: 0, z: 0 };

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
    const rules = this.rules;
    if (rules.infectedOnlyWalls) this.excludeInfected(rules.infectedOnlyWalls);
    if (rules.concealedPathCost !== null) this.concealedPathCost(rules.concealedPathCost);
    this.director = new SpawnDirector(this);
    if (rules.strictDirector) this.director.strict = true;
    this.props = new PropThrows(world);
    this.alphaSupport = new AlphaSupportMoves(this);
    for (let i = 0; i < 350; i++) {
      this.pool.push(pooledInfected());
      this.counters.allocated++;
    }
    this.applyWorldBlockers();
    this.subscribeWorldEvents();
    if (/^L(?:[1-9]|10)$/.test(world.scenario ?? '') || world.districts?.districts.some(d => isOutbreakDistrict(d.id)))
      configureHumanBrain(this);
    this.subscribeCombatEvents();
  }
  /** L10: corn slows routing (cost 1 / 0.85). */
  /** The loaded level's infected rules (recomputed per call: fixtures may override `world.scenario`). */
  get rules(): LevelRules['infected'] {
    return worldRules(this.world).infected;
  }
  /** The loaded scenario's level hooks. */
  get hooks(): LevelSimHooks {
    return worldHooks(this.world);
  }
  /** The loaded mission's level controller (its mission-bound decisions). */
  get controller(): LevelController | null {
    return this.world.missions?.controller ?? null;
  }
  /** Concealing cover (the level's `concealedAt`) costs `factor` on every infected grid. */
  private concealedPathCost(factor: number): void {
    const concealed = this.hooks.concealedAt;
    const cost = (x: number, z: number) => (concealed?.(this.world, x, z) ? factor : 1);
    this.nav.movementCost = cost;
    for (const district of this.navigation.districts) district.grid.movementCost = cost;
  }
  private applyWorldBlockers(): void {
    for (const [id, wall] of this.world.props?.navWalls ?? []) {
      this.nav.setBlocker(id, wall, true);
      this.admissionNav?.setBlocker(id, wall, true);
      this.wideNav?.setBlocker(id, wall, true);
      for (const d of this.navigation.districts) d.grid.setBlocker(id, wall, true);
    }
    for (const wall of this.world.interactables?.walls ?? [])
      if (wall.entityId !== undefined) {
        this.nav.setBlocker(wall.entityId, wall, true);
        this.admissionNav?.setBlocker(wall.entityId, wall, true);
        this.wideNav?.setBlocker(wall.entityId, wall, true);
        for (const d of this.navigation.districts) d.grid.setBlocker(wall.entityId, wall, true);
      }
  }
  private subscribeWorldEvents(): void {
    this.world.events.on('world.blocker.changed', event => {
      if (event.type !== 'world.blocker.changed') return;
      this.nav.setBlocker(event.id, event.wall, event.blocked);
      this.admissionNav?.setBlocker(event.id, event.wall, event.blocked);
      this.wideNav?.setBlocker(event.id, event.wall, event.blocked);
      for (const district of this.navigation.districts) district.grid.setBlocker(event.id, event.wall, event.blocked);
      for (const entity of this.active) {
        entity.infected!.goal = -1;
        entity.infected!.path.length = 0;
        if (entity.infected!.human) entity.infected!.human.directTick = -1;
        delete entity.infected!.birdMotion;
        delete entity.infected!.birdVertical;
      }
    });
    this.world.events.on('noise', event => {
      if (event.type === 'noise') hearNoise(this, event.position, event.radius, event.radius >= 25, event.sourceId);
    });
    this.world.events.on('outbreak.distraction', event => {
      if (event.type === 'outbreak.distraction') distraction(this, event);
    });
  }
  private subscribeCombatEvents(): void {
    const world = this.world;
    world.events.on('combat.hit', event => {
      if (event.type !== 'combat.hit' || event.amount <= 0) return;
      const target = world.entities.get(event.targetId);
      if (target?.infected) this.onHit(target, event);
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
  /** A damaging hit provokes, counts toward breaking a grab, and can cancel a telegraphed special. */
  private onHit(target: EntitySnapshot, event: { sourceId: number; damageType?: string }): void {
    const world = this.world,
      b = target.infected!;
    provoke(this, target, event.sourceId);
    b.grabHits++;
    if (b.arenaBoss && event.damageType === 'melee') b.arenaBoss.shakeHits = (b.arenaBoss.shakeHits ?? 0) + 1;
    const special = b.specialAttack;
    if (
      b.alphaType &&
      special &&
      ((special.move === 'alpha.roar' && special.stage === 'telegraph') ||
        (special.move === 'alpha.grab-human' && special.stage !== 'recovery' && event.damageType === 'bullet'))
    )
      cancelSpecial(this, target.id);
    const source = world.entities.get(event.sourceId);
    if (
      (target.archetype === 'infected.lion' || target.archetype === 'infected.lioness') &&
      b.grabUntil > world.tick &&
      (source?.companion || source?.civilian?.ally)
    )
      releasePin(this, target);
    if ((b.special === 'pin' || b.alphaType === 'leaper') && b.grabHits >= 2) releasePin(this, target);
  }

  // ---- Nav grids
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
      if (entity.infected!.human) entity.infected!.human.directTick = -1;
    }
  }
  /** Builds the infected admission grid (and the level's wide grid) with extra walls only the infected respect. */
  excludeInfected(walls: readonly import('../../combat/HitQuery').CoverWall[]): void {
    const n = this.nav,
      rules = this.rules;
    this.admissionNav = n.withClearance(rules.admissionClearanceM ?? n.clearance);
    for (const [i, wall] of walls.entries()) this.admissionNav.setBlocker(910_300 + i, wall, true);
    if (rules.wideClearanceM !== null) {
      this.wideNav = n.withClearance(rules.wideClearanceM);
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

  // ---- Tick
  /** One brain tick per active infected, in `active` order: pre-brain gates, pursuit/vault, far-crowd slot, script, perception,
   * special moves, roar/pin holds, then the human or archetype brain. Every phase returns true when it consumed the actor's tick. */
  update(): void {
    if (
      this.world.progression?.campaign?.world?.infectionCleared &&
      this.rules.clearedInfectionCures &&
      missionRules(this.world).infected.clearedInfectionCures
    )
      for (const e of this.active) this.world.combat?.damage.cure(e);
    const courier = this.world.entities.get(1)!;
    this.budget = this.rules.routeBudget;
    this.wideBudget = 12000;
    this.routes = 0;
    this.director.update();
    this.approachParty.length = 0;
    if (!this.world.inspectionGhost)
      for (const human of this.world.entities.iterate()) {
        if (human.hidden || human.health.current <= 0 || human.infection || human.infected) continue;
        if (partyMember(human)) this.approachParty.push(human);
      }
    this.hooks.beforeInfectedTick?.(this.world);
    this.barricades.length = 0;
    for (const e of this.world.entities.iterate()) if (e.kind === 'barricade' && e.health.current > 0) this.barricades.push(e);
    if (this.active.length > 20) this.navigation.flow(courier.transform, 1500);
    this.crowd.length = 0;
    for (const e of this.active) this.tickOne(e, courier);
    settleBodies(this);
    // The player consumes borrowed transform references, never renderer state.
    for (const e of this.active) if (e.health.current > 0) this.crowd.push(obstacleOf(this, e));
    if (this.world.player) this.world.player.locomotion.crowd = this.crowd;
  }
  private tickOne(e: EntitySnapshot, courier: EntitySnapshot): void {
    if (e.pendingAdmission && e.health.current > 0) return;
    this.world.solids.wrote(e, 'infected.update');
    const b = e.infected!;
    if (heldOrDead(this, e, b, courier)) return;
    if (this.controller?.drivesActor?.(e, 'infected') || this.hooks.drivesActor?.(this.world, e, 'infected')) return;
    if (pursuitOrVault(this, e, b)) return;
    if (farCrowdSlot(this, e, b, courier)) return;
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
    if (followScript(this, e, b)) return;
    if (perceiveTargets(this, e, b)) return;
    if (updateSpecial(this, e)) return;
    if (roarOrPinHold(this, e, b)) return;
    if (b.human) updateHuman(this, e, b, b.human);
    else updateArchetype(this, e, b);
  }

  // ---- Public API (callers outside this folder)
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
  /** Enables the shared human brain for future spawns; native campaign compositions enable it automatically. */
  configureHumanBrain(humans?: HumanTargetQuery): Perception {
    return configureHumanBrain(this, humans);
  }
  /** Infected currently holding `civilianId` in a bite grab, or 0. Civilians freeze the victim while this is set. */
  holding(civilianId: number): number {
    return holding(this, civilianId);
  }
  /**
   * Sends a human infected running to a point, then searching around it until `untilTick` (distractions, accident exits,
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
  /** Archetype steering toward a point (used by scripted walks outside this folder). */
  seek(e: EntitySnapshot, target: { x: number; y?: number; z: number }, specialSpeed?: number): void {
    return seek(this, e, target, specialSpeed);
  }
  /** Authored Alpha jobs reuse the ordinary, telegraphed strike rather than forcing another type's special. */
  attackObstacle(sourceId: number, targetId: number): boolean {
    return attackObstacle(this, sourceId, targetId);
  }
  /**
   * Called by Damage on the hit that drops an infected to 0 HP. Returns the tick it gets up, or -1
   * when it is dead for good (explosives, a lethal burn, a bursting bloater, a crow flock, an already settled corpse).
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
  playerSpeedScale(): number {
    return playerSpeedScale(this);
  }
  playerPinned(): boolean {
    return playerPinned(this);
  }
  /** L8 lion pins accept discrete struggle presses even while knockdown blocks attacks. */
  struggleLion(pressed: boolean): boolean {
    return struggleLion(this, pressed);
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
    return restoreSpecialTimers(this, b, delta);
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
    };
  }
}
