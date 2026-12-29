import type { InfectedPolicyEvent, InfectedPolicyReply } from './infectedPolicy';
import type { HumanTarget } from '../../outbreak/types';
/**
 * Infected crowd facade. Owns the shared state (pool, active list, nav grids, budgets, RNG streams), wires event
 * subscriptions in the constructor and runs the per-tick pipeline in `update()`. The behaviour lives in the modules of
 * this folder, which take the system (or a narrower context type) as their first argument. The fields are the shared,
 * documented state; per-module scratch is module-private and per-module state objects are declared by their module.
 * Callers outside src/sim/ai/infected use the methods (and the read-only grids, director and perception).
 */
import { EventBus } from '../../../core/EventBus';
import { resetResponse } from '../../../core/MotionResponse';
import { infectedOnlyWallIds } from '../../../core/blockerIds';
import { ClaimPoint } from '../../core/ClaimPoint';
import { concealedAt } from '../../targeting/concealment';
import { feetPlanted } from '../../body/motion';
import { onBeat } from '../../../core/agent';
import { keyed } from '../../world/AgentKeys';
import { catalog as actionCatalog, mountedActions } from '../../../data/actions/catalog';
import { installAgentMotion } from '../../locomotion/AgentMotion';
import { installCharacterSeparation } from '../CharacterSeparation';
import { type InfectedSpecialMove, infectedSpecialMoves, infectedTraits, validateInfected } from '../../../data/infected';
import { isOutbreakDistrict } from '../../../content/districts/types';
import type { HumanTargetQuery } from '../../outbreak/types';
import { Perception } from '../Perception';
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';
import type { ScenarioDefinition } from '../../district/loader';
import { DistrictNavigation } from '../../nav/DistrictNavigation';
import { type LevelRules } from '../../level/levelRules';
import type { LevelSimHooks } from '../../level/level';
import { AlphaSupportMoves } from '../AlphaSupportMoves';
import { PropThrows } from '../PropThrows';
import { SpawnDirector } from '../SpawnDirector';
import { PopulationBudget } from '../../population/PopulationBudget';
import { NavGrid } from '../../nav/NavGrid';
import { NavSet } from '../../world/NavSet';
import type { ContactDamageProfile, InfectedState } from '../types';
import { spawn, release, settle, settleBodies, pooledInfected, type InfectedSpawn } from './pool';
import { alert, partyMember } from './awareness';
import { provoke, hearNoise, pursueTarget, noticeDuringApproach, perceiveTargets } from './reactions';
import { heldOrDead, authoredOrVault, farCrowdSlot, followScript, roarOrPinHold } from './gates';
import { updateArchetype, attackObstacle } from './archetypeBrain';
import { depenetrate, down, loseLeg } from './bodies';
import { yieldToDownedCourier } from './courierYield';
import { configureHumanBrain, updateHuman, SpeedTiers } from './humanBrain';
import { clearHumanLure } from './lure';
import { rush, press, distraction, holding, PanicFlow } from './humanSearch';
import { alphaCanPerform, startSpecial, updateSpecial, playerPinned, playerSpeedScale } from './specials';
import { fearsFire } from '../../status/behaviour';
import { endBite } from './bites';
import { escapeFire } from './panic';
import { specialHit, finishSpecial, cancelSpecial, releasePin } from './specialLifecycle';
import { seek } from './routing';
import { PathQueue } from '../../nav/PathQueue';
import { rearmRestored } from './restore';
import { dropPath } from '../../steering/route';
export { type InfectedSpawn } from './pool';
export { heightRouteWaypoint } from './routing';
export interface AuthoredOrder {
  point: { x: number; z: number };
  nextLeg?: { key: string; point: { x: number; z: number } };
  leg?: string;
  targetId?: number;
  paceMs?: number;
  paceScale?: number;
  arrivalM?: number;
  goalRadiusM?: number;
  /** Optional collision radius for the route's destination cell. */
  navigationRadiusM?: number;
  detourRadiusM?: number;
  hitPolicy: 'interrupt' | 'keep-until-breach';
  holdsFocus?: boolean;
}
/** Fixed-step infected brain. Entities and path storage are prewarmed and reused, without Rapier bodies. */
export class InfectedSystem {
  private readonly combatHolds = new Map<
    number,
    { revealUntil?: number; attackIds?: readonly number[]; holdBrain?: boolean; advanceSpecial?: boolean }
  >();
  setCombatHold(
    actorId: number,
    hold: { revealUntil?: number; attackIds?: readonly number[]; holdBrain?: boolean; advanceSpecial?: boolean } | null,
  ): void {
    if (!hold) {
      this.combatHolds.delete(actorId);
      return;
    }
    this.combatHolds.set(actorId, hold);
    const actor = hold.advanceSpecial ? this.world.entities.get(actorId) : undefined;
    if (actor?.infected) {
      updateSpecial(this, actor);
      if (hold.holdBrain) this.holdBrain(actorId);
    }
  }
  clearCombatHolds(): void {
    this.combatHolds.clear();
  }
  revealHeld(): boolean {
    for (const hold of this.combatHolds.values()) if (hold.revealUntil !== undefined && hold.revealUntil > this.world.tick) return true;
    return false;
  }
  protectsAttack(attackId: number): boolean {
    return [...this.combatHolds.values()].some(hold => hold.attackIds?.includes(attackId));
  }
  /** Synchronous observations: owners issue commands before brains move or when an Alpha roars. */
  readonly events = new EventBus<

