import { megaCueInterval } from '../../data/megaPresentation';
import { TickSlot } from '../../core/SimPhase';
import { megaAlpha } from '../../data/megaAlpha';
import { Status } from '../combat/Status';
import { motionResponse } from '../locomotion/MotionResponse';
import { moveAgent } from '../locomotion/AgentMotion';
import { NavGrid } from './NavGrid';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { dist } from '../../core/maths';

/**
 * E32 §5.4 / AC10 (finale boss): the one persistent Mega Alpha and its global pursuit.
 *
 * - It reads the player's position (sampled at 2 Hz: "approximately") with no sight, hearing or lure checks.
 * - Normal pursuit keeps pace with a runner. Where detailed collision/nav is resident it steers on the shared nav grid
 *   (towards the next authored route node while far, towards the player while near); inside `closeM` the shared Alpha chase brain
 *   (contact, barricade breach, special scheduler) runs it. Off-region it walks the authored route graph every tick
 *   (route planning remains 2 Hz), with hidden catch-up on the final delivery approach, without a mesh or collider.
 * - Stuck recovery escalates replan → authored alternate link → shared Alpha breach brain, and cycles, so no obstacle traps it for good.
 * - One entity, spawned once, always in the infected system (it counts against the cap even while coarse). Its compact pursuit state
 *   is a checkpoint seam (`world.megaPursuit`); entity HP/position/cooldowns ride the ordinary entity snapshot.
 *
 * The residency query is the seam to district streaming: `resident(x, z)` is true where collision/nav for that point is loaded.
 */
interface PursuitNode {
  id: string;
  x: number;
  z: number;
  region?: string;
}
/** Authored reachable waypoints (street centre lines, region seams); links are walkable both ways. */
export interface PursuitRoute {
  nodes: readonly PursuitNode[];
  links: readonly (readonly [string, string])[];
  /** Final courier approach: close the distant gap on connected offscreen links, then resume ordinary cruise and detailed steering. */
  pressure?: { from: string; trailM: number };
}
interface PursuitOptions {
  route?: PursuitRoute;
  /** Streaming seam: true where detailed collision/nav is loaded. Default: inside the AI nav grid and its active-district mask. */
  resident?: (x: number, z: number) => boolean;
  /** Authored introduction point; default: the route node nearest `startBehindM` route-metres from the player, else straight behind her. */
  spawn?: { x: number; z: number };
  /** Absolute tick of the automatic introduction; null = the mission calls introduce(). Default: install tick + introduceS. */
  introduceTick?: number | null;
}
type PursuitMode = 'dormant' | 'detailed' | 'close' | 'coarse' | 'recover' | 'breach' | 'dead';
export type PursuitBand = 'distant' | 'approaching' | 'near';
export interface MegaPursuitState {
  /** Capture tick: restore shifts every stored tick by the checkpoint delta, like entity timers. */
  tick: number;
  id: number;
  mode: PursuitMode;
  introducedAt: number;
  introduceTick: number | null;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  /** Approximate player position, refreshed at 2 Hz. */
  target: { x: number; z: number };
  /** Remaining authored node ids towards the node nearest the target. */
  route: string[];
  routeAt: number;
  /** Last authored node reached; the current leg is passed → route[0]. */
  passed: string | null;
  /** Link key → avoided until tick; -1 = authored block (collapsed street) until breached or unblocked. */
  blocked: Record<string, number>;
  breach: { link: string; until: number } | null;
  stuck: { level: number; since: number; sampleAt: number; x: number; z: number; noPath: number; goal: { x: number; z: number } | null };
  lastDamage: { tick: number; amount: number; sourceId: number } | null;
  /** True once the Mega has stood unoccluded in the widest frame; until then it closes the gap faster (megaAlpha.firstSightingSurge). */
  sighted?: boolean;
  /** Metres advanced while coarse (telemetry). */
  coarseM: number;
  introduced?: boolean;
  audio?: { next: number; step: number; index: number; last?: { x: number; z: number } };
}
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const BLOCKED_COST = 1e6;

