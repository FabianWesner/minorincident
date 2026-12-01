import { deterministicAtan2 } from '../../core/deterministicMath';
import { actorRadius, courierFollower, solidLargeCorpse } from '../world/SolidRegistry';
import { civicAllies } from '../../data/allyRoster';
import { missionHooks, missionRules, worldHooks, worldRules } from '../missions/levelRules';
import { FIXED_DT } from '../../core/Clock';
import { SimPhase, TickSlot } from '../../core/SimPhase';
import type { NavGrid } from '../ai/NavGrid';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { angleDelta, faceMotion, motionLimits, motionResponse, resetResponse, respond } from './MotionResponse';
import { idleEligible, idleLookYaw, responseScale } from '../outbreak/groupNature';
import { Status } from '../combat/Status';
import { followerInCombat, l5CatchUp } from '../outbreak/Survivors';
import { isLiveInfected } from '../../core/liveInfected';

/** Navigation/behaviour supplies intent; static sweeps remain authoritative. */
/** Calm followers track the courier's own (already limited) pace closely. */
const followerTracking = { acceleration: 12, jerk: 300, omega: 20 } as const;
// Keep the calm party responsive without overshooting its moving slots.
// L5: the courier turns at 36 m/s²; a 12 m/s² follower lost up to
// 3 m of its slot in every street corner, which a 1.05x catch-up cannot win back.
const l5FollowerTracking = { ...followerTracking, acceleration: 24, omega: 22 } as const;
/** Mission catch-up/boarding keeps its authored response. Ordinary following retains
 * individual temperament; it must not dilute an urgent controller's steering limits. */
export function trackingFor(world: SimWorld, e: EntitySnapshot): Parameters<typeof respond>[3] {
  const s = e.civilian?.survivor,
    rules = worldRules(world).followers,
    policy = rules.tracking;
  if (policy === 'companion-only') return e.companion ? followerTracking : undefined;
  if (policy === 'brisk-boost' && (e.companion || s?.briskAt === world.tick)) return l5FollowerTracking;
  if (s?.mode !== 'follow' || policy === 'brisk-boost') return undefined;
  // The subway convoy keeps its authored column ramp and injury pacing, but
  // while the courier walks the column's own corrections (escalator lane, dash
  // turns) still need the shared escort response so a rear follower's resolved
  // stride keeps the column pace (G-13 step/exit); stationary shelter holds and
  // scripted walks keep the authored shared response.
  if (policy === 'leader-moving') {
    const leader = world.entities.get(1);
    return leader && Math.hypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0) > 0.2 ? followerTracking : undefined;
  }
  // L8's moving loose slots need the same response as catch-up and boarding.
  // Arrival heals the roster, so carried injury/temperament must not dilute that response.
  if (s.briskAt === world.tick || policy === 'always') return followerTracking;
  return { ...motionLimits, acceleration: motionLimits.acceleration * responseScale(e, rules.temperament) };
}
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
    Math.hypot(e.transform.x - territory.x, e.transform.z - territory.z) > territory.radius &&
    Math.hypot(e.transform.x - territory.x, e.transform.z - territory.z) > Math.hypot(x - territory.x, z - territory.z)
  ) {
    e.transform.x = x;
    e.transform.z = z;
  }
  const actualX = (e.transform.x - x) / FIXED_DT,
    actualZ = (e.transform.z - z) / FIXED_DT;
  // Do not accumulate velocity into a wall. Collision/forced displacement takes
  // priority over the response bound; animation consumes the resolved movement.
  if (Math.hypot(actualX - state.vx, actualZ - state.vz) > 0.05) {
    state.vx = actualX;
    state.vz = actualZ;
    state.ax = state.az = 0;
  }
  e.transform.yaw = faceMotion(state, e.transform.yaw, actualX, actualZ);
  if (e.companion) Object.assign((e.companion.velocity ??= { x: 0, z: 0 }), { x: actualX, z: actualZ });
}
/** Scripted story walks (L1 hand-overs) cross shop steps without the crowd foot solver's ground probe: support the body
 * on the highest ground under either foot (0.22 m fore and aft), so the trailing foot never sinks into the step edge. */