    { type: 'brains.ready'; tick: number }
    | { type: 'order.interrupted'; tick: number; actorId: number }
    | { type: 'order.advanced'; tick: number; actorId: number; leg: string }
    | { type: 'route.flow.considering'; tick: number; actorId: number }
    | { type: 'order.interruption.considering'; tick: number; actorId: number; sourceId: number; reason: 'hit' | 'noise' | 'notice' }
    | { type: 'alpha.acquiring'; tick: number; actorId: number; target: HumanTarget }
    | { type: 'human.moved'; tick: number; actorId: number; target: HumanTarget; reachM: number }
    | { type: 'alpha.roar' | 'actor.ready' | 'human.ready' | 'actor.perceiving'; tick: number; actorId: number }
    | { type: 'pursuit.ordered'; tick: number; actorId: number; targetId: number }

  >(event => ({
    ...event,
  }));
  notifyProjectile(event: Extract<InfectedPolicyEvent, { type: `projectile.${string}` }>): void { this.world.hooks.projectilePolicy?.(this.world, event); }
  notifySpecialRecovery(event: Extract<InfectedPolicyEvent, { type: 'special.recovering' }>): void { this.world.hooks.specialPolicy?.(this.world, event); }
  private decide<V>(slot: ClaimPoint<number, V>, hook: ((world: SimWorld, event: InfectedPolicyEvent) => InfectedPolicyReply | undefined) | undefined,
    event: InfectedPolicyEvent, select: (reply: InfectedPolicyReply) => V | undefined): V | undefined {
    const id = 'actorId' in event ? event.actorId : event.actor.id;
    return slot.ask(id, () => {
      const reply = hook?.(this.world, event), value = reply && select(reply);
      if (value !== undefined) slot.claim(id, value);
    }, () => hook !== undefined);
  }
  private readonly corpseSolidity = new ClaimPoint<number, boolean>();
  prepareCorpseSolidity(actor: EntitySnapshot): boolean | undefined {
    // Asked for every entity by corpse scans: without a lifecycle hook nobody can answer, so skip building the event.
    if (!this.world.hooks.lifecycle) return undefined;
    return this.decide(this.corpseSolidity, this.world.hooks.lifecycle, { type: 'corpse.solidity.considering', tick: this.world.tick, actor }, reply => reply.result);
  }
  private readonly solidRepair = new ClaimPoint<number>();
  prepareSolidRepair(actor: EntitySnapshot, proposed: EntitySnapshot['transform']): boolean {
    return this.decide(this.solidRepair, this.world.hooks.lifecycle, { type: 'solid.repairing', tick: this.world.tick, actor, proposed }, reply => reply.claim) === true;
  }
  private readonly respawnThreat = new ClaimPoint<number>();
  respawnThreatHeld(actorId: number): boolean {
    return this.decide(this.respawnThreat, this.world.hooks.lifecycle, { type: 'respawn.threat.considering', tick: this.world.tick, actorId }, reply => reply.claim) === true;
  }
  private readonly statusApplication = new ClaimPoint<number>();
  private readonly residencyOwnership = new ClaimPoint<number>();
  holdsResidency(actor: EntitySnapshot): boolean {
    return this.decide(this.residencyOwnership, this.world.hooks.lifecycle, { type: 'residency.considering', tick: this.world.tick, actor }, reply => reply.claim) === true;
  }
  prepareStatusApplication(actorId: number, def: import('../../../data/actions/schema').StatusDef,
    sourceId: number, actionId: string, attackId: number): boolean {
    return this.decide(this.statusApplication, this.world.hooks.lifecycle, { type: 'status.applying', tick: this.world.tick, actorId, def, sourceId, actionId, attackId }, reply => reply.claim) === true;
  }
  /** Called synchronously on ignition, even if this actor already had its turn. */
  interruptForFire(e: EntitySnapshot): void {
    if (!fearsFire(e)) return;
    const b = e.infected!;
    if (b.specialAttack) cancelSpecial(this, e.id);
    if (b.human?.biteTargetId) endBite(this, e, b, b.human, false);
    if (b.grabUntil > this.world.tick) releasePin(this, e);
    b.grabUntil = b.until = 0;
    b.state = 'chase';
    delete b.strike;
    if (b.human) {
      if (e.noiseTarget && this.world.entities.get(e.noiseTarget.id)?.companion) delete e.noiseTarget;
      // A broken lure must not carry a burning runner on toward the dog.
      if (b.human.mode === 'lured' && e.locomotion) resetResponse(e.locomotion);
      delete b.human.lureMode;
      b.human.mode = 'chase';
    }
    e.combat!.attacking = false;
  }
  private readonly projectileContact = new ClaimPoint<number, boolean>();
  prepareProjectileContact(actorId: number, targetId: number, height: number): boolean {
    return this.decide(this.projectileContact, this.world.hooks.projectilePolicy, { type: 'projectile.contact.considering', tick: this.world.tick, actorId, targetId, height }, reply => reply.result) !== false;
  }
  private readonly projectilePickup = new ClaimPoint<number, { id: number; corpse: boolean; living: boolean }>();
  prepareProjectilePickup(actorId: number, move: InfectedSpecialMove): { id: number; corpse: boolean; living: boolean } | undefined {
    return this.decide(this.projectilePickup, this.world.hooks.projectilePolicy, { type: 'projectile.pickup.considering', tick: this.world.tick, actorId, move }, reply => reply.pickup);
  }
  private readonly targetOwnership = new ClaimPoint<number>();
  holdsTargeting(actorId: number, reason: 'hit' | 'notice' | 'outrun' | 'smoke' | 'throwable' | 'cover'): boolean {
    return this.decide(this.targetOwnership, this.world.hooks.specialPolicy, { type: 'targeting.considering', tick: this.world.tick, actorId, reason }, reply => reply.claim) === true;
  }
  private readonly separationPose = new ClaimPoint<number>();
  private readonly separationShift = new ClaimPoint<number, number>();
  prepareSeparationPose(actorId: number): boolean | undefined {
    return this.decide(this.separationPose, this.world.hooks.separation, { type: 'separation.pose.considering', tick: this.world.tick, actorId }, reply => reply.claim);
  }
  prepareSeparationShift(actorId: number, shift: number): number | undefined {
    return this.decide(this.separationShift, this.world.hooks.separation, { type: 'separation.shift.considering', tick: this.world.tick, actorId, shift }, reply => reply.shift);
  }
  private readonly alphaSpecialStart = new ClaimPoint<number, boolean>();
  private readonly supportStart = new ClaimPoint<number, boolean>();
  prepareAlphaSpecial(actorId: number, targetId: number): boolean | undefined {
    return this.decide(this.alphaSpecialStart, this.world.hooks.specialPolicy, { type: 'alpha.special.considering', tick: this.world.tick, actorId, targetId }, reply => reply.result);
  }
  prepareSupport(actorId: number, targetId: number): boolean | undefined {
    return this.decide(this.supportStart, this.world.hooks.specialPolicy, { type: 'support.considering', tick: this.world.tick, actorId, targetId }, reply => reply.result);
  }
  private readonly specialUpdate = new ClaimPoint<number, boolean>();
  prepareSpecialUpdate(actorId: number): boolean | undefined {
    return this.decide(this.specialUpdate, this.world.hooks.specialPolicy, { type: 'special.updating', tick: this.world.tick, actorId }, reply => reply.result);
  }
  private readonly specialStart = new ClaimPoint<number, boolean>();
  prepareSpecialStart(actorId: number, move: InfectedSpecialMove, target: import('./specials').SpecialTarget,
    area: import('./specials').SpecialArea, follower: boolean): boolean | undefined {
    return this.decide(this.specialStart, this.world.hooks.specialPolicy, { type: 'special.starting', tick: this.world.tick, actorId, move, target, area, follower }, reply => reply.result);
  }
  private readonly humanStep = new ClaimPoint<number>();
  private readonly orderInterruption = new ClaimPoint<number>();
  private readonly scriptedFlow = new ClaimPoint<number>();
  setOrderInterruptionHeld(actorId: number): void {
    this.orderInterruption.claim(actorId);
  }
  orderInterruptionHeld(actorId: number, sourceId: number, reason: 'hit' | 'noise' | 'notice'): boolean {
    return (
      this.orderInterruption.ask(actorId, () =>
        this.events.observe({ type: 'order.interruption.considering', tick: this.world.tick, actorId, sourceId, reason }),
        () => this.events.hasListener('order.interruption.considering'),
      ) === true
    );
  }
  /** Level owners may allow a scripted actor to use the courier flow field. */
  setScriptedFlowAllowed(actorId: number): void {
    this.scriptedFlow.claim(actorId);
  }
  scriptedFlowAllowed(actorId: number): boolean {
    return this.scriptedFlow.ask(actorId, () => this.events.observe({ type: 'route.flow.considering', tick: this.world.tick, actorId }), () => this.events.hasListener('route.flow.considering')) === true;
  }
  /** Per-actor orders supplied by level owners; missing values use ordinary infected behavior. */
  private readonly authoredOrders = new Map<number, AuthoredOrder>();
  authoredOrder(actorId: number): AuthoredOrder | undefined {
    const order = this.authoredOrders.get(actorId),
      point = this.world.entities.get(actorId)?.infected?.scripted;
    if (order && point) order.point = point;
    return order;
  }
  clearAuthoredOrders(): void {
    this.authoredOrders.clear();
  }
  setFarBrainCadence(ticks: number): void {
    this.farBrainEveryTicks = ticks;
  }
  setPlayerHearingBias(meters: number): void {
    this.hearing.playerBiasM = meters;
  }
  setAuthoredOrder(actorId: number, order: AuthoredOrder | null): void {
    if (order) this.authoredOrders.set(actorId, order);
    else this.authoredOrders.delete(actorId);
  }
  /** During human.ready, an owner that completed the actor's brain work holds this tick. */
  holdBrain(actorId: number): void {
    this.humanStep.claim(actorId);
  }
  /** Observe a human brain after its stun gate; owners may advance it through public controllers and hold this tick. */
  beginHumanTick(actorId: number): boolean {
    return this.humanStep.ask(actorId, () => this.events.observe({ type: 'human.ready', tick: this.world.tick, actorId }), () => this.events.hasListener('human.ready')) === true;
  }
  /** One shared retention rule controls sighting focus and completed-approach sight holds. */
  retainsFocus(actorId: number, targetId: number, phase: 'approach' | 'notice' | 'sight' = 'notice'): boolean {
    const actor = this.world.entities.get(actorId),
      brain = actor?.infected?.human,
      order = this.authoredOrder(actorId),
      policy = this.rules.focusRetention;
    const holdsAuthoredOrder = !!order?.holdsFocus && (!actor?.infected?.scripted || brain?.focusId === order.targetId);
    if (phase === 'approach') return holdsAuthoredOrder;
    const authored = actor && this.world.hooks.infected?.focusDecision?.(this.world, actor, targetId, phase, holdsAuthoredOrder);
    if (authored !== undefined) return authored;
    if (phase === 'sight')
      return (
        policy === 'authored-or-same-target' &&
        !!(brain?.mode === 'attracted' && brain.search.completeApproach) &&
        brain?.focusId === targetId &&
        this.world.tick < (brain.focusUntil ?? 0)
      );
    return holdsAuthoredOrder || (policy === 'authored-or-same-target' && brain?.focusId === targetId);
  }
  /** A checkpoint restore discards active effect zones; clear any retained corgi lure so bodies resume normal intent. */
  clearLures(): void {
    for (const e of this.world.entities.iterate()) {
      if (e.noiseTarget && this.world.entities.get(e.noiseTarget.id)?.companion) delete e.noiseTarget;
      if (e.infected?.human?.mode === 'lured') clearHumanLure(e);
    }
  }
  /** Restore focus when the current level owns the release response. */
  restoreReleasedFocus(actorId: number, focus: { id: number; until?: number }): void {
    const actor = this.world.entities.get(actorId);
    if (actor) this.world.hooks.infected?.restoreFocus?.(actor, focus);
  }