export class MegaPursuit {
  state: MegaPursuitState;
  private readonly nodes = new Map<string, PursuitNode>();
  private readonly adjacency = new Map<string, string[]>();
  private readonly resident: (x: number, z: number) => boolean;
  private readonly path = { path: [] as number[], goal: -1, pathIndex: 0, hold: 0 };
  private readonly waypoint = { x: 0, z: 0 };
  private readonly local = { x: 0, z: 0 };
  private coarseGrid: NavGrid | null = null;
  private readonly coarsePath = { path: [] as number[], goal: -1, pathIndex: 0, hold: 0 };
  private coarseEscape: { goal: { x: number; z: number }; point: { x: number; z: number } } | null = null;
  private coarseRouteFallback = false;
  private readonly stops: (() => void)[] = [];
  private reservation = false;
  /** Nav baked at the Mega's own clearance (falls back to the shared crowd grid on very large grids). */
  private localGrid: NavGrid;
  get grid(): NavGrid {
    return this.localGrid;
  }
  /** Fleet-feet upgrades must not turn the terrain-escape stalker into a slower pursuer. */
  private get cruiseSpeed(): number {
    const profile = this.world.rules.mega.profile;
    const surge = profile.surgesUntilSighted && this.state.id && !this.state.sighted ? megaAlpha.firstSightingSurge : 1;
    return megaAlpha.cruiseMs * surge * (profile.matchesProgressionSpeed ? Math.max(1, this.world.player?.progressionSpeed ?? 1) : 1);
  }
  invalidateNavigation(): void {
    this.path.path.length = 0;
    this.path.goal = -1;
    if (!this.world.chunks) return;
    const nav = this.world.infected!.nav;
    if (
      this.localGrid.ground.width === nav.ground.width &&
      this.localGrid.ground.depth === nav.ground.depth &&
      this.localGrid.walls === nav.walls
    ) {
      this.localGrid.mask = nav.mask;
      this.localGrid.recenter(nav.center);
    } else this.localGrid = nav.withClearance(this.radius);
  }
  readonly radius: number;
  constructor(
    readonly world: SimWorld,
    readonly options: PursuitOptions = {},
  ) {
    for (const node of options.route?.nodes ?? []) {
      if (this.nodes.has(node.id)) throw new Error(`Duplicate pursuit node ${node.id}`);
      this.nodes.set(node.id, node);
      this.adjacency.set(node.id, []);
    }
    for (const [a, b] of options.route?.links ?? []) {
      if (!this.nodes.has(a) || !this.nodes.has(b)) throw new Error(`Unknown pursuit link ${a}-${b}`);
      this.adjacency.get(a)!.push(b);
      this.adjacency.get(b)!.push(a);
    }
    const ai = world.infected!;
    const own = !!world.chunks || ai.nav.width * ai.nav.depth <= megaAlpha.ownGridMaxCells;
    this.localGrid = own ? ai.nav.withClearance(megaAlpha.radius) : ai.nav;
    this.radius = own ? megaAlpha.radius : ai.nav.clearance;
    if (own)
      this.stops.push(
        world.events.on('world.blocker.changed', ev => {
          if (ev.type === 'world.blocker.changed') this.grid.setBlocker(ev.id, ev.wall, ev.blocked);
        }),
      );
    this.resident =
      options.resident ??
      ((x, z) => (world.chunks ? world.chunks.resident(x, z) : ai.nav.cell(x, z) >= 0 && (!ai.nav.mask || ai.nav.mask(x, z))));
    const player = world.entities.get(1)!.transform;
    this.state = {
      tick: world.tick,
      id: 0,
      mode: 'dormant',
      introducedAt: -1,
      introduceTick: options.introduceTick === undefined ? world.tick + Math.round(megaAlpha.introduceS * 60) : options.introduceTick,
      x: 0,
      z: 0,
      hp: megaAlpha.hp,
      maxHp: megaAlpha.hp,
      target: { x: player.x, z: player.z },
      route: [],
      routeAt: -Infinity,
      passed: null,
      blocked: {},
      breach: null,
      stuck: { level: 0, since: -1, sampleAt: world.tick, x: 0, z: 0, noPath: 0, goal: null },
      lastDamage: null,
      coarseM: 0,
    };
    // Its slot is held from install, so the one introduction can never fail on a full cap.
    ai.director.reserved++;
    this.reservation = true;
    this.stops.push(world.events.on('sim.tick', () => this.tick(), TickSlot.megaPursuit));
    this.stops.push(
      world.events.on('combat.hit', ev => {
        if (ev.type === 'combat.hit' && ev.targetId === this.state.id && ev.amount > 0)
          this.state.lastDamage = { tick: ev.tick, amount: ev.amount, sourceId: ev.sourceId };
      }),
    );
    this.stops.push(world.events.on('player.respawned', () => this.keepGap()));
  }
  /** The live Mega entity (null before the introduction and after its body settled away). */
  entity(): EntitySnapshot | null {
    const e = this.state.id ? this.world.entities.get(this.state.id) : undefined;
    return e?.infected?.pursuit ? e : null;
  }
  alive(): boolean {
    const e = this.entity();
    return !!e && (e.health.current > 0 || (e.infected!.recoverAt ?? -1) >= 0);
  }
  /** Planar distance to the player; Infinity before the introduction or after death. */
  distance(): number {
    const e = this.entity(),
      p = this.world.entities.get(1)!;
    return e && this.alive() ? dist(e.transform, p.transform) : Infinity;
  }
  /** E32 §5.5 bands for audio and the minimap ring; no bearing. */
  band(): PursuitBand | null {
    const d = this.distance();
    return !Number.isFinite(d) ? null : d > megaAlpha.bands.distantM ? 'distant' : d >= megaAlpha.bands.nearM ? 'approaching' : 'near';
  }
  /** Level scripting: an authored street closes (collapse, barricade); the route avoids it, or breaches it with no alternate. */
  blockLink(a: string, b: string): void {
    this.state.blocked[key(a, b)] = -1;
    this.state.routeAt = -Infinity;
  }
  unblockLink(a: string, b: string): void {
    delete this.state.blocked[key(a, b)];
    this.state.routeAt = -Infinity;
  }

  /** Spawn the one Mega Alpha (idempotent). Returns 0 and retries when no clear position is available. */
  introduce(at?: { x: number; z: number }): number {
    if (this.state.id) return this.state.id;
    const ai = this.world.infected!;
    let spot = at ?? this.options.spawn ?? this.behind();
    if (this.world.rules.mega.profile.entersOffscreen && !at && !this.options.spawn && ai.director.inFrame(spot, 1, true)) {
      const player = this.world.entities.get(1)!.transform;
      // An idle courier may still be at the trail origin. Enter from clear offscreen ground, never materialize beside her.
      for (let i = 0; i < 16; i++) {
        const angle = player.yaw + Math.PI + (i * Math.PI) / 8;
        const candidate = { x: player.x + Math.cos(angle) * 75, z: player.z + Math.sin(angle) * 75 };
        if (
          this.resident(candidate.x, candidate.z) &&
          this.grid.clear(candidate.x, candidate.z, this.radius) &&
          !ai.director.inFrame(candidate, 1, true)
        ) {
          spot = candidate;
          break;
        }
      }
    }
    const resident = this.resident(spot.x, spot.z);
    const place = resident ? this.clearNear(spot) : this.world.chunks ? this.coarseClearNear(spot) : spot;
    if (!place) {
      this.state.introduceTick = this.world.tick + 60;
      return 0;
    }
    if (this.reservation) {
      ai.director.reserved = Math.max(0, ai.director.reserved - 1);
      this.reservation = false;
    }
    const placedResident = this.resident(place.x, place.z);
    const id = ai.spawn(megaAlpha.archetype, place, { state: 'chase', variant: megaAlpha.asset, offNav: !placedResident });
    const e = this.world.entities.get(id)!,
      b = e.infected!;
    b.pursuit = true;
    b.hidden = !placedResident;
    b.speed = this.cruiseSpeed;
    e.combat!.radius = this.radius;
    e.health.current = e.health.max = megaAlpha.hp;
    const player = this.world.entities.get(1)!.transform;
    e.transform.yaw = -Math.atan2(player.z - place.z, player.x - place.x);
    Object.assign(this.state, {
      id,
      mode: placedResident ? 'detailed' : 'coarse',
      introducedAt: this.world.tick,
      x: place.x,
      z: place.z,
      hp: e.health.current,
      maxHp: e.health.max,
      routeAt: -Infinity,
    });
    this.state.stuck = { level: 0, since: -1, sampleAt: this.world.tick, x: place.x, z: place.z, noPath: 0, goal: null };
    return id;
  }

