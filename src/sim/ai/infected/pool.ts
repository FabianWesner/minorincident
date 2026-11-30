/**
 * Pool and spawn: prewarmed infected records, spawn validation and admission, release back to the pool and
 * settling dead bodies into corpses. Pooled records are reset in place (no allocation per spawn).
 */
import { cloneData } from '../../../core/clone';
import { solidLargeCorpse } from '../../world/SolidRegistry';
import { dogModel } from '../../../data/dogAppearance';
import { cureAlphaPopulation, cureAlphaCap, cureRegularAlphaCount, type CureRegion } from '../../../levels/L10/alphaContracts';
import { megaAlpha } from '../../../data/megaAlpha';
import { leastCrowdedModel, regularInfectedModels } from '../../../data/crowdAppearance';
import { isCorgiModel } from '../../npc/storyProtection';
import { motionResponse } from '../../locomotion/MotionResponse';
import { INFECTED_TOUGHNESS, infectedDef, l1SpeedTier, type InfectedSpeedTier } from '../../../data/infected';
import { l3 } from '../../../data/l3';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypeFor, alphaTypes, type AlphaType } from '../../../data/alphaTypes';
import type { InfectedState } from '../types';
import { initHumanBrain, perceive } from './humanBrain';
import type { InfectedSystem } from './InfectedSystem';

