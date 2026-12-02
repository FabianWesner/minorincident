import { dAtan2, dHypot, dCos, dSin } from '../../core/deterministicMath';
import { actorRadius, courierFollower, solidLargeCorpse } from '../world/SolidRegistry';
import { civicAllies } from '../../data/allyRoster';
import { FIXED_DT } from '../../core/Clock';
import { SimPhase, TickSlot } from '../../core/SimPhase';
import type { NavGrid } from '../ai/NavGrid';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { angleDelta, faceMotion, motionResponse, resetResponse, respond } from './MotionResponse';
import { idleEligible, idleLookYaw } from '../outbreak/groupNature';
import { Status } from '../combat/Status';
import { followerTracking } from '../followers/tracking';
import { isLiveInfected } from '../../core/liveInfected';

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
  if (impulse) {
    state.vx = vx;
    state.vz = vz;
    state.ax = state.az = 0;
  } else {
    const speed = Status.speed(e) / (nav.movementCost?.(e.transform.x, e.transform.z) ?? 1),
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
/** Scripted story walks (hand-overs) cross shop steps without the crowd foot solver's ground probe: support the body
 * on the highest ground under either foot (0.22 m fore and aft), so the trailing foot never sinks into the step edge. */
function stepSupport(world: SimWorld, e: EntitySnapshot): number {
  const d = world.districts!,
    x = e.transform.x,
    z = e.transform.z,
    stride = e.companion ? 0.55 : e.civilian?.supportFeet ? 0.4 : 0.22,
    fx = dCos(e.transform.yaw) * stride,
    fz = -dSin(e.transform.yaw) * stride;
  const support = (px: number, pz: number) => (e.companion ? d.groundBelow(px, pz, e.transform.y - 0.3) : d.groundHeight(px, pz));
  const height = Math.max(support(x, z), support(x + fx, z + fz), support(x - fx, z - fz));
  if (!e.companion) return height;
  const sx = dSin(e.transform.yaw) * 0.18,
    sz = dCos(e.transform.yaw) * 0.18;
  return Math.max(
    height,
    support(x + fx + sx, z + fz + sz),
    support(x + fx - sx, z + fz - sz),
    support(x - fx + sx, z - fz + sz),
    support(x - fx - sx, z - fz - sz),
  );
}
/** Feet support is resolved before the final collision commit, and again after a contact correction. */
export function groundAgent(world: SimWorld, e: EntitySnapshot): void {
  if (world.hooks.drivesActor?.(world, e, 'pose')) return;
  if (world.districts && !e.infected && !e.survivor)
    e.transform.y =
      (e.companion ? 0.3 : 0.7) +
      (e.civilian?.floorY ??
        (e.companion || e.civilian?.story || e.civilian?.supportFeet
          ? stepSupport(world, e)
          : world.districts.groundHeight(e.transform.x, e.transform.z)));
}
function actor(e: EntitySnapshot): boolean {
  return !e.corpse && !!(e.infected || e.civilian || e.companion || e.escort);
}
// Corgi hiding still follows at the survivor's heels; it must retain its response.
function forced(e: EntitySnapshot, tick: number, world: SimWorld): boolean {
  return !!(
    world.npcs?.civilians.holds(e.id) ||
    e.hidden ||
    e.health.current <= 0 ||
    e.attachedTo !== undefined ||
    e.passengerOf !== undefined ||
    (e.infectionRise && tick < e.infectionRise.until) ||
    e.infected?.hidden ||
    e.infected?.perched ||
    (e.infected && e.infected.grabUntil > tick) ||
    (e.combat && e.combat.staggerUntil > tick) ||
    ['grabbed', 'down', 'rising', 'finished', 'infected'].includes(e.civilian?.state ?? '') ||
    (e.civilian && e.civilian.knockedUntil > tick) ||
    ['downed', 'dead'].includes(e.escort?.state ?? '')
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
  const nav = world.infected!.nav;
  for (const e of world.entities.iterate())
    if (actor(e) && !forced(e, world.tick, world) && e.locomotion && e.locomotion.updatedAt !== world.tick) {
      const yaw = e.transform.yaw;
      moveAgent(
        e,
        0,
        0,
        e.infected ? world.infected!.infectedNav : nav,
        world.tick,
        actorRadius(e),
        false,
        world.hooks.followers?.brakesUntracked?.(world) ? undefined : world.followers.tracking(e),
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
  for (const e of world.entities.iterate()) {
    if (!e.companion) {
      const c = e.civilian,
        ally = c?.ally,
        motion = e.locomotion;
      // Followers and gunners can overwrite walking yaw with an aim/formation pose. Leave other controllers and passive nudges alone.
      if (!c || c.pet || c.enclosureAnimal || e.infected || e.health.current <= 0) continue;
      if (!c.survivor && !ally?.follow && !ally?.gun && ally?.role !== 'officer' && ally?.role !== 'soldier') continue;
      if (!world.hooks.followers?.hurried?.(world) && c.survivor?.mode === 'follow') idleSurvivor(world, e);
      if (motion?.updatedAt !== world.tick || dHypot(motion.vx, motion.vz) <= 0.12) {
        if (ally) delete ally.aimMoveAt;
        continue;
      }
    }
    // A waiting Metro pet sidesteps for the queue while retaining the shaft-facing pose.
    if (e.companion && world.hooks.contact?.queueing?.(world) && !e.companion.following) continue;
    const p = previous.get(e.id);
    if (!p) continue;
    const dx = e.transform.x - p.x,
      dz = e.transform.z - p.z;
    if (dHypot(dx, dz) / FIXED_DT <= (e.companion ? 0.5 : 0.12)) {
      if (e.civilian?.ally) delete e.civilian.ally.aimMoveAt;
      continue;
    }
    const a = e.civilian?.ally,
      target = a && world.entities.get(a.targetId);
    const aiming =
      !!a &&
      !!target?.infected &&
      isLiveInfected(target) &&
      e.civilian?.story?.clip === 'shoot' &&
      world.tick >= (a.reloadUntil ?? 0) &&
      dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) <= (a.gun?.rangeM ?? civicAllies.officer.rangeM + 4);
    // Retreating squad aims continuously while its feet follow the courier.
    if (aiming && world.hooks.followers?.squadAimsWhileFollowing?.(world) && a!.follow) continue;
    if (aiming && world.tick >= (a!.aimMoveRestUntil ?? 0)) {
      a!.aimMoveAt ??= world.tick;
      if (world.tick - a!.aimMoveAt < 120) continue;
      a!.aimMoveRestUntil = world.tick + 30;
    }
    if (a && (!aiming || world.tick < (a.aimMoveRestUntil ?? 0))) delete a.aimMoveAt;
    const heading = -dAtan2(dz, dx),
      error = angleDelta(e.transform.yaw, heading);
    if (Math.abs(error) > 0.3) {
      e.transform.yaw = heading - Math.sign(error) * 0.3;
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
      const response = e.locomotion,
        blocker = world.solids.blockingBody(e.id);
      // Either half of the pair can be rejected: a stationary corgi can also
      // seal a follower's route. Let just the companion yield to break symmetry
      // (storefront: a dog standing on a follower's only waypoint locked both for good).
      if (
        contactYieldTicks(world) !== undefined &&
        response?.updatedAt === world.tick &&
        distance / FIXED_DT <= 1.2 &&
        !forced(e, world.tick, world)
      ) {
        // The dog's wider spacing ring can hold a follower too, without a
        // rejected commit: count a stalled follower inside that ring as held.
        const spacing = !blocker?.companion && yieldsTo(e) ? heldBySpacing(world, e) : undefined;
        const companion = e.companion && blocker && yieldsTo(blocker) ? e : yieldsTo(e) && blocker?.companion ? blocker : spacing;
        if (companion) rejectedCompanions.set(companion, e.companion ? blocker! : e);
      }
      // The final collision pass can reject a step after navigation moved.
      // Clear rejected momentum at a solid corpse or following body so the
      // next step starts from resolved motion instead of pushing into it again.
      if (
        world.hooks.contact?.keepsResolvedMomentum?.(world) &&
        e.civilian?.survivor?.mode === 'follow' &&
        response?.updatedAt === world.tick &&
        blocker &&
        (solidLargeCorpse(blocker) || blocker.civilian?.survivor?.mode === 'follow') &&
        distance / FIXED_DT <= 0.12 &&
        !forced(e, world.tick, world)
      ) {
        response.vx = dx / FIXED_DT;
        response.vz = dz / FIXED_DT;
        response.ax = response.az = 0;
      }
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
  // The courier can be held by the dog's body as well while she presses on.
  const courier = world.entities.get(1),
    held = courier && world.solids.blockingBody(1);
  if (
    contactYieldTicks(world) !== undefined &&
    courier &&
    held?.companion &&
    (world.inputFrame.move.x || world.inputFrame.move.z) &&
    world.previousPlayer &&
    dHypot(courier.transform.x - world.previousPlayer.x, courier.transform.z - world.previousPlayer.z) / FIXED_DT <= 1.2
  )
    rejectedCompanions.set(held, courier);
  if (contactYieldTicks(world) !== undefined)
    for (const e of world.entities.iterate())
      if (e.companion) {
        const c = e.companion;
        if (c.letPass && world.tick >= c.letPass.until) delete c.letPass;
        // Projection can alternate tiny accepted and rejected steps. Reset on
        // real progress or a contact gap, rather than losing the stall on jitter.
        if (
          c.contactFrom &&
          (dHypot(e.transform.x - c.contactFrom.x, e.transform.z - c.contactFrom.z) > 0.2 || world.tick - c.contactFrom.at > 30)
        ) {
          delete c.contactFrom;
          c.contactRejected = 0;
        }
        if (rejectedCompanions.has(e)) {
          c.contactFrom ??= { x: e.transform.x, z: e.transform.z, at: world.tick, blocker: rejectedCompanions.get(e)!.id };
          c.contactFrom.at = world.tick;
          c.contactFrom.blocker = rejectedCompanions.get(e)!.id;
          c.contactRejected = (c.contactRejected ?? 0) + 1;
        }
      }
}

/** Bodies the companion steps aside for when its body holds them: the courier and her human followers. */
/** A companion whose spacing ring (0.9 m outside the Metro queue) touches this stalled body. */
function heldBySpacing(world: SimWorld, e: EntitySnapshot): EntitySnapshot | undefined {
  for (const o of world.entities.iterate())
    if (
      o.companion &&
      o.companion.state !== 'hide' &&
      !o.hidden &&
      o.health.current > 0 &&
      dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < 0.9 + actorRadius(e) + 0.1
    )
      return o;
  return undefined;
}
/** Ticks of the dog's body holding a follower or the courier before it steps aside (the level's contact yield); undefined =
 *  the companion never yields on contact. */
export const contactYieldTicks = (world: SimWorld): number | undefined => world.hooks.companion?.contactYieldTicks?.(world);
export function yieldsTo(e: EntitySnapshot): boolean {
  return e.id === 1 || (!e.companion && courierFollower(e));
}

/** A resting follower records when it came to rest and, once settled, looks around
 * (toward threats, the courier, a neighbour or a personal glance) instead of freezing in its last walking yaw. */
function idleSurvivor(world: SimWorld, e: EntitySnapshot): void {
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
  e.transform.yaw += Math.max(-1.8, Math.min(1.8, delta * 2.5)) * FIXED_DT;
}