  /** Per-tick bookkeeping before the AI phase: the introduction, death and the 2 Hz route refresh. */
  private lastHurtTick = -Infinity;
  private tick(): void {
    const s = this.state,
      tick = this.world.tick;
    if (s.mode === 'dead') return;
    if (!s.id) {
      if (s.introduceTick !== null && tick >= s.introduceTick) this.introduce();
      return;
    }
    const e = this.entity();
    if (!e) {
      // Removed without dying (a checkpoint captured before this pursuit was installed restored the world without it): it comes back.
      Object.assign(s, { id: 0, mode: 'dormant', introduceTick: tick, route: [], passed: null, breach: null });
      if (!this.reservation) {
        this.world.infected!.director.reserved++;
        this.reservation = true;
      }
      return;
    }
    if (e.health.current <= 0 && (e.infected!.recoverAt ?? -1) < 0) {
      s.mode = 'dead';
      s.hp = 0;
      s.route.length = 0;
      return;
    }
    // No authored stagger/stun outlasts 10 s (the electric gate is 3 s). A larger remainder is a stale absolute tick from another clock
    // (r29-l10mega: a resumed save kept the Mega stunned for minutes); keep a short stagger instead of a frozen boss.
    if (e.combat && e.combat.staggerUntil - tick > 600) e.combat.staggerUntil = tick + 60;
    // PO 2026-11-12: hurtable but recovers fast before the cure (see megaAlpha.regenPerSecond).
    if (e.health.current < s.hp) this.lastHurtTick = tick;
    if (
      e.health.current > 0 &&
      e.health.current < e.health.max &&
      !this.world.missions?.state.states['cure-installed'] &&
      tick - this.lastHurtTick >= megaAlpha.regenDelayTicks
    )
      e.health.current = Math.min(e.health.max, e.health.current + (e.health.max * megaAlpha.regenPerSecond) / 60);
    s.x = e.transform.x;
    s.z = e.transform.z;
    s.hp = e.health.current;
    s.maxHp = e.health.max;
    if (
      !s.sighted &&
      !e.infected!.hidden &&
      this.world.infected!.director.inFrame(e.transform, 1, true) &&
      !this.world.infected!.director.occluded(e.transform)
    )
      s.sighted = true;
    this.sound();
    if (tick - s.routeAt >= megaAlpha.routeTicks) this.refresh();
  }

  private sound(): void {
    const band = this.band(),
      e = this.entity();
    if (!band || !e || !this.alive()) return;
    const tick = this.world.tick,
      audio = (this.state.audio ??= { next: tick, step: tick, index: 0 });
    const last = (audio.last ??= { x: e.transform.x, z: e.transform.z });
    const moving = dist(last, e.transform) > 0.005;
    last.x = e.transform.x;
    last.z = e.transform.z;
    const emit = (kind: 'roar' | 'impact' | 'step') => this.world.events.emit({ type: 'mega.cue', tick, sourceId: e.id, kind, band });
    if (tick >= audio.next) {
      emit('roar');
      emit('impact');
      audio.next = tick + megaCueInterval(this.world.seed, audio.index++);
    }
    if (tick >= audio.step) {
      audio.step = tick + 48;
      if (this.distance() < 60 && !e.infected?.specialAttack && moving) emit('step');
    }
  }