export interface InfectedSpawn {
  cureRegion?: CureRegion;
  state?: InfectedState['state'];
  yaw?: number;
  variant?: string;
  alphaType?: AlphaType;
  pack?: number;
  packIndex?: number;
  perched?: boolean;
  birds?: number;
  /** L1 v2 speed tier; derived from the variant when omitted. */ tier?: InfectedSpeedTier;
  /** E32 Mega Alpha introduced in a non-resident region (no loaded nav to validate against). */ offNav?: boolean;
}
/** The director validates the same authored perch that spawn will use. */
export function perchFor(
  sys: InfectedSystem,
  id: string,
  position: { x: number; z: number },
  perched?: boolean,
): { x: number; z: number; y: number } | undefined {
  if (id !== 'infected.cat' || perched === false) return;
  let closest: { x: number; z: number; y: number } | undefined,
    distance = Infinity;
  for (const point of sys.perches) {
    const d = Math.hypot(point.x - position.x, point.z - position.z);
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
  sys: InfectedSystem,
  id: string,
  position: { x: number; y?: number; z: number },
  opts: InfectedSpawn = {},
  conversion = false,
): number {
  const l3Human = sys.world.scenario === 'L3' && (id === 'infected.runner' || id === 'infected.sprinter');
  // Count successful emergences, including turned officers and civilians. Clothes do not determine chase speed.
  if (l3Human) id = (sys.l3HumanSpawns + 1) % l3.infected.sprinterEvery === 0 ? 'infected.sprinter' : 'infected.runner';
  // E32-AC08: no spawn may stand in for, or be drawn as, the player's corgi.
  if (isCorgiModel(id) || isCorgiModel(opts.variant)) throw new RangeError('The corgi is never an infected spawn');
  const def = infectedDef(id);
  if (id === 'infected.alpha' && opts.variant !== megaAlpha.asset && (sys.world.scenario === 'L10' || opts.cureRegion)) {
    if (!opts.cureRegion) throw new RangeError('L10 regular Alpha requires an authored cure region');
    if (cureRegularAlphaCount(cureAlphaPopulation(sys.world), opts.cureRegion) >= cureAlphaCap(opts.cureRegion, sys.director.tier))
      throw new Error('L10 regular Alpha region cap reached');
  }
  const perch = perchFor(sys, id, position, opts.perched);
  if (perch) position = perch;
  if (opts.yaw !== undefined && !Number.isFinite(opts.yaw)) throw new RangeError('Invalid infected facing');
  if (id === 'infected.crow' && opts.birds !== undefined && (!Number.isInteger(opts.birds) || opts.birds < 1 || opts.birds > 20))
    throw new RangeError('A flock contains 1–20 birds');
  const weight = id === 'infected.crow' ? (opts.birds ?? 20) * 0.25 : 1;
  if (sys.director.count + weight > sys.director.cap) throw new Error('Infected concurrency cap reached');
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z) || (!opts.offNav && sys.nav.cell(position.x, position.z) < 0))
    throw new RangeError('Infected spawn inside collider or outside grid');
  const entity = sys.pool.pop();
  if (!entity) throw new Error('Infected pool exhausted');
  if (l3Human) sys.l3HumanSpawns++;
  entity.locomotion = motionResponse();
  delete entity.motion;
  // A released tent resident no longer owns its old doorway. Pooled street
  // arrivals must receive normal movement and body separation again.
  delete entity.ashDeath;
  delete entity.emerging;
  delete entity.doorLane;
  delete entity.infected!.scripted;
  delete entity.infected!.clearingStreet;
  delete entity.infected!.breachApproach;
  delete entity.infected!.l4FlankTarget;
  delete entity.infected!.investigate;
  delete entity.infected!.model;
  delete entity.infected!.birdDeadMask;
  delete entity.infectionRise;
  delete entity.appearance;
  delete entity.noiseTarget;
  delete entity.attachedTo;
  delete entity.hidden;
  delete entity.corpse;
  delete entity.squashed;
  delete entity.infected!.roar;
  delete entity.corpseThrown;
  delete entity.corpseBlast;
  delete entity.infected!.pursuit;
  delete entity.infected!.megaStaggerReady;
  delete entity.infected!.pipeBombReady;
  delete entity.infected!.staggerReady;
  delete entity.infected!.megaRocketIds;
  delete entity.infected!.proximityNotice;
  delete entity.infected!.provoked;
  delete entity.infected!.pressureTarget;
  delete entity.infected!.arenaBoss;
  delete entity.infected!.arenaCarrier;
  delete entity.infected!.megaPhase;
  delete entity.infected!.megaWeakTicks;
  delete entity.infected!.megaBurnTicks;
  delete entity.infected!.megaArmourBroken;
  if (entity.infected!.l1) {
    delete entity.infected!.l1.focusId;
    delete entity.infected!.l1.focusUntil;
  }
  delete entity.infected!.knockdowns;
  delete entity.infected!.cureRegion;
  delete entity.infected!.territory;
  delete entity.infected!.vault;
  delete entity.infected!.specialAttack;
  delete entity.infected!.specialCooldowns;
  delete entity.infected!.specialRecoveryUntil;
  delete entity.infected!.alphaType;
  delete entity.infected!.alphaSpecialStarted;
  entity.archetype = id;
  const hp = def.hp * INFECTED_TOUGHNESS * (sys.world.scenario === 'L7' && id === 'infected.alpha' ? 1.5 : 1);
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
  delete entity.combat!.reaction;
  delete entity.combat!.shieldStress;
  delete entity.combat!.shieldBrokenAt;
  delete entity.combat!.shieldBrokenUntil;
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
    l4ArmyApproach: false,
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
  if (entity.infected!.l1) entity.infected!.l1.directTick = -1;
  delete entity.infected!.birdMotion;
  delete entity.infected!.birdVertical;
  for (let bird = 0; bird < 20; bird++) {
    entity.infected!.birdAlive[bird] = Number(bird < entity.infected!.birds);
    entity.infected!.birdPositions[bird * 3] = position.x + Math.cos(bird * 2.399963) * 2;
    entity.infected!.birdPositions[bird * 3 + 1] = 3;
    entity.infected!.birdPositions[bird * 3 + 2] = position.z + Math.sin(bird * 2.399963) * 2;
  }
  if (id === 'infected.crow') entity.health.current = entity.health.max = entity.infected!.birds * INFECTED_TOUGHNESS;
  if (sys.l1 && def.special === 'lunge') initHumanBrain(sys, entity, opts.tier ?? l1SpeedTier(entity.infected!.variant));
  else delete entity.infected!.l1;
  sys.world.entities.adopt(entity);
  if (
    id === 'infected.alpha' &&
    opts.variant !== megaAlpha.asset &&
    (opts.alphaType || ['L3', 'L4', 'L5', 'L6', 'L7', 'L9', 'L10'].includes(sys.world.scenario ?? ''))
  ) {
    const alphaType = opts.alphaType ?? alphaTypeFor(sys.world.scenario ?? undefined, entity.id);
    entity.infected!.alphaType = alphaType;
    if (!opts.variant) entity.infected!.variant = alphaTypes[alphaType].look;
  }
  if (opts.cureRegion) entity.infected!.cureRegion = opts.cureRegion;
  if (id === 'infected.dog' && !opts.variant) entity.infected!.variant = dogModel(sys.world.seed, entity.id, true);
  if (!opts.variant && (id === 'infected.runner' || id === 'infected.sprinter')) {
    // A rocket refill admits many actors in one frame. Count the identical
    // neighbourhood directly, without allocating a mapped crowd per spawn.
    const counts = sys.spawnModelCounts;
    for (const model of regularInfectedModels) counts.set(model, 0);
    for (const e of sys.active)
      if (
        e.health.current > 0 &&
        !e.hidden &&
        !e.infected?.hidden &&
        Math.hypot(e.transform.x - position.x, e.transform.z - position.z) < 30
      ) {
        const model = e.infected!.model ?? e.infected!.variant;
        if (counts.has(model)) counts.set(model, counts.get(model)! + 1);
      }
    entity.infected!.variant = leastCrowdedModel(regularInfectedModels, counts, entity.id);
  }
  sys.active.push(entity);
  sys.world.spatial.set(entity.id, position.x, position.z);
  sys.counters.reused++;
  const requestedX = entity.transform.x,
    requestedZ = entity.transform.z;
  if (!conversion) sys.world.solids.admit(entity, 'infected.spawn', 4, !opts.offNav);
  // A displaced chasing spawn reacquires from its admitted pose before its
  // idle look-around turns it away. Unshifted spawns retain normal perception
  // timing, allowing their caller to finish setting their facing/intent.
  if (
    opts.state === 'chase' &&
    entity.infected!.l1 &&
    !entity.pendingAdmission &&
    (entity.transform.x !== requestedX || entity.transform.z !== requestedZ)
  )
    perceive(sys, entity, entity.infected!, entity.infected!.l1);
  return entity.id;
}
export function release(sys: InfectedSystem, entity: EntitySnapshot): void {
  const index = sys.active.indexOf(entity);
  if (index < 0) return;
  sys.active.splice(index, 1);
  sys.world.entities.delete(entity.id);
  sys.world.spatial.delete(entity.id);
  sys.pool.push(entity);
  sys.counters.released++;
}
/** Keep the existing frozen death figure while returning its simulated slot to the replenishment pool. */
export function settle(sys: InfectedSystem, entity: EntitySnapshot): void {
  // A recoverable body still owns a live timer and its concurrency slot.
  if (entity.infected!.recoverAt >= 0) return;
  // perf-w6: cloneData gives structuredClone's copy of this plain data (fallback for anything else).
  const body = cloneData({
    ...entity,
    locomotion: undefined,
    motion: undefined,
    combat: { ...entity.combat!, reaction: undefined },
    infected: { ...entity.infected!, l1: undefined, path: [], recoverAt: -1 },
  });
  body.corpse = true;
  delete body.locomotion;
  delete body.motion;
  delete body.combat!.reaction;
  delete body.infected!.l1;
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
export function settleBodies(sys: InfectedSystem): void {
  for (let i = sys.active.length - 1; i >= 0; i--) {
    const e = sys.active[i];
    if (e.health.current > 0 || e.infected!.recoverAt >= 0 || sys.world.tick - e.infected!.deadAt < 120) continue;
    settle(sys, e);
  }
}
