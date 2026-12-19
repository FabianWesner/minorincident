import { dAtan2, dHypot } from '../../core/deterministicMath';
import { actorRadius } from '../world/SolidRegistry';
import { civicAllies } from '../../data/allyRoster';
import { FIXED_DT } from '../../core/Clock';
import { SimPhase, TickSlot } from '../../core/SimPhase';
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { angleDelta, faceMotion, followerTracking, motionResponse, resetResponse, respond } from '../../core/MotionResponse';
import { idleEligible, idleLookYaw } from '../group/groupNature';
import { Status } from '../status/Status';
import { groundAgent } from '../world/grounding';
import { isLiveInfected } from '../../core/liveInfected';
import { campaignTuning } from '../../data/campaignTuning';
import { gait } from '../body/bodyState';
import { riseGait } from '../body/motion';

/** Navigation/behaviour supplies intent; static sweeps remain authoritative. */
export function moveAgent(
  e: EntitySnapshot,
  vx: number,
  vz: number,
  nav: NavGrid,
  tick: number,
  radius = actorRadius(e),
  impulse = false,
  tracking?: Parameters<typeof respond>[3],
): void {
  const state = (e.locomotion ??= motionResponse());
  if (state.updatedAt === tick) return;
  // A nail fixes the foot immediately, including during a committed charge.
  if (e.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > tick)) {
    resetResponse(state);
    state.updatedAt = tick;
    return;
  }
  // Lost legs (combat/bodyState): limp or crawl, for steering and authored lunges alike; a getting-up body crawls on its
  // knees, then staggers (fallModel.riseGait, PO 12-19).
  const legs = (e.body ? gait(e) : 1) * (e.combat?.reaction?.heavy ? riseGait(e, tick) : 1);
  if (impulse) {
    state.vx = vx * legs;
    state.vz = vz * legs;
    state.ax = state.az = 0;
  } else {
    const speed = (Status.speed(e) * legs) / (nav.movementCost?.(e.transform.x, e.transform.z) ?? 1),
      ally = e.civilian?.ally;
    const following = e.civilian?.survivor?.briskAt === tick || (ally?.follow && !ally.targetId && !ally.strikeAt);
    respond(state, vx * speed, vz * speed, tracking ?? (following ? followerTracking : undefined));
  }
  state.updatedAt = tick;
  const x = e.transform.x,
    z = e.transform.z;
  if (state.vx !== 0 || state.vz !== 0) nav.move(e.transform, state.vx * FIXED_DT, state.vz * FIXED_DT, radius);
  const territory = e.infected?.territory;
  if (
    territory &&
    dHypot(e.transform.x - territory.x, e.transform.z - territory.z) > territory.radius &&
    dHypot(e.transform.x - territory.x, e.transform.z - territory.z) > dHypot(x - territory.x, z - territory.z)
  ) {
    e.transform.x = x;
    e.transform.z = z;
  }
  const actualX = (e.transform.x - x) / FIXED_DT,
    actualZ = (e.transform.z - z) / FIXED_DT;
  // Do not accumulate velocity into a wall. Collision/forced displacement takes
  // priority over the response bound; animation consumes the resolved movement.
  if (dHypot(actualX - state.vx, actualZ - state.vz) > 0.05) {
    state.vx = actualX;
    state.vz = actualZ;
    state.ax = state.az = 0;
  }
  e.transform.yaw = faceMotion(state, e.transform.yaw, actualX, actualZ);
  if (e.companion) Object.assign((e.companion.velocity ??= { x: 0, z: 0 }), { x: actualX, z: actualZ });
}
/** Fastest turn of a walking person towards its travel direction (rad/s). */
export const travelTurnRadS = 15;
/** True when this tick's displacement (dx, dz) runs against the velocity the body itself asked for. */
export function shovedBack(own: { vx: number; vz: number } | undefined, dx: number, dz: number): boolean {
  return !!own && dx * own.vx + dz * own.vz < 0;
}
function actor(e: EntitySnapshot): boolean {
  return !e.corpse && !!(e.infected || e.civilian || e.companion || e.escort);
}
// perf: module constants instead of an array literal per call (same membership tests).
const forcedCivilianStates: ReadonlySet<string> = new Set(['grabbed', 'down', 'rising', 'finished', 'infected']);
const forcedEscortStates: ReadonlySet<string> = new Set(['downed', 'dead']);
// Corgi hiding still follows at the survivor's heels; it must retain its response.
function forced(e: EntitySnapshot, tick: number, world: SimWorld): boolean {
  return !!(
    world.systems.npcs?.civilians.holds(e.id) ||
    e.hidden ||
    e.health.current <= 0 ||
    e.attachedTo !== undefined ||
    e.passengerOf !== undefined ||
    (e.infectionRise && tick < e.infectionRise.until) ||
    e.infected?.hidden ||
    e.infected?.perched ||
    // A barricade vault places the body on its authored arc every tick.
    e.infected?.vault ||
    (e.infected && e.infected.grabUntil > tick) ||
    (e.combat && e.combat.staggerUntil > tick) ||
    forcedCivilianStates.has(e.civilian?.state ?? '') ||
    (e.civilian && e.civilian.knockedUntil > tick) ||
    forcedEscortStates.has(e.escort?.state ?? '')
  );
}
/** Runs once per world. Brakes actors whose behaviour supplies no movement this
 * tick, then publishes post-separation/grounding displacement for every figure. */
