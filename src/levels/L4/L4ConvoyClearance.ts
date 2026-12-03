import { clearanceFootprint, overlapsClearanceVolume } from '../../sim/world/ClearanceVolumes';
import { survivor } from '../../data/survivor';
import { worldAssets } from '../../content/assets/worldDefinitions';
import { SimPhase, TickSlot } from '../../core/SimPhase';
import { l4, l4ConvoyPose, l4ConvoyStations, type l4Route } from './data';
import { resetResponse } from '../../core/MotionResponse';
import { leaveSeat } from '../../sim/npc/MorningRoutines';
import type { Point } from '../../sim/npc/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import type { L4State } from './state';
import { dHypot } from '../../core/deterministicMath';
import { findClear } from '../../core/findClear';
import { dropPath } from '../../sim/steering/route';

/** Rendered body envelopes used by both convoy motion and ordinary body admission. */
const convoyBodies = { humanoidM: 0.9, quadrupedM: 0.95, seatOffsetMaxM: 1.2 };
export const convoyFootprint = (e: EntitySnapshot): number => clearanceFootprint(e, convoyBodies, e.id === 1 ? survivor.radius : undefined);
const actor = (e: EntitySnapshot) =>
  !e.hidden && !e.corpse && e.health.current > 0 && !!(e.civilian || e.infected || e.companion || e.escort || e.id === 1);

/** three.js +Y yaw: longitudinal +X rotates toward -Z. Circle against the expanded rendered OBB. */
export function convoyOverlaps(t: Point & { yaw: number }, i: number, p: Point, radius: number): boolean {
  const v = l4.convoy.vehicles[i];
  return overlapsClearanceVolume(t, { length: v.len, width: v.wid, marginM: 0.3 }, p, radius);
}

/** L4's scripted vehicles yield to actors; pedestrians use the existing siren kerb-walk order. */
export class L4ConvoyClearance {
  private readonly stops: number[];
  private readonly previous = new Map<number, Transform>();
  private installed = false;
  constructor(
    private readonly world: SimWorld,
    private readonly state: () => L4State,
    private readonly route: ReturnType<typeof l4Route>,
  ) {
    this.stops = l4ConvoyStations(route.length).end;
  }

