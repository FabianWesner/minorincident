/**
 * Pool and spawn: prewarmed infected records, spawn validation and admission, release back to the pool and
 * settling dead bodies into corpses. Pooled records are reset in place (no allocation per spawn).
 * Context (`PoolContext`): active, counters, director, hooks, humanPerception, humanSpawns, nav, perches, pool, rules,
 * world; plus what awareness.ts, humanBrain.ts need.
 */
import { cloneData } from '../../../core/clone';
import { solidLargeCorpse } from '../../world/SolidRegistry';
import { dogModel } from '../../../data/dogAppearance';
import { megaAlpha } from '../../../data/megaAlpha';
import { leastCrowdedModel, regularInfectedModels } from '../../../data/crowdAppearance';
import { isCorgiModel } from '../../npc/storyProtection';
import { motionResponse } from '../../locomotion/MotionResponse';
import { INFECTED_TOUGHNESS, infectedDef, humanSpeedTier } from '../../../data/infected';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypeFor, alphaTypes } from '../../../data/alphaTypes';
import type { InfectedSpawn, InfectedState } from '../types';
import { gameplayTier } from '../SpawnDirector';
export type { InfectedSpawn } from '../types';
import { initHumanBrain, type HumanBrainContext } from './humanBrain';
import { perceive, type AwarenessContext } from './awareness';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dCos, dSin } from '../../../core/deterministicMath';

export type PoolContext = Pick<
  InfectedSystem,
  | 'active'
  | 'counters'
  | 'director'
  | 'hooks'
  | 'humanPerception'
  | 'humanSpawns'
  | 'nav'
  | 'paths'
  | 'perches'
  | 'pool'
  | 'population'
  | 'rules'
  | 'world'
> &
  AwarenessContext &
  HumanBrainContext;

/** Runner/sprinter look tally around a new spawn (scratch, reset before each use). */
const modelCounts = new Map<string, number>(regularInfectedModels.map(model => [model, 0]));

const transientEntityKeys = [
  'motion',
  'ashDeath',
  'emerging',
  'doorLane',
  'infectionRise',
  'appearance',
  'noiseTarget',
  'attachedTo',
  'hidden',
  'corpse',
  'squashed',
  'corpseThrown',
  'corpseBlast',
] as const satisfies readonly (keyof EntitySnapshot)[];
const transientInfectedKeys = [
  'scripted',
  'clearingStreet',
  'breachApproach',
  'flankTarget',
  'investigate',
  'model',
  'birdDeadMask',
  'roar',
  'pursuit',
  'megaStaggerReady',
  'pipeBombReady',
  'staggerReady',
  'megaRocketIds',
  'proximityNotice',
  'provoked',
  'pressureTarget',
  'arenaBoss',
  'arenaCarrier',
  'megaPhase',
  'megaWeakTicks',
  'megaBurnTicks',
  'megaArmourBroken',
  'knockdowns',
  'cureRegion',
  'territory',
  'vault',
  'specialAttack',
  'specialCooldowns',
  'specialRecoveryUntil',
  'alphaType',
  'alphaSpecialStarted',
  'birdMotion',
  'birdVertical',
] as const satisfies readonly (keyof InfectedState)[];
const transientCombatKeys = ['reaction', 'shieldStress', 'shieldBrokenAt', 'shieldBrokenUntil'] as const;
/** Clears every optional field a previous life may have left on a pooled record; spawn then sets the required ones.
 * A new optional field on EntitySnapshot/InfectedState that must not survive a respawn belongs in these lists. */
export function resetInfectedState(entity: EntitySnapshot): void {
  for (const key of transientEntityKeys) delete entity[key];
  const b = entity.infected!;
  for (const key of transientInfectedKeys) delete b[key];
  if (b.human) {
    delete b.human.focusId;
    delete b.human.focusUntil;
  }
  for (const key of transientCombatKeys) delete entity.combat![key];
}
/** A prewarmed, idle pool record (the system allocates 350 at load). */
export function pooledInfected(): EntitySnapshot {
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
  return {
    id: 0,
    kind: 'infected',
    archetype: '',
    faction: 'infected',
    health: { current: 0, max: 0 },
    transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
    infected: brain,
    combat: { radius: 0.35, armor: 0, shield: false, staggerUntil: 0, attacking: false, damageMultiplier: 1, statuses: [] },
  };
}
/** The director validates the same authored perch that spawn will use. */
export function perchFor(
  sys: PoolContext,
  id: string,
  position: { x: number; z: number },
  perched?: boolean,
): { x: number; z: number; y: number } | undefined {
  if (id !== 'infected.cat' || perched === false) return;
  let closest: { x: number; z: number; y: number } | undefined,
    distance = Infinity;
  for (const point of sys.perches) {
    const d = dHypot(point.x - position.x, point.z - position.z);
    if (d < distance) {
      distance = d;
      closest = point;
    }
  }
  return closest;
}
/** A conversion borrows the initialized record, then admits its existing
 * actor ID in Outbreak.rise; the temporary ID never needs a second position. */