  /**
   * Called by InfectedSystem.update for the pursuit entity. True: this tick's movement is handled here. False: the shared Alpha
   * chase brain runs the entity this tick (close range, its special scheduler, or the breach level of the stuck recovery).
   */
  drive(e: EntitySnapshot): boolean {
    const s = this.state,
      b = e.infected!,
      tick = this.world.tick;
    const player = this.world.entities.get(1)!;
    // Never lured, never investigating a noise, never a civilian's pursuer: the player is the only target.
    delete e.noiseTarget;
    delete b.investigate;
    b.heardTargetId = 0;
    b.speed = this.cruiseSpeed;
    if (b.specialAttack) {
      b.hidden = false;
      s.mode = 'close';
      return false;
    }
    const mission = this.world.missions,
      rule = this.world.rules.mega.arena,
      arena = rule && mission?.def.anchors[rule.anchor],
      leash = rule?.radiusM ?? null;
    if (
      b.megaPhase === 3 &&
      arena &&
      leash !== null &&
      dist(e.transform, arena) <= leash &&
      dist(e.transform, arena) > 3 &&
      !Status.stunned(e, tick) &&
      b.grabUntil <= tick &&
      tick >= (b.specialRecoveryUntil ?? 0) &&
      b.state !== 'attack'
    ) {
      b.hidden = false;
      b.state = 'chase';
      s.mode = 'detailed';
      if (this.grid.steer(e.transform, arena, this.path, this.radius, this.waypoint, 20000)) this.walkTo(e, this.waypoint, false);
      else return false;
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
    if (
      arena &&
      leash !== null &&
      mission?.state.states['charge-active'] &&
      !mission.state.states['cure-released'] &&
      this.resident(e.transform.x, e.transform.z) &&
      !Status.stunned(e, tick) &&
      b.grabUntil <= tick &&
      (b.specialRecoveryUntil ?? 0) <= tick &&
      b.state !== 'attack' &&
      !e.combat!.attacking
    ) {
      // r31-megafight (r30 finale QA: the fight drifted 55-80 m from the console): once the charge runs and the Mega has entered the yard
      // it belongs to the arena. A courier who leaves the leash disc does not drag it down the cleared road: it waits at the edge on the
      // line to her (and fights her there if she is within reach), and returns with her. Ongoing specials finish; HP and cooldowns are untouched.
      const states = mission.state.states,
        dm = dist(e.transform, arena);
      if (dm <= leash + 4) states['mega-in-arena'] = true;
      if (states['mega-in-arena'] && dist(player.transform, arena) > leash) {
        const gap = dist(e.transform, player.transform);
        if (dm > leash + 4 || gap > 8) {
          b.hidden = false;
          s.mode = 'detailed';
          b.state = 'chase';
          e.combat!.attacking = false;
          const pd = dist(player.transform, arena),
            scale = (leash - 3) / pd;
          const edge = { x: arena.x + (player.transform.x - arena.x) * scale, z: arena.z + (player.transform.z - arena.z) * scale };
          if (dist(e.transform, edge) > 1.5) {
            const target = this.grid.clear(edge.x, edge.z, this.radius) ? edge : arena;
            if (this.grid.steer(e.transform, target, this.path, this.radius, this.waypoint, 20000)) this.walkTo(e, this.waypoint, false);
            else {
              // The Mega's wide-clearance grid can have no path to the leash
              // edge even when the shared Alpha nav can route or breach there.
              // Hand this tick to the ordinary chase brain so a failed leash
              // search cannot freeze the finale indefinitely.
              return false;
            }
          }
          this.world.spatial.set(e.id, e.transform.x, e.transform.z);
          return true;
        }
        // Within 8 m of the courier at the edge: the shared Alpha brain fights her (below).
      }
    }
    const pressure = this.options.route?.pressure;
    // D-CURE progresses east along its authored R6/R7 delivery approach.
    const pressured = !!pressure && this.nodes.size > 0 && this.nearestNode(s.target).x >= this.nodes.get(pressure.from)!.x;
    if (
      !this.resident(e.transform.x, e.transform.z) ||
      (pressured && s.stuck.level === 0 && dist(e.transform, player.transform) > pressure!.trailM)
    ) {
      this.coarse(e, pressured);
      return true;
    }
    b.hidden = false;
    // Coarse actors expose zero locomotion intent. Seed the detailed response
    // from their resolved travel only at the handoff, preserving that contract.
    if (s.mode === 'coarse') {
      const motion = (e.locomotion ??= motionResponse()),
        velocity = e.motion?.velocity;
      const speed = velocity ? Math.hypot(velocity.x, velocity.z) : 0;
      const cruise = this.cruiseSpeed * Status.speed(e);
      motion.vx = speed > 0.01 ? (velocity!.x / speed) * cruise : 0;
      motion.vz = speed > 0.01 ? (velocity!.z / speed) * cruise : 0;
      motion.ax = motion.az = 0;
    }
    const d = dist(e.transform, player.transform),
      free =
        !Status.stunned(e, tick) &&
        b.grabUntil <= tick &&
        (b.specialRecoveryUntil ?? 0) <= tick &&
        b.state !== 'attack' &&
        !e.combat!.attacking;
    this.monitor(e, d, free);
    if (s.breach) {
      s.mode = 'breach';
      e.combat!.attacking = false;
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
    if (s.stuck.level === 3 || (d <= megaAlpha.closeM && s.stuck.level < 2)) {
      s.mode = s.stuck.level === 3 ? 'recover' : 'close';
      if (b.state !== 'attack' && b.state !== 'stagger') b.state = 'chase';
      return false;
    }
    s.mode = s.stuck.level ? 'recover' : 'detailed';
    b.state = 'chase';
    e.combat!.attacking = false;
    if (free) this.steer(e, d);
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }

  /** 2 Hz: sample the player position and re-plan the authored node route towards it. */
  private refresh(): void {
    const s = this.state,
      player = this.world.entities.get(1)!.transform,
      tick = this.world.tick;
    s.target.x = player.x;
    s.target.z = player.z;
    s.routeAt = tick;
    for (const [link, until] of Object.entries(s.blocked)) if (until >= 0 && tick >= until) delete s.blocked[link];
    if (!this.nodes.size) {
      s.route.length = 0;
      return;
    }
    const goal = this.nearestNode(s.target),
      costs = this.costs(goal.id);
    // It stays on authored links: mid-leg it either finishes the leg or turns back to the node it passed (a straight line to any
    // other node would cut across buildings and blocked links); off the graph it joins at the nearest node.
    let best: PursuitNode | null = null,
      score = Infinity;
    const leg = s.passed && s.route.length && s.route[0] !== s.passed ? s.route[0] : null;
    // A detailed chase can leave its last graph leg far behind. Rejoin the
    // nearest authored node instead of sending the nonresident boss back
    // hundreds of metres to the stale passed node after the courier escapes.
    const stale = s.passed && dist(s, this.nodes.get(s.passed)!) > 100 && (!leg || dist(s, this.nodes.get(leg)!) > 100);
    const candidates = s.passed && !stale ? [s.passed, ...(leg ? [leg] : [])] : [this.nearestNode(s).id];
    if (stale) s.passed = null;
    for (const id of candidates) {
      const node = this.nodes.get(id)!,
        c = dist(s, node) + (costs.get(id) ?? Infinity) + (id === leg && key(s.passed!, leg) in s.blocked ? BLOCKED_COST : 0);
      if (c < score) {
        score = c;
        best = node;
      }
    }
    s.route.length = 0;
    // Past the goal node on the final leg: straight on to the player, never back to the node.
    if (s.passed === goal.id && (best as PursuitNode | null)?.id === goal.id) return;
    for (let node = (best as PursuitNode | null)?.id; node !== undefined; node = this.parent.get(node)) {
      s.route.push(node);
      if (node === goal.id) break;
    }
    // Standing on the node it passed: the next leg starts here (and may be a blocked link to breach).
    if (s.route.length > 1 && s.route[0] === s.passed) {
      const from = this.nodes.get(s.passed)!,
        next = this.nodes.get(s.route[1])!,
        dx = next.x - from.x,
        dz = next.z - from.z;
      const along = (s.x - from.x) * dx + (s.z - from.z) * dz;
      if (dist(s, from) <= megaAlpha.nodeReachM || (s.mode === 'coarse' && dist(s, from) <= 100 && along > 0)) s.route.shift();
    }
  }
  private readonly parent = new Map<string, string>();
  /** Dijkstra from the goal node over the authored graph (tens of nodes); blocked links cost a breach, never infinity. */
  private costs(goal: string): Map<string, number> {
    const cost = new Map<string, number>([[goal, 0]]),
      open = new Set([goal]);
    this.parent.clear();
    while (open.size) {
      let current = '';
      let low = Infinity;
      for (const id of open) {
        const c = cost.get(id)!;
        if (c < low) {
          low = c;
          current = id;
        }
      }
      open.delete(current);
      const from = this.nodes.get(current)!;
      for (const next of this.adjacency.get(current)!) {
        const c = low + dist(from, this.nodes.get(next)!) + (key(current, next) in this.state.blocked ? BLOCKED_COST : 0);
        if (c < (cost.get(next) ?? Infinity)) {
          cost.set(next, c);
          this.parent.set(next, current);
          open.add(next);
        }
      }
    }
    return cost;
  }
  private nearestNode(p: { x: number; z: number }): PursuitNode {
    let best: PursuitNode | null = null,
      d = Infinity;
    for (const node of this.nodes.values()) {
      const nd = dist(p, node);
      if (nd < d) {
        d = nd;
        best = node;
      }
    }
    return best!;
  }
  /** The current leg (last node reached → next node) when it is a blocked link and the Mega stands at its start. */
  private legBlocked(at: { x: number; z: number } = this.state): string | null {
    const s = this.state;
    if (!s.passed || !s.route.length || s.route[0] === s.passed) return null;
    const link = key(s.passed, s.route[0]);
    return link in s.blocked && dist(at, this.nodes.get(s.passed)!) <= megaAlpha.nodeReachM ? link : null;
  }
  private pass(): void {
    this.state.passed = this.state.route.shift() ?? this.state.passed;
    this.coarseRouteFallback = false;
  }
  private breachStep(): boolean {
    const s = this.state,
      tick = this.world.tick;
    if (s.breach) {
      if (tick < s.breach.until) return true;
      delete s.blocked[s.breach.link];
      s.breach = null;
      s.routeAt = -Infinity;
      return false;
    }
    const link = this.legBlocked();
    if (!link) return false;
    // A temporary avoidance is a navigation decision, not an authored
    // barricade. Wait for its expiry or a replan rather than breaching it.
    if (s.blocked[link] !== -1) return true;
    s.breach = { link, until: tick + Math.round(megaAlpha.breachS * 60) };
    return true;
  }
  /** Cruise-band contract shared by movement and acceptance: close to the player or inside the actual sim camera. */
  inCruiseBand(e: EntitySnapshot, player: EntitySnapshot): boolean {
    return dist(e.transform, player.transform) <= 200 || this.world.infected!.director.inFrame(e.transform);
  }
  /** Continuous offscreen route travel; the final delivery approach closes accumulated route/save gaps before the charge. */
  private coarse(e: EntitySnapshot, finalApproach: boolean): void {
    const s = this.state,
      tick = this.world.tick;
    // Reuse the existing hidden actor mask for nonresident pursuit: no mesh,
    // separation or collider, while the same entity still owns HP and its cap slot.
    if (!e.infected!.hidden) this.world.solids.forget(e);
    e.infected!.hidden = true;
    s.mode = 'coarse';
    e.combat!.attacking = false;
    e.infected!.state = 'chase';
    if (s.breach || this.legBlocked()) {
      if (this.breachStep()) s.mode = 'breach';
      return;
    }
    if (Status.stunned(e, tick)) return;
    // Hidden coarse pursuit closes the gap while the boss is far from the
    // camera. Once it is within the approach band, it returns to the authored
    // 0.7x run-speed cruise before becoming visible and steering on nav.
    const player = this.world.entities.get(1)!;
    const farHidden = !this.inCruiseBand(e, player);
    // A courier running the real road can outpace the old 1.11/1.15 boost for
    // kilometres. Once delivery enters R6, close that accumulated gap while
    // hidden, along the same links. Within 200m or on camera, ordinary cruise
    // still owns every step; no rally, relocation or charge timer is involved.
    const tier = this.world.infected!.director.tier;
    // Hidden final-route pressure is faster than the ordinary far-pursuit pace
    // without collapsing the arrival interval before the charge is activated.
    const farSpeed = finalApproach ? (tier === 'low' ? 1.2 : 1.24) : tier === 'low' ? 1.15 : 1.11;
    let budget = (this.cruiseSpeed * Status.speed(e) * (farHidden ? farSpeed : 1)) / 60;
    const t = e.transform,
      startX = t.x,
      startZ = t.z;
    if (!this.resident(t.x, t.z) && this.world.chunks) {
      this.coarseNavigate(e, budget, farHidden);
      const moved = Math.hypot(t.x - startX, t.z - startZ);
      this.monitorCoarse(e);
      if (moved > 1e-6) t.yaw = -Math.atan2(t.z - startZ, t.x - startX);
      s.coarseM += moved;
      s.x = t.x;
      s.z = t.z;
      t.y = 0.7 + (this.world.districts?.groundHeight(t.x, t.z) ?? 0);
      const motion = (e.locomotion ??= motionResponse());
      motion.vx = motion.vz = motion.ax = motion.az = 0;
      motion.updatedAt = tick;
      this.world.spatial.set(e.id, t.x, t.z);
      return;
    }
    let obstructed = false;
    while (budget > 1e-6) {
      if (this.legBlocked(t)) break;
      const next = s.route.length ? this.nodes.get(s.route[0])! : s.target;
      const d = dist(t, next),
        stop = s.route.length ? 0 : this.radius + 1;
      if (d - stop <= budget) {
        const travel = Math.max(0, d - stop),
          k = d > 1e-9 ? travel / d : 0;
        if (!this.coarseLeg(e, next, travel, d)) {
          obstructed = true;
          break;
        }
        t.x += (next.x - t.x) * k;
        t.z += (next.z - t.z) * k;
        budget -= travel;
        if (!s.route.length) break;
        this.pass();
      } else {
        if (!this.coarseLeg(e, next, budget, d)) {
          obstructed = true;
          break;
        }
        t.x += ((next.x - t.x) / d) * budget;
        t.z += ((next.z - t.z) / d) * budget;
        budget = 0;
      }
    }
    const moved = Math.hypot(t.x - startX, t.z - startZ);
    if (moved > 1e-6) t.yaw = -Math.atan2(t.z - startZ, t.x - startX);
    s.coarseM += moved;
    s.x = t.x;
    s.z = t.z;
    t.y = 0.7 + (this.world.districts?.groundHeight(t.x, t.z) ?? 0);
    // This tick's coarse travel is already consumed; the shared motion phase
    // publishes its displacement without trying to brake the actor again.
    const motion = (e.locomotion ??= motionResponse());
    motion.vx = motion.vz = motion.ax = motion.az = 0;
    motion.updatedAt = tick;
    this.world.spatial.set(e.id, t.x, t.z);
    if (obstructed && this.resident(t.x, t.z)) {
      // Pressure can select coarse travel even inside the resident nav grid.
      // Let the ordinary navigator find a way around instead of retrying the
      // same blocked straight step forever.
      e.infected!.hidden = false;
      s.mode = 'recover';
      s.stuck.level = 1;
      s.stuck.since = tick;
      motion.updatedAt = -1;
      this.steer(e, dist(t, player.transform));
    }
  }
  /** Coarse navigation has no detailed steering tick, so it must monitor its own resolved travel. */
  private monitorCoarse(e: EntitySnapshot): void {
    const s = this.state.stuck,
      tick = this.world.tick,
      t = e.transform;
    const window = Math.round(megaAlpha.stuck.windowS * 60);
    if (tick - s.sampleAt < window) return;
    if (Math.hypot(t.x - s.x, t.z - s.z) < megaAlpha.stuck.progressM) {
      this.coarseRouteFallback = true;
      this.escalate(e);
    } else if (s.level && tick - s.since >= megaAlpha.stuck.clearS * 60) {
      s.level = 0;
      s.goal = null;
    }
    s.sampleAt = tick;
    s.x = t.x;
    s.z = t.z;
  }
  /** Build a bounded grid using district solids even outside streamed chunks. */
  private coarseGridAt(p: { x: number; z: number }): NavGrid {
    let grid = this.coarseGrid;
    if (!grid || Math.abs(p.x - grid.center.x) > 24 || Math.abs(p.z - grid.center.z) > 24) {
      const walls: ConstructorParameters<typeof NavGrid>[1][number][] = [];
      for (const district of this.world.districts!.districts) {
        const solids = [
          ...district.decay.colliders.filter(collider => !collider.walkable).map(collider => collider.aabb),
          ...district.blockers,
        ];
        for (const b of solids) {
          const x = (b.min[0] + b.max[0]) / 2 + district.origin[0],
            z = (b.min[2] + b.max[2]) / 2 + district.origin[1];
          const halfX = (b.max[0] - b.min[0]) / 2,
            halfZ = (b.max[2] - b.min[2]) / 2;
          if (Math.abs(x - p.x) > 42 + halfX || Math.abs(z - p.z) > 42 + halfZ) continue;
          walls.push({ x, z, y: (b.min[1] + b.max[1]) / 2, halfX, halfZ, halfY: (b.max[1] - b.min[1]) / 2 });
        }
      }
      grid = this.coarseGrid = new NavGrid({ width: 80, depth: 80 }, walls, this.radius, { x: p.x, z: p.z }, null, 0.5);
      this.coarsePath.path.length = 0;
      this.coarsePath.goal = -1;
      this.coarseEscape = null;
    }
    return grid;
  }
  /** Spawn offscreen on clear ground even if the requested point is inside an unloaded building. */
  private coarseClearNear(p: { x: number; z: number }): { x: number; z: number } | null {
    const grid = this.coarseGridAt(p),
      visible = (q: { x: number; z: number }) => this.world.infected!.director.inFrame(q, 1, true);
    if (grid.clear(p.x, p.z, this.radius)) return p;
    for (let d = 0.5; d <= 32; d += 0.5)
      for (let k = 0; k < 32; k++) {
        const angle = (k * Math.PI) / 16,
          q = { x: p.x + Math.cos(angle) * d, z: p.z + Math.sin(angle) * d };
        if (grid.clear(q.x, q.z, this.radius) && !visible(q)) return q;
      }
    return null;
  }
  /** A bounded grid from district colliders keeps nonresident route joins out of unloaded buildings. */
  private coarseNavigate(e: EntitySnapshot, budget: number, farHidden: boolean): void {
    const p = e.transform,
      s = this.state,
      grid = this.coarseGridAt(p);
    while (s.route.length && dist(p, this.nodes.get(s.route[0])!) < 0.02) this.pass();
    // At long hidden distances, chase the courier's refreshed position instead
    // of marching back to a route node that may have become inaccessible after
    // a restore or a long detour. The bounded grid still routes around solids.
    if (!farHidden || !s.route.length) this.coarseRouteFallback = false;
    // During the final charge the courier is stationary at the complex. A
    // nonresident Mega should keep navigating toward that live target even
    // after entering the 200 m cruise band; falling back to an old route node
    // there can send it back along the approach indefinitely.
    const charge = !!this.world.missions?.state.states['charge-active'];
    const target = charge || (farHidden && !this.coarseRouteFallback) || !s.route.length ? s.target : this.nodes.get(s.route[0])!;
    const dx = target.x - p.x,
      dz = target.z - p.z,
      d = Math.hypot(dx, dz),
      stop = s.route.length ? 0 : this.radius + 1;
    if (d <= stop + 1e-6) return;
    // Keep the local goal well inside the 80 m coarse grid, but let it land on
    // a nearby authored node when the shorter look-ahead would fall inside a
    // building footprint and have no walkable goal cell.
    const scale = Math.min(1, 36 / Math.max(Math.abs(dx), Math.abs(dz)));
    const goal = { x: p.x + dx * scale, z: p.z + dz * scale };
    if (!grid.steer(p, goal, this.coarsePath, this.radius, this.waypoint, 40000)) {
      let around =
        this.coarseEscape && dist(this.coarseEscape.goal, target) < 25 && dist(p, this.coarseEscape.point) > 0.75
          ? this.coarseEscape.point
          : null;
      if (around && !grid.steer(p, around, this.coarsePath, this.radius, this.waypoint, 40000)) around = null;
      if (!around) {
        around = this.coarseForwardCell(p, target, grid);
        if (!around) return;
        this.coarseEscape = { goal: { ...target }, point: around };
        if (!grid.steer(p, around, this.coarsePath, this.radius, this.waypoint, 40000)) return;
      }
    } else {
      this.coarseEscape = null;
    }
    const wx = this.waypoint.x - p.x,
      wz = this.waypoint.z - p.z,
      length = Math.hypot(wx, wz);
    if (length > 1e-6) {
      const step = Math.min(budget, length, d - stop);
      grid.move(p, (wx / length) * step, (wz / length) * step, this.radius);
    }
  }
  /** When a short coarse look-ahead falls inside a solid, pick a nearby reachable cell that advances around it. */
  private coarseForwardCell(p: { x: number; z: number }, target: { x: number; z: number }, grid: NavGrid): { x: number; z: number } | null {
    const dx = target.x - p.x,
      dz = target.z - p.z,
      length = Math.hypot(dx, dz);
    if (length < 1e-6) return null;
    const from = grid.nearestCell(p.x, p.z, this.radius);
    if (from < 0) return null;
    const reachable = grid.reachableFrom(from),
      radius = 10,
      cells = Math.ceil(radius / grid.cellSize);
    let best: { x: number; z: number } | null = null,
      score = 0;
    for (let oz = -cells; oz <= cells; oz++)
      for (let ox = -cells; ox <= cells; ox++) {
        const cell = grid.cell(p.x + ox * grid.cellSize, p.z + oz * grid.cellSize);
        if (cell < 0 || !reachable[cell]) continue;
        const x = grid.x(cell) - p.x,
          z = grid.z(cell) - p.z,
          d = Math.hypot(x, z);
        if (d < 0.75 || d > radius) continue;
        const along = (x * dx + z * dz) / length,
          side = Math.abs(x * dz - z * dx) / length;
        const value = along - side * 0.25;
        if (along > 0.25 && value > score) {
          best = { x: grid.x(cell), z: grid.z(cell) };
          score = value;
        }
      }
    return best;
  }
  /** Coarse actors still obey building and barricade solids; only the hidden mesh/crowd work is skipped. */
  private coarseLeg(e: EntitySnapshot, target: { x: number; z: number }, requested: number, full: number): boolean {
    if (requested <= 1e-8 || full <= 1e-8) return true;
    const dx = (target.x - e.transform.x) / full,
      dz = (target.z - e.transform.z) / full;
    const allowed = this.world.solids.sweep(e, { x: dx, z: dz }, requested, this.radius, false, false);
    return allowed >= requested - 1e-8;
  }
  /** Detailed steering on the shared nav grid at cruise speed. */
  private steer(e: EntitySnapshot, d: number): void {
    const s = this.state,
      t = e.transform,
      r = this.radius,
      nav = this.grid;
    // A body left inside a solid (a coarse handoff onto a freshly loaded block, a closing gate) first walks out at cruise.
    if (!nav.clear(t.x, t.z, r - 0.001)) {
      const out = this.clearNear(t, 12);
      if (out) this.walkTo(e, out, true);
      return;
    }
    while (s.route.length > 1 && dist(t, this.nodes.get(s.route[0])!) <= megaAlpha.nodeReachM) this.pass();
    if (this.breachStep()) {
      s.mode = 'breach';
      return;
    }
    const node = s.route.length ? this.nodes.get(s.route[0])! : null;
    const goal = s.stuck.goal ?? (node && (d > megaAlpha.directM || s.stuck.level === 2) ? node : s.target);
    if (s.stuck.goal && dist(t, s.stuck.goal) < 0.6) s.stuck.goal = null;
    this.local.x = goal.x;
    this.local.z = goal.z;
    if (!nav.steer(t, this.local, this.path, r, this.waypoint, 20000)) {
      s.stuck.noPath++;
      return;
    }
    s.stuck.noPath = 0;
    this.walkTo(e, this.waypoint, false);
  }
  private walkTo(e: EntitySnapshot, to: { x: number; z: number }, direct: boolean): void {
    const t = e.transform,
      dx = to.x - t.x,
      dz = to.z - t.z,
      d = Math.hypot(dx, dz);
    if (d < 0.02) return;
    const speed = Math.min(this.cruiseSpeed, d * 60);
    if (direct) {
      const step = Math.min(d, speed / 60);
      t.x += (dx / d) * step;
      t.z += (dz / d) * step;
    } else moveAgent(e, (dx / d) * speed, (dz / d) * speed, this.grid, this.world.tick, this.radius);
    t.y = 0.7 + (this.world.districts?.groundHeight(t.x, t.z) ?? 0);
  }
  /**
   * Progress monitor: less than `progressM` of travel over `windowS` (or no nav path for a second) while free to move escalates
   * 1 replan / walk out → 2 authored alternate (the current link is avoided) → 3 shared Alpha chase/breach brain → 1 again.
   */
  private monitor(e: EntitySnapshot, d: number, free: boolean): void {
    const s = this.state.stuck,
      tick = this.world.tick,
      t = e.transform,
      window = Math.round(megaAlpha.stuck.windowS * 60);
    if (!free || d <= 2.5 || this.state.breach) {
      s.sampleAt = tick;
      s.x = t.x;
      s.z = t.z;
      return;
    }
    if (s.noPath < 60 && tick - s.sampleAt < window) return;
    const moved = Math.hypot(t.x - s.x, t.z - s.z);
    if (moved < megaAlpha.stuck.progressM || s.noPath >= 60) this.escalate(e);
    else if (s.level && tick - s.since >= megaAlpha.stuck.clearS * 60) {
      s.level = 0;
      s.goal = null;
    }
    s.sampleAt = tick;
    s.x = t.x;
    s.z = t.z;
    s.noPath = 0;
  }
  private escalate(e: EntitySnapshot): void {
    const st = this.state,
      s = st.stuck,
      t = e.transform,
      nav = this.grid;
    s.level = s.level >= 3 ? 1 : s.level + 1;
    s.since = this.world.tick;
    s.goal = null;
    this.path.path.length = 0;
    this.path.goal = -1;
    this.coarsePath.path.length = 0;
    this.coarsePath.goal = -1;
    if (s.level === 1) {
      // Walk out of a pocket narrower than the baked clearance (fence gap, porch alley), else simply re-plan.
      const cell = nav.escapeCell(t, this.radius, 6, false, 1.5);
      if (cell >= 0) s.goal = { x: nav.x(cell), z: nav.z(cell) };
    } else if (s.level === 2) {
      // Authored alternate: avoid the link it is on for a while and take the next-best route.
      if (st.mode === 'coarse' && st.passed && st.route.length) {
        // A nonresident Mega can be stopped well before the next authored node
        // by an obstacle that its bounded local grid cannot route around. The
        // failed leg is passed → next, not next → following; rejoin the route
        // from the nearest node that is actually connected to its local grid.
        st.blocked[key(st.passed, st.route[0])] = this.world.tick + Math.round(megaAlpha.blockedLinkS * 60);
        const grid = this.coarseGridAt(t),
          from = grid.nearestCell(t.x, t.z, this.radius),
          reachable = grid.reachableFrom(from);
        let join: PursuitNode | null = null,
          nearest = Infinity;
        for (const node of this.nodes.values()) {
          const cell = grid.nearestCell(node.x, node.z, this.radius),
            d = dist(t, node);
          if (cell >= 0 && reachable[cell] && d < nearest) {
            join = node;
            nearest = d;
          }
        }
        st.passed = (join ?? this.nearestNode(t)).id;
        st.route.length = 0;
      } else if (st.route.length >= 2)
        st.blocked[key(st.route[0], st.route[1])] = this.world.tick + Math.round(megaAlpha.blockedLinkS * 60);
      else if (st.route.length === 1) {
        const prev = this.nearestOther(st.route[0]);
        if (prev) st.blocked[key(prev, st.route[0])] = this.world.tick + Math.round(megaAlpha.blockedLinkS * 60);
      }
      st.routeAt = -Infinity;
      this.refresh();
      if (!this.nodes.size) {
        const cell = nav.escapeCell(t, this.radius, 8, true, 3);
        if (cell >= 0) s.goal = { x: nav.x(cell), z: nav.z(cell) };
      }
    }
  }
  private nearestOther(id: string): string | null {
    let best: string | null = null,
      d = Infinity;
    for (const other of this.adjacency.get(id) ?? []) {
      const nd = dist(this.state, this.nodes.get(other)!);
      if (nd < d) {
        d = nd;
        best = other;
      }
    }
    return best;
  }
  /** Nearest nav-clear spot within `range` (rings, no line test: the body may stand inside a solid). */
  private clearNear(p: { x: number; z: number }, range = 6): { x: number; z: number } | null {
    const nav = this.grid,
      r = this.radius;
    const clear = (x: number, z: number) =>
      nav.clear(x, z, r) &&
      this.world.solids.clear({ x, z, y: 0.7 + (this.world.districts?.groundHeight(x, z) ?? 0) }, r, this.state.id || undefined, false, 0);
    if (clear(p.x, p.z)) return { x: p.x, z: p.z };
    for (let d = 0.5; d <= range; d += 0.5)
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI) / 12,
          x = p.x + Math.cos(a) * d,
          z = p.z + Math.sin(a) * d;
        if (clear(x, z)) return { x, z };
      }
    return null;
  }
  /** Introduction point: the route node closest to `startBehindM` route-metres from the player's node; else straight behind her. */
  private behind(): { x: number; z: number } {
    const player = this.world.entities.get(1)!.transform,
      trail = !!this.world.rules.mega.profile.trail,
      want = trail ? megaAlpha.walkStartBehindM : megaAlpha.startBehindM;
    if (this.nodes.size) {
      if (trail) {
        // Sample the ordered eastbound trail behind the courier. Choosing an
        // arbitrary graph node at least60m away could select a future node ahead.
        const trail = [...this.nodes.values()];
        let segment = 0,
          progress = 0,
          nearest = Infinity;
        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1],
            b = trail[i],
            dx = b.x - a.x,
            dz = b.z - a.z,
            length2 = dx * dx + dz * dz;
          if (!length2) continue;
          const t = Math.max(0, Math.min(1, ((player.x - a.x) * dx + (player.z - a.z) * dz) / length2));
          const distance2 = (player.x - a.x - dx * t) ** 2 + (player.z - a.z - dz * t) ** 2;
          if (distance2 < nearest) {
            nearest = distance2;
            segment = i;
            progress = t * Math.sqrt(length2);
          }
        }
        let remaining = want;
        for (let i = segment; i > 0; i--) {
          const a = trail[i - 1],
            b = trail[i],
            length = dist(a, b),
            along = i === segment ? progress : length;
          if (length && along >= remaining) {
            const t = (along - remaining) / length;
            return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
          }
          remaining -= along;
        }
        return { x: trail[0].x, z: trail[0].z };
      }
      const costs = this.costs(this.nearestNode(player).id);
      let best: PursuitNode | null = null,
        score = Infinity;
      for (const node of this.nodes.values()) {
        const c = costs.get(node.id) ?? Infinity;
        if (c >= want && c - want < score) {
          score = c - want;
          best = node;
        }
      }
      if (best) return { x: best.x, z: best.z };
    }
    const yaw = player.yaw;
    return { x: player.x - Math.cos(yaw) * want, z: player.z + Math.sin(yaw) * want };
  }
  /** Respawn fairness: a restored Mega stands ≥ respawnGapM from the player (only at a checkpoint restore or respawn, never in play). */
  private keepGap(): void {
    const e = this.entity();
    if (!e || !this.alive()) return;
    const player = this.world.entities.get(1)!.transform;
    const trail = this.world.rules.mega.profile.trail,
      reduced = this.world.rules.mega.reducedGap;
    // A trail pursuer keeps its long fairness gap on the trail; the level may shrink it once a mission state is set
    // (a retry at a late checkpoint should not add minutes of empty waiting).
    const gap = trail
      ? reduced && this.world.missions?.state.states[reduced.state]
        ? reduced.gapM
        : Math.max(megaAlpha.respawnGapM, trail.respawnGapM)
      : megaAlpha.respawnGapM;
    if (dist(e.transform, player) >= gap) return;
    let spot: { x: number; z: number } | null = null;
    if (this.nodes.size) {
      let best = Infinity;
      for (const node of this.nodes.values())
        if (
          dist(node, player) >= gap &&
          (!trail || node.x <= player.x - gap * 0.75) &&
          dist(node, e.transform) < best &&
          (!this.resident(node.x, node.z) || this.grid.clear(node.x, node.z, this.radius))
        ) {
          best = dist(node, e.transform);
          spot = node;
        }
    }
    if (!spot) {
      const d = dist(e.transform, player),
        dx = trail ? -1 : d > 0.1 ? (e.transform.x - player.x) / d : Math.cos(e.id),
        dz = trail ? 0 : d > 0.1 ? (e.transform.z - player.z) / d : Math.sin(e.id);
      for (let m = gap; m <= gap * 2 && !spot; m += 2) {
        const at = { x: player.x + dx * m, z: player.z + dz * m };
        spot = this.resident(at.x, at.z) ? this.clearNear(at, 4) : at;
      }
    }
    if (!spot) return;
    e.transform.x = spot.x;
    e.transform.z = spot.z;
    e.transform.y = 0.7 + (this.world.districts?.groundHeight(spot.x, spot.z) ?? 0);
    if (e.locomotion) e.locomotion.vx = e.locomotion.vz = 0;
    this.world.spatial.set(e.id, spot.x, spot.z);
    if (this.state.audio?.last) {
      this.state.audio.last.x = spot.x;
      this.state.audio.last.z = spot.z;
    }
    this.state.x = spot.x;
    this.state.z = spot.z;
    this.state.routeAt = -Infinity;
    this.path.path.length = 0;
    this.path.goal = -1;
  }

  /** Checkpoint seam (structured-cloneable). */
  snapshot(): MegaPursuitState {
    return structuredClone({ ...this.state, tick: this.world.tick });
  }
  /**
   * After the entity restore of a checkpoint. Timers shift by the checkpoint delta; a Mega killed since the checkpoint stays dead
   * (E32: a legitimate early kill remains dead); a living one keeps ≥ respawnGapM from the restored player.
   * The ready checkpoint passes `respawn=false` to keep a living boss at its captured position; retries retain a later kill.
   * `respawn=false` is a live save resume: retain the captured position without applying the death/checkpoint fairness gap.
   */
  restore(saved: unknown, respawn = true, retainKill = true): void {
    const s = structuredClone(saved as MegaPursuitState),
      delta = this.world.tick - s.tick,
      ai = this.world.infected!;
    const killed = retainKill && this.state.mode === 'dead' && this.state.id !== 0,
      shift = (t: number) => (t >= 0 && Number.isFinite(t) ? t + delta : t);
    if (s.audio) {
      s.audio.next = shift(s.audio.next);
      s.audio.step = shift(s.audio.step);
    }
    s.introducedAt = shift(s.introducedAt);
    s.routeAt = -Infinity;
    if (s.introduceTick !== null) s.introduceTick = shift(s.introduceTick);
    for (const link of Object.keys(s.blocked)) s.blocked[link] = shift(s.blocked[link]);
    if (s.breach) s.breach.until = shift(s.breach.until);
    if (retainKill) s.stuck = { level: 0, since: -1, sampleAt: this.world.tick, x: s.x, z: s.z, noPath: 0, goal: null };
    else {
      s.stuck.since = shift(s.stuck.since);
      s.stuck.sampleAt = shift(s.stuck.sampleAt);
    }
    if (s.lastDamage) s.lastDamage.tick = shift(s.lastDamage.tick);
    s.tick = this.world.tick;
    // The cap reservation follows the restored phase: held while dormant, released once introduced.
    if (!s.id && !this.reservation) {
      ai.director.reserved++;
      this.reservation = true;
    }
    if (s.id && this.reservation) {
      ai.director.reserved = Math.max(0, ai.director.reserved - 1);
      this.reservation = false;
    }
    this.state = s;
    this.path.path.length = 0;
    this.path.goal = -1;
    this.coarseRouteFallback = false;
    const e = this.entity();
    if (killed && e) {
      e.health.current = 0;
      e.infected!.recoverAt = -1;
      e.infected!.state = 'dead';
      e.infected!.deadAt = this.world.tick - 120;
      s.mode = 'dead';
      s.hp = 0;
      return;
    }
    if (killed) {
      s.mode = 'dead';
      s.hp = 0;
      return;
    }
    if (e && respawn) this.keepGap();
  }
  dispose(): void {
    this.stops.forEach(stop => stop());
    this.stops.length = 0;
    if (this.reservation && this.world.infected) {
      this.world.infected.director.reserved = Math.max(0, this.world.infected.director.reserved - 1);
      this.reservation = false;
    }
  }
}

/** Attach the pursuit to a world with an infected system (one per level). */
export function installMegaPursuit(world: SimWorld, options: PursuitOptions = {}): MegaPursuit {
  if (!world.infected) throw new Error('Mega Alpha pursuit needs the infected system');
  world.megaPursuit?.dispose();
  world.megaPursuit = new MegaPursuit(world, options);
  return world.megaPursuit;
}
