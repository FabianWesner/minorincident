import { climbIn, wayIn, type Tread } from './climbIn';
import { FIXED_DT } from '../../core/Clock';
import { tickFields } from '../../core/ticks';
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { vehicleDef } from '../../data/vehicles';
import { Status } from '../status/Status';
import { faceMotion, motionResponse, respond } from '../../core/MotionResponse';
import { dist as distance } from '../../core/maths';
import type { Point } from '../npc/types';
import { dropPath, watchStall, type StallMark, type StallWindow } from '../steering/route';
import type { RouteState } from '../steering/route';
import { nudge } from '../steering/Unstick';
import type { SimWorld } from '../root/SimWorld';
import { actorRadius } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';

/**
 * The one boarding service: a level's group climbing into a vehicle. It owns the spot every member walks to (a queue at
 * the door with one stable spot per member, or authored spots per member across several vehicles with fallbacks), the
 * walk-in through the follower walk (`Followers.move`, the follower plan's mode 'boarding'), the admission cadence (one
 * new passenger every `gapTicks`), the hand-over to the vehicle (`hide`: the member walks from its spot to the vehicle's
 * door, up the step and in behind the one before it (climbIn.ts), and is parked hidden; `seat`: it walks to the door of a
 * transport, `Vehicles.boardPassenger` takes it in from there), the stall handling (one stall detector: a short `jam` window takes the
 * member's next open authored spot, or nudges it along its route through Unstick; the long `stallTicks` window re-routes
 * once, then walks a visible member through or moves an offscreen one in hidden; the level's `fallback` walk goes to the
 * nearest spot with a route) and the HUD status. Levels supply data (vehicle, door, spots, roster, cadence only where
 * authored) and keep their story trigger: when boarding starts and admission opens, who belongs to the group and what
 * happens once everyone is aboard.
 */

/** Queue geometry: rows extend from `at` along `back`, `columns` side by side across it. A spot off the route grid falls
 * back to `at` (the queue head). */
export interface BoardingQueue {
  at: Point;
  back: Point;
  columns: number;
  rowM: number;
  colM: number;
}

export interface BoardingConfig {
  /** Admitted within this distance of its queue spot (plus the body radius). */
  admitRadiusM: number;
  /** At most one new passenger every `gapTicks`. */
  gapTicks: number;
  /** Walk-in speed (m/s) and route budget (cells; ten times that beyond `farM` from the spot). */
  approachMs: number;
  budget: number;
  farM: number;
  /** No 0.5 m approach progress for this long: re-route once, then the visible step-through or the hidden move-in. */
  stallTicks: number;
  /** Short jam window (authored only): a member that has not moved is nudged along its route (Unstick). */
  jam?: StallWindow;
  /** Authored only: nobody admitted for this long while members wait → the nearest waiting member is recovered. */
  idleTicks?: number;
  /** Authored only (`walk(e, { fallback: true })`): the walk to the nearest spot with a route at `ms` (route budget
   * `budget`), admitted within `admitM`. */
  fallback?: { ms: number; admitM: number; budget: number };
}

/** An authored spot of one member and the vehicle it boards there. */
export interface BoardingSpot extends Point {
  vehicleId: number;
}

/** The level's walk-in: `admit` false = walk to the spot and wait there (admission not open yet); `fallback` = the
 * authored fallback walk (`config.fallback`) to the nearest spot with a route. */
export interface BoardingWalk {
  admit?: boolean;
  fallback?: boolean;
}

/** The reference boarding cadence (PO-approved): 15-tick admission gap, 6.5 m/s walk-in, 20 s stall. */
export const defaultBoarding: BoardingConfig = {
  admitRadiusM: 1.6,
  gapTicks: 15,
  approachMs: 6.5,
  budget: 1600,
  farM: 10,
  stallTicks: 20 * 60,
};

