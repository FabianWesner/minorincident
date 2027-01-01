import { actorRadius } from '../../sim/world/SolidRegistry';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { CoverWall } from '../../sim/combat/HitQuery';
import type { MissionResult } from '../../sim/missions/types';
import { survivorName } from '../../sim/missions/survivorName';
import { l7Departure as cfg } from './data';
import { l7Bus, l7CorridorAnchors } from './corridor';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import { emitEngine, stopEngine } from '../../sim/vehicles/EngineSound';
import { TickSlot } from '../../core/SimPhase';
import { maxPersonMs } from '../../sim/body/motion';
import { dist as distance, ticks } from '../../core/maths';
import { vehicleDoorId } from '../../data/vehicleDoors';
import { doorPlane } from '../../sim/vehicles/climbIn';
import { l7EncountersOf } from './services';
import { deriveStoryLock } from '../../sim/level/worldFlags';
import { dAtan2, dHypot } from '../../core/deterministicMath';
import { Boarding, boardingTicks, type BoardingState } from '../../sim/vehicles/Boarding';
import type { StallMark } from '../../sim/steering/route';
import { tickFields } from '../../core/ticks';
import { blockerIds } from './ids';

export interface L7DepartureState {
  phase: 'waiting' | 'boarding' | 'departing' | 'done';
  busId: number;
  startedAt: number;
  /** One second to read the final boarding confirmation before the shot. */
  readyAt: number | null;
}
const NAV_BUS = blockerIds.navBus;
/** A gentle ease: a plain smoothstep leaves the bus nearly still for the first and last two seconds, so a 9 s shot read as ~4 s of motion. */
/** So far before its front the bus takes hold of an infected (m), and so far he goes aside at a time (twice a
 * tick). `touchM`: with this much less than the wide berth a parked car leaves him, the bus still passes him by 0.3 m. */
const shove = { aheadM: 5, stepM: 0.14, touchM: -0.5 };
const ease = (t: number) => 0.5 * t + 0.5 * t * t * (3 - 2 * t);

/**
 * L7-E2: boarding of the living survivors, the departure shot and the L8 handover. The bus is a set piece (kinematic, like
 * the L4 convoy) with a physics and navigation blocker while it waits. Boarding finishes only when every living follower has
 * stepped through the door. Boarding owns every follower, including distant stragglers. A stalled approach recovers
 * after 20 seconds: offscreen followers use a hidden transition, visible followers a continuous step-through; no living survivor is discarded and there is no fail timer.
 * The player boards last, the shot runs `cfg.boardS` at the door and `cfg.seconds` on the road, and `level.completed` carries the boarded roster for L8.
 */
