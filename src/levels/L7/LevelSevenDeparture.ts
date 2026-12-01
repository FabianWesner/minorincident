import { actorRadius } from '../../sim/world/SolidRegistry';
import { corpseDetour } from '../../sim/steering/corpseDetour';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { CoverWall } from '../../sim/combat/HitQuery';
import type { MissionResult } from '../../sim/missions/types';
import { survivorName } from '../../sim/missions/survivorName';
import { l7Departure as cfg } from './data';
import { l7Bus, l7CorridorAnchors } from './corridor';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import { emitEngine, stopEngine } from '../../sim/vehicles/ConvoySound';
import { TickSlot } from '../../core/SimPhase';
import { dist as distance } from '../../core/maths';
import { l7EncountersOf } from './services';
import { deriveStoryLock } from '../../sim/missions/worldFlags';
import { dHypot, dAtan2 } from '../../core/deterministicMath';
import { dropPath, watchStall, type StallMark } from '../../sim/steering/route';
/** A survivor without 0.5 m net approach to its queue slot for `stallTicks` is recovered. */
const boardingStall = { mode: 'closing', ticks: cfg.stallTicks, minM: 0.5, strikes: 1 } as const;

export interface L7DepartureState {
  phase: 'waiting' | 'boarding' | 'departing' | 'done';
  busId: number;
  /** Followers inside the bus (hidden), in boarding order. */
  boarded: number[];
  /** Followers stepping through the door: id -> tick they started. */
  entering: Record<number, number>;
  /** Visible stalled followers walk continuously through the obstruction before joining the door queue. */
  assisting?: number[];
  lastEnterAt: number;
  startedAt: number;
  /** One second to read the final boarding confirmation before the shot. */
  readyAt: number | null;
}
const NAV_BUS = 900_700;
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * L7-E2: boarding of the living survivors, the departure shot and the L8 handover. The bus is a set piece (kinematic, like
 * the L4 convoy) with a physics and navigation blocker while it waits. Boarding finishes only when every living follower has
 * stepped through the door. Boarding owns every follower, including distant stragglers. A stalled approach recovers
 * after 20 seconds: offscreen followers use a hidden transition, visible followers a continuous step-through; no living survivor is discarded and there is no fail timer.
 * The player boards last, the shot runs `cfg.seconds`, and `level.completed` carries the boarded roster for L8.
 */