export interface BoardingOrder {
  vehicleId: number;
  handover: 'hide' | 'seat';
  /** The door, for the HUD distance (a `seat` vehicle uses its own passenger door). */
  door?: Point;
  /** One queue for the whole group, or authored spots per member in preference order (`spots`). */
  queue?: BoardingQueue;
  spots?: (e: EntitySnapshot) => BoardingSpot[];
  /** An authored waypoint on the walk-in (a detour round a closed gate); the spot itself when none applies. */
  via?: (e: EntitySnapshot, spot: Point) => Point;
  /** Mission signals `<signals>.survivor-boarded|assisted|recovered` (QA receipts read them). */
  signals?: string;
  /** Called once a member is aboard (the level's own receipt). */
  onAboard?: (e: EntitySnapshot) => void;
  config?: Partial<BoardingConfig>;
}

export interface BoardingState {
  /** Members aboard, in boarding order (`seat`: handed to the vehicle). */
  boarded: number[];
  /** Members on the way through the door: id -> tick they started, where from, and how far they have come. */
  entering: Record<number, number>;
  from: Record<number, Point & { y?: number }>;
  gone?: Record<number, number>;
  /** Visible stalled members walking straight through the obstruction to their queue spot. */
  assisting: number[];
  lastEnterAt: number;
  /** First tick the idle guard counted from. */
  since?: number;
  /** Queue spot per member (stable: the survivor roster slot, else the next free spot). */
  spots: Record<number, number>;
  /** Authored spots: the one a member walks to (kept while it stays open), how many it skipped, the fallback spot. */
  targets?: Record<number, BoardingSpot>;
  skips?: Record<number, number>;
  fallback?: Record<number, BoardingSpot>;
  /** Per member: the stall marks (long window, jam window) and whether the recovery re-route was tried. */
  progress: Record<number, { stall?: StallMark; jam?: { stall?: StallMark }; repathed?: boolean }>;
}

/** Tick fields of a boarding record (src/core/ticks.ts). */
export const boardingTicks = tickFields<BoardingState>({
  entering: { values: 'tick' },
  lastEnterAt: 'tick',
  since: 'tick',
  progress: { values: { obj: { stall: { obj: { at: 'tick' } }, jam: { obj: { stall: { obj: { at: 'tick' } } } } } } },
});

const outOfPlay = (e: EntitySnapshot | undefined) =>
  !e || e.health.current <= 0 || !!e.infected || !!e.infection || e.civilian?.state === 'finished';