  /** Publish dimensions and passenger ownership; entity transforms remain live in the solid registry. */
  publish(): void {
    const data = this.world.solids.clearance,
      state = this.state();
    data.hulls.clear();
    data.passengers.clear();
    data.footprint = convoyBodies;
    data.actorRadii.set(1, survivor.radius);
    for (const [i, id] of state.convoyIds.entries()) {
      const vehicle = l4.convoy.vehicles[i];
      data.hulls.set(id, { length: vehicle.len, width: vehicle.wid, marginM: 0.3 });
    }
    if (!state.seated) return;
    const bus = state.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)];
    for (const e of this.world.entities.iterate())
      if (e.id === 1 || e.companion || state.evacueeIds.includes(e.id)) data.passengers.set(e.id, bus);
  }
  install(): void {
    // Population is authored before the first frame. Resolve unsafe spawn points before they can be seen.
    const fuel = l4.fuelTruck,
      size = worldAssets['veh.fuel-truck'].dimensions;
    const inFuel = (e: EntitySnapshot) =>
      dHypot(
        Math.max(0, Math.abs(e.transform.x - fuel.x) - size.z / 2 - 0.3),
        Math.max(0, Math.abs(e.transform.z - fuel.z) - size.x / 2 - 0.3),
      ) <
      convoyFootprint(e) + 0.1;
    for (const e of this.world.entities.iterate())
      if (actor(e) && (this.swept(e.transform, convoyFootprint(e) + 0.4, 18) || inFuel(e))) {
        const p = this.safePoint(e.transform, convoyFootprint(e), true);
        if (e.civilian) leaveSeat(e);
        this.place(e, p);
      }
    if (this.installed) return;
    this.installed = true;
    this.world.events.on(
      'sim.tick',
      () => {
        this.previous.clear();
        for (const e of this.world.entities.iterate()) if (actor(e)) this.previous.set(e.id, { ...e.transform });
        if (this.world.tick % 6 === 0) this.warn();
      },
      SimPhase.input,
    );
    // Includes NPC steering, crowd separation, inertial braking and the parked/unloading phases.
    this.world.events.on('sim.tick', () => this.constrain(), TickSlot.convoyConstrain);
  }
  rememberUnloaded(): void {
    for (const e of this.world.entities.iterate()) if (actor(e) && !this.previous.has(e.id)) this.previous.set(e.id, { ...e.transform });
  }
  /** Keep normal routines reachable after the parked vehicles occupy the plaza. */
  parkRoutines(): void {
    for (const e of this.world.entities.iterate()) {
      const c = e.civilian;
      if (!c || e.infected) continue;
      const radius = convoyFootprint(e);
      let changed = false;
      const clear = (p: Point): Point => {
        if (!this.overlaps(p, radius)) return p;
        changed = true;
        return this.safePoint(p, radius);
      };
      for (const activity of c.schedule ?? []) {
        activity.target = clear(activity.target);
        if (activity.seat && this.overlaps(activity.seat, radius)) {
          delete activity.seat;
          delete activity.seatLift;
          delete activity.seatProp;
          activity.activity = 'look';
          changed = true;
        }
      }
      c.waypoints = c.waypoints.map(clear);
      if (c.ally?.post) c.ally.post = clear(c.ally.post);
      if (c.ally?.run) c.ally.run = clear(c.ally.run);
      if (changed) {
        dropPath(c);
        c.activityUntil = 0;
        c.lastTravelProgress = this.world.tick;
      }
    }
  }
  private place(e: EntitySnapshot, p: Point): void {
    Object.assign(e.transform, p);
    this.world.solids.admit(e, 'l4.convoy.clearance');
    if (e.id === 1) {
      this.world.physics.playerBody!.setTranslation(e.transform, true);
      this.world.physics.playerBody!.setNextKinematicTranslation(e.transform);
    }
  }
  overlaps(p: Point, radius: number): boolean {
    return this.state().convoyIds.some((id, i) => {
      const v = this.world.entities.get(id);
      return !!v && !v.hidden && convoyOverlaps(v.transform, i, p, radius);
    });
  }
  /** Used for initial placement and bus doors; checks ALL vehicles and navigation before placing anyone. */
  safePoint(p: Point, radius: number, ahead = false): Point {
    const nav = this.world.systems.infected!.nav;
    const q = findClear(
      p,
      { from: 0, to: 16, step: 0.25, rays: 32 },
      q => !(ahead ? this.swept(q, radius + 0.5, 18) : this.overlaps(q, radius + 0.1)) && nav.clear(q.x, q.z, 0.35),
    );
    if (q) return q;
    throw new Error('L4 convoy has no clear unloading/spawn point');
  }
  /** Reject a single unsafe movement step, before rendering; never push a visible actor sideways. */
  constrain(): void {
    for (const e of this.world.entities.iterate()) {
      if (!actor(e) || !this.overlaps(e.transform, convoyFootprint(e))) continue;
      const old = this.previous.get(e.id);
      if (old && !this.overlaps(old, convoyFootprint(e))) {
        this.place(e, old);
        if (e.locomotion) resetResponse(e.locomotion);
      } else if (this.world.systems.infected!.director.offscreen(e.transform))
        this.place(e, this.safePoint(e.transform, convoyFootprint(e)));
    }
  }
  private lookahead(): number {
    return Math.max(18, this.state().convoyV * 2 + this.state().convoyV ** 2 / (2 * l4.convoy.brakeMs2));
  }
  private clearWalk(from: Point, to: Point, radius: number): boolean {
    const n = Math.ceil(dHypot(to.x - from.x, to.z - from.z) / 0.25);
    for (let k = 1; k <= n; k++)
      if (this.overlaps({ x: from.x + ((to.x - from.x) * k) / n, z: from.z + ((to.z - from.z) * k) / n }, radius)) return false;
    return true;
  }
  private swept(p: Point, radius: number, distance: number): boolean {
    const s = this.state();
    for (let i = 0; i < s.convoyS.length; i++)
      for (let d = 0; d <= distance; d += 1) {
        if (convoyOverlaps(l4ConvoyPose(this.route, Math.min(s.convoyS[i] + d, this.route.length), i, this.stops[i]), i, p, radius + 0.2))
          return true;
      }
    return this.overlaps(p, radius);
  }
  private warn(): void {
    // Once parked, normal navigation owns pedestrian routes. Renewing kerb
    // orders beside an idle bus would keep evacuees from ever joining the queue.
    if (this.state().phase !== 'convoy') return;
    const nav = this.world.systems.infected!.nav,
      distance = this.lookahead();
    for (const e of this.world.entities.iterate()) {
      const c = e.civilian;
      if (!actor(e) || !c || e.infected || !['calm', 'hide', 'alarmed', 'flee'].includes(c.state)) continue;
      const r = convoyFootprint(e);
      if (c.vehicleYield && !this.swept(c.vehicleYield.target, r, distance)) {
        if (this.swept(e.transform, r + 1, distance)) c.vehicleYield.until = this.world.tick + 180;
        continue;
      }
      if (!this.swept(e.transform, r + 0.5, distance)) continue;
      // Nearest safe kerb reached along a clear line. It must clear the entire turning column, not just one bus.
      const target = findClear(
        e.transform,
        { from: 1, to: 10, step: 0.5 },
        q =>
          !this.swept(q, r + 0.4, distance) &&
          nav.clear(q.x, q.z, 0.35) &&
          nav.visible(e.transform, q, 0.35) &&
          this.clearWalk(e.transform, q, r),
      );
      if (target) {
        leaveSeat(e);
        c.story = null;
        c.activityUntil = 0;
        c.vehicleYield = { target, until: this.world.tick + 180 };
      }
    }
  }
  /** Smooth braking toward the first occupied route sample. Last-tick hull check below is authoritative. */
  speedLimit(): number {
    const s = this.state(),
      actors = [...this.world.entities.iterate()].filter(actor).map(e => ({ p: e.transform, r: convoyFootprint(e) + 0.05 })),
      distance = this.lookahead();
    for (let d = 0; d <= distance; d += 0.5)
      for (let i = 0; i < s.convoyS.length; i++) {
        const p = l4ConvoyPose(this.route, s.convoyS[i] + d, i, this.stops[i]);
        if (actors.some(a => convoyOverlaps(p, i, a.p, a.r))) return Math.sqrt(2 * l4.convoy.brakeMs2 * 0.8 * Math.max(0, d - 0.5));
      }
    return Infinity;
  }
  /** Check actual eased yaw as well as route tangent, including the whole next movement step. */
  canAdvance(poses: readonly Transform[]): boolean {
    for (const e of this.world.entities.iterate())
      if (actor(e)) {
        const radius = convoyFootprint(e) + 0.05;
        for (const [i, p] of poses.entries()) {
          const v = this.world.entities.get(this.state().convoyIds[i])!;
          for (const f of [0.25, 0.5, 0.75, 1])
            if (
              convoyOverlaps(
                {
                  x: v.transform.x + (p.x - v.transform.x) * f,
                  z: v.transform.z + (p.z - v.transform.z) * f,
                  yaw: v.transform.yaw + (p.yaw - v.transform.yaw) * f,
                },
                i,
                e.transform,
                radius,
              )
            )
              return false;
        }
      }
    return true;
  }
}
