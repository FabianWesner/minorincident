/**
 * Pool and spawn: prewarmed infected records, spawn validation and admission, release back to the pool and
 * settling dead bodies into corpses. Pooled records are reset in place (no allocation per spawn).
 * Context (`PoolContext`): active, counters, director, hooks, humanPerception, humanSpawns, nav, pool, rules,
 * world; plus what awareness.ts, humanBrain.ts need.
 */
import { spawnAdmission } from '../../population/spawnQuotas';
import { cloneData } from '../../../core/clone';
import { solidLargeCorpse } from '../../world/SolidRegistry';
import { dogModel } from '../../../data/dogAppearance';
import { leastCrowdedModel, regularInfectedModels } from '../../../data/crowdAppearance';
import { isCorgiModel } from '../../targeting/storyProtection';
import { motionResponse } from '../../../core/MotionResponse';
import { INFECTED_TOUGHNESS, infectedDef, infectedTraits, humanSpeedTier } from '../../../data/infected';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypeFor, alphaTypes } from '../../../data/alphaTypes';
import type { InfectedSpawn, InfectedState } from '../types';
export type { InfectedSpawn } from '../types';
import { initHumanBrain, type HumanBrainContext } from './humanBrain';
import { perceive, type AwarenessContext } from './awareness';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot } from '../../../core/deterministicMath';
import { dropPath } from '../../steering/route';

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
  | 'pool'
  | 'population'
  | 'rules'
  | 'world'
> &
  AwarenessContext &
  HumanBrainContext;

/** Runner/sprinter look tally around a new spawn (scratch, reset before each use). */
const modelCounts = new Map<string, number>(regularInfectedModels.map(model => [model, 0]));

/** Factory reset of a pooled record: it becomes exactly a fresh `pooledInfected()`. Every key a previous life added is
 * dropped (no hand list of transient fields), arrays are refilled in place; spawn then sets the archetype's values. */
export function resetInfectedState(entity: EntitySnapshot): void {
  resetFrom((template ??= pooledInfected()) as unknown as Fields, entity as unknown as Fields);
}
type Fields = Record<string, unknown>;
let template: EntitySnapshot | undefined;
function resetFrom(from: Fields, target: Fields): void {
  for (const key of Object.keys(target)) if (!(key in from)) delete target[key];
  for (const [key, value] of Object.entries(from)) {
    const current = target[key];
    if (Array.isArray(value)) {
      if (Array.isArray(current)) {
        current.length = 0;
        for (const item of value) current.push(item);
      } else target[key] = [...value];
    } else if (value && typeof value === 'object') {
      if (current && typeof current === 'object' && !Array.isArray(current)) resetFrom(value as Fields, current as Fields);
      else target[key] = cloneData(value);
    } else target[key] = value;
  }
}
/** A prewarmed, idle pool record (the system allocates 350 at load). */
export function pooledInfected(): EntitySnapshot {
  const brain: InfectedState = {
    state: 'idle',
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
/** A conversion borrows the initialized record, then admits its existing
 * actor ID in Outbreak.rise; the temporary ID never needs a second position. */
export function spawn(
  sys: PoolContext,
  id: string,
  position: { x: number; y?: number; z: number },
  opts: InfectedSpawn = {},
  conversion = false,
): number {
  const selected = sys.world.hooks.infected?.spawnArchetype?.(id, sys.humanSpawns);
  if (selected !== undefined) id = selected;
  // No spawn may stand in for, or be drawn as, the player's corgi.
  if (isCorgiModel(id) || isCorgiModel(opts.variant)) throw new RangeError('The corgi is never an infected spawn');
  infectedDef(id); // throws on an unknown archetype before any other check
  spawnAdmission(sys.world, id, opts, 'make');
  checkSpawnSlot(sys, id, position, opts);
  const entity = sys.pool.pop();
  if (!entity) throw new Error('Infected pool exhausted');
  if (selected !== undefined) sys.humanSpawns++;
  resetInfectedState(entity);
  entity.locomotion = motionResponse();
  // The new identity first: the human brain draws its speed and reaction from the agent's own key and stream.
  sys.world.entities.agentKeys.assign(entity, 'infected', sys.world.seed);
  initRecord(sys, entity, id, position, opts);
  sys.world.entities.adopt(entity);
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
  if (sys.population.room('ceiling') < 1) throw new Error('Infected concurrency cap reached');
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z) || (!opts.offNav && sys.nav.cell(position.x, position.z) < 0))
    throw new RangeError('Infected spawn inside collider or outside grid');
}
/** Sets the archetype, health, pose, combat and brain fields of a freshly reset pool record. */
function initRecord(
  sys: PoolContext,
  entity: EntitySnapshot,
  id: string,
  position: { x: number; y?: number; z: number },
  opts: InfectedSpawn,
): void {
  const def = infectedDef(id);
  entity.archetype = id;
  const hp = def.hp * INFECTED_TOUGHNESS * (def.alpha ? sys.rules.alphaHpScale : 1);
  entity.health.current = entity.health.max = hp;
  // XZ-only encounter spawns belong on the authored walking surface. An
  // explicit height still selects support below that floor (stacked routes).
  const floor =
    position.y === undefined
      ? sys.world.systems.districts?.groundHeight(position.x, position.z)
      : sys.world.systems.districts?.supportBelow(position.x, position.z, position.y - 0.7);
  Object.assign(entity.transform, position);
  entity.transform.y = 0.7 + (floor ?? 0);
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
    hidden: false,
    deadAt: -1,
    fallingRadius: undefined,
    recoverAt: -1,
    downedAt: undefined,
    downs: 0,
    revived: false,
    reviveUsed: false,
    legLost: false,
    detached: false,
    pack: opts.pack ?? 0,
    packIndex: opts.packIndex ?? 0,
    variant: opts.variant ?? id,
    pathIndex: 0,
    goal: -1,
    dx: 0,
    dz: 0,
    grabHits: 0,
    grabUntil: 0,
    grabX: 0,
    grabZ: 0,
    perched: opts.perched ?? false,
  });
  dropPath(entity.infected!);
  if (sys.humanPerception && def.special === 'lunge') initHumanBrain(sys, entity, opts.tier ?? humanSpeedTier(entity.infected!.variant));
  else delete entity.infected!.human;
}
/** Alpha type, cure region and the visible model (dogs by seed, runners by the least crowded model nearby). */
function assignLook(sys: PoolContext, entity: EntitySnapshot, id: string, position: { x: number; z: number }, opts: InfectedSpawn): void {
  const alphaMix = sys.world.rules.infected.alphaMix;
  const traits = infectedTraits(id);
  if (traits?.alpha && (opts.alphaType || alphaMix)) {
    const alphaType = opts.alphaType ?? alphaTypeFor(alphaMix, entity.agent!.key);
    entity.infected!.alphaType = alphaType;
    if (!opts.variant) entity.infected!.variant = alphaTypes[alphaType].look;
  }
  if (opts.encounterRegion) entity.infected!.encounterRegion = opts.encounterRegion;
  if (traits?.dogLook && !opts.variant) entity.infected!.variant = dogModel(sys.world.seed, entity.id, true);
  if (!opts.variant && traits?.regular) {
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
  dropPath(body.infected!, 'path');
  release(sys, entity);
  sys.world.entities.replace(body);
  // Only the explicitly solid large bodies enter actor occupancy queries;
  // small human corpses remain visual debris and walkable as before.
  if (solidLargeCorpse(body, sys.world)) {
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