export class LevelSevenDeparture {
  state: L7DepartureState = { phase: 'waiting', busId: 0, startedAt: 0, readyAt: null };
  /** The group's walk-in, queue, door cadence and stall recovery (the one boarding service, L7 cadence). */
  readonly boarding: Boarding;
  /** Set by Game once the handover has been started, so it happens once. */
  handedOver = false;
  private blocker: number | undefined;
  private clearingGuards = new Set<number>();
  private evacuatedGuards = new Set<number>();
  private readonly anchor = l7CorridorAnchors['l7-bus-boarding'].position;
  private departureClearanceWait = 0;
  private readonly wall: CoverWall = { x: l7Bus.x, y: 1.5, z: l7Bus.z, halfX: 4.68, halfY: 1.5, halfZ: 1.48 };
  // Bounds from the delivered veh.evac-bus GLB collision bake. Keep these
  // aligned with staticCollision.json: the front body reaches +4.705 m.
  private readonly busHalfLength = 4.705;
  private readonly busHalfWidth = 1.29;
  constructor(private readonly world: SimWorld) {
    this.boarding = new Boarding(world, {
      vehicleId: 0,
      handover: 'hide',
      door: { x: cfg.door.x, z: cfg.door.z },
      // Three columns with distinct rows: wrapping rows packed later arrivals onto earlier queue spots.
      queue: { at: cfg.queue, back: { x: 1, z: 0 }, columns: 3, rowM: 0.9, colM: 0.8 },
      signals: 'l7',
      config: { gapTicks: cfg.gapTicks, approachMs: cfg.followMs, stallTicks: cfg.stallTicks },
    });
  }
  /** Followers inside the bus (hidden), in boarding order. */
  get boarded(): readonly number[] {
    return this.boarding.state.boarded;
  }
  private living(): number[] {
    return l7EncountersOf(this.world)!
      .state.roster.filter(r => r.status === 'following')
      .map(r => r.id);
  }
  install(): void {
    const w = this.world;
    const bus = spawnSetPiece(w, l7Bus.asset, {
      x: l7Bus.x,
      z: cfg.lane.z,
      y: w.systems.districts!.groundHeight(l7Bus.x, cfg.lane.z) + 0.7,
      yaw: l7Bus.yaw,
    });
    this.state.busId = bus.id;
    (this.boarding.order as { vehicleId: number }).vehicleId = bus.id;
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
  private clearance(e: EntitySnapshot, x: number): number {
    const dx = Math.max(0, Math.abs(e.transform.x - x) - this.busHalfLength);
    const dz = Math.max(0, Math.abs(e.transform.z - cfg.lane.z) - this.busHalfWidth);
    // Rendered character rigs extend beyond their locomotion circle (helmets,
    // backpacks and prone limbs in particular); retain a visible-mesh margin.
    return dHypot(dx, dz) - actorRadius(e) - 0.8;
  }
  /**
   * The forced shoulder pose for a body the bus pushes aside. The shoulder carries parked cars: the bare shoulder line put a
   * runner 0.6 m inside a parked sedan during the departure shot. Take the first spot outward from the shoulder line (never
   * back toward the lane) and then along it that is clear of static solids and other bodies; failing that, one clear of
   * static solids only (dense packs leave no body slot, which is why this fallback exists; separation spreads them). Bodies
   * pushed in the same tick must not all land on the one free spot: that stacked them deeper than separation can resolve.
   */
  private placeOnShoulder(e: EntitySnapshot, shoulderZ: number, side: number): void {
    const w = this.world,
      radius = actorRadius(e),
      at = { x: e.transform.x, y: e.transform.y, z: shoulderZ };
    search: for (const bodies of [true, false])
      for (let out = 0; out <= 3; out += 0.25)
        for (const along of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 3, -3]) {
          const p = { x: e.transform.x + along, y: e.transform.y, z: shoulderZ + side * out };
          if (w.solids.clear(p, radius, e.id, bodies)) {
            Object.assign(at, p);
            break search;
          }
        }
    Object.assign(e.transform, { x: at.x, z: at.z });
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    w.solids.remember(e, 'l7.bus-clearance');
  }
  /** One tick on foot toward the shoulder, past whoever stands there. */
  private walkAside(e: EntitySnapshot, side: number, left: number): void {
    // What his own legs still do in this tick counts in.
    const w = this.world,
      own = e.locomotion?.updatedAt === w.tick ? dHypot(e.locomotion.vx, e.locomotion.vz) : 0,
      step = Math.min(left, 3.6 / 60, Math.max(0, maxPersonMs - own) / 60),
      r = Math.SQRT1_2;
    e.civilian!.pauseUntil = w.tick + 2;
    delete e.civilian!.vehicleYield;
    for (const [x, z] of [
      [0, side],
      [r, side * r],
      [-r, side * r],
      [1, 0],
      [-1, 0],
    ]) {
      if (w.solids.sweep(e, { x, z }, step, actorRadius(e), true, false) < step - 1e-4) continue;
      w.solids.wrote(e, 'l7.bus-clearance');
      e.transform.x += x * step;
      e.transform.z += z * step;
      e.transform.yaw = -dAtan2(z, x);
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      return;
    }
  }
  /** An infected on his feet before the bus is shoved aside by it, as far as a tick goes; the others he meets give way. */
  private shoveAside(e: EntitySnapshot, side: number, left: number): void {
    const w = this.world,
      r = Math.SQRT1_2;
    // Beside a parked car he is pushed along before the bumper until he is past it.
    for (const [x, z] of [
      [0, side],
      [r, side * r],
      [1, 0],
    ]) {
      const wanted = z ? Math.min(left / Math.abs(z), shove.stepM) : shove.stepM,
        step = w.solids.sweep(e, { x, z }, wanted, actorRadius(e), false, false);
      if (step < wanted / 2) continue;
      w.solids.wrote(e, 'l7.bus-clearance');
      e.transform.x += x * step;
      e.transform.z += z * step;
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      return;
    }
  }
  /** Guards are not passengers; make a continuous lateral step clear of the parked or moving hull. */
  private clearGuards(currentX: number, nextX = currentX, proactive = false): boolean {
    const w = this.world,
      s = this.state;
    const guards = [...w.entities.iterate()].filter(
      e =>
        !e.hidden &&
        (e.passengerOf !== s.busId || s.phase === 'departing') &&
        (e.civilian?.ally?.role === 'soldier' ||
          (s.phase === 'departing' && e.civilian?.survivor) ||
          ((s.phase === 'departing' || proactive) && (e.infected || e.infection || e.corpse))),
    );
    let held = false;
    for (const e of guards) {
      const shoulderSide = Math.sign(e.transform.z - cfg.lane.z) || 1;
      const shoulderZ = cfg.lane.z + shoulderSide * (this.busHalfWidth + actorRadius(e) + 1.4);
      // Seated passengers stay hidden. A casualty on the steps can reappear as an infected
      // several ticks after departure, still marked aboard and at the height of the step.
      if (e.passengerOf === s.busId) {
        delete e.passengerOf;
        delete e.civilian?.floorY;
        if (this.clearance(e, currentX) < 0.5) this.placeOnShoulder(e, shoulderZ, shoulderSide);
        e.transform.y = w.systems.districts!.groundHeight(e.transform.x, e.transform.z) + 0.7;
      }
      if (this.evacuatedGuards.has(e.id) && Math.abs(e.transform.z - cfg.lane.z) >= this.busHalfWidth + actorRadius(e) + 1.35) continue;
      const clearance = this.clearance(e, currentX),
        nextClearance = this.clearance(e, nextX);
      const onFeet = !!e.infected && e.health.current > 0,
        reach = onFeet && s.phase === 'departing' ? shove.aheadM : 0.5;
      if (clearance < 0.5 || nextClearance < reach) this.clearingGuards.add(e.id);
      const walks = !!e.civilian && e.health.current > 0 && !e.infected;
      if (
        (proactive || (walks && s.phase === 'departing')) &&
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
      // A living guard walks out of the lane, all of them as soon as the bus is to go, and it waits for the last one a moment.
      if (walks && (s.phase !== 'departing' || this.departureClearanceWait <= 30 || nextClearance >= 0.1)) {
        this.walkAside(e, shoulderSide, Math.abs(shoulderZ - e.transform.z));
        if (Math.abs(e.transform.z - cfg.lane.z) >= this.busHalfWidth + actorRadius(e) + 1.35) {
          this.clearingGuards.delete(e.id);
          this.evacuatedGuards.add(e.id);
        } else if (nextClearance < 0.5) held = true;
        continue;
      }
      if (onFeet && nextClearance >= shove.touchM) {
        this.shoveAside(e, shoulderSide, Math.abs(shoulderZ - e.transform.z));
        if (Math.abs(e.transform.z - cfg.lane.z) >= this.busHalfWidth + actorRadius(e) + 1.35) {
          this.clearingGuards.delete(e.id);
          this.evacuatedGuards.add(e.id);
        }
        continue;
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
        this.placeOnShoulder(e, shoulderZ, shoulderSide);
      }
      if (this.clearance(e, currentX) < 0.5 || this.clearance(e, nextX) < 0.5) {
        // A legal crowd slot may still be inside the bus's projected envelope.
        // Keep the body, but finish this push outside the rendered hull margin.
        this.placeOnShoulder(e, shoulderZ, shoulderSide);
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
    const { phase, startedAt } = this.state,
      { tick } = this.world;
    if (phase === 'done') return this.runOutTicks <= cfg.lastDarkSeconds * 60;
    return phase === 'departing' && tick - startedAt >= (cfg.boardS + cfg.fadeAtSeconds) * 60;
  }
  /** The bus is gone and the mission still runs on: for so many ticks. */
  get runOutTicks(): number {
    const mission = this.world.systems.missions?.state;
    return this.state.phase === 'done' && mission?.phase === 'playing' ? Math.max(0, (mission.runOutUntil ?? 0) - this.world.tick) : 0;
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
  /** Called by the follower plan: true when this survivor is boarding (walk-in, door step or aboard) this tick. */
  claims(e: EntitySnapshot): boolean {
    const s = this.state;
    if (s.phase === 'waiting') return false;
    if (this.boarding.owns(e)) return true;
    if (s.phase !== 'boarding') return false;
    const r = l7EncountersOf(this.world)!.state.roster.find(r => r.id === e.id);
    return !!r && r.status === 'following' && this.boarding.walk(e);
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
    const d = dHypot(player.transform.x - this.anchor[0], player.transform.z - this.anchor[2]);
    this.clearGuards(this.bus.transform.x, this.bus.transform.x, s.phase === 'waiting' && d <= cfg.boardRadius);
    // Reach the bus to start boarding, then cover a distant straggler without
    // recalling everyone already approaching the door back into the horde.
    if (s.phase === 'waiting' && d <= cfg.boardRadius) s.phase = 'boarding';
    this.boarding.advance();
    if (s.phase !== 'boarding') return;
    const living = this.living();
    this.boarding.watch(living);
    if (this.boarding.done(living)) {
      s.readyAt ??= w.tick;
      // Everyone is aboard: the shot starts once she is anywhere near the bus (a player who walked off still sees it happen).
      if (d <= cfg.departRadius && (!living.length || w.tick - s.readyAt >= 60)) this.depart();
    } else s.readyAt = null;
  }
  /** True once boarding has started and every living follower is aboard: the only thing left is the courier. */
  allAboard(): boolean {
    return this.state.phase === 'boarding' && this.boarding.done(this.living());
  }
  /** The one objective line for the departure step (the shared tracker adds the single distance to the bus). */
  objectiveLine(): string {
    const living = this.living();
    const { aboard, total } = this.boarding.status(living);
    if (this.state.phase === 'waiting') return total ? 'Go to the bus to start boarding' : 'Get on the bus';
    if (this.boarding.done(living)) return total ? "Everyone's aboard \u2014 get on the bus" : 'Get on the bus';
    return `Wait for the group: ${aboard}/${total}`;
  }
  /** Where the ring stands: the bus anchor while the group loads, the door once everyone is aboard. */
  ringTarget(): { x: number; z: number } {
    return this.allAboard() ? { x: cfg.door.x, z: cfg.door.z } : { x: this.anchor[0], z: this.anchor[2] };
  }
  /** The departure wait shares the existing objective HUD with the L5 metro status. */
  boardingStatus(): { count: string; waiting: string; target?: { x: number; z: number; id: number; name: string } } {
    const w = this.world,
      s = this.state;
    const living = this.living();
    const { aboard, total, nearest: entity } = this.boarding.status(living);
    const count = `Aboard ${aboard}/${total}`;
    // Boarding only starts when the courier reaches the bus ring (r26-vqa: the HUD read "Waiting for Marcus · 3 m"
    // while the queue stood beside the courier). Say what to do and point at the bus, not at a survivor.
    if (s.phase === 'waiting' && total) {
      const player = w.entities.get(1)!.transform,
        ring = Math.max(0, Math.ceil(dHypot(player.x - this.anchor[0], player.z - this.anchor[2]) - cfg.boardRadius));
      return {
        count,
        waiting: `Go to the bus to start boarding · ${ring} m`,
        target: { x: this.anchor[0], z: this.anchor[2], id: s.busId, name: 'the bus' },
      };
    }
    const name = entity && survivorName(entity);
    return {
      count: entity ? count : total ? `${count} · Everyone aboard` : 'Aboard 0/0 · No survivors',
      waiting: entity ? `Waiting for ${name} · ${Math.ceil(distance(entity.transform, w.entities.get(1)!.transform))} m` : '',
      ...(entity ? { target: { x: entity.transform.x, z: entity.transform.z, id: entity.id, name: name! } } : {}),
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
    w.doors.open(vehicleDoorId(s.busId), doorPlane(l7Bus.asset, this.bus.transform));
    w.events.emit({ type: 'world.blocker.changed', tick: w.tick, id: NAV_BUS, blocked: false, wall: this.wall });
    emitEngine(w, s.busId, 0, true);
    w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l7.departing' });
  }
  private drive(): void {
    const w = this.world,
      s = this.state,
      since = w.tick - s.startedAt - ticks(cfg.boardS),
      t = Math.min(1, since / (cfg.seconds * 60));
    if (w.tick - s.startedAt >= ticks(cfg.doorS)) w.doors.close(vehicleDoorId(s.busId));
    if (since <= 0) {
      if (since % 6 === 0) emitEngine(w, s.busId, 0, true);
      return;
    }
    const desiredX = cfg.lane.fromX + (cfg.toX - cfg.lane.fromX) * ease(t),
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
    tr.y = w.systems.districts!.groundHeight(x, cfg.lane.z) + 0.7;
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
    if (w.systems.missions) w.systems.missions.signal('l7.departed');
    else w.events.emit({ type: 'level.completed', tick: w.tick, id: 'L7', result: this.result() });
  }
  /** Exact identities and loadout are consumed by the ordinary mission/campaign completion path. */
  result(): MissionResult {
    const w = this.world;
    const escaped = this.boarded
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
      ...w.systems.missions?.state.stats,
      rescued: escaped.length,
      companion: structuredClone([...w.entities.iterate()].find(e => e.companion)),
      evacueeKeys: escaped.map(e => e.civilian?.survivor?.key ?? `survivor-${e.id}`),
      escapedSurvivors: escaped,
    };
  }
  snapshot() {
    return {
      state: structuredClone(this.state),
      boarding: this.boarding.snapshot(),
      clearingGuards: [...this.clearingGuards],
      evacuatedGuards: [...this.evacuatedGuards],
      handedOver: this.handedOver,
    };
  }
  /** Tick fields of the snapshot (the checkpoint seam rebases them before `restore`). */
  readonly ticks = tickFields<ReturnType<LevelSevenDeparture['snapshot']>>({
    state: { obj: { startedAt: 'tick', readyAt: 'tick' } },
    boarding: { obj: boardingTicks },
  });
  /** A pre-F6 checkpoint is upgraded before its ticks are rebased. */
  migrate(saved: unknown): DepartureSnapshot {
    return migrateDeparture(saved as LegacyDepartureSnapshot);
  }
  restore(saved: unknown): void {
    const record = saved as DepartureSnapshot,
      w = this.world;
    this.state = structuredClone(record.state);
    this.handedOver = record.handedOver;
    this.boarding.restore(record.boarding);
    this.clearingGuards = new Set(record.clearingGuards);
    this.evacuatedGuards = new Set(record.evacuatedGuards);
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

type DepartureSnapshot = ReturnType<LevelSevenDeparture['snapshot']>;
/** A checkpoint taken before the boarding service (F6) kept the boarding inside the departure state. */
type LegacyDepartureSnapshot = Omit<DepartureSnapshot, 'boarding'> & {
  boarding?: DepartureSnapshot['boarding'];
  tick?: number;
  state: L7DepartureState & { boarded?: number[]; entering?: Record<number, number>; assisting?: number[]; lastEnterAt?: number };
  from?: [number, { x: number; z: number }][];
  progress?: [number, { stall?: StallMark; repathed?: boolean }][];
};

/** Old mid-boarding checkpoints: the boarded, entering and walked-through followers, the door-step origins, the admission
 * clock and the stall marks move into the boarding state (queue spots are re-assigned from the roster slots). A pre-F7 seam
 * wrapped the record as `{ state, tick }`; its tick was the seam clock the checkpoint rebase replaces. */
export function migrateDeparture(saved: LegacyDepartureSnapshot): DepartureSnapshot {
  const wrapped = saved.boarding as unknown as { state?: BoardingState; tick?: number } | undefined;
  if (wrapped && typeof wrapped === 'object' && 'state' in wrapped) saved = { ...saved, boarding: wrapped.state };
  if (saved.boarding) return saved as DepartureSnapshot;
  const { boarded, entering, assisting, lastEnterAt, ...state } = saved.state;
  const boarding: BoardingState = {
    boarded: [...(boarded ?? [])],
    entering: { ...entering },
    from: Object.fromEntries((saved.from ?? []).map(([id, at]) => [id, { ...at }])),
    assisting: [...(assisting ?? [])],
    lastEnterAt: lastEnterAt ?? -1e9,
    spots: {},
    progress: Object.fromEntries((saved.progress ?? []).map(([id, progress]) => [id, structuredClone(progress)])),
  };
  return { ...saved, state, boarding };
}

declare module '../../sim/world/types' {
  interface LevelStateSnapshots {
    l7Departure?: L7DepartureState;
  }
}
