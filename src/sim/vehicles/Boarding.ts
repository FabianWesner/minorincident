import { FIXED_DT } from '../../core/Clock';
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { vehicleDef } from '../../data/vehicles';
import { Status } from '../combat/Status';
import { faceMotion, motionResponse, respond } from '../locomotion/MotionResponse';
import { dist as distance } from '../../core/maths';
import type { Point } from '../npc/types';
import { dropPath, watchStall, type StallMark, type StallWindow } from '../steering/route';
import type { RouteState } from '../steering/route';
import { nudge } from '../steering/Unstick';
import type { SimWorld } from '../world/SimWorld';
import { actorRadius } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';

/**
 * The one boarding service: a level's group climbing into a vehicle. It owns the queue at the door (one stable spot per
 * member), the walk-in through the follower walk (`Followers.move`, the follower plan's mode 'boarding'), the admission
 * cadence (one new passenger every `gapTicks`), the hand-over to the vehicle (`hide`: a set piece, the member steps from
 * its queue spot through the door in `enterTicks` and is parked hidden; `seat`: a transport, `Vehicles.boardPassenger`
 * runs the seat clip), the stall handling (one stall detector: a short `jam` window nudges along the route through
 * Unstick, the long `stallTicks` window re-routes once, then walks a visible member through or moves an offscreen one in
 * hidden) and the HUD status. Levels supply data (vehicle, door, queue, roster, cadence only where authored) and keep
 * their story trigger: when boarding starts, who belongs to the group and what happens once everyone is aboard.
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
  /** At most one new passenger every `gapTicks`; `hide` hand-over: the step through the door takes `enterTicks`. */
  gapTicks: number;
  enterTicks: number;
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
}

/** The reference boarding cadence (the PO-approved evacuation-bus boarding): 15-tick admission gap, 36-tick door step, 6.5 m/s walk-in, 20 s stall. */
export const defaultBoarding: BoardingConfig = {
  admitRadiusM: 1.6,
  gapTicks: 15,
  enterTicks: 36,
  approachMs: 6.5,
  budget: 1600,
  farM: 10,
  stallTicks: 20 * 60,
};

export interface BoardingOrder {
  vehicleId: number;
  handover: 'hide' | 'seat';
  /** The door a `hide` member steps through (a `seat` vehicle uses its own passenger door). */
  door: Point;
  queue: BoardingQueue;
  /** Mission signals `<signals>.survivor-boarded|assisted|recovered` (QA receipts read them). */
  signals?: string;
  config?: Partial<BoardingConfig>;
}

export interface BoardingState {
  /** Members aboard, in boarding order (`seat`: handed to the vehicle). */
  boarded: number[];
  /** `hide` members stepping through the door: id -> tick they started, and where from. */
  entering: Record<number, number>;
  from: Record<number, Point>;
  /** Visible stalled members walking straight through the obstruction to their queue spot. */
  assisting: number[];
  lastEnterAt: number;
  /** First tick the idle guard counted from. */
  since?: number;
  /** Queue spot per member (stable: the survivor roster slot, else the next free spot). */
  spots: Record<number, number>;
  /** Per member: the stall marks (long window, jam window) and whether the recovery re-route was tried. */
  progress: Record<number, { stall?: StallMark; jam?: { stall?: StallMark }; repathed?: boolean }>;
}

const ease = (t: number) => t * t * (3 - 2 * t);
const outOfPlay = (e: EntitySnapshot | undefined) =>
  !e || e.health.current <= 0 || !!e.infected || !!e.infection || e.civilian?.state === 'finished';