export class Boarding {
  state: BoardingState = emptyBoarding();
  readonly config: BoardingConfig;
  /** Transient walk-round detours past the standing courier (rebuilt after a restore). */
  private readonly around = new Map<number, { x: number; z: number; at: number; leg?: Point }>();
  /** Who stood at his spot when, and how far from the door: the nearest goes first. */
  private readonly ready = new Map<number, { at: number; d: number }>();
  constructor(
    private readonly world: SimWorld,
    readonly order: BoardingOrder,
  ) {
    this.config = { ...defaultBoarding, ...order.config };
  }
  /** Binds a level-held state (restored with the level's own state); a new object drops the transient detours. */
  attach(state: BoardingState): this {
    if (state !== this.state) this.around.clear();
    this.state = state;
    return this;
  }
  /** True while the service moves `e` (aboard, entering, being walked through); the follower plan is mode 'boarding'. */
  owns(e: EntitySnapshot): boolean {
    const s = this.state;
    return s.boarded.includes(e.id) || e.id in s.entering || s.assisting.includes(e.id);
  }
  aboard(id: number): boolean {
    return this.state.boarded.includes(id);
  }
  /** True while member `id` walks the authored fallback (the level exempts it from crowd separation). */
  fallingBack(id: number): boolean {
    return !!this.state.fallback?.[id];
  }
  /** Every living member of `roster` is aboard and nobody is still stepping through the door. */
  done(roster: readonly number[]): boolean {
    return roster.every(id => this.aboard(id) || outOfPlay(this.world.entities.get(id))) && !Object.keys(this.state.entering).length;
  }
  /** The spot of member `e`: its fallback spot, its authored spot, or its queue spot. */
  spot(e: EntitySnapshot): Point {
    const fallback = this.state.fallback?.[e.id];
    if (fallback) return fallback;
    if (this.order.spots) return this.authored(e);
    const s = this.state,
      q = this.order.queue!;
    let index = s.spots[e.id];
    if (index === undefined) {
      const taken = new Set(Object.values(s.spots)),
        own = e.civilian?.survivor?.slot;
      if (own !== undefined && !taken.has(own)) index = own;
      else for (index = 0; taken.has(index); ) index++;
      s.spots[e.id] = index;
    }
    const row = Math.floor(index / q.columns),
      side = ((index % q.columns) - (q.columns - 1) / 2) * q.colM;
    const at = { x: q.at.x + q.back.x * row * q.rowM - q.back.z * side, z: q.at.z + q.back.z * row * q.rowM + q.back.x * side };
    return this.world.systems.infected!.nav.clear(at.x, at.z, actorRadius(e)) ? at : { x: q.at.x, z: q.at.z };
  }
  /** A spot a member can stand on now (route grid and solids). */
  private open(e: EntitySnapshot, p: Point): boolean {
    const w = this.world;
    return w.systems.infected!.nav.clear(p.x, p.z, 0.5) && w.solids.clear({ ...p, y: e.transform.y }, actorRadius(e), e.id, false);
  }
  /** The member's authored spot: kept while it stays open, else the next open one after the skipped ones (the first
   * authored one when none is open). A changed spot drops the cached route. */
  private authored(e: EntitySnapshot): BoardingSpot {
    const s = this.state,
      kept = s.targets?.[e.id];
    if (kept && this.open(e, kept)) return kept;
    const list = this.order.spots!(e),
      usable = list.filter(p => this.open(e, p));
    const pick = usable.length ? usable[(s.skips?.[e.id] ?? 0) % usable.length] : list[0];
    if (!kept || kept.x !== pick.x || kept.z !== pick.z) {
      (s.targets ??= {})[e.id] = pick;
      const route = (e.civilian ?? e.companion) as RouteState | undefined;
      if (route) dropPath(route);
    }
    return pick;
  }
  /** The vehicle member `id` boards (its authored spot's, else the order's). */
  private vehicleOf(id: number): number {
    const s = this.state;
    return s.fallback?.[id]?.vehicleId ?? s.targets?.[id]?.vehicleId ?? this.order.vehicleId;
  }
  /** Admission reach of member `e` at its spot (the full footprint counts: the courier may stand between). */
  private reach(e: EntitySnapshot): number {
    const fallback = this.config.fallback;
    return fallback && this.fallingBack(e.id) ? fallback.admitM : this.config.admitRadiusM + (e.combat?.radius ?? 0.35);
  }
  /** One walk-in tick of member `e` (from its follower plan or the level): admitted at its spot on the cadence once
   * admission is open, else walking there. True = the service owns the tick. */
  walk(e: EntitySnapshot, how: BoardingWalk = {}): boolean {
    const w = this.world,
      s = this.state;
    if (this.owns(e)) return true;
    const c = e.civilian;
    if (c) {
      if (c.survivor) {
        c.survivor.briskAt = w.tick;
        c.survivor.cover = false;
      }
      c.state = 'calm';
      c.story = null;
    }
    if (how.fallback && this.config.fallback && !this.fallingBack(e.id)) this.fallBack(e);
    if (this.fallingBack(e.id)) {
      // The fallback is a visible walk: whatever parked the member is overridden.
      e.hidden = false;
      delete e.passengerOf;
    }
    const spot = this.spot(e);
    if (distance(e.transform, spot) <= this.reach(e)) {
      if (how.admit !== false && w.tick - s.lastEnterAt >= this.config.gapTicks && this.first(e) && this.admit(e)) return true;
    } else this.approach(e, spot);
    if (!e.hidden) w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  /** Is nobody nearer to the door ready as well? Nobody has to go through the others to get in. */
  private first(e: EntitySnapshot): boolean {
    const { tick } = this.world,
      vehicle = this.vehicleOf(e.id),
      way = this.wayOf(vehicle, e.transform),
      d = way ? distance(e.transform, way[way.length - 1]) : 0;
    let nearest = true;
    for (const [id, r] of this.ready)
      if (id !== e.id && tick - r.at <= 1 && !(id in this.state.entering) && this.vehicleOf(id) === vehicle && r.d < d - 0.05)
        nearest = false;
    this.ready.set(e.id, { at: tick, d });
    return nearest;
  }
  /** From `from` through the vehicle's door; a transport takes over before its own passenger door. */
  private wayOf(vehicleId: number, from: Point): Tread[] | null {
    const w = this.world;
    if (this.order.handover === 'hide') return wayIn(w, vehicleId, from);
    const door = w.systems.vehicles!.passengerDoor(vehicleId),
      p = w.entities.get(vehicleId)!.transform,
      d = distance(p, door) || 1;
    const out = { x: door.x + ((door.x - p.x) / d) * 0.9, z: door.z + ((door.z - p.z) / d) * 0.9 };
    return [
      { x: from.x, z: from.z, up: 0 },
      { ...out, up: 0 },
    ];
  }
  /** The fallback spot: the open spot with the shortest route, else the nearest one in straight view, else the current. */
  private fallBack(e: EntitySnapshot): void {
    const nav = this.world.systems.infected!.nav,
      current: BoardingSpot = { ...this.spot(e), vehicleId: this.vehicleOf(e.id) },
      from = nav.nearestCell(e.transform.x, e.transform.z, 0.5);
    const usable = (this.order.spots?.(e) ?? [current]).filter(p => this.open(e, p));
    const routes = usable
      .map(spot => {
        const path: number[] = [];
        return { spot, length: from >= 0 && nav.reachPath(from, spot, path, Infinity) ? path.length : Infinity };
      })
      .filter(item => Number.isFinite(item.length));
    const pick = routes.length
      ? routes.reduce((best, item) => (item.length < best.length ? item : best)).spot
      : usable
          .filter(spot => nav.visible(e.transform, spot, 0.45))
          .reduce((best, spot) => (distance(e.transform, spot) < distance(e.transform, best) ? spot : best), current);
    (this.state.fallback ??= {})[e.id] = pick;
  }
  private approach(e: EntitySnapshot, spot: Point): void {
    const w = this.world,
      cfg = this.config,
      route = (e.civilian ?? e.companion) as RouteState;
    const fallback = this.fallingBack(e.id) ? cfg.fallback : undefined;
    if (fallback) return void w.followers.move(e, spot, fallback.ms, route, 0.6, fallback.budget);
    const goal = this.aroundCourier(e, spot);
    if (cfg.jam && goal === spot) {
      const progress = (this.state.progress[e.id] ??= {});
      if (watchStall((progress.jam ??= {}), e.transform, spot, w.tick, cfg.jam)) this.unjam(e, spot);
    }
    if (this.order.handover === 'seat' && approachBesideHull(w, e, this.order.vehicleId, goal, cfg.approachMs)) return;
    const budget = distance(e.transform, spot) > cfg.farM ? cfg.budget * 10 : cfg.budget;
    const via = goal === spot && this.order.via ? this.order.via(e, spot) : goal;
    w.followers.move(e, via, cfg.approachMs, route, via === spot ? 0.5 : 0.05, budget);
  }
  /** A jammed member takes its next open authored spot, or (one spot only) is nudged along its route. */
  private unjam(e: EntitySnapshot, spot: Point): void {
    const s = this.state,
      others = this.order.spots?.(e).filter(p => this.open(e, p) && (p.x !== spot.x || p.z !== spot.z)) ?? [];
    if (!others.length) return void nudge(this.world, e, spot, { stepM: 1.5, rangeM: 1.5, writer: 'boarding.unjam' });
    (s.skips ??= {})[e.id] = (s.skips[e.id] ?? 0) + 1;
    delete s.targets![e.id];
  }
  /** A member stalled half a second right behind the standing courier on the line to its spot walks round her. */
  private aroundCourier(e: EntitySnapshot, spot: Point): Point {
    const w = this.world;
    let a = this.around.get(e.id);
    if (!a) this.around.set(e.id, (a = { x: e.transform.x, z: e.transform.z, at: w.tick }));
    if (distance(e.transform, a) > 0.05) Object.assign(a, { x: e.transform.x, z: e.transform.z, at: w.tick });
    if (a.leg && distance(e.transform, a.leg) < 0.15) delete a.leg;
    if (a.leg) return a.leg;
    const courier = w.entities.get(1)!,
      p = courier.transform,
      dx = spot.x - e.transform.x,
      dz = spot.z - e.transform.z,
      length2 = dx * dx + dz * dz;
    const t = length2 ? ((p.x - e.transform.x) * dx + (p.z - e.transform.z) * dz) / length2 : 0;
    const clearance = actorRadius(e) + actorRadius(courier) + 0.05;
    if (
      w.tick - a.at < 30 ||
      Math.abs(p.y - e.transform.y) >= 1.2 ||
      distance(p, e.transform) >= clearance + 0.75 ||
      t <= 0 ||
      t >= 1 ||
      dHypot(e.transform.x + t * dx - p.x, e.transform.z + t * dz - p.z) >= clearance
    )
      return spot;
    const length = Math.sqrt(length2),
      side = dx * (p.z - e.transform.z) - dz * (p.x - e.transform.x) >= 0 ? 1 : -1;
    for (const sign of [side, -side]) {
      const leg = { x: e.transform.x + (sign * dz) / length, z: e.transform.z - (sign * dx) / length };
      if (w.solids.clear({ ...leg, y: e.transform.y }, actorRadius(e), e.id)) return (a.leg = leg);
    }
    return spot;
  }
  /** The hand-over starts: from here on the member is led to the door. */
  private admit(e: EntitySnapshot): boolean {
    const w = this.world,
      s = this.state;
    e.passengerOf = this.vehicleOf(e.id);
    s.entering[e.id] = w.tick;
    s.from[e.id] = { x: e.transform.x, z: e.transform.z };
    delete s.gone?.[e.id];
    if (e.civilian) {
      e.civilian.story = null;
      e.civilian.pauseUntil = Number.MAX_SAFE_INTEGER;
    }
    s.lastEnterAt = w.tick;
    this.around.delete(e.id);
    delete s.progress[e.id];
    return true;
  }
  /** Members stepping through the door and members walked through finish even if the courier steps back. */
  advance(): void {
    this.assist();
    this.enter();
  }
  private assist(): void {
    const w = this.world,
      s = this.state;
    for (const id of [...s.assisting]) {
      const e = w.entities.get(id);
      if (outOfPlay(e)) {
        s.assisting = s.assisting.filter(other => other !== id);
        if (e) {
          delete e.passengerOf;
          w.solids.forget(e);
        }
        continue;
      }
      const spot = this.spot(e!),
        remaining = distance(e!.transform, spot);
      if (remaining > 0.1) {
        const step = Math.min(remaining, this.config.approachMs / 60);
        const dx = (spot.x - e!.transform.x) / remaining,
          dz = (spot.z - e!.transform.z) / remaining;
        e!.transform.x += dx * step;
        e!.transform.z += dz * step;
        e!.transform.yaw = -dAtan2(dz, dx);
        w.spatial.set(id, e!.transform.x, e!.transform.z);
      } else if (w.tick - s.lastEnterAt >= this.config.gapTicks) {
        delete e!.passengerOf;
        if (this.admit(e!)) s.assisting = s.assisting.filter(other => other !== id);
        else e!.passengerOf = this.order.vehicleId;
      }
    }
  }
  private enter(): void {
    const w = this.world,
      s = this.state,
      gone = (s.gone ??= {}),
      groups = new Map<number, { e: EntitySnapshot; way: Tread[] }[]>();
    for (const id of Object.keys(s.entering).map(Number)) {
      const e = w.entities.get(id);
      if (outOfPlay(e)) {
        this.settled(id);
        continue;
      }
      const vehicle = this.vehicleOf(id),
        way = this.wayOf(vehicle, s.from[id] ?? e!.transform);
      if (!way) {
        this.takeIn(e!, vehicle);
        continue;
      }
      if (!groups.has(vehicle)) groups.set(vehicle, []);
      groups.get(vehicle)!.push({ e: e!, way });
    }
    for (const [vehicle, all] of groups) for (const id of climbIn(w, all, gone)) this.takeIn(w.entities.get(id)!, vehicle);
    if (!Object.keys(s.entering).length) delete s.gone;
  }
  private settled(id: number): void {
    const s = this.state;
    delete s.entering[id];
    delete s.from[id];
    delete s.gone?.[id];
    this.ready.delete(id);
  }
  /** Inside: parked hidden, or handed to the transport before its door (again next tick while that cannot take anybody). */
  private takeIn(e: EntitySnapshot, vehicle: number): void {
    const w = this.world;
    delete e.civilian?.floorY;
    if (this.order.handover === 'hide') seatHidden(w, e, vehicle);
    else {
      delete e.passengerOf;
      if (!w.systems.vehicles!.boardPassenger(vehicle, e.id, Infinity)) return void (e.passengerOf = vehicle);
    }
    this.state.boarded.push(e.id);
    this.settled(e.id);
    this.aboardNow(e);
  }
  /** The stall detector over the waiting members of `roster` (and the authored idle guard). */
  watch(roster: readonly number[]): void {
    const w = this.world,
      s = this.state,
      cfg = this.config;
    let nearest: { e: EntitySnapshot; d: number } | undefined;
    for (const id of roster) {
      const e = w.entities.get(id);
      if (outOfPlay(e) || this.owns(e!) || e!.passengerOf !== undefined) {
        delete s.progress[id];
        continue;
      }
      const spot = this.spot(e!),
        progress = (s.progress[id] ??= {});
      const d = distance(e!.transform, spot);
      if (!nearest || d < nearest.d) nearest = { e: e!, d };
      // Net progress toward the spot (closing window), not jitter or walking in circles.
      const window = { mode: 'closing', ticks: cfg.stallTicks, minM: 0.5, strikes: 1 } as const;
      if (w.tick - s.lastEnterAt >= cfg.gapTicks && watchStall(progress, e!.transform, spot, w.tick, window)) this.recover(e!, spot);
    }
    if (cfg.idleTicks === undefined) return;
    if (!nearest) return void (s.since = undefined);
    s.since ??= w.tick;
    if (w.tick - Math.max(s.lastEnterAt, s.since) >= cfg.idleTicks) {
      s.since = w.tick;
      this.recover(nearest.e, this.spot(nearest.e));
    }
  }
  /** A stalled member: re-route once; then a member she could see, or a near one, walks straight through to its spot, one
   * out of her sight moves in hidden and steps through the door on the ordinary cadence. Nobody is left behind. */
  private recover(e: EntitySnapshot, spot: Point): void {
    const w = this.world,
      s = this.state,
      route = (e.civilian ?? e.companion) as RouteState;
    const player = w.entities.get(1)!;
    const floorY = w.systems.districts!.groundHeight(spot.x, spot.z),
      { director } = w.systems.infected!,
      unseen = director.unwatched(e.transform, e.transform.y - 0.7) && director.unwatched(spot, floorY);
    if (distance(e.transform, player.transform) <= 12 || !unseen) {
      dropPath(route);
      if (!s.progress[e.id]?.repathed && w.followers.move(e, spot, 3.8, route, 0.5, 6400)) {
        s.progress[e.id] = { repathed: true };
        return;
      }
      return this.stepThrough(e);
    }
    if (!w.solids.relocate(e, { ...spot, y: floorY + 0.7 }, 'boarding.recovery', 1)) return;
    dropPath(route);
    if (e.civilian) {
      e.civilian.pauseUntil = Number.MAX_SAFE_INTEGER;
      if (e.civilian.panic) e.civilian.panic.target = null;
    }
    delete e.locomotion;
    delete e.motion;
    if (this.order.handover === 'hide') {
      e.hidden = true;
      w.spatial.delete(e.id);
    }
    if (this.admit(e)) this.signal('survivor-recovered', e.id);
  }
  /** Every living member of `roster` still outside gets in now (a level's story fallback): whom she could see walks straight to
   * the door, whom nobody sees is there already. */
  admitAll(roster: readonly number[]): void {
    const w = this.world,
      { director } = w.systems.infected!;
    for (const id of roster) {
      const e = w.entities.get(id);
      const s = this.state;
      if (outOfPlay(e) || this.owns(e!) || e!.passengerOf !== undefined) continue;
      if (!director.unwatched(e!.transform, e!.transform.y - 0.7)) {
        this.stepThrough(e!);
        continue;
      }
      const door =
        this.order.handover === 'seat' ? w.systems.vehicles!.passengerDoor(this.order.vehicleId) : (this.order.door ?? this.spot(e!));
      e!.transform.x = door.x;
      e!.transform.z = door.z;
      w.spatial.set(id, door.x, door.z);
      s.lastEnterAt = -1e9;
      this.admit(e!);
    }
  }
  /** It walks the last way to its spot straight on, whatever stands there, and gets in. */
  private stepThrough(e: EntitySnapshot): void {
    dropPath((e.civilian ?? e.companion) as RouteState);
    this.state.assisting.push(e.id);
    e.passengerOf = this.order.vehicleId;
    delete e.locomotion;
    delete e.motion;
    delete this.state.progress[e.id];
    this.around.delete(e.id);
    this.signal('survivor-assisted', e.id);
  }
  /** HUD status over `roster`: aboard count and the waiting member nearest to the door (else its spot). */
  status(roster: readonly number[]): { aboard: number; total: number; nearest?: EntitySnapshot } {
    const w = this.world,
      living = roster.filter(id => !outOfPlay(w.entities.get(id)));
    // Aboard: handed over by this service, or riding the vehicle already (seated by a level fallback or a checkpoint).
    const riding = (e: EntitySnapshot) =>
      e.passengerOf === this.order.vehicleId && !(e.id in this.state.entering) && !this.state.assisting.includes(e.id);
    const waiting = living.filter(id => !this.aboard(id) && !riding(w.entities.get(id)!)).map(id => w.entities.get(id)!);
    const nearest = waiting
      .map(e => ({ e, d: distance(e.transform, this.order.door ?? this.spot(e)) }))
      .sort((a, b) => a.d - b.d || a.e.id - b.e.id)[0]?.e;
    return { aboard: living.length - waiting.length, total: living.length, ...(nearest ? { nearest } : {}) };
  }
  private aboardNow(e: EntitySnapshot): void {
    this.signal('survivor-boarded', e.id);
    this.order.onAboard?.(e);
  }
  private signal(name: string, actorId: number): void {
    if (this.order.signals)
      this.world.events.emit({ type: 'mission.signal', tick: this.world.tick, name: `${this.order.signals}.${name}`, actorId });
  }
  /** Checkpoint record; its tick fields are `boardingTicks` (the owner's seam rebases them). */
  snapshot(): BoardingState {
    return structuredClone(this.state);
  }
  /** Restores a rebased record (`boardingTicks`); the courier walk-round detours are rebuilt. */
  restore(saved: BoardingState): void {
    this.attach(structuredClone(saved));
  }
}

/** An empty boarding state (a level that holds the state in its own snapshot starts from it). */
export const emptyBoarding = (): BoardingState => ({
  boarded: [],
  entering: {},
  from: {},
  assisting: [],
  lastEnterAt: -1e9,
  spots: {},
  progress: {},
});

/** Parks `e` aboard vehicle `vehicleId` (a set piece without an id: just inside): hidden, out of the spatial index,
 * routine paused, route dropped. */
export function seatHidden(world: SimWorld, e: EntitySnapshot, vehicleId?: number): void {
  e.hidden = true;
  if (vehicleId !== undefined) e.passengerOf = vehicleId;
  world.spatial.delete(e.id);
  if (e.civilian) {
    e.civilian.pauseUntil = Number.MAX_SAFE_INTEGER;
    dropPath(e.civilian, 'path');
  }
}

/** The final approach to a point beside a parked transport: the parked nav AABB encloses free space beside a rotated
 * hull, so the last metres use the physical sweep (a body inside the AABB first walks out to its nearest clear exterior).
 * False = the straight sweep is not usable; the caller walks its route instead. */
export function approachBesideHull(w: SimWorld, e: EntitySnapshot, vehicleId: number, door: Point, speed: number): boolean {
  const radius = actorRadius(e);
  let dx = door.x - e.transform.x,
    dz = door.z - e.transform.z,
    distance = dHypot(dx, dz),
    stop = 0.2;
  if (distance <= stop) return false;
  let direction = { x: dx / distance, z: dz / distance };
  // The nearest nav-grid point can be farther than 3 m from the door.
  // A physically clear approach must be allowed from there as well; otherwise
  // the companion holds the head of the passenger queue forever.
  if (w.solids.sweep(e, direction, distance, radius, false, false) < distance - 0.001) {
    // A follower already inside the conservative parked AABB cannot obtain
    // any visible grid start. Walk to its nearest physically clear exterior,
    // then let the ordinary route planner take over around the vehicle.
    const car = w.entities.get(vehicleId)!,
      p = car.transform,
      def = vehicleDef(car.archetype);
    const c = Math.abs(dCos(p.yaw)),
      s = Math.abs(dSin(p.yaw));
    const hx = (c * def.length) / 2 + (s * def.width) / 2,
      hz = (s * def.length) / 2 + (c * def.width) / 2;
    if (Math.abs(e.transform.x - p.x) >= hx + radius || Math.abs(e.transform.z - p.z) >= hz + radius) return false;
    // Existing contact commits permit up to2cm penetration. Project that
    // shallow contact out before sweeping away; never shrink the capsule.
    if (!w.solids.clear(e.transform, radius, e.id, false, 0))
      w.solids.relocate(e, { ...e.transform }, 'boarding.hull-contact', 0.02, false);
    const margin = radius + 0.3;
    const exits = [
      { x: p.x - hx - margin, z: e.transform.z },
      { x: p.x + hx + margin, z: e.transform.z },
      { x: e.transform.x, z: p.z - hz - margin },
      { x: e.transform.x, z: p.z + hz + margin },
    ];
    exits.sort((a, b) => dHypot(a.x - e.transform.x, a.z - e.transform.z) - dHypot(b.x - e.transform.x, b.z - e.transform.z));
    const exit = exits.find(at => {
      const x = at.x - e.transform.x,
        z = at.z - e.transform.z,
        length = dHypot(x, z);
      return (
        w.systems.infected!.nav.clear(at.x, at.z, radius, true) &&
        length > 0.05 &&
        w.solids.sweep(e, { x: x / length, z: z / length }, length, radius, false, false) >= length - 0.001
      );
    });
    if (!exit) return false;
    dx = exit.x - e.transform.x;
    dz = exit.z - e.transform.z;
    distance = dHypot(dx, dz);
    stop = 0.05;
    direction = { x: dx / distance, z: dz / distance };
  }
  const state = (e.locomotion ??= motionResponse());
  if (state.updatedAt === w.tick) return true;
  const velocity = Math.min(speed, Math.max(0, distance - stop) * 4) * Status.speed(e);
  respond(state, direction.x * velocity, direction.z * velocity);
  state.updatedAt = w.tick;
  const magnitude = dHypot(state.vx, state.vz);
  if (magnitude > 0) {
    const heading = { x: state.vx / magnitude, z: state.vz / magnitude };
    // As with normal NPC movement, the shared commit resolves body contacts.
    const step = w.solids.sweep(e, heading, magnitude * FIXED_DT, radius, false, false);
    w.solids.wrote(e, 'boarding.hull-approach');
    e.transform.x += heading.x * step;
    e.transform.z += heading.z * step;
    const actualX = (heading.x * step) / FIXED_DT,
      actualZ = (heading.z * step) / FIXED_DT;
    if (e.companion?.velocity) {
      e.companion.velocity.x = actualX;
      e.companion.velocity.z = actualZ;
    }
    if (dHypot(actualX - state.vx, actualZ - state.vz) > 0.05) {
      state.vx = actualX;
      state.vz = actualZ;
      state.ax = state.az = 0;
    }
    e.transform.yaw = faceMotion(state, e.transform.yaw, actualX, actualZ);
    w.spatial.set(e.id, e.transform.x, e.transform.z);
  }
  return true;
}