export class LevelSevenDeparture {
  state: L7DepartureState = { phase: 'waiting', busId: 0, boarded: [], entering: {}, lastEnterAt: -1e9, startedAt: 0, readyAt: null };
  /** Set by Game once the handover has been started, so it happens once. */
  handedOver = false;
  private blocker: number | undefined;
  private readonly from = new Map<number, { x: number; z: number }>();
  private readonly approaches = new Map<number, { x: number; z: number; at: number; around?: { x: number; z: number }[] }>();
  /** Boarding progress per survivor: the stall mark of `boardingStall` and whether a recovery re-route was tried. */
  private readonly progress = new Map<number, { stall?: StallMark; repathed?: boolean }>();
  private readonly clearingGuards = new Set<number>();
  private readonly evacuatedGuards = new Set<number>();
  private readonly boarding = l7CorridorAnchors['l7-bus-boarding'].position;
  private departureClearanceWait = 0;
  private readonly wall: CoverWall = { x: l7Bus.x, y: 1.5, z: l7Bus.z, halfX: 4.68, halfY: 1.5, halfZ: 1.48 };
  // Bounds from the delivered veh.evac-bus GLB collision bake. Keep these
  // aligned with staticCollision.json: the front body reaches +4.705 m.
  private readonly busHalfLength = 4.705;
  private readonly busHalfWidth = 1.29;
  constructor(private readonly world: SimWorld) {}
  install(): void {
    const w = this.world;
    const bus = spawnSetPiece(w, l7Bus.asset, {
      x: l7Bus.x,
      z: cfg.lane.z,
      y: w.districts!.groundHeight(l7Bus.x, cfg.lane.z) + 0.7,
      yaw: l7Bus.yaw,
    });
    this.state.busId = bus.id;
    w.solids.aliasBlocker(NAV_BUS, bus.id);
    this.blocker = w.physics.addBlocker(this.wall);
    w.events.emit({ type: 'world.blocker.changed', tick: w.tick, id: NAV_BUS, blocked: true, wall: this.wall });
    // Character separation runs in cleanup after the mission phase and can
    // push a zombie back into the bus lane. Reassert the swept-hull clearance
    // after separation and the SolidRegistry commit of the tick pose.
    w.events.on(
      'sim.tick',
      () => {
        if (this.state.phase === 'departing') this.clearGuards(this.bus.transform.x);
      },
      TickSlot.motionPublish,
    );
  }
  private get bus(): EntitySnapshot {
    return this.world.entities.get(this.state.busId)!;
  }
  private followSpeedMs(): number {
    return 6.5;
  }
  private get door() {
    return { x: cfg.door.x, z: cfg.door.z };
  }
  private clearance(e: EntitySnapshot, x: number): number {
    const dx = Math.max(0, Math.abs(e.transform.x - x) - this.busHalfLength);
    const dz = Math.max(0, Math.abs(e.transform.z - cfg.lane.z) - this.busHalfWidth);
    // Rendered character rigs extend beyond their locomotion circle (helmets,
    // backpacks and prone limbs in particular); retain a visible-mesh margin.
    return dHypot(dx, dz) - actorRadius(e) - 0.8;
  }
  /** Guards are not passengers; make a continuous lateral step clear of the parked or moving hull. */
  private clearGuards(currentX: number, nextX = currentX, proactive = false): boolean {
    const w = this.world,
      s = this.state;
    const guards = [...w.entities.iterate()].filter(
      e =>
        !e.hidden &&
        e.passengerOf !== s.busId &&
        (e.civilian?.ally?.role === 'soldier' ||
          (s.phase === 'departing' && e.civilian?.survivor) ||
          ((s.phase === 'departing' || proactive) && (e.infected || e.infection || e.corpse))),
    );
    let held = false;
    for (const e of guards) {
      const shoulderSide = Math.sign(e.transform.z - cfg.lane.z) || 1;
      const shoulderZ = cfg.lane.z + shoulderSide * (this.busHalfWidth + actorRadius(e) + 1.4);
      if (this.evacuatedGuards.has(e.id) && Math.abs(e.transform.z - cfg.lane.z) >= this.busHalfWidth + actorRadius(e) + 1.35) continue;
      const clearance = this.clearance(e, currentX),
        nextClearance = this.clearance(e, nextX);
      if (clearance < 0.5 || nextClearance < 0.5) this.clearingGuards.add(e.id);
      if (
        proactive &&
        e.transform.x >= cfg.lane.fromX - this.busHalfLength &&
        e.transform.x <= cfg.lane.toX + this.busHalfLength &&
        Math.abs(e.transform.z - cfg.lane.z) < this.busHalfWidth + actorRadius(e) + 2.5
      )
        this.clearingGuards.add(e.id);
      if (!this.clearingGuards.has(e.id)) continue;
      const ally = e.civilian?.ally;
      if (ally) {
        if (ally.follow) delete ally.follow;
        ally.engaged = false;
        ally.targetId = 0;
        ally.run = null;
        ally.hold = true;
      }
      // Step laterally off the open roadway. Chasing a moving longitudinal
      // target let the bus keep pace with a guard at its front bumper.
      const step = 240 / 60;
      const target = { x: e.transform.x, z: e.transform.z + shoulderSide * Math.min(step, Math.abs(shoulderZ - e.transform.z)) };
      if (ally) ally.post = target;
      if (e.civilian) {
        e.civilian.state = 'calm';
        e.civilian.vehicleYield = { target, until: Number.MAX_SAFE_INTEGER };
      }
      // Do not route through the bumper's longitudinal axis. The shoulder is
      // clear and this bounded side-step also preserves persistent corpses.
      const moved = w.solids.relocate(e, { ...target, y: e.transform.y }, 'l7.bus-clearance', 12, false);
      if (!moved) {
        // Dense infected packs can leave no legal intermediate body slot. Put
        // that body just outside the swept hull, retaining its entity and HP.
        // The next sim commit starts from this explicit shoulder pose.
        Object.assign(e.transform, { x: e.transform.x, z: shoulderZ });
        w.spatial.set(e.id, e.transform.x, e.transform.z);
        w.solids.remember(e, 'l7.bus-clearance');
      }
      if (this.clearance(e, currentX) < 0.5 || this.clearance(e, nextX) < 0.5) {
        // A legal crowd slot may still be inside the bus's projected envelope.
        // Keep the body, but finish this push outside the rendered hull margin.
        Object.assign(e.transform, { x: e.transform.x, z: shoulderZ });
        w.spatial.set(e.id, e.transform.x, e.transform.z);
        w.solids.remember(e, 'l7.bus-clearance');
      }
      if (Math.abs(e.transform.z - cfg.lane.z) >= this.busHalfWidth + actorRadius(e) + 1.35) {
        this.clearingGuards.delete(e.id);
        this.evacuatedGuards.add(e.id);
      } else if (ally?.role === 'soldier' || (e.civilian?.survivor && e.health.current > 0)) held = true;
    }
    return held;
  }
  /** The shot is playing (HUD hidden, camera taken over). */
  get cinematic(): boolean {
    return this.state.phase === 'departing' || this.state.phase === 'done';
  }
  get fading(): boolean {
    return (
      this.state.phase === 'done' || (this.state.phase === 'departing' && this.world.tick - this.state.startedAt >= cfg.fadeAtSeconds * 60)
    );
  }
  /** Camera for the shot: ahead of the bus, high, looking back at the city that falls behind it. */
  cameraPose(): { position: [number, number, number]; target: [number, number, number] } | null {
    if (!this.cinematic) return null;
    const b = this.bus.transform;
    return {
      position: [b.x + cfg.camera.position[0], cfg.camera.position[1], b.z + cfg.camera.position[2]],
      target: [b.x + cfg.camera.target[0], cfg.camera.target[1], b.z + cfg.camera.target[2]],
    };
  }
  /** Called by the follower AI: true when this survivor is handled here (boarding, aboard or entering) this tick. */
  claims(e: EntitySnapshot): boolean {
    const s = this.state,
      w = this.world;
    if (s.phase === 'waiting') return false;
    if (s.boarded.includes(e.id) || e.id in s.entering) return true;
    if (s.phase !== 'boarding') return false;
    const r = l7EncountersOf(w)!.state.roster.find(r => r.id === e.id);
    if (!r || r.status !== 'following') return false;
    const c = e.civilian!,
      slot = c.survivor!.slot;
    c.survivor!.briskAt = w.tick;
    c.state = 'calm';
    c.story = null;
    c.survivor!.cover = false;
    const queue = this.queue(slot);
    // Admit when the full footprint reaches the queue, including when the
    // courier is standing between its centre and the last waiting survivor.
    const near = distance(e.transform, queue) <= 1.6 + (e.combat?.radius ?? 0.35);
    if (near && w.tick - s.lastEnterAt >= cfg.gapTicks) {
      e.passengerOf = s.busId;
      this.approaches.delete(e.id);
      s.lastEnterAt = w.tick;
      s.entering[e.id] = w.tick;
      this.from.set(e.id, { x: e.transform.x, z: e.transform.z });
      return true;
    }
    if (!near) {
      let approach = this.approaches.get(e.id);
      if (!approach) {
        approach = { x: e.transform.x, z: e.transform.z, at: w.tick };
        this.approaches.set(e.id, approach);
      }
      if (distance(e.transform, approach) > 0.05) {
        approach.x = e.transform.x;
        approach.z = e.transform.z;
        approach.at = w.tick;
      }
      if (approach.around && distance(e.transform, approach.around[0]) < 0.15) approach.around.shift();
      if (!approach.around?.length) delete approach.around;
      let goal = approach.around?.[0] ?? queue;
      const courier = w.entities.get(1)!,
        p = courier.transform,
        dx = queue.x - e.transform.x,
        dz = queue.z - e.transform.z,
        length2 = dx * dx + dz * dz;
      const t = length2 ? ((p.x - e.transform.x) * dx + (p.z - e.transform.z) * dz) / length2 : 0;
      const clearance = actorRadius(e) + actorRadius(courier) + 0.05;
      // Only a stalled close approach needs a detour. Keep ordinary queue
      // travel and its existing boarding cadence, then walk around the courier.
      if (
        !approach.around &&
        w.tick - approach.at >= 30 &&
        Math.abs(p.y - e.transform.y) < 1.2 &&
        distance(p, e.transform) < clearance + 0.75 &&
        t > 0 &&
        t < 1 &&
        dHypot(e.transform.x + t * dx - p.x, e.transform.z + t * dz - p.z) < clearance
      ) {
        const length = Math.sqrt(length2),
          side = dx * (p.z - e.transform.z) - dz * (p.x - e.transform.x) >= 0 ? 1 : -1;
        for (const sign of [side, -side]) {
          const around = { x: e.transform.x + (sign * dz) / length, z: e.transform.z - (sign * dx) / length };
          if (w.solids.clear({ ...around, y: e.transform.y }, actorRadius(e), e.id)) {
            goal = around;
            approach.around = [around];
            break;
          }
        }
      }
      // Large corpses are solid actors, outside the static route grid. Walk a
      // swept local detour instead of repeatedly steering through the body
      // until the twenty-second boarding recovery fires.
      if (!approach.around && w.tick - approach.at >= 30 && (w.tick + e.id) % 15 === 0) {
        const around = corpseDetour(w, e, queue);
        if (around) {
          goal = around[0];
          approach.around = around;
        }
      }
      // Carried injury affects combat reactions, not evacuation pace: no one
      // should become a lone straggler during the bus departure.
      w.followers.move(e, goal, this.followSpeedMs(), c, goal === queue ? 0.5 : 0.05, 1600);
    }
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  update(): void {
    const w = this.world,
      s = this.state;
    if (s.phase === 'done' || !s.busId) return;
    if (s.phase === 'departing') {
      this.drive();
      return;
    }
    const player = w.entities.get(1)!;
    if (player.health.current <= 0) return;
    const d = dHypot(player.transform.x - this.boarding[0], player.transform.z - this.boarding[2]);
    this.clearGuards(this.bus.transform.x, this.bus.transform.x, s.phase === 'waiting' && d <= cfg.boardRadius);
    // Reach the bus to start boarding, then cover a distant straggler without
    // recalling everyone already approaching the door back into the horde.
    if (s.phase === 'waiting' && d <= cfg.boardRadius) {
      s.phase = 'boarding';
      this.progress.clear();
    }
    // Boarding owns this exceptional step-through just like the door crossing. Keep the figure
    // visible and moving at its ordinary speed; never snap a trapped actor out of the camera.
    for (const id of [...(s.assisting ?? [])]) {
      const e = w.entities.get(id);
      if (!e || e.health.current <= 0 || e.infected || e.infection || e.civilian?.state === 'finished') {
        s.assisting = s.assisting!.filter(other => other !== id);
        if (e) {
          delete e.passengerOf;
          w.solids.forget(e);
        }
        continue;
      }
      const queue = this.queue(e.civilian!.survivor!.slot),
        remaining = distance(e.transform, queue);
      if (remaining > 0.1) {
        const step = Math.min(remaining, this.followSpeedMs() / 60);
        const dx = (queue.x - e.transform.x) / remaining,
          dz = (queue.z - e.transform.z) / remaining;
        e.transform.x += dx * step;
        e.transform.z += dz * step;
        e.transform.yaw = -dAtan2(dz, dx);
        w.spatial.set(id, e.transform.x, e.transform.z);
      } else if (w.tick - s.lastEnterAt >= cfg.gapTicks) {
        s.assisting = s.assisting!.filter(other => other !== id);
        s.lastEnterAt = w.tick;
        s.entering[id] = w.tick;
        this.from.set(id, { x: e.transform.x, z: e.transform.z });
      }
    }
    // Survivors already stepping through the door finish even if the player steps back.
    for (const id of Object.keys(s.entering).map(Number)) {
      const e = w.entities.get(id),
        t = (w.tick - s.entering[id]) / cfg.enterTicks;
      if (!e || e.health.current <= 0 || e.civilian?.state === 'finished' || e.infected || e.infection) {
        delete s.entering[id];
        this.from.delete(id);
        continue;
      }
      const from = this.from.get(id) ?? e.transform,
        k = ease(Math.min(1, t));
      e.transform.x = from.x + (this.door.x - from.x) * k;
      e.transform.z = from.z + (this.door.z - from.z) * k;
      e.transform.yaw = Math.PI;
      w.spatial.set(id, e.transform.x, e.transform.z);
      if (t >= 1) {
        // Aboard: hidden, and parked like a Vehicles passenger so no routine or follower logic moves or unhides the figure.
        e.hidden = true;
        w.spatial.delete(id);
        e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
        e.civilian!.path.length = 0;
        s.boarded.push(id);
        delete s.entering[id];
        this.from.delete(id);
        w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l7.survivor-boarded', actorId: id });
      }
    }
    if (s.phase !== 'boarding') return;
    const living = l7EncountersOf(w)!.state.roster.filter(r => r.status === 'following');
    for (const r of living) {
      if (s.boarded.includes(r.id) || r.id in s.entering || s.assisting?.includes(r.id)) {
        this.progress.delete(r.id);
        continue;
      }
      const e = w.entities.get(r.id)!,
        queue = this.queue(e.civilian!.survivor!.slot);
      let progress = this.progress.get(r.id);
      if (!progress) this.progress.set(r.id, (progress = {}));
      // Net progress toward the queue (the one stall detector, closing mode), not jitter or walking in circles.
      if (w.tick - s.lastEnterAt >= cfg.gapTicks && watchStall(progress, e.transform, queue, w.tick, boardingStall)) this.recover(e, queue);
    }
    if (living.every(r => s.boarded.includes(r.id)) && !Object.keys(s.entering).length) {
      s.readyAt ??= w.tick;
      if (d <= cfg.boardRadius && (!living.length || w.tick - s.readyAt >= 60)) this.depart();
    } else s.readyAt = null;
  }
  /** Three columns with distinct rows; wrapping rows packed later arrivals onto earlier queue slots. */
  private queue(slot: number) {
    return { x: cfg.queue.x + Math.floor(slot / 3) * 0.9, z: cfg.queue.z + ((slot % 3) - 1) * 0.8 };
  }
  /** Offscreen and distant only: hide the transition, retain the actor, validate the destination.
   * The recovered follower still queues and crosses the door for the ordinary enterTicks before counting aboard. */
  private recover(e: EntitySnapshot, queue: { x: number; z: number }): void {
    const w = this.world,
      s = this.state,
      c = e.civilian!;
    const player = w.entities.get(1)!;
    if (distance(e.transform, player.transform) <= 12 || !w.infected!.director.offscreen(e.transform, e.transform.y - 0.7)) {
      // Retry navigation before escalating to the same bounded scripted motion used at the door.
      dropPath(c);
      if (!this.progress.get(e.id)?.repathed && w.followers.move(e, queue, 3.8, c, 0.5, 6400)) {
        this.progress.set(e.id, { repathed: true });
        return;
      }
      (s.assisting ??= []).push(e.id);
      e.passengerOf = s.busId;
      delete e.locomotion;
      delete e.motion;
      this.progress.delete(e.id);
      this.approaches.delete(e.id);
      w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l7.survivor-assisted', actorId: e.id });
      return;
    }
    if (!w.solids.relocate(e, { ...queue, y: w.districts!.groundHeight(queue.x, queue.z) + 0.7 }, 'l7.boarding-recovery', 1)) return;
    e.hidden = true;
    c.path.length = 0;
    c.goal = -1;
    c.pathIndex = 0;
    c.pauseUntil = Number.MAX_SAFE_INTEGER;
    if (c.panic) c.panic.target = null;
    delete e.locomotion;
    delete e.motion;
    e.passengerOf = s.busId;
    w.spatial.delete(e.id);
    s.lastEnterAt = w.tick;
    s.entering[e.id] = w.tick;
    this.from.set(e.id, { x: e.transform.x, z: e.transform.z });
    this.approaches.delete(e.id);
    this.progress.delete(e.id);
    w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l7.survivor-recovered', actorId: e.id });
  }
  /** The departure wait shares the existing objective HUD with the L5 metro status. */
  boardingStatus(): { count: string; waiting: string; target?: { x: number; z: number; id: number; name: string } } {
    const w = this.world,
      s = this.state;
    const living = l7EncountersOf(w)!.state.roster.filter(r => r.status === 'following');
    const waiting = living.filter(r => !s.boarded.includes(r.id));
    const missing = waiting
      .map(r => ({ r, distance: distance(w.entities.get(r.id)!.transform, this.door) }))
      .sort((a, b) => a.distance - b.distance)[0];
    const count = `Aboard ${living.length - waiting.length}/${living.length}`;
    // Boarding only starts when the courier reaches the bus ring (r26-vqa: the HUD read "Waiting for Marcus · 3 m"
    // while the queue stood beside the courier). Say what to do and point at the bus, not at a survivor.
    if (s.phase === 'waiting' && living.length) {
      const player = w.entities.get(1)!.transform,
        ring = Math.max(0, Math.ceil(dHypot(player.x - this.boarding[0], player.z - this.boarding[2]) - cfg.boardRadius));
      return {
        count,
        waiting: `Go to the bus to start boarding · ${ring} m`,
        target: { x: this.boarding[0], z: this.boarding[2], id: s.busId, name: 'the bus' },
      };
    }
    const name = missing && survivorName(w.entities.get(missing.r.id)!);
    const entity = missing && w.entities.get(missing.r.id)!;
    return {
      count: missing ? count : living.length ? `${count} · Everyone aboard` : 'Aboard 0/0 · No survivors',
      waiting: missing && entity ? `Waiting for ${name} · ${Math.ceil(distance(entity.transform, w.entities.get(1)!.transform))} m` : '',
      ...(missing && entity ? { target: { x: entity.transform.x, z: entity.transform.z, id: entity.id, name: name! } } : {}),
    };
  }
  private depart(): void {
    const w = this.world,
      s = this.state,
      player = w.entities.get(1)!;
    s.phase = 'departing';
    s.startedAt = w.tick;
    // The courier climbs aboard last: out of the world (no target for the horde, no collider), input locked for the shot.
    player.passengerOf = s.busId;
    player.hidden = true;
    w.spatial.delete(1);
    w.physics.playerCollider?.setEnabled(false);
    for (const e of w.entities.iterate())
      if (e.companion) {
        e.hidden = true;
        e.passengerOf = s.busId;
        w.spatial.delete(e.id);
      }
    deriveStoryLock(w);
    w.clearInput();
    if (this.blocker !== undefined) {
      w.physics.removeBlocker(this.blocker);
      this.blocker = undefined;
    }
    w.events.emit({ type: 'world.blocker.changed', tick: w.tick, id: NAV_BUS, blocked: false, wall: this.wall });
    emitEngine(w, s.busId, 0, true);
    w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l7.departing' });
  }
  private drive(): void {
    const w = this.world,
      s = this.state,
      t = Math.min(1, (w.tick - s.startedAt) / (cfg.seconds * 60));
    const desiredX = cfg.lane.fromX + (cfg.lane.toX - cfg.lane.fromX) * ease(t),
      tr = this.bus.transform;
    // Support soldiers are not part of the boarding roster. They can still be
    // following the courier at the door when the shot begins, so clear them
    // from the bus's next hull position and hold the bus until they have room.
    if (this.clearGuards(tr.x, desiredX)) {
      // A dense retained crowd can keep one guard inside the swept hull even
      // after the lateral clearance fallback. Give it half a second to clear,
      // then keep the departure moving; cleanup continues pushing bodies out.
      if (++this.departureClearanceWait <= 30) {
        s.startedAt++;
        return;
      }
    } else this.departureClearanceWait = 0;
    const x = desiredX;
    const speed = Math.abs(x - tr.x) * 60;
    tr.x = x;
    tr.z = cfg.lane.z;
    tr.yaw = 0;
    tr.y = w.districts!.groundHeight(x, cfg.lane.z) + 0.7;
    if ((w.tick - s.startedAt) % 6 === 0) emitEngine(w, s.busId, speed, true);
    const player = w.entities.get(1)!.transform;
    Object.assign(player, { x, z: cfg.lane.z });
    // Keep the hidden passenger's physics pose with its bus: cleanup publishes
    // the player body after missions and would otherwise restore the boarding spot.
    w.physics.playerBody!.setTranslation(player, true);
    w.physics.playerBody!.setNextKinematicTranslation(player);
    for (const e of w.entities.iterate()) if (e.companion && e.passengerOf === s.busId) Object.assign(e.transform, tr);
    if (t >= 1) this.finish();
  }
  private finish(): void {
    const w = this.world;
    this.state.phase = 'done';
    stopEngine(w, this.state.busId);
    if (w.missions?.def.id === 'L7') w.missions.signal('l7.departed');
    else w.events.emit({ type: 'level.completed', tick: w.tick, id: 'L7', result: this.result() });
  }
  /** Exact identities and loadout are consumed by the ordinary mission/campaign completion path. */
  result(): MissionResult {
    const w = this.world,
      s = this.state;
    const escaped = s.boarded
      .map(id => structuredClone(w.entities.get(id)!))
      .filter(e => e.health.current > 0 && e.civilian?.state !== 'finished' && !e.infected && !e.infection);
    for (const e of escaped) {
      e.hidden = false;
      delete e.passengerOf;
      if (e.civilian) e.civilian.pauseUntil = 0;
    }
    return {
      time: w.tick / 60,
      kills: 0,
      knockdowns: 0,
      damage: 0,
      deaths: 0,
      optionalObjectives: [],
      ...w.missions?.state.stats,
      rescued: escaped.length,
      companion: structuredClone([...w.entities.iterate()].find(e => e.companion)),
      survivors: escaped.map(e => e.civilian?.survivor?.key ?? `survivor-${e.id}`),
      escapedSurvivors: escaped,
    };
  }
  snapshot() {
    return {
      state: structuredClone(this.state),
      from: [...this.from],
      progress: [...this.progress],
      clearingGuards: [...this.clearingGuards],
      evacuatedGuards: [...this.evacuatedGuards],
      handedOver: this.handedOver,
      tick: this.world.tick,
    };
  }
  restore(saved: unknown): void {
    const record = saved as ReturnType<LevelSevenDeparture['snapshot']>,
      w = this.world,
      delta = w.tick - record.tick;
    this.state = structuredClone(record.state);
    this.handedOver = record.handedOver;
    if (this.state.lastEnterAt > -1e9) this.state.lastEnterAt += delta;
    if (this.cinematic) this.state.startedAt += delta;
    this.state.readyAt = record.state.readyAt == null ? null : record.state.readyAt + delta;
    for (const id of Object.keys(this.state.entering).map(Number)) this.state.entering[id] += delta;
    this.from.clear();
    for (const [id, at] of record.from) this.from.set(id, { ...at });
    // Detours belong to the discarded contact timeline; rebuild them from the restored actors.
    this.approaches.clear();
    this.progress.clear();
    for (const [id, progress] of record.progress ?? [])
      this.progress.set(id, { ...progress, stall: progress.stall && { ...progress.stall, at: progress.stall.at + delta } });
    this.clearingGuards.clear();
    for (const id of record.clearingGuards ?? []) this.clearingGuards.add(id);
    this.evacuatedGuards.clear();
    for (const id of record.evacuatedGuards ?? []) this.evacuatedGuards.add(id);
    if (this.blocker !== undefined) {
      w.physics.removeBlocker(this.blocker);
      this.blocker = undefined;
    }
    const blocked = !this.cinematic;
    if (blocked) this.blocker = w.physics.addBlocker(this.wall);
    w.events.emit({ type: 'world.blocker.changed', tick: w.tick, id: NAV_BUS, blocked, wall: this.wall });
    w.physics.playerCollider?.setEnabled(!this.cinematic);
  }
}

declare module '../../sim/world/types' {
  interface LevelStateSnapshots {
    l7Departure?: L7DepartureState;
  }
}