export function spawn(
  sys: PoolContext,
  id: string,
  position: { x: number; y?: number; z: number },
  opts: InfectedSpawn = {},
  conversion = false,
): number {
  const sprinterEvery = sys.rules.sprinterEvery;
  const cadenced = sprinterEvery !== null && (id === 'infected.runner' || id === 'infected.sprinter');
  if (cadenced) id = (sys.humanSpawns + 1) % sprinterEvery === 0 ? 'infected.sprinter' : 'infected.runner';
  // No spawn may stand in for, or be drawn as, the player's corgi.
  if (isCorgiModel(id) || isCorgiModel(opts.variant)) throw new RangeError('The corgi is never an infected spawn');
  infectedDef(id); // throws on an unknown archetype before any other check
  if (id === 'infected.alpha' && opts.variant !== megaAlpha.asset)
    sys.hooks.admitSpawn?.(sys.world, id, opts, gameplayTier(sys.world), 'make');
  const perch = perchFor(sys, id, position, opts.perched);
  if (perch) position = perch;
  checkSpawnSlot(sys, id, position, opts);
  const entity = sys.pool.pop();
  if (!entity) throw new Error('Infected pool exhausted');
  if (cadenced) sys.humanSpawns++;
  entity.locomotion = motionResponse();
  resetInfectedState(entity);
  initRecord(sys, entity, id, position, perch, opts);
  sys.world.entities.adopt(entity);
  sys.world.entities.agentKeys.assign(entity, 'infected', sys.world.seed);
  assignLook(sys, entity, id, position, opts);
  sys.active.push(entity);
  sys.world.spatial.set(entity.id, position.x, position.z);
  sys.counters.reused++;
  const requestedX = entity.transform.x,
    requestedZ = entity.transform.z;
  if (!conversion) sys.world.solids.admit(entity, 'infected.spawn', 4, !opts.offNav);
  // A displaced chasing spawn reacquires from its admitted pose before its idle look-around turns it away.
  if (
    opts.state === 'chase' &&
    entity.infected!.human &&
    !entity.pendingAdmission &&
    (entity.transform.x !== requestedX || entity.transform.z !== requestedZ)
  )
    perceive(sys, entity, entity.infected!, entity.infected!.human);
  return entity.id;
}
/** A level counts successful human emergences (turned officers and civilians too): every Nth is a sprinter. */
function checkSpawnSlot(sys: PoolContext, id: string, position: { x: number; z: number }, opts: InfectedSpawn): void {
  if (opts.yaw !== undefined && !Number.isFinite(opts.yaw)) throw new RangeError('Invalid infected facing');
  if (id === 'infected.crow' && opts.birds !== undefined && (!Number.isInteger(opts.birds) || opts.birds < 1 || opts.birds > 20))
    throw new RangeError('A flock contains 1–20 birds');
  const weight = id === 'infected.crow' ? (opts.birds ?? 20) * 0.25 : 1;
  if (sys.population.living + weight > sys.population.cap) throw new Error('Infected concurrency cap reached');
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z) || (!opts.offNav && sys.nav.cell(position.x, position.z) < 0))
    throw new RangeError('Infected spawn inside collider or outside grid');
}
/** Sets the archetype, health, pose, combat and brain fields of a freshly reset pool record. */
function initRecord(
  sys: PoolContext,
  entity: EntitySnapshot,
  id: string,
  position: { x: number; y?: number; z: number },
  perch: { y: number } | undefined,
  opts: InfectedSpawn,
): void {
  const def = infectedDef(id);
  entity.archetype = id;
  const hp = def.hp * INFECTED_TOUGHNESS * (id === 'infected.alpha' ? sys.rules.alphaHpScale : 1);
  entity.health.current = entity.health.max = hp;
  // XZ-only encounter spawns belong on the authored walking surface. An
  // explicit height still selects support below that floor (stacked routes).
  const floor =
    position.y === undefined
      ? sys.world.districts?.groundHeight(position.x, position.z)
      : sys.world.districts?.supportBelow(position.x, position.z, position.y - 0.7);
  Object.assign(entity.transform, position);
  entity.transform.y = perch?.y ?? 0.7 + (floor ?? 0);
  entity.transform.yaw = opts.yaw ?? 0;
  Object.assign(entity.combat!, {
    radius: def.radius,
    armor: 0,
    shield: def.special === 'shield',
    staggerUntil: 0,
    attacking: false,
    damageMultiplier: 1,
  });
  entity.combat!.statuses.length = 0;
  Object.assign(entity.infected!, {
    hitByPlayer: false,
    state: opts.state ?? 'idle',
    heardTargetId: 0,
    pathGrid: -1,
    grabNextTick: 0,
    combo: 0,
    targetId: 0,
    activeUntil: 0,
    speed: def.speed,
    until: 0,
    cooldown: 0,
    attackId: 0,
    special: def.special,
    hidden: id === 'infected.cat',
    deadAt: -1,
    recoverAt: -1,
    downedAt: undefined,
    downs: 0,
    revived: false,
    reviveUsed: false,
    legLost: false,
    detached: false,
    pack: opts.pack ?? 0,
    packIndex: opts.packIndex ?? 0,
    birds: id === 'infected.crow' ? (opts.birds ?? 20) : 0,
    scatterUntil: 0,
    variant: opts.variant ?? id,
    pathIndex: 0,
    pathRetryAt: 0,
    armyApproach: false,
    goal: -1,
    dx: 0,
    dz: 0,
    grabHits: 0,
    grabUntil: 0,
    grabX: 0,
    grabZ: 0,
    perched: opts.perched ?? id === 'infected.cat',
  });
  entity.infected!.path.length = 0;
  if (entity.infected!.human) entity.infected!.human.directTick = -1;
  for (let bird = 0; bird < 20; bird++) {
    entity.infected!.birdAlive[bird] = Number(bird < entity.infected!.birds);
    entity.infected!.birdPositions[bird * 3] = position.x + dCos(bird * 2.399963) * 2;
    entity.infected!.birdPositions[bird * 3 + 1] = 3;
    entity.infected!.birdPositions[bird * 3 + 2] = position.z + dSin(bird * 2.399963) * 2;
  }
  if (id === 'infected.crow') entity.health.current = entity.health.max = entity.infected!.birds * INFECTED_TOUGHNESS;
  if (sys.humanPerception && def.special === 'lunge') initHumanBrain(sys, entity, opts.tier ?? humanSpeedTier(entity.infected!.variant));
  else delete entity.infected!.human;
}
/** Alpha type, cure region and the visible model (dogs by seed, runners by the least crowded model nearby). */
function assignLook(sys: PoolContext, entity: EntitySnapshot, id: string, position: { x: number; z: number }, opts: InfectedSpawn): void {
  const alphaMix = sys.world.rules.infected.alphaMix;
  if (id === 'infected.alpha' && opts.variant !== megaAlpha.asset && (opts.alphaType || alphaMix)) {
    const alphaType = opts.alphaType ?? alphaTypeFor(alphaMix, entity.id);
    entity.infected!.alphaType = alphaType;
    if (!opts.variant) entity.infected!.variant = alphaTypes[alphaType].look;
  }
  if (opts.cureRegion) entity.infected!.cureRegion = opts.cureRegion;
  if (id === 'infected.dog' && !opts.variant) entity.infected!.variant = dogModel(sys.world.seed, entity.id, true);
  if (!opts.variant && (id === 'infected.runner' || id === 'infected.sprinter')) {
    // A rocket refill admits many actors in one frame. Count the identical
    // neighbourhood directly, without allocating a mapped crowd per spawn.
    const counts = modelCounts;
    for (const model of regularInfectedModels) counts.set(model, 0);
    for (const e of sys.active)
      if (e.health.current > 0 && !e.hidden && !e.infected?.hidden && dHypot(e.transform.x - position.x, e.transform.z - position.z) < 30) {
        const model = e.infected!.model ?? e.infected!.variant;
        if (counts.has(model)) counts.set(model, counts.get(model)! + 1);
      }
    entity.infected!.variant = leastCrowdedModel(regularInfectedModels, counts, entity.id);
  }
}
export function release(sys: PoolContext, entity: EntitySnapshot): void {
  const index = sys.active.indexOf(entity);
  if (index < 0) return;
  sys.active.splice(index, 1);
  if (entity.agent) sys.paths.cancel(entity.agent.key);
  sys.world.entities.delete(entity.id);
  sys.world.spatial.delete(entity.id);
  sys.pool.push(entity);
  sys.counters.released++;
}
/** Keep the existing frozen death figure while returning its simulated slot to the replenishment pool. */
export function settle(sys: PoolContext, entity: EntitySnapshot): void {
  // A recoverable body still owns a live timer and its concurrency slot.
  if (entity.infected!.recoverAt >= 0) return;
  // perf-w6: cloneData gives structuredClone's copy of this plain data (fallback for anything else).
  const body = cloneData({
    ...entity,
    locomotion: undefined,
    motion: undefined,
    combat: { ...entity.combat!, reaction: undefined },
    infected: { ...entity.infected!, human: undefined, path: [], recoverAt: -1 },
  });
  body.corpse = true;
  delete body.locomotion;
  delete body.motion;
  delete body.combat!.reaction;
  delete body.infected!.human;
  body.infected!.path.length = 0;
  release(sys, entity);
  sys.world.entities.replace(body);
  // Only the explicitly solid large bodies enter actor occupancy queries;
  // small human corpses remain visual debris and walkable as before.
  if (solidLargeCorpse(body)) {
    sys.world.spatial.set(body.id, body.transform.x, body.transform.z);
  }
}
/** Once the death/explosion animation settles, keep a static identity record
 * and return the costly brain to the warm pool. Bodies live until level unload. */
export function settleBodies(sys: PoolContext): void {
  for (let i = sys.active.length - 1; i >= 0; i--) {
    const e = sys.active[i];
    if (e.health.current > 0 || e.infected!.recoverAt >= 0 || sys.world.tick - e.infected!.deadAt < 120) continue;
    settle(sys, e);
  }
}