export class Boarding {
  state: BoardingState = { boarded: [], entering: {}, from: {}, assisting: [], lastEnterAt: -1e9, spots: {}, progress: {} };
  readonly config: BoardingConfig;
  /** Transient walk-round detours past the standing courier (rebuilt after a restore). */
  private readonly around = new Map<number, { x: number; z: number; at: number; leg?: Point }>();
  constructor(
    private readonly world: SimWorld,
    readonly order: BoardingOrder,
  ) {
    this.config = { ...defaultBoarding, ...order.config };
  }
  /** True while the service moves `e` (aboard, entering, being walked through); the follower plan is mode 'boarding'. */
  owns(e: EntitySnapshot): boolean {
    const s = this.state;
    return s.boarded.includes(e.id) || e.id in s.entering || s.assisting.includes(e.id);
  }
  aboard(id: number): boolean {
    return this.state.boarded.includes(id);
  }
  /** Every living member of `roster` is aboard and nobody is still stepping through the door. */
  done(roster: readonly number[]): boolean {
    return roster.every(id => this.aboard(id) || outOfPlay(this.world.entities.get(id))) && !Object.keys(this.state.entering).length;
  }
  /** The queue spot of member `e`. */
  spot(e: EntitySnapshot): Point {
    const s = this.state,
      q = this.order.queue;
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
    return this.world.infected!.nav.clear(at.x, at.z, actorRadius(e)) ? at : { x: q.at.x, z: q.at.z };
  }
  /** One walk-in tick of member `e` (from its follower plan): admitted at its queue spot on the cadence, else walking
   * there. True = the service owns the tick. */
  walk(e: EntitySnapshot): boolean {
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
    const spot = this.spot(e);
    // The full footprint counts: the courier may stand between the spot and the member.
    if (distance(e.transform, spot) <= this.config.admitRadiusM + (e.combat?.radius ?? 0.35)) {
      if (w.tick - s.lastEnterAt >= this.config.gapTicks && this.admit(e)) return true;
    } else this.approach(e, spot);
    if (!e.hidden) w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  private approach(e: EntitySnapshot, spot: Point): void {
    const w = this.world,
      route = (e.civilian ?? e.companion) as RouteState;
    const goal = this.aroundCourier(e, spot);
    const jam = this.config.jam;
    if (jam && goal === spot) {
      const progress = (this.state.progress[e.id] ??= {});
      if (watchStall((progress.jam ??= {}), e.transform, spot, w.tick, jam))
        nudge(w, e, spot, { stepM: 1.5, rangeM: 1.5, writer: 'boarding.unjam' });
    }
    if (this.order.handover === 'seat' && approachBesideHull(w, e, this.order.vehicleId, goal, this.config.approachMs)) return;
    const budget = distance(e.transform, spot) > this.config.farM ? this.config.budget * 10 : this.config.budget;
    w.followers.move(e, goal, this.config.approachMs, route, goal === spot ? 0.5 : 0.05, budget);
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
  /** The hand-over: `hide` starts the step through the door, `seat` hands the member to the vehicle's seat clip. */
  private admit(e: EntitySnapshot): boolean {
    const w = this.world,
      s = this.state;
    if (this.order.handover === 'seat') {
      if (!w.vehicles!.boardPassenger(this.order.vehicleId, e.id, Infinity)) return false;
      s.boarded.push(e.id);
      this.signal('survivor-boarded', e.id);
    } else {
      e.passengerOf = this.order.vehicleId;
      s.entering[e.id] = w.tick;
      s.from[e.id] = { x: e.transform.x, z: e.transform.z };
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
      door = this.order.door;
    for (const id of Object.keys(s.entering).map(Number)) {
      const e = w.entities.get(id),
        t = (w.tick - s.entering[id]) / this.config.enterTicks;
      if (outOfPlay(e)) {
        delete s.entering[id];
        delete s.from[id];
        continue;
      }
      const from = s.from[id] ?? e!.transform,
        k = ease(Math.min(1, t));
      e!.transform.x = from.x + (door.x - from.x) * k;
      e!.transform.z = from.z + (door.z - from.z) * k;
      e!.transform.yaw = Math.PI;
      w.spatial.set(id, e!.transform.x, e!.transform.z);
      if (t < 1) continue;
      seatHidden(w, e!, this.order.vehicleId);
      s.boarded.push(id);
      delete s.entering[id];
      delete s.from[id];
      this.signal('survivor-boarded', id);
    }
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
  /** A stalled member: re-route once; then a visible or nearby member walks straight through to its spot, an offscreen
   * one moves in hidden and steps through the door on the ordinary cadence. Nobody is left behind. */
  private recover(e: EntitySnapshot, spot: Point): void {
    const w = this.world,
      s = this.state,
      route = (e.civilian ?? e.companion) as RouteState;
    const player = w.entities.get(1)!;
    if (distance(e.transform, player.transform) <= 12 || !w.infected!.director.offscreen(e.transform, e.transform.y - 0.7)) {
      dropPath(route);
      if (!s.progress[e.id]?.repathed && w.followers.move(e, spot, 3.8, route, 0.5, 6400)) {
        s.progress[e.id] = { repathed: true };
        return;
      }
      s.assisting.push(e.id);
      e.passengerOf = this.order.vehicleId;
      delete e.locomotion;
      delete e.motion;
      delete s.progress[e.id];
      this.around.delete(e.id);
      this.signal('survivor-assisted', e.id);
      return;
    }
    if (!w.solids.relocate(e, { ...spot, y: w.districts!.groundHeight(spot.x, spot.z) + 0.7 }, 'boarding.recovery', 1)) return;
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
  /** Every living member of `roster` still outside is placed at the door and handed over now (a level's story fallback). */
  admitAll(roster: readonly number[]): void {
    const w = this.world;
    for (const id of roster) {
      const e = w.entities.get(id);
      const s = this.state;
      if (s.assisting.includes(id) && e) {
        s.assisting = s.assisting.filter(other => other !== id);
        delete e.passengerOf;
      }
      if (outOfPlay(e) || this.owns(e!) || e!.passengerOf !== undefined) continue;
      const door = this.order.handover === 'seat' ? w.vehicles!.passengerDoor(this.order.vehicleId) : this.order.door;
      e!.transform.x = door.x;
      e!.transform.z = door.z;
      w.spatial.set(id, door.x, door.z);
      s.lastEnterAt = -1e9;
      this.admit(e!);
    }
  }
  /** HUD status over `roster`: aboard count and the waiting member nearest to the door. */
  status(roster: readonly number[]): { aboard: number; total: number; nearest?: EntitySnapshot } {
    const w = this.world,
      living = roster.filter(id => !outOfPlay(w.entities.get(id)));
    const waiting = living.filter(id => !this.aboard(id)).map(id => w.entities.get(id)!);
    const nearest = waiting.map(e => ({ e, d: distance(e.transform, this.order.door) })).sort((a, b) => a.d - b.d || a.e.id - b.e.id)[0]?.e;
    return { aboard: living.length - waiting.length, total: living.length, ...(nearest ? { nearest } : {}) };
  }
  private signal(name: string, actorId: number): void {
    if (this.order.signals)
      this.world.events.emit({ type: 'mission.signal', tick: this.world.tick, name: `${this.order.signals}.${name}`, actorId });
  }
  snapshot(): { state: BoardingState; tick: number } {
    return { state: structuredClone(this.state), tick: this.world.tick };
  }
  /** Ticks shift by the time between the snapshot and now; the courier walk-round detours are rebuilt. */
  restore(saved: { state: BoardingState; tick: number }): void {
    const delta = this.world.tick - saved.tick,
      state = (this.state = structuredClone(saved.state));
    if (state.lastEnterAt > -1e9) state.lastEnterAt += delta;
    if (state.since !== undefined) state.since += delta;
    for (const id of Object.keys(state.entering)) state.entering[Number(id)] += delta;
    for (const progress of Object.values(state.progress)) {
      if (progress.stall) progress.stall.at += delta;
      if (progress.jam?.stall) progress.jam.stall.at += delta;
    }
    this.around.clear();
  }
}

/** Parks `e` aboard vehicle `vehicleId` (a set piece without an id: just inside): hidden, out of the spatial index,
 * routine paused, route dropped. */
export function seatHidden(world: SimWorld, e: EntitySnapshot, vehicleId?: number): void {
  e.hidden = true;
  if (vehicleId !== undefined) e.passengerOf = vehicleId;
  world.spatial.delete(e.id);
  if (e.civilian) {
    e.civilian.pauseUntil = Number.MAX_SAFE_INTEGER;
    e.civilian.path.length = 0;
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
  // the corgi holds the head of the passenger queue forever.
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
        w.infected!.nav.clear(at.x, at.z, radius, true) &&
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