function stepSupport(world: SimWorld, e: EntitySnapshot): number {
  const d = world.districts!,
    x = e.transform.x,
    z = e.transform.z,
    stride = e.companion ? 0.55 : e.civilian?.supportFeet ? 0.4 : 0.22,
    fx = Math.cos(e.transform.yaw) * stride,
    fz = -Math.sin(e.transform.yaw) * stride;
  const support = (px: number, pz: number) => (e.companion ? d.groundBelow(px, pz, e.transform.y - 0.3) : d.groundHeight(px, pz));
  const height = Math.max(support(x, z), support(x + fx, z + fz), support(x - fx, z - fz));
  if (!e.companion) return height;
  const sx = Math.sin(e.transform.yaw) * 0.18,
    sz = Math.cos(e.transform.yaw) * 0.18;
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
  if (worldHooks(world).ownsPose?.(world, e)) return;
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
  world.events.on(
    'sim.tick',
    () => {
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
    },
    SimPhase.intent,
  );
  world.events.on(
    'sim.tick',
    () => {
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
            worldRules(world).followers.brakeTracking ? trackingFor(world, e) : undefined,
          );
          world.spatial.set(e.id, e.transform.x, e.transform.z);
          // Braking retains the authored approach distance. The windup owns facing,
          // so residual steering must not turn the strike away from its victim.
          if (e.infected?.state === 'attack') e.transform.yaw = yaw;
        }
    },
    TickSlot.agentResponse,
  );
  world.events.on(
    'sim.tick',
    () => {
      for (const e of world.entities.iterate())
        if (actor(e)) {
          const p = previous.get(e.id);
          if (!p) continue;
          // Follow speed includes crowd separation: a chain of people pushing one
          // another must not run faster than the courier-facing movement contract.
          const clamp = missionRules(world).followers.missionSpeedClamp ?? worldRules(world).followers.speedClamp;
          if (clamp && p.following && e.civilian?.survivor?.mode === 'follow' && !forced(e, world.tick, world)) {
            const dx = e.transform.x - p.x,
              dz = e.transform.z - p.z,
              distance = Math.hypot(dx, dz);
            let maxSpeed: number = clamp.ms;
            // Calm followers can catch up with the moving courier; combat pace remains authored.
            // This keeps routed followers together without letting the formation run away from the player.
            const player = world.entities.get(1)!,
              velocity = player.survivor?.velocity ?? { x: 0, z: 0 },
              velocitySpeed = Math.hypot(velocity.x, velocity.z);
            const playerSpeed = velocitySpeed > 0.2 ? velocitySpeed : (player.motion?.speed ?? 0);
            const inCombat =
              clamp.catchUp === 'escort'
                ? followerInCombat(world, e)
                : world.infected!.active.some(
                    o =>
                      isLiveInfected(o) &&
                      ((Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) <= 14 &&
                        world.infected!.nav.visible(e.transform, o.transform, 0)) ||
                        (Math.hypot(o.transform.x - player.transform.x, o.transform.z - player.transform.z) <= 18 &&
                          world.infected!.nav.visible(player.transform, o.transform, 0))),
                  );
            const pace = e.civilian.survivor.pace,
              perceived = Math.max(playerSpeed, pace && world.tick - pace.tick <= 1 ? Math.hypot(pace.x, pace.z) : 0);
            if (!inCombat && perceived > 0.8)
              maxSpeed =
                clamp.catchUp === 'courier-pace'
                  ? Math.max(clamp.ms, perceived * 1.05)
                  : perceived * l5CatchUp(Math.hypot(p.x - player.transform.x, p.z - player.transform.z));
            const limit = maxSpeed * FIXED_DT;
            if (distance > limit) {
              const at = { x: p.x, z: p.z };
              world.infected!.nav.move(at, (dx / distance) * limit, (dz / distance) * limit, e.combat?.radius ?? 0.35);
              Object.assign(e.transform, at);
              world.spatial.set(e.id, at.x, at.z);
            }
          }
          groundAgent(world, e);
        }
    },
    TickSlot.followerClamp,
  );
  // Facing is part of the long physical footprint and must precede the final contact transaction.
  world.events.on(
    'sim.tick',
    () => {
      for (const e of world.entities.iterate()) {
        if (!e.companion) {
          const c = e.civilian,
            ally = c?.ally,
            motion = e.locomotion;
          // Followers and gunners can overwrite walking yaw with an aim/formation pose. Leave other controllers and passive nudges alone.
          if (!c || c.pet || c.zooAnimal || e.infected || e.health.current <= 0) continue;
          if (!c.survivor && !ally?.follow && !ally?.gun && ally?.role !== 'officer' && ally?.role !== 'soldier') continue;
          if (worldRules(world).followers.groupNature && c.survivor?.mode === 'follow') idleSurvivor(world, e);
          if (motion?.updatedAt !== world.tick || Math.hypot(motion.vx, motion.vz) <= 0.12) {
            if (ally) delete ally.aimMoveAt;
            continue;
          }
        }
        // A waiting Metro pet sidesteps for the queue while retaining the shaft-facing pose.
        if (e.companion && missionHooks(world).queueing?.(world) && !e.companion.following) continue;
        const p = previous.get(e.id);
        if (!p) continue;
        const dx = e.transform.x - p.x,
          dz = e.transform.z - p.z;
        if (Math.hypot(dx, dz) / FIXED_DT <= (e.companion ? 0.5 : 0.12)) {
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
          Math.hypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) <=
            (a.gun?.rangeM ?? civicAllies.officer.rangeM + 4);
        // L3's retreating squad aims continuously while its feet follow the courier.
        if (aiming && missionRules(world).squad.aimsWhileFollowing && a!.follow) continue;
        if (aiming && world.tick >= (a!.aimMoveRestUntil ?? 0)) {
          a!.aimMoveAt ??= world.tick;
          if (world.tick - a!.aimMoveAt < 120) continue;
          a!.aimMoveRestUntil = world.tick + 30;
        }
        if (a && (!aiming || world.tick < (a.aimMoveRestUntil ?? 0))) delete a.aimMoveAt;
        const heading = -deterministicAtan2(dz, dx),
          error = angleDelta(e.transform.yaw, heading);
        if (Math.abs(error) > 0.3) {
          e.transform.yaw = heading - Math.sign(error) * 0.3;
          if (e.locomotion) e.locomotion.omega = 0;
        }
      }
    },
    TickSlot.facing,
  );
  world.events.on(
    'sim.tick',
    () => {
      rejectedCompanions.clear();
      for (const e of world.entities.iterate())
        if (actor(e)) {
          const p = previous.get(e.id);
          if (!p) continue;
          const dx = e.transform.x - p.x,
            dz = e.transform.z - p.z,
            distance = Math.hypot(dx, dz);
          const motion = (e.motion ??= { velocity: { x: 0, z: 0 }, speed: 0, moving: false, distance: e.id * 0.137 });
          const response = e.locomotion,
            blocker = world.solids.blockingBody(e.id);
          // Either half of the pair can be rejected: a stationary corgi can also
          // seal a follower's route. Let just the companion yield to break symmetry
          // (L5 storefront: a dog standing on a follower's only waypoint locked both for good).
          if (
            worldRules(world).companion.contactYield &&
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
          const momentumStep = worldRules(world).followers.rejectedMomentumStep;
          if (
            momentumStep !== null &&
            world.missions?.state.steps[momentumStep]?.status === 'active' &&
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
          // L9 boarders are repositioned with the APC before this resolved-motion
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
        worldRules(world).companion.contactYield &&
        courier &&
        held?.companion &&
        (world.inputFrame.move.x || world.inputFrame.move.z) &&
        world.previousPlayer &&
        Math.hypot(courier.transform.x - world.previousPlayer.x, courier.transform.z - world.previousPlayer.z) / FIXED_DT <= 1.2
      )
        rejectedCompanions.set(held, courier);
      if (worldRules(world).companion.contactYield)
        for (const e of world.entities.iterate())
          if (e.companion) {
            const c = e.companion;
            if (c.letPass && world.tick >= c.letPass.until) delete c.letPass;
            // Projection can alternate tiny accepted and rejected steps. Reset on
            // real progress or a contact gap, rather than losing the stall on jitter.
            if (
              c.contactFrom &&
              (Math.hypot(e.transform.x - c.contactFrom.x, e.transform.z - c.contactFrom.z) > 0.2 || world.tick - c.contactFrom.at > 30)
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
    },
    TickSlot.motionPublish,
  );
}

/** Bodies the companion steps aside for when its body holds them: the courier and her human followers. */
/** A companion whose spacing ring (0.9 m outside the L5 Metro queue) touches this stalled body. */
function heldBySpacing(world: SimWorld, e: EntitySnapshot): EntitySnapshot | undefined {
  for (const o of world.entities.iterate())
    if (
      o.companion &&
      o.companion.state !== 'hide' &&
      !o.hidden &&
      o.health.current > 0 &&
      Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < 0.9 + actorRadius(e) + 0.1
    )
      return o;
  return undefined;
}
/** Ticks of the dog's body holding a follower or the courier before it steps aside (the level's `companion.yieldTicks`). */
export const companionYieldTicks = (world: SimWorld): number => worldRules(world).companion.yieldTicks;
export function yieldsTo(e: EntitySnapshot): boolean {
  return e.id === 1 || (!e.companion && courierFollower(e));
}

/** A resting follower records when it came to rest and, once settled, looks around
 * (toward threats, the courier, a neighbour or a personal glance) instead of freezing in its last walking yaw. */
function idleSurvivor(world: SimWorld, e: EntitySnapshot): void {
  const s = e.civilian!.survivor!,
    motion = e.locomotion,
    tick = world.tick;
  const still = !motion || Math.hypot(motion.vx, motion.vz) < 0.05;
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