export function installAgentMotion(world: SimWorld): void {
  const previous = new Map<number, { x: number; z: number; following: boolean; hidden: boolean }>();
  const rejectedCompanions = new Map<EntitySnapshot, EntitySnapshot>();
  world.events.on('sim.tick', () => recordPrevious(world, previous), SimPhase.intent);
  world.events.on('sim.tick', () => brakeIdle(world), TickSlot.agentResponse);
  world.events.on('sim.tick', () => clampFollowers(world, previous), TickSlot.followerClamp);
  // Facing is part of the long physical footprint and must precede the final contact transaction.
  world.events.on('sim.tick', () => faceTravel(world, previous), TickSlot.facing);
  world.events.on('sim.tick', () => publishMotion(world, previous, rejectedCompanions), TickSlot.motionPublish);
}

type Previous = Map<number, { x: number; z: number; following: boolean; hidden: boolean }>;
/** Records each actor's pose before movement and resets the response of forced actors. */
function recordPrevious(world: SimWorld, previous: Previous): void {
  for (const [id] of previous) if (!world.entities.get(id) || world.entities.get(id)!.corpse) previous.delete(id);
  for (const e of world.entities.iterate())
    if (actor(e)) {
      const p = previous.get(e.id) ?? { x: e.transform.x, z: e.transform.z, following: false, hidden: false };
      p.x = e.transform.x;
      p.z = e.transform.z;
      p.following = e.civilian?.survivor?.mode === 'follow';
      p.hidden = !!(e.attachedTo !== undefined && (e.hidden || e.infected?.hidden));
      previous.set(e.id, p);
      if (forced(e, world.tick, world) && e.locomotion) resetResponse(e.locomotion);
    }
}
/** Brakes actors whose behaviour supplied no movement this tick. */
function brakeIdle(world: SimWorld): void {
  const nav = world.systems.infected!.nav;
  for (const e of world.entities.iterate())
    if (actor(e) && !forced(e, world.tick, world) && e.locomotion && e.locomotion.updatedAt !== world.tick) {
      const yaw = e.transform.yaw;
      moveAgent(
        e,
        0,
        0,
        e.infected ? world.systems.infected!.infectedNav : nav,
        world.tick,
        actorRadius(e),
        false,
        e.companion ? world.rules.companion.brakeResponse : world.followers.tracking(e),
      );
      world.spatial.set(e.id, e.transform.x, e.transform.z);
      // Braking retains the authored approach distance. The windup owns facing,
      // so residual steering must not turn the strike away from its victim.
      if (e.infected?.state === 'attack') e.transform.yaw = yaw;
    }
}
/** Follower post-separation clamp, then grounding at the final position. */
function clampFollowers(world: SimWorld, previous: Previous): void {
  for (const e of world.entities.iterate())
    if (actor(e)) {
      const p = previous.get(e.id);
      if (!p) continue;
      if (p.following && !forced(e, world.tick, world)) world.followers.postSeparation(e, p);
      groundAgent(world, e);
    }
}
/** Followers and gunners face their travel unless aiming (facing precedes the final contact transaction). */
function faceTravel(world: SimWorld, previous: Previous): void {
  world.solids.contactGeometry.prepare(world.tick);
  for (const e of world.entities.iterate()) {
    if (!e.companion) {
      const c = e.civilian,
        ally = c?.ally,
        motion = e.locomotion;
      // Followers and gunners can overwrite walking yaw with an aim/formation pose. Leave other controllers and passive nudges alone.
      if (!c || c.pet || c.enclosureAnimal || e.infected || e.health.current <= 0) continue;
      if (!c.survivor && !ally?.follow && !ally?.gun && ally?.role !== 'officer' && ally?.role !== 'soldier') continue;
      if (c.survivor?.mode === 'follow') idleSurvivor(world, e);
      if (motion?.updatedAt !== world.tick || dHypot(motion.vx, motion.vz) <= 0.12) {
        if (ally) delete ally.aimMoveAt;
        continue;
      }
    }
    // A waiting Metro pet sidesteps for the queue while retaining the shaft-facing pose.
    // People turn to their travel at a bounded rate: a half turn takes a fifth of a second, and a one-tick shove in a
    // dense group no longer flips the body (figure-ai review: 2210 facing flips among the L8 survivors in one run).
    const turnLimit = e.companion
      ? e.companion.following
        ? Infinity
        : (world.solids.contactGeometry.companionQueue?.waitingTurnRadS ?? Infinity) * FIXED_DT
      : travelTurnRadS * FIXED_DT;
    if (turnLimit === 0) continue;
    const p = previous.get(e.id);
    if (!p) continue;
    const dx = e.transform.x - p.x,
      dz = e.transform.z - p.z;
    if (dHypot(dx, dz) / FIXED_DT <= (e.companion ? 0.5 : 0.12)) {
      if (e.civilian?.ally) delete e.civilian.ally.aimMoveAt;
      continue;
    }
    // A body shoved back against its own way (a queue at a gate, a jam of followers) keeps facing where it is going:
    // turning to every push had a waiting group flip its facing several times a second (figure-ai review, L8 tick 4740).
    if (shovedBack(e.companion ? undefined : e.locomotion, dx, dz)) continue;
    const a = e.civilian?.ally,
      target = a && world.entities.get(a.targetId);
    const aiming =
      !!a &&
      !!target?.infected &&
      isLiveInfected(target) &&
      e.civilian?.story?.clip === 'shoot' &&
      world.tick >= (a.reloadUntil ?? 0) &&
      dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) <= (a.gun?.rangeM ?? civicAllies.officer.rangeM + 4);
    if (aiming && world.systems.npcs?.prepareAimFacing(e.id, world.tick)) continue;
    if (aiming && world.tick >= (a!.aimMoveRestUntil ?? 0)) {
      a!.aimMoveAt ??= world.tick;
      if (world.tick - a!.aimMoveAt < 120) continue;
      a!.aimMoveRestUntil = world.tick + 30;
    }
    if (a && (!aiming || world.tick < (a.aimMoveRestUntil ?? 0))) delete a.aimMoveAt;
    const heading = -dAtan2(dz, dx),
      error = angleDelta(e.transform.yaw, heading);
    if (Math.abs(error) > 0.3) {
      const next = heading - Math.sign(error) * 0.3;
      e.transform.yaw = turnLimit === Infinity ? next : e.transform.yaw + Math.sign(error) * Math.min(Math.abs(error) - 0.3, turnLimit);
      if (e.locomotion) e.locomotion.omega = 0;
    }
  }
}
/** Publishes resolved displacement as motion and tracks companions that hold a body (contact yield). */
function publishMotion(world: SimWorld, previous: Previous, rejectedCompanions: Map<EntitySnapshot, EntitySnapshot>): void {
  rejectedCompanions.clear();
  for (const e of world.entities.iterate())
    if (actor(e)) {
      const p = previous.get(e.id);
      if (!p) continue;
      const dx = e.transform.x - p.x,
        dz = e.transform.z - p.z,
        distance = dHypot(dx, dz);
      const motion = (e.motion ??= { velocity: { x: 0, z: 0 }, speed: 0, moving: false, distance: e.id * 0.137 });
      world.hooks.followers?.observeContact?.(world, e, distance, forced(e, world.tick, world), rejectedCompanions);
      // Boarders are repositioned with the APC before this resolved-motion
      // pass. Their roots travel with the hull, so suppressing their render
      // motion left a stationary attack pose sliding along the vehicle.
      // A hidden passenger can be placed at an exit in this tick. That
      // relocation is not a stride and must not drive its first visible pose.
      const emerged = p.hidden && !e.hidden && !e.infected?.hidden;
      motion.velocity.x = emerged ? 0 : dx / FIXED_DT;
      motion.velocity.z = emerged ? 0 : dz / FIXED_DT;
      motion.speed = emerged ? 0 : distance / FIXED_DT;
      motion.moving = motion.speed > (motion.moving ? 0.04 : 0.12);
      if (distance < 3) motion.distance += distance;
    }
  world.hooks.followers?.finishContacts?.(world, rejectedCompanions);
}

/** A resting follower records when it came to rest and, once settled, looks around
 * (toward threats, the courier, a neighbour or a personal glance) instead of freezing in its last walking yaw. */
function idleSurvivor(world: SimWorld, e: EntitySnapshot): void {
  // L7 keeps its resting evacuees facing where they stopped, so it skips the glance and its rest bookkeeping.
  if (world.hooks.followers?.idleGlances?.(world, e) === false) return;
  const turnRadS = campaignTuning.followers.idleTurnRadS;
  const s = e.civilian!.survivor!,
    motion = e.locomotion,
    tick = world.tick;
  const still = !motion || dHypot(motion.vx, motion.vz) < 0.05;
  if (!still) {
    delete s.restAt;
    delete s.stirAt;
    return;
  }
  s.restAt ??= tick;
  if (tick - s.restAt < 20 || !idleEligible(e)) return;
  const yaw = idleLookYaw(world, e);
  if (yaw === undefined) return;
  // An easy head-and-shoulders turn: quick for a large glance, slowing as it settles.
  const delta = angleDelta(e.transform.yaw, yaw);
  e.transform.yaw += Math.max(-turnRadS, Math.min(turnRadS, delta * 2.5)) * FIXED_DT;
}