  private readonly acquiredAlphas = new ClaimPoint<number>();
  /** A level-owned acquisition response has already updated this Alpha's target and alert state. */
  completeAlphaAcquisition(actorId: number): void {
    this.acquiredAlphas.claim(actorId);
  }
  /** Observe the selected human before applying the ordinary hearing-retarget response. */
  prepareAlphaAcquisition(actorId: number, target: HumanTarget): boolean {
    return this.acquiredAlphas.ask(actorId, () => this.events.observe({ type: 'alpha.acquiring', tick: this.world.tick, actorId, target }), () => this.events.hasListener('alpha.acquiring')) === true;
  }
  // ---- Shared state (read and written by the modules in this folder; module scratch lives in the modules)
  /** Gore setting the Damage system passes to `loseLeg`. */
  gore: 'Full' | 'Reduced' | 'Off' = 'Full';
  /** Decision period for off-screen human crowds (ticks); 1 runs every brain at full rate. Owners apply their current cadence. */
  farBrainEveryTicks = 1;
  /** Authored contact recipients and their numeric bite/melee damage profile; empty uses ordinary contact. */
  readonly contactDamage = new Map<number, ContactDamageProfile>();
  configureContactDamage(ids: Iterable<number>, profile: ContactDamageProfile): void {
    this.contactDamage.clear();
    for (const id of ids) this.contactDamage.set(id, profile);
  }
  /** Every pathfinding grid of the world and the one blocker fan-out (src/sim/world/NavSet.ts). */
  readonly grids: NavSet;
  readonly props: PropThrows;
  readonly alphaSupport: AlphaSupportMoves;
  readonly director: SpawnDirector;
  /** The population cap arithmetic: living count, named reservations, turn slots, room (src/sim/population). */
  readonly population: PopulationBudget;
  /** Vision and hearing model of every infected (../Perception.ts). */
  readonly hearing: Perception;
  /** Admitted infected in brain order, and the prewarmed records waiting for a spawn. */
  readonly active: EntitySnapshot[] = [];
  readonly pool: EntitySnapshot[] = [];
  readonly counters = { allocated: 0, reused: 0, released: 0 };
  /** Per tick: standing barricades, and the courier's party that can interrupt an authored approach. */
  readonly barricades: EntitySnapshot[] = [];
  readonly approachParty: EntitySnapshot[] = [];
  /** Monotonic attack id; restored with the snapshot. */
  sequence = 0;
  /** Human brain: shared campaign vision, LOS blockers and human query (null in isolated arenas), and its random stream. */
  humanPerception: Perception | null = null;
  /** Count of admitted spawns selected by the level's spawn-archetype hook. */
  humanSpawns = 0;
  // ---- Module-owned state (each object is declared, read and written by the named module)
  /** steering/route.ts: the fair A* request queue (crowd lane from `rules.routeBudget`, see `routeBudget`; wide bodies
   * 3000 cells per request, 24000 per tick), served at the start of `update()`; brains read finished routes a tick later. */
  readonly paths = new PathQueue({ crowd: { perRequest: 0, lane: 0 }, wide: { perRequest: 3000, lane: 24000 } });
  /** humanBrain.ts: the per-tier speed jitter sequences. */
  readonly speedTiers = new SpeedTiers();
  /** humanSearch.ts: the panic flow toward populated blocks after the accident exits. */
  readonly panicFlow = new PanicFlow(this);
  /** Living bodies handed to the player controller as obstacles each tick. */
  private readonly crowd: { transform: EntitySnapshot['transform']; radius: number }[] = [];
  /** The obstacle record lent to the player controller per body (reused across ticks). */
  private readonly obstacles = new WeakMap<EntitySnapshot, { transform: EntitySnapshot['transform']; radius: number }>();

