import { avoidFieldFire } from './avoidFieldFire';
import { actorRadius } from '../world/SolidRegistry';
import { companionYieldTicks, yieldsTo } from '../locomotion/AgentMotion';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { civilianRoles, npcs } from '../../data/npcs';
import { Traffic } from './Traffic';
import { Companion } from './Companion';
import { Escorts } from './Escorts';
import { Civilians } from './Civilians';
import { moveAgent, trackingFor } from '../locomotion/AgentMotion';
import type { Point } from './types';
import type { NavGrid } from '../ai/NavGrid';
import { startDelayTicks, swayOffset } from '../outbreak/groupNature';
import { missionHooks, missionRules, worldHooks, worldRules } from '../missions/levelRules';
/** E08 composition and reused E07 navigation. Public authoring hooks are also headless test hooks. */
export class Npcs {
  readonly civilians: Civilians;
  readonly companion: Companion;
  readonly escorts: Escorts;
  readonly traffic: Traffic;
  private ambientTarget = 0;
  private readonly waypoint = { x: 0, z: 0 };
  /** Last walk-out search per follower: repeated only after the body moved or half a second passed (E18 sim budget). */
  private readonly escapes = new Map<number, { x: number; z: number; tick: number; cell: number; step?: Point }>();
  /** A failed route search is retried after a second, not every tick (l4-collapse-2: a soldier sent to a post behind a closed
   * barricade ran a 1600-expansion A* per tick, 3 ms of every L4 war tick). */
  private readonly unreachable = new Map<number, { x: number; z: number; until: number }>();
  /** First tick of a companion's current run of failed route searches. */
  private readonly routeless = new Map<number, number>();
  constructor(readonly world: SimWorld) {
    this.civilians = new Civilians(world);
    this.companion = new Companion(world);
    this.escorts = new Escorts(world);
    this.traffic = new Traffic(world);
  }
  /** The companion's body has held a follower or the courier (AgentMotion
   * counts it): pick a clear spot off that body's route, or let it pass. */
  planYield(e: EntitySnapshot, nav = this.navigationFor(e)): void {
    const c = e.companion;
    if (!c || c.state === 'hide') return;
    if (
      c.contactYield &&
      (this.world.tick >= c.contactYield.until || Math.hypot(c.contactYield.x - e.transform.x, c.contactYield.z - e.transform.z) < 0.2)
    )
      delete c.contactYield;
    if (!c.contactYield && (c.contactRejected ?? 0) >= companionYieldTicks(this.world)) {
      const blocker = this.world.entities.get(c.contactFrom?.blocker ?? -1);
      if (blocker && yieldsTo(blocker)) {
        // Step off the held body's route: perpendicular to where it is trying
        // to go (its route, not just the line between the two), at least 1 m.
        const v =
          blocker.id === 1 ? blocker.survivor?.velocity : blocker.locomotion && { x: blocker.locomotion.vx, z: blocker.locomotion.vz };
        const along =
          v && Math.hypot(v.x, v.z) > 0.2
            ? { x: v.x, z: v.z }
            : { x: e.transform.x - blocker.transform.x, z: e.transform.z - blocker.transform.z };
        const length = Math.hypot(along.x, along.z) || 1,
          radius = actorRadius(e);
        search: for (const reach of [1.5, 1, 2])
          for (const sign of [-1, 1]) {
            const direction = { x: (-along.z / length) * sign, z: (along.x / length) * sign };
            const side = { x: e.transform.x + direction.x * reach, z: e.transform.z + direction.z * reach };
            if (
              !nav.visible(e.transform, side, radius) ||
              !this.world.solids.clear({ ...side, y: e.transform.y }, radius, e.id) ||
              this.world.solids.sweep(e, direction, reach) < reach - 0.01
            )
              continue;
            c.contactYield = { ...side, until: this.world.tick + 90 };
            break search;
          }
        // Wedged in a pocket with no clear spot (L5 storefront, f7/c2 traces):
        // let the held body walk past the dog rather than lock both for good.
        if (!c.contactYield) c.letPass = { id: blocker.id, until: this.world.tick + 120 };
      }
    }
  }
  /** False only when the target is unreachable (no route within the steering budget). */
  move(
    e: EntitySnapshot,
    target: Point,
    speed: number,
    path: { path: number[]; goal: number; pathIndex: number },
    stop = 0.1,
    budget = 1600,
    nav = this.navigationFor(e),
  ): boolean {
    const c = e.companion;
    if (worldRules(this.world).companion.contactYield && c && c.state !== 'hide') {
      this.planYield(e, nav);
      // Keep the leg through its first successful step. The ordinary 2 m
      // follow stop would otherwise swallow this local 1.5 m yielding goal.
      if (c.contactYield) {
        target = c.contactYield;
        stop = 0.1;
      }
    }
    const follow = e.civilian?.ally?.follow;
    const squad = missionRules(this.world).squad;
    const leader = follow && squad.routesSquad ? this.world.entities.get(follow.targetId) : null;
    if (follow && leader) {
      // Match nearby formation travel and tactical sidesteps to the courier.
      // Sprinting into a moving slot repeatedly brakes individual officers.
      // A calm officer behind his slot gets headroom over her pace in proportion to the slot error;
      // capped at exactly her pace he could never close a gap once it opened.
      const leaderSpeed = Math.hypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0);
      const slotError = Math.max(0, Math.hypot(target.x - e.transform.x, target.z - e.transform.z) - stop);
      const catchUp = e.civilian!.ally!.targetId
        ? squad.catchUpCapMs !== null
          ? Math.min(squad.catchUpCapMs, slotError)
          : 0
        : slotError * 2;
      if (leaderSpeed > 0.5 && Math.hypot(e.transform.x - leader.transform.x, e.transform.z - leader.transform.z) <= follow.maxM + 2)
        speed = Math.min(speed, leaderSpeed + catchUp);
    }
    const survivor = e.civilian?.survivor;
    // R12 remains disabled for L7: its authored queue and encounter lanes stay exact.
    if (worldRules(this.world).followers.groupNature && survivor?.mode === 'follow' && !e.civilian!.vehicleYield && stop <= 0.5) {
      // A resting follower sets off a personal beat after it is asked to.
      if (this.reacting(e, target, stop)) return true;
      target = this.sway(e, target, nav);
    }
    const footprint = actorRadius(e);
    const field = this.world.hazards?.fieldFire;
    if (field && (e.companion || e.escort || e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow)) {
      const detour = avoidFieldFire(
        e.transform,
        target,
        field.cells,
        point => nav.clear(point.x, point.z, footprint) && nav.visible(e.transform, point, footprint),
      );
      if (!detour) return false;
      if (detour !== target) {
        target = detour;
        stop = 0.1;
      }
    }
    let dx = target.x - e.transform.x,
      dz = target.z - e.transform.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= stop) {
      if (e.companion?.velocity) e.companion.velocity.x = e.companion.velocity.z = 0;
      return true;
    }
    // L7's whole party crosses the same narrow, body-clear ruined-city passages.
    // Extra routing padding and full-speed tiny waypoints made it circle
    // beside the final corridor until the departure hid it far behind.
    // L5's corgi uses the same body-clear corner routing and waypoint braking:
    // extra padding/full-speed tiny waypoints left it circling plaza wreckage
    // while the courier moved nearly twenty metres away.
    const followers = worldRules(this.world).followers,
      routes = followers.routeFollowers;
    const routeFollower =
      !!e.infected?.arenaBoss ||
      !!e.infected?.arenaCarrier ||
      (!!(e.civilian?.ally?.follow || e.companion) && missionRules(this.world).squad.routesSquad) ||
      (routes !== 'none' && !!e.companion) ||
      (routes === 'companion-and-followers' && e.civilian?.survivor?.mode === 'follow');
    const cell = routeFollower ? nav.nearestCell(e.transform.x, e.transform.z, footprint) : -1;
    // Animal encounter goals are independent of the courier's reverse field.
    const breachCatchup = !!e.companion && !!worldHooks(this.world).companionFlowCatchup?.(this.world) && distance > 6;
    const flowNext =
      routeFollower && !e.infected?.arenaBoss && !e.infected?.arenaCarrier && !e.companion?.arenaWait && (distance > 30 || breachCatchup)
        ? nav.flowNext(cell)
        : -1;
    if (routeFollower && cell < 0) {
      // Rounded bodies can enter an alley narrower than the baked crowd grid. Walk out; never teleport.
      const last = this.escapes.get(e.id),
        tick = this.world.tick;
      const fresh =
        !last || tick < last.tick || tick - last.tick >= 30 || Math.hypot(last.x - e.transform.x, last.z - e.transform.z) >= 0.1;
      const escape = fresh ? nav.escapeCell(e.transform, footprint, 8, false) : last.cell;
      let step = fresh ? undefined : last.step;
      if (fresh && escape < 0 && followers.sweptEscapeStep) {
        // A narrow corner can hide every crowd-grid cell despite having a clear
        // body-sized path around it. Take one swept step to reveal that path.
        for (const [x, z] of [
          [0.5, 0],
          [-0.5, 0],
          [0, 0.5],
          [0, -0.5],
        ]) {
          const at = { x: e.transform.x + x, z: e.transform.z + z };
          if (
            !nav.visible(e.transform, at, footprint) ||
            this.world.solids.sweep(e, { x: x * 2, z: z * 2 }, 0.5, footprint, false, false) < 0.499 ||
            nav.escapeCell(at, footprint, 8, false) < 0
          )
            continue;
          if (!step || Math.hypot(at.x - target.x, at.z - target.z) < Math.hypot(step.x - target.x, step.z - target.z)) step = at;
        }
      }
      if (fresh) this.escapes.set(e.id, { x: e.transform.x, z: e.transform.z, tick, cell: escape, step });
      if (escape < 0 && !step) return false;
      this.waypoint.x = step?.x ?? nav.x(escape);
      this.waypoint.z = step?.z ?? nav.z(escape);
    } else if (flowNext >= 0 && flowNext !== cell) {
      // Reuse the shared reverse field rather than starving a long per-officer A* search.
      // The routed speed cap (4 × waypoint distance) held a far L3 corgi on the adjacent half-metre cell to ~2 m/s,
      // so it crawled 40 m to the army boom while the evacuation waited for it. Look further along the same field.
      const step =
        e.companion && (missionRules(this.world).squad.routesSquad || followers.companionFlowWaypoint)
          ? nav.flowWaypoint(cell, e.transform, footprint)
          : flowNext;
      this.waypoint.x = nav.x(step);
      this.waypoint.z = nav.z(step);
    } else if (e.companion?.arenaWait && nav.visible(e.transform, target, footprint)) {
      // A cage lookout only moves between nearby outside-fence points. When
      // that short leg is visibly clear, steering to an intermediate grid
      // cell makes the dog brake and fall behind the courier along the rim.
      this.waypoint.x = target.x;
      this.waypoint.z = target.z;
    } else if (e.civilian?.vehicleYield?.target === target && nav.visible(e.transform, target, footprint)) {
      // Kerb orders have a clear direct approach. A grid-centre detour can send
      // an actor back underneath the bus it is stepping away from.
      this.waypoint.x = target.x;
      this.waypoint.z = target.z;
    } else {
      // Quiet streets do not build a crowd flow field; followers still need their own route.
      const failed = this.unreachable.get(e.id),
        tick = this.world.tick;
      if (failed && tick < failed.until && Math.abs(failed.x - target.x) + Math.abs(failed.z - target.z) < 0.25) return false;
      // Reserve the full body around posts when the actual goal has that room.
      // A goal beside a bench/wall needs the narrow approach, rather than a
      // wider nearest-cell goal on the other side. L3 keeps its shared field's clearance.
      const wide = footprint + 0.4;
      const routeRadius = e.companion && !routeFollower && nav.clear(target.x, target.z, wide, true) ? wide : footprint;
      if (
        !nav.steer(e.transform, target, path, routeRadius, this.waypoint, budget) &&
        (routeRadius === footprint || !nav.steer(e.transform, target, path, footprint, this.waypoint, budget))
      ) {
        // An L3 corgi squeezed into a fence gate beside the Oak wreck stands on a grid cell that is
        // cut off from the street (the wreck's baked box closes the lane the courier and dog physically fit through).
        // Every route search from that pocket fails, so it stood there for the rest of the level and the army boom waited
        // for it forever. After 2 s without any route, body-swept movement toward the courier's own trail slides it back
        // out and the grid takes over again; brief transient failures keep the established stand-and-retry.
        const pocket = !!e.companion && !e.companion.arenaWait;
        if (pocket && !(this.routeless.get(e.id)! <= tick)) this.routeless.set(e.id, tick); // first failure, or a restored earlier tick
        const trail = pocket && tick - this.routeless.get(e.id)! >= 120 ? this.companion.trailPoint(e) : null;
        if (!trail) {
          this.unreachable.set(e.id, { x: target.x, z: target.z, until: tick + 60 });
          return false;
        }
        this.waypoint.x = trail.x;
        this.waypoint.z = trail.z;
      } else this.routeless.delete(e.id);
      if (failed) this.unreachable.delete(e.id);
    }
    dx = this.waypoint.x - e.transform.x;
    dz = this.waypoint.z - e.transform.z;
    const routed = Math.hypot(dx, dz);
    if (routed < 0.01) return true;
    const velocity = Math.min(speed, Math.max(0, distance - stop) * 4, routeFollower ? routed * 4 : Infinity);
    const vx = (dx / routed) * velocity,
      vz = (dz / routed) * velocity;
    this.moveStep(e, vx / 60, vz / 60, nav);
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  /** True while a follower that rested for half a second still waits out its personal reaction delay. */
  private reacting(e: EntitySnapshot, target: Point, stop: number): boolean {
    const s = e.civilian!.survivor!,
      tick = this.world.tick,
      delay = startDelayTicks(e, worldRules(this.world).followers.startDelayScale);
    if (s.restAt === undefined || tick - s.restAt < 30 || Math.hypot(target.x - e.transform.x, target.z - e.transform.z) <= stop)
      return false;
    if (s.stirAt === undefined || tick - s.stirAt > delay + 30) s.stirAt = tick;
    if (tick - s.stirAt >= delay) return false;
    // Fear is immediate: nobody dawdles with an infected anywhere near.
    return !this.world.infected!.active.some(
      o => o.health.current > 0 && !o.hidden && Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < 20,
    );
  }
  /** Walking followers wander slowly to either side of their slot instead of moving on parallel rails. */
  private sway(e: EntitySnapshot, target: Point, nav: NavGrid): Point {
    const v = this.world.entities.get(1)?.survivor?.velocity,
      speed = v ? Math.hypot(v.x, v.z) : 0;
    // Calm L5 already includes slot wander in its bounded tracking velocity.
    const followers = worldRules(this.world).followers;
    if (!v || speed <= 0.8 || (followers.briskSkipsSway && e.civilian?.survivor?.briskAt === this.world.tick)) return target;
    const offset = swayOffset(e.id, this.world.tick, followers.swayM);
    const swayed = { x: target.x - (v.z / speed) * offset, z: target.z + (v.x / speed) * offset };
    return nav.clear(swayed.x, swayed.z, 0.4) && nav.visible(e.transform, swayed, 0.35) ? swayed : target;
  }
  /** The grid an NPC routes on: the level's own (subway) or the infected grid. */
  private navigationFor(e: EntitySnapshot): NavGrid {
    return missionHooks(this.world).npcNavigation?.(this.world, e) ?? this.world.infected!.nav;
  }
  moveStep(e: EntitySnapshot, dx: number, dz: number, nav = this.navigationFor(e)): void {
    if (e.passengerOf !== undefined || e.pendingAdmission) return;
    this.world.solids.wrote(e, 'npc.move');
    const x = e.transform.x,
      z = e.transform.z;
    // At its catch-up pace the ordinary crowd response carries the dog several
    // metres beyond a corner before it can turn back toward the courier.
    // Calm L3 personal-space corrections already track her swept step; motor
    // lag must not let the accelerating courier overtake that correction.
    moveAgent(
      e,
      dx * 60,
      dz * 60,
      nav,
      this.world.tick,
      actorRadius(e),
      e.civilian?.ally?.follow?.spacingAt === this.world.tick,
      trackingFor(this.world, e),
    );
    if ((e.civilian || e.escort) && this.traffic.overlaps(e.transform)) {
      e.transform.x = x;
      e.transform.z = z;
    }
  }
  /** Place collision-safe rectangular routines from authored navigation, never inside buildings. */
  populate(count: number, offscreen = false): void {
    const nav = this.world.infected!.nav;
    let placed = 0;
    for (let z = nav.center.z - nav.ground.depth / 2 + 3; z < nav.center.z + nav.ground.depth / 2 - 6 && placed < count; z += 6) {
      for (let x = nav.center.x - nav.ground.width / 2 + 3; x < nav.center.x + nav.ground.width / 2 - 6 && placed < count; x += 6) {
        const points = [
          { x, z },
          { x: x + 3, z },
          { x: x + 3, z: z + 3 },
          { x, z: z + 3 },
        ];
        if (offscreen && !this.world.infected!.director.offscreen(points[0])) continue;
        if (!points.every((p, i) => nav.visible(p, points[(i + 1) % 4], 0.65))) continue;
        const role = civilianRoles[placed % civilianRoles.length];
        const id = this.civilians.spawn(role.role, points[0], { waypoints: points, ambient: true });
        if (role.routine === 'walk-dog')
          this.civilians.spawn('dog', points[0], { pet: 'dog', owner: id, ambient: true, waypoints: [points[0]] });
        placed++;
      }
    }
    if (!offscreen && placed !== count) throw new Error('Insufficient safe civilian routines');
  }
  /** Per-level campaign authoring entry point; density is quality-scaled and pets are separate. */
  configure(level: number, tier: 'high' | 'low' = 'high', count = Math.round(npcs.density[level - 1] * (tier === 'low' ? 0.6 : 1))): void {
    if (!Number.isInteger(level) || level < 1 || level > 6) throw new RangeError('Invalid NPC level');
    this.civilians.level = level;
    this.world.infected!.director.levelCap = npcs.caps[level - 1];
    this.world.infected!.director.tier = tier;
    this.ambientTarget = count;
    this.populate(Math.floor(count));
  }
  /** Checkpoint restoration rebinds E07's pooled brains and preserves remaining NPC timer durations. */
  restore(delta: number): void {
    const ai = this.world.infected!;
    for (const e of ai.active) ai.pool.push(e);
    ai.active.length = 0;
    ai.director.queue.length = 0;
    for (const e of this.world.entities.iterate()) {
      if (e.infected && !e.corpse) {
        ai.pool.pop();
        ai.active.push(e);
      }
      const c = e.civilian;
      if (c) {
        c.entered += delta;
        for (const key of ['until', 'pauseUntil', 'knockedUntil', 'activityUntil', 'activityStarted', 'dangerUntil'] as const)
          if (c[key]) c[key]! += delta;
        if (c.vehicleYield) c.vehicleYield.until += delta;
        if (c.lastTravelProgress !== undefined) c.lastTravelProgress += delta;
      }
      if (c?.ally) {
        const a = c.ally;
        for (const key of [
          'nextAttack',
          'strikeAt',
          'forceUntil',
          'stepAfter',
          'reloadUntil',
          'flinchUntil',
          'panicUntil',
          'calloutAt',
          'blockedAt',
          'aimMoveAt',
          'aimMoveRestUntil',
        ] as const)
          if (a[key] !== undefined && a[key]! > 0) a[key]! += delta;
        if (a.step) a.step.until += delta;
        if (a.still) a.still.tick += delta;
        if (a.follow?.breakoutUntil) a.follow.breakoutUntil += delta;
      }
      if (e.companion) {
        if (e.companion.until) e.companion.until += delta;
        if (e.companion.barkAt) e.companion.barkAt += delta;
        if (e.companion.hurtAt) e.companion.hurtAt += delta;
        if (e.companion.transitionUntil) e.companion.transitionUntil += delta;
      }
      if (e.escort) {
        e.escort.downedAt += delta;
        if (e.escort.attackAt) e.escort.attackAt += delta;
        if (e.escort.knockedUntil) e.escort.knockedUntil += delta;
      }
      if (e.infectionRise) {
        e.infectionRise.started += delta;
        e.infectionRise.until += delta;
      }
      if (c?.survivor?.waitAt) c.survivor.waitAt += delta;
      if (c?.survivor?.fearUntil) c.survivor.fearUntil += delta;
      if (c?.survivor?.restAt !== undefined) c.survivor.restAt += delta;
      if (c?.survivor?.stirAt !== undefined) c.survivor.stirAt += delta;
      const l1 = e.civilian?.l1;
      if (l1) {
        l1.repickAt += delta;
        if (l1.noticed >= 0) l1.noticed += delta;
        if (l1.graceUntil) l1.graceUntil += delta;
        if (l1.progressAt !== undefined) l1.progressAt += delta;
        if (l1.doorAt !== undefined) l1.doorAt += delta;
      }
      if (e.infection) {
        e.infection.startedTick += delta;
        e.infection.endsTick += delta;
      }
      if (e.infected)
        for (const key of ['until', 'cooldown', 'activeUntil', 'grabUntil', 'grabNextTick', 'scatterUntil'] as const)
          if (e.infected[key]) e.infected[key] += delta;
      if (e.infected) ai.restoreSpecialTimers(e.infected, delta);
      if (e.infected && e.infected.recoverAt >= 0) {
        e.infected.recoverAt += delta;
        e.infected.deadAt += delta;
      }
    }
    this.civilians.restore();
    this.civilians.outbreak?.restore(delta);
  }
  /** Stop density maintenance (L1 v2 owns its population through the outbreak layer). */
  setAmbient(count: number): void {
    this.ambientTarget = count;
  }
  setQuality(tier: 'high' | 'low'): void {
    // A level authored as an empty journey (until its bounded epilogue cast emerges) keeps no ambient population.
    if (worldRules(this.world).world.noAmbientCast) {
      this.world.infected!.director.setTier(tier);
      this.ambientTarget = 0;
      return;
    }
    if (this.civilians.outbreak) {
      this.world.infected!.director.tier = tier;
      return;
    }
    this.world.infected!.director.setTier(tier);
    this.ambientTarget = Math.round(npcs.density[this.civilians.level - 1] * (tier === 'low' ? 0.6 : 1));
  }
  private density(): void {
    if (!this.ambientTarget || this.world.tick % 60 !== 0) return;
    // Fractional low-tier targets (e.g. L5=3.6) alternate counts over ten seconds, preserving the average.
    const floor = Math.floor(this.ambientTarget),
      fraction = this.ambientTarget - floor;
    const desired = floor + Number(fraction > 0 && this.world.tick % 600 >= Math.round((1 - fraction) * 600));
    let count = 0;
    for (const e of this.world.entities.iterate())
      if (e.civilian?.ambient && !e.civilian.pet && !e.hidden && e.civilian.state !== 'finished') count++;
    // Density and quality cap future arrivals; existing people keep their IDs.
    if (count < desired) this.populate(desired - count, true);
  }
  update(): void {
    this.density();
    this.civilians.update();
    this.companion.update();
    this.escorts.update();
    this.traffic.update();
  }
}
