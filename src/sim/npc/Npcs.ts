import { actorRadius } from '../world/SolidRegistry';
import { companionYieldTicks, yieldsTo } from '../locomotion/AgentMotion';
import type { SimWorld } from '../world/SimWorld';
import { npcEntityTicks, type EntitySnapshot } from '../world/types';
import { rebaseTicks } from '../../core/ticks';
import { rebaseRecovery } from '../ai/infected/restore';
import { civilianRoles, type NpcTable } from '../../data/npcs';
import { Traffic } from './Traffic';
import { Companion } from './Companion';
import { Escorts } from './Escorts';
import { Civilians } from './Civilians';
import { moveAgent } from '../locomotion/AgentMotion';
import type { Point } from './types';
import type { NavGrid } from '../ai/NavGrid';
import { startDelayTicks, swayOffset } from '../outbreak/groupNature';
import { dHypot } from '../../core/deterministicMath';
import { steer } from '../steering/steer';
import { navFor } from '../steering/grids';
import type { RouteState } from '../steering/route';
import { avoidFieldFire } from './avoidFieldFire';
/** E08 composition and reused E07 navigation. Public authoring hooks are also headless test hooks. */
export class Npcs {
  readonly civilians: Civilians;
  readonly companion: Companion;
  readonly escorts: Escorts;
  readonly traffic: Traffic;
  private ambientTarget = 0;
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
      (this.world.tick >= c.contactYield.until || dHypot(c.contactYield.x - e.transform.x, c.contactYield.z - e.transform.z) < 0.2)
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
          v && dHypot(v.x, v.z) > 0.2
            ? { x: v.x, z: v.z }
            : { x: e.transform.x - blocker.transform.x, z: e.transform.z - blocker.transform.z };
        const length = dHypot(along.x, along.z) || 1,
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
        // Wedged in a pocket with no clear spot (storefront, f7/c2 traces):
        // let the held body walk past the dog rather than lock both for good.
        if (!c.contactYield) c.letPass = { id: blocker.id, until: this.world.tick + 120 };
      }
    }
  }
  /**
   * Walk an NPC (follower, companion, ally, civilian, arena animal) toward `target`: the follower adjustments of the
   * goal and pace (`followerGoal`), then the steering core (`steer`) with an immediate bounded route solve. False only
   * when the target is unreachable (no route within `budget`). The facade stays until the follower controller (F5)
   * calls `steer` directly.
   */
  move(
    e: EntitySnapshot,
    target: Point,
    speed: number,
    route: RouteState,
    stop = 0.1,
    budget = 1600,
    nav = this.navigationFor(e),
  ): boolean {
    const goal = this.followerGoal(e, target, speed, stop, nav);
    if (!goal) return false;
    const footprint = actorRadius(e),
      routes = this.world.rules.followers.routeFollowers;
    // Routed followers use body-clear corner routing and waypoint braking through narrow passages.
    const routeFollower =
      !!e.infected?.arenaBoss ||
      !!e.infected?.arenaCarrier ||
      (!!(e.civilian?.ally?.follow || e.companion) && routes === 'companion-and-squad') ||
      (routes !== 'none' && !!e.companion) ||
      (routes === 'companion-and-followers' && e.civilian?.survivor?.mode === 'follow');
    // Far routed followers share the courier's reverse flow field rather than starving long per-officer searches;
    // animal encounter goals and cage lookouts route on their own.
    const distance = dHypot(goal.x - e.transform.x, goal.z - e.transform.z);
    const breachCatchup = !!e.companion && !!this.world.hooks.companion?.flowCatchup?.(this.world) && distance > 6;
    const flow =
      routeFollower && !e.infected?.arenaBoss && !e.infected?.arenaCarrier && !e.companion?.arenaWait && (distance > 30 || breachCatchup);
    // Reserve the full body around posts when the actual goal has that room (a goal beside a bench needs the narrow approach).
    const wide = footprint + 0.4;
    const routeRadius = e.companion && !routeFollower && nav.clear(goal.x, goal.z, wide, true) ? wide : undefined;
    const companion = e.companion && !e.companion.arenaWait ? e : null;
    const result = steer(this.world, e, route, goal.x, goal.z, {
      nav,
      speed: goal.speed,
      radius: footprint,
      stop: goal.stop,
      gain: 4,
      waypointBrake: routeFollower,
      solve: { budget },
      flow: flow ? 'first' : undefined,
      routeRadius,
      unstick: { radius: footprint, sweptStep: true, trail: companion ? () => this.companion.trailPoint(companion) : undefined },
      move: (vx, vz) => {
        this.moveStep(e, vx / 60, vz / 60, nav);
        this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      },
    });
    if (result === 'arrived' && e.companion?.velocity) e.companion.velocity.x = e.companion.velocity.z = 0;
    return result !== 'no-route';
  }
  /** The follower adjustments before steering: this tick's goal, stop distance and pace, or null (no way round a field fire). */
  private followerGoal(
    e: EntitySnapshot,
    target: Point,
    speed: number,
    stop: number,
    nav: NavGrid,
  ): { x: number; z: number; stop: number; speed: number } | null {
    const c = e.companion,
      world = this.world;
    if (world.rules.companion.contactYield && c && c.state !== 'hide') {
      this.planYield(e, nav);
      // Keep the leg through its first successful step: the 2 m follow stop would swallow this local 1.5 m yielding goal.
      if (c.contactYield) {
        target = c.contactYield;
        stop = 0.1;
      }
    }
    const follow = e.civilian?.ally?.follow;
    const leader = follow && world.rules.followers.routeFollowers === 'companion-and-squad' ? world.entities.get(follow.targetId) : null;
    if (follow && leader) {
      // Match nearby formation travel to the courier; a calm officer behind his slot gets headroom over her pace in
      // proportion to the slot error (capped at exactly her pace he could never close a gap once it opened).
      const squad = world.rules.squad;
      const leaderSpeed = dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0);
      const slotError = Math.max(0, dHypot(target.x - e.transform.x, target.z - e.transform.z) - stop);
      const catchUp = e.civilian!.ally!.targetId
        ? squad.catchUpCapMs !== null
          ? Math.min(squad.catchUpCapMs, slotError)
          : 0
        : slotError * 2;
      if (leaderSpeed > 0.5 && dHypot(e.transform.x - leader.transform.x, e.transform.z - leader.transform.z) <= follow.maxM + 2)
        speed = Math.min(speed, leaderSpeed + catchUp);
    }
    const survivor = e.civilian?.survivor;
    if (world.rules.followers.groupNature && survivor?.mode === 'follow' && !e.civilian!.vehicleYield && stop <= 0.5) {
      // A resting follower sets off a personal beat after it is asked to (it holds where it stands meanwhile).
      if (this.reacting(e, target, stop)) return { x: e.transform.x, z: e.transform.z, stop: Infinity, speed: 0 };
      target = this.sway(e, target, nav);
    }
    const field = world.hazards?.fieldFire;
    if (field && (e.companion || e.escort || e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow)) {
      const footprint = actorRadius(e);
      const detour = avoidFieldFire(
        e.transform,
        target,
        field.cells,
        point => nav.clear(point.x, point.z, footprint) && nav.visible(e.transform, point, footprint),
      );
      if (!detour) return null;
      if (detour !== target) {
        target = detour;
        stop = 0.1;
      }
    }
    return { x: target.x, z: target.z, stop, speed };
  }
  /** True while a follower that rested for half a second still waits out its personal reaction delay. */
  reacting(e: EntitySnapshot, target: Point, stop: number): boolean {
    const s = e.civilian!.survivor!,
      tick = this.world.tick,
      delay = startDelayTicks(e, this.world.rules.followers.startDelayScale);
    if (s.restAt === undefined || tick - s.restAt < 30 || dHypot(target.x - e.transform.x, target.z - e.transform.z) <= stop) return false;
    if (s.stirAt === undefined || tick - s.stirAt > delay + 30) s.stirAt = tick;
    if (tick - s.stirAt >= delay) return false;
    // Fear is immediate: nobody dawdles with an infected anywhere near.
    return !this.world.infected!.active.some(
      o => o.health.current > 0 && !o.hidden && dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < 20,
    );
  }
  /** Walking followers wander slowly to either side of their slot instead of moving on parallel rails. */
  sway(e: EntitySnapshot, target: Point, nav: NavGrid): Point {
    const v = this.world.entities.get(1)?.survivor?.velocity,
      speed = v ? dHypot(v.x, v.z) : 0;
    // Calm already includes slot wander in its bounded tracking velocity.
    const followers = this.world.rules.followers;
    if (!v || speed <= 0.8 || (followers.briskSkipsSway && e.civilian?.survivor?.briskAt === this.world.tick)) return target;
    const offset = swayOffset(e.id, this.world.tick, followers.swayM);
    const swayed = { x: target.x - (v.z / speed) * offset, z: target.z + (v.x / speed) * offset };
    return nav.clear(swayed.x, swayed.z, 0.4) && nav.visible(e.transform, swayed, 0.35) ? swayed : target;
  }
  /** The grid an NPC routes on: the level's own (subway) or the infected grid. */
  private navigationFor(e: EntitySnapshot): NavGrid {
    return navFor(this.world, e, 'follower');
  }
  moveStep(e: EntitySnapshot, dx: number, dz: number, nav = this.navigationFor(e)): void {
    if (e.passengerOf !== undefined || e.pendingAdmission) return;
    this.world.solids.wrote(e, 'npc.move');
    const x = e.transform.x,
      z = e.transform.z;
    // At its catch-up pace the ordinary crowd response carries the dog several
    // metres beyond a corner before it can turn back toward the courier.
    // Calm personal-space corrections already track her swept step; motor
    // lag must not let the accelerating courier overtake that correction.
    moveAgent(
      e,
      dx * 60,
      dz * 60,
      nav,
      this.world.tick,
      actorRadius(e),
      e.civilian?.ally?.follow?.spacingAt === this.world.tick,
      this.world.followers.tracking(e),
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
  /** Per-level campaign authoring entry point; pets are separate. */
  configure(table: NpcTable, count = Math.round(table.density)): void {
    this.civilians.table = table;
    this.world.infected!.population.levelCap = table.cap;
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
      rebaseTicks(e, npcEntityTicks, delta);
      if (e.infected) ai.restoreSpecialTimers(e.infected, delta);
      if (e.infected) rebaseRecovery(e.infected, delta);
    }
    this.civilians.restore();
    this.civilians.outbreak?.restore(delta);
  }
  /** Stop density maintenance (owns its population through the outbreak layer). */
  setAmbient(count: number): void {
    this.ambientTarget = count;
  }
  /** Reset the ambient target to the table density (no ambient cast on an empty-journey level; an outbreak owns its own). */
  resetAmbient(): void {
    // A level authored as an empty journey (until its bounded epilogue cast emerges) keeps no ambient population.
    if (this.world.rules.world.noAmbientCast) this.ambientTarget = 0;
    else if (!this.civilians.outbreak) this.ambientTarget = Math.round(this.civilians.table.density);
  }
  private density(): void {
    if (!this.ambientTarget || this.world.tick % 60 !== 0) return;
    // Fractional low-tier targets (e.g. 3.6) alternate counts over ten seconds, preserving the average.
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
    this.world.followers.update();
    this.traffic.update();
  }
}