  constructor(
    readonly world: SimWorld,
    private readonly definition: ScenarioDefinition,
    mask: NavGrid['mask'] = null,
  ) {
    this.hearing = new Perception(world);
    installCharacterSeparation(world);
    installAgentMotion(world);
    validateInfected();
    const nav = new NavGrid(
      definition.ground,
      definition.walls ?? [],
      definition.navigationClearance ?? 0.65,
      definition.ground.center,
      mask,
    );
    this.grids = new NavSet(nav, new DistrictNavigation(definition, nav));
    const rules = this.rules;
    this.routeBudget(rules.routeBudget);
    if (rules.infectedOnlyWalls) this.excludeInfected(rules.infectedOnlyWalls);
    this.concealedPathCost(world.rules.infected.concealedPathCost);
    this.population = new PopulationBudget(this);
    this.director = new SpawnDirector(this);
    this.props = new PropThrows(world);
    this.alphaSupport = new AlphaSupportMoves(this);
    for (let i = 0; i < 350; i++) {
      this.pool.push(pooledInfected());
      this.counters.allocated++;
    }
    this.grids.applyWorldBlockers(world);
    this.subscribeWorldEvents();
    if (/^L(?:[1-9]|10)$/.test(world.scenario ?? '') || world.systems.districts?.districts.some(d => isOutbreakDistrict(d.id)))
      configureHumanBrain(this);
    this.subscribeCombatEvents();
  }
  /** The loaded level's infected rules (world.rules). */
  get rules(): LevelRules['infected'] {
    return this.world.rules.infected;
  }
  /** The loaded level's decisions (world.hooks). */
  get hooks(): LevelSimHooks {
    return this.world.hooks;
  }
  /** Concealing cover costs `factor` on every infected grid. */
  private concealedPathCost(factor: number): void {
    const cost = (x: number, z: number) => (concealedAt(this.world, x, z) ? factor : 1);
    this.nav.movementCost = cost;
    for (const district of this.navigation.districts) district.grid.movementCost = cost;
  }
  private subscribeWorldEvents(): void {
    this.world.events.on('world.blocker.changed', event => {
      if (event.type !== 'world.blocker.changed') return;
      this.grids.setBlocker(event.id, event.wall, event.blocked);
      for (const entity of this.active) {
        dropPath(entity.infected!);
      }
    });
    this.world.events.on('noise', event => {
      if (event.type === 'noise') hearNoise(this, event.position, event.radius, event.sourceId);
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
          if (world.hooks.infected?.preservesGrab?.(world, e)) continue;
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
    const special = b.specialAttack,
      cancels = special && infectedSpecialMoves[special.move].hitCancels;
    if (
      b.alphaType &&
      special &&
      ((cancels === 'telegraph' && special.stage === 'telegraph') ||
        (cancels === 'bullet-before-recovery' && special.stage !== 'recovery' && event.damageType === 'bullet'))
    )
      cancelSpecial(this, target.id);
    const source = world.entities.get(event.sourceId);
    if (infectedTraits(target.archetype)?.special === 'pin' && b.grabUntil > world.tick && (source?.companion || source?.civilian?.ally))
      releasePin(this, target);
    if ((b.special === 'pin' || b.alphaType === 'leaper') && b.grabHits >= 2) releasePin(this, target);
  }

  // ---- Nav grids (views onto `grids`)
  /** Base walk grid (humans and the infected unless an admission grid exists). */
  get nav(): NavGrid {
    return this.grids.base;
  }
  set nav(grid: NavGrid) {
    this.grids.base = grid;
  }
  /** Infected-only grid at the infected body clearance (and with crowd-only walls). */
  get admissionNav(): NavGrid | undefined {
    return this.grids.admission;
  }
  /** The walk grid baked for wide bodies (brute, butcher) where the level asks for one. */
  get wideNav(): NavGrid | undefined {
    return this.grids.wide;
  }
  /** District routing over the infected grid (rebuilt when admission walls change). */
  get navigation(): DistrictNavigation {
    return this.grids.navigation;
  }
  set navigation(navigation: DistrictNavigation) {
    this.grids.navigation = navigation;
  }
  /** Infected steering, separation and impulses share this collision registry. Humans retain `nav`. */
  get infectedNav(): NavGrid {
    return this.grids.infected;
  }
  /** May seal crowd-only service-lane edges for infected while keeping the escort grid open. */
  setInfectedWalls(walls: readonly NonNullable<ScenarioDefinition['walls']>[number][]): void {
    const nav = this.nav;
    const admission = (this.grids.admission = new NavGrid(nav.ground, walls, nav.clearance, nav.center, nav.mask, nav.cellSize));
    admission.movementCost = nav.movementCost;
    this.navigation = new DistrictNavigation({ ...this.definition, walls: [...walls] }, admission);
    this.grids.applyWorldBlockers(this.world, 'infected');
  }
  /** A closable hatch changes infected routing/collision but leaves the friendly escort floor connected. */
  setInfectedBlocker(id: number, wall: NonNullable<ScenarioDefinition['walls']>[number], blocked: boolean): void {
    this.grids.setBlocker(id, wall, blocked, 'infected');
    for (const entity of this.active) {
      dropPath(entity.infected!);
    }
  }
  /** Builds the infected admission grid (and the level's wide grid) with extra walls only the infected respect. */
  excludeInfected(walls: readonly import('../../combat/HitQuery').CoverWall[]): void {
    const n = this.nav,
      rules = this.rules;
    const admission = (this.grids.admission = n.withClearance(rules.admissionClearanceM ?? n.clearance));
    for (const [i, wall] of walls.entries()) admission.setBlocker(infectedOnlyWallIds.first + i, wall, true);
    this.navigation = new DistrictNavigation(
      {
        name: 'infected-admission',
        ground: n.ground,
        player: this.world.entities.get(1)!.transform,
        walls: [...n.walls, ...walls],
        navigation: this.navigation.districts.map(d => d.definition),
      },
      admission,
    );
  }

  /** Add a body-clearance grid for an encounter whose large actors need their own passages. */
  buildWideGrid(clearanceM: number): void {
    this.grids.wide = this.nav.withClearance(clearanceM);
    for (const [i, wall] of (this.rules.infectedOnlyWalls ?? []).entries()) this.grids.wide.setBlocker(infectedOnlyWallIds.first + i, wall, true);
    this.grids.applyWorldBlockers(this.world);
  }

  // ---- Tick
  /** One brain tick per active infected, in `active` order: pre-brain gates, pursuit/vault, far-crowd slot, script, perception,
   * special moves, roar/pin holds, then the human or archetype brain. Every phase returns true when it consumed the actor's tick. */
  update(): void {
    this.world.solids.contactGeometry.prepare(this.world.tick);
    const courier = this.world.entities.get(1)!;
    this.routeBudget(this.rules.routeBudget);
    this.paths.serve(this.world.tick, courier.transform);
    this.director.update();
    this.approachParty.length = 0;
    if (!this.world.debug.inspectionGhost)
      for (const human of this.world.entities.iterate()) {
        if (human.hidden || human.health.current <= 0 || human.infection || human.infected) continue;
        if (partyMember(human)) this.approachParty.push(human);
      }
    this.events.emit({ type: 'brains.ready', tick: this.world.tick });
    this.barricades.length = 0;
    for (const e of this.world.entities.iterate()) if (e.kind === 'barricade' && e.health.current > 0) this.barricades.push(e);
    this.navigation.flow(courier.transform, 1500);
    this.crowd.length = 0;
    for (const e of this.active) this.tickOne(e, courier);
    settleBodies(this);
    // The player consumes borrowed transform references, never renderer state.
    for (const e of this.active) if (e.health.current > 0) this.crowd.push(this.obstacleOf(e));
    if (this.world.systems.player) this.world.systems.player.locomotion.crowd = this.crowd;
  }
  /** Crowd-lane A* cells: a quarter of the level's route budget per request, with a 1.5-budget lane cap per tick. */
  private routeBudget(cells: number): void {
    this.paths.budget.crowd.perRequest = Math.max(1, Math.floor(cells / 4));
    this.paths.budget.crowd.lane = Math.floor(cells * 1.5);
  }
  private obstacleOf(e: EntitySnapshot) {
    let obstacle = this.obstacles.get(e);
    if (!obstacle) {
      obstacle = { transform: e.transform, radius: e.combat!.radius };
      this.obstacles.set(e, obstacle);
    } else obstacle.radius = e.combat!.radius;
    return obstacle;
  }
  private tickOne(e: EntitySnapshot, courier: EntitySnapshot): void {
    if (e.pendingAdmission && e.health.current > 0) return;
    this.world.solids.wrote(e, 'infected.update');
    const b = e.infected!;
    if (heldOrDead(this, e, b, courier)) return;
    if (escapeFire(this, e, courier) || yieldToDownedCourier(this, e, b, courier)) return;
    if (this.hooks.infected?.driveActor?.(this.world, e)) return;
    if (this.humanStep.ask(e.id, () => this.events.observe({ type: 'actor.ready', tick: this.world.tick, actorId: e.id }), () => this.events.hasListener('actor.ready')) === true) return;
    if (authoredOrVault(this, e)) return;
    if (farCrowdSlot(this, e, b, courier)) return;
    if (
      !b.specialAttack &&
      !feetPlanted(e, this.world.tick) &&
      !e.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick) &&
      onBeat(keyed(e), this.world.tick, 3) &&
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
  noise(position: { x: number; z: number }, radius: number, sourceId?: number): void {
    return hearNoise(this, position, radius, sourceId);
  }
  alert(entity: EntitySnapshot): void {
    return alert(this, entity);
  }
  /** Mission-authored assaults can begin with actors outside perception range. Start an ordinary pursuit after their entrance route. */
  pursueTarget(id: number, targetId: number, focusBiasM?: number): boolean {
    return pursueTarget(this, id, targetId, focusBiasM);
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
  press(id: number, targetId: number, untilTick: number, focusBiasM?: number): boolean {
    return press(this, id, targetId, untilTick, focusBiasM);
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
   * when it is dead for good (explosives, a lethal burn, a bursting bloater, an already settled corpse).
   */
  down(e: EntitySnapshot, permanent: boolean): number {
    return down(this, e, permanent);
  }
  /** A cut can invalidate a committed move after the ordinary hit interruption check. */
  onLimbLoss(e: EntitySnapshot): void {
    const b = e.infected;
    if (!b || !infectedTraits(e.archetype)?.alpha) return;
    const attack = b.specialAttack;
    if (attack && attack.stage !== 'recovery' && !alphaCanPerform(e, attack.move)) cancelSpecial(this, e.id);
    if (b.grabUntil > this.world.tick && !alphaCanPerform(e, 'alpha.pounce')) releasePin(this, e);
  }
  /** Gameplay conversion is independent of gore; renderer reads only the detached flag. */
  loseLeg(id: number, gore: 'Full' | 'Reduced' | 'Off'): void {
    return loseLeg(this, id, gore);
  }
  playerSpeedScale(): number {
    return playerSpeedScale(this);
  }
  playerPinned(): boolean {
    return playerPinned(this);
  }
  /** Lion pins accept discrete struggle presses even while knockdown blocks attacks. */
  releasePin(id: number): void {
    const entity = this.world.entities.get(id);
    if (entity?.infected) releasePin(this, entity);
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
  /** Telegraphs share the monotonic infected attack identity and normal VFX event contract. */
  arenaAttackId(): number {
    return this.nextAttackId();
  }
  /** A restored brain (tick fields already rebased): projectiles re-armed, attack ids kept unique. */
  rearmRestored(b: InfectedState): void {
    rearmRestored(this, b);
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
      pool: { ...this.counters, available: this.pool.length },
      cap: this.population.cap,
      count: this.population.living,
      queued: this.director.queue.map(q => ({
        archetype: q.archetype,
        position: q.position,
        options: q.options,
        turning: q.turning ?? false,
      })),
    };
  }
}
