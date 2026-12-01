import { actorRadius } from '../world/SolidRegistry';
import { companionYieldTicks, yieldsTo } from '../locomotion/AgentMotion';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { civilianRoles, type NpcTable } from '../../data/npcs';
import { Traffic } from './Traffic';
import { Companion } from './Companion';
import { Escorts } from './Escorts';
import { Civilians } from './Civilians';
import { moveAgent, trackingFor } from '../locomotion/AgentMotion';
import type { Point } from './types';
import type { NavGrid } from '../ai/NavGrid';
import { startDelayTicks, swayOffset } from '../outbreak/groupNature';
import { dHypot } from '../../core/deterministicMath';
import { moveNpc } from '../steering/steer';
import { followerNav } from '../steering/grids';
import { gameplayTierOf } from '../ai/SpawnDirector';
/** E08 composition and reused E07 navigation. Public authoring hooks are also headless test hooks. */
export class Npcs {
  readonly civilians: Civilians;
  readonly companion: Companion;
  readonly escorts: Escorts;
  readonly traffic: Traffic;
  private ambientTarget = 0;
  /** Steering scratch and per-actor route memory, read and written by `moveNpc` (steering/steer.ts). */
  readonly waypoint = { x: 0, z: 0 };
  /** Last walk-out search per follower: repeated only after the body moved or half a second passed (E18 sim budget). */
  readonly escapes = new Map<number, { x: number; z: number; tick: number; cell: number; step?: Point }>();
  /** A failed route search is retried after a second, not every tick (l4-collapse-2: a soldier sent to a post behind a closed
   * barricade ran a 1600-expansion A* per tick, 3 ms of every war tick). */
  readonly unreachable = new Map<number, { x: number; z: number; until: number }>();
  /** First tick of a companion's current run of failed route searches. */
  readonly routeless = new Map<number, number>();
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
  /** False only when the target is unreachable (no route within the steering budget). Steering: `steering/steer.ts`. */
  move(
    e: EntitySnapshot,
    target: Point,
    speed: number,
    path: { path: number[]; goal: number; pathIndex: number },
    stop = 0.1,
    budget = 1600,
    nav = this.navigationFor(e),
  ): boolean {
    return moveNpc(this, e, target, speed, path, stop, budget, nav);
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
    return followerNav(this.world, e);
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
  configure(
    table: NpcTable,
    tier: 'high' | 'low' = 'high',
    count = Math.round(table.density * (gameplayTierOf(tier) === 'low' ? 0.6 : 1)),
  ): void {
    this.civilians.table = table;
    this.world.infected!.population.levelCap = table.cap;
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
      const panic = e.civilian?.panic;
      if (panic) {
        panic.repickAt += delta;
        if (panic.noticed >= 0) panic.noticed += delta;
        if (panic.graceUntil) panic.graceUntil += delta;
        if (panic.progressAt !== undefined) panic.progressAt += delta;
        if (panic.doorAt !== undefined) panic.doorAt += delta;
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
  /** Stop density maintenance (owns its population through the outbreak layer). */
  setAmbient(count: number): void {
    this.ambientTarget = count;
  }
  setQuality(tier: 'high' | 'low'): void {
    // A level authored as an empty journey (until its bounded epilogue cast emerges) keeps no ambient population.
    if (this.world.rules.world.noAmbientCast) {
      this.world.infected!.director.setTier(tier);
      this.ambientTarget = 0;
      return;
    }
    if (this.civilians.outbreak) {
      this.world.infected!.director.tier = tier;
      return;
    }
    this.world.infected!.director.setTier(tier);
    this.ambientTarget = Math.round(this.civilians.table.density * (gameplayTierOf(tier) === 'low' ? 0.6 : 1));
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
    this.companion.update();
    this.escorts.update();
    this.traffic.update();
  }
}
