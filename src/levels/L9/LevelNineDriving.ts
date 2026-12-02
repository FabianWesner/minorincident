import { seatHidden } from '../../sim/vehicles/Boarding';
import type { SimWorld } from '../../sim/world/SimWorld';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { l9Course as cfg, l9SetPieceTuning } from './data';
import { survivorRoster } from '../../data/survivorRoster';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import { allyState, updateAlly } from '../../sim/outbreak/Allies';
import { emitEngine, stopEngine } from '../../sim/vehicles/ConvoySound';
import type { Mission } from '../../sim/missions/Mission';
import type { EntitySnapshot } from '../../sim/world/types';
import type { DriveIntent, VehicleBody } from '../../sim/vehicles/VehicleBody';
import { pursueCrossingVehicle } from './LevelNineEncounters';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { clearThreat } from '../../sim/missions/Respawn';
import { LevelNineSetPieces, emptySetPieces, setPieceTicks, type L9SetPieceState } from './LevelNineSetPieces';
import { tickFields } from '../../core/ticks';
import { crossing } from '../../content/districts/crossing';
import { dist } from '../../core/maths';
import { l9Of } from './access';
import { dAtan2, dSin, dCos, dHypot } from '../../core/deterministicMath';

export interface L9DrivingState {
  prepared: boolean;
  roster: number[];
  samId: number;
  megaId: number;
  soldiers: number[];
  trucks: number[];
  megaSightings?: number[];
  megaSighting?: { index: number; startedAt: number; roadZ: number };
  boardersCalled: boolean;
  route: string | null;
  checkpoints: string[];
  stallAt: number | null;
  restarted: boolean;
  repairTicks: number;
  repairActive: boolean;
  hatchOpen?: boolean;
  hatchInteractHeld?: boolean;
  gateAt: number | null;
  gateClosed: boolean;
  gateId: number;
  bridgeGateId: number;
  fenceBroken: boolean;
  evacuationAt: number | null;
  evacuated: number[];
  evacuating: number[];
  evacuationDone: boolean;
  hugAt: number | null;
  hugDone: boolean;
  hugSpot?: { x: number; z: number; dogX: number; dogZ: number };
  truckEntering: Record<number, number>;
  /** Visible, timed walk to the trucks when ordinary civilian routing has taken too long after defense. */
  fallbackBoarding?: Record<number, { x: number; z: number }>;
  busId: number;
  busPassengers: number[];
  busReleased: number;
  busHitAt: number;
  busRams: number;
  busStoppedAt: number | null;
  busLineAt: number | null;
  busRamAt?: number;
  busRamZ?: number;
  busStunUntil?: number;
  tankerId: number;
  tankerWreckId: number;
  tankerFuseAt: number | null;
  tankerExploded: boolean;
  stampede: number[];
  fireAt: number | null;
  fireIds: number[];
  jumped: string[];
  jump: { id: string; airborne: boolean } | null;
  obstacleIds: number[];
  waves: number[];
  nextWave: number;
  lines: { id: string; at: number }[];
  /** Authored set pieces (leapers, throwers, roadblock, packs) and measured jump airtime per ramp. */
  /** The last survivor lost during the evacuation (HUD callout) and how many were alive at the last check. */
  lost?: { key: string; at: number };
  living?: number;
  setPieces?: L9SetPieceState;
  boostUntil?: number;
  airtime?: { id: string; ticks: number; speed: number; hard: boolean }[];
  takeoffAt?: number | null;
}
/** Tick fields of the crossing state (`repairTicks` is a duration). */
export const l9DrivingTicks = tickFields<L9DrivingState>({
  megaSighting: { obj: { startedAt: 'tick' } },
  stallAt: 'tick',
  gateAt: 'tick',
  evacuationAt: 'tick',
  hugAt: 'tick',
  truckEntering: { values: 'tick' },
  busHitAt: 'tick',
  busStoppedAt: 'tick',
  busLineAt: 'tick',
  busRamAt: 'tick',
  busStunUntil: 'tick',
  tankerFuseAt: 'tick',
  fireAt: 'tick',
  nextWave: 'tick',
  lines: { each: { obj: { at: 'tick' } } },
  setPieces: { obj: setPieceTicks },
  boostUntil: 'tick',
  takeoffAt: 'tick',
});
const emptyDriving = (): L9DrivingState => ({
  prepared: false,
  roster: [],
  samId: 0,
  megaId: 0,
  soldiers: [],
  trucks: [],
  boardersCalled: false,
  route: null,
  checkpoints: [],
  stallAt: null,
  restarted: false,
  repairTicks: 0,
  repairActive: false,
  gateAt: null,
  gateClosed: false,
  gateId: 0,
  bridgeGateId: 0,
  fenceBroken: false,
  evacuationAt: null,
  evacuated: [],
  evacuating: [],
  evacuationDone: false,
  hugAt: null,
  hugDone: false,
  truckEntering: {},
  fallbackBoarding: {},
  busId: 0,
  busPassengers: [],
  busReleased: 0,
  busHitAt: -1000,
  busRams: 0,
  busStoppedAt: null,
  busLineAt: null,
  tankerId: 0,
  tankerWreckId: 0,
  tankerFuseAt: null,
  tankerExploded: false,
  stampede: [],
  fireAt: null,
  fireIds: [],
  jumped: [],
  jump: null,
  obstacleIds: [],
  waves: [],
  nextWave: 0,
  lines: [],
});
/** Total number of damaging bus rams per level (40 durability each). */
const tuneStall = l9SetPieceTuning.stall;
const busRamCap = 3;
const stallTicks = 20 * 60;
/** Hold hint: on the hatch she may climb out; on foot she gets back in at the door. */
const w1 = (w: { vehicles?: { active: number | null } | null }) =>
  w.vehicles?.active != null ? 'shoot boarders · E climb out and fight' : 'fight around the APC · E next to it to get back in';
const busTelegraphTicks = 90;
/**
 * l9-evac-redesign (PO 2026-11-30: "I'm somehow stuck, I cannot move the car anymore ... not clear for how long I need to do it"; "the
 * bus is not doing anything"). The bridgehead hand-off is one fixed, visible countdown (`defendTicks`): the APC stops in the bay with
 * the hatch open, the survivors walk straight to the trucks under the guard line, the guards stop the chasing bus at the gate, and
 * when the countdown ends the bridge gate opens and the APC is free, whatever happened. Reinforcements are two authored packs.
 */
const handoffWaves = [
  { at: 300, size: 5 },
  { at: 840, size: 5 },
];
const busCalloutTicks = 240;
/** The chasing bus brakes this far before the evacuation gate once the hand-off has started. */
const busGateStopM = 14;
const alive = (e: EntitySnapshot | undefined): e is EntitySnapshot => !!e && e.health.current > 0 && !e.infected && !e.infection;

/** L9's physical road challenges, exposed hatch defense and visible bridgehead handoff. */
export class LevelNineDriving {
  /** The pursuing bus has its own authored asphalt route; APC shortcuts never steer it off the road. */
  private readonly busRoad = crossing.routes.find(route => route.id === 'road')!.points;
  private readonly rampHandles: number[] = [];
  readonly setPieces: LevelNineSetPieces;
  constructor(private readonly mission: Mission) {
    this.setPieces = new LevelNineSetPieces(
      mission.world,
      () => l9Of(this.mission)!.state.carId,
      () => this.state.route,
      (name, actorId) => this.signal(name, actorId),
    );
  }
  private get w() {
    return this.mission.world;
  }
  get state(): L9DrivingState {
    return (l9Of(this.mission)!.state.driving ??= emptyDriving());
  }
  private get car() {
    return this.w.vehicles!.cars.get(l9Of(this.mission)!.state.carId)!;
  }
  private signal(name: string, actorId?: number) {
    this.w.events.emit({ type: 'mission.signal', tick: this.w.tick, name: `l9.${name}`, ...(actorId === undefined ? {} : { actorId }) });
  }
  private line(id: string, delay = 0): void {
    this.state.lines.push({ id, at: this.w.tick + delay });
  }
  private checkpoint(id: string, anchor?: { x: number; z: number }): void {
    if (
      this.w.entities.get(1)!.health.current > 0 &&
      this.w.vehicles!.active === l9Of(this.mission)!.state.carId &&
      !this.state.checkpoints.includes(id)
    ) {
      this.state.checkpoints.push(id);
      this.mission.checkpoint(id, anchor);
    }
  }
  prepare(): void {
    const s = this.state,
      w = this.w;
    w.npcs!.setAmbient(0);
    w.infected!.population.levelCap = 200;
    w.infected!.population.strict = true;
    const civilians = w.npcs!.civilians;
    const outbreak = (civilians.outbreak ??= new Outbreak(w, { refuges: [] }));
    w.infected!.configureHumanBrain(outbreak.humans);
    w.npcs!.companion.forceSafe = true;
    if (s.prepared) {
      this.rebuild();
      return;
    }
    s.prepared = true;
    const vehicle = this.car.entity.vehicle!;
    const nav = w.infected!.nav,
      warmCell = nav.nearestCell(this.car.entity.transform.x, this.car.entity.transform.z, 0.35);
    if (warmCell < 0) throw new Error('L9 cast needs resident entry navigation');
    const warm = { x: nav.x(warmCell), z: nav.z(warmCell) };
    // Standalone level starts use the surviving campaign keys; transferred
    // occupants retain their identities and losses from the zoo.
    if (!w.progression?.campaign?.transport)
      for (const [slot, def] of survivorRoster.entries()) {
        if (!(w.progression?.campaign?.survivors ?? survivorRoster.map(r => r.key)).includes(def.key)) continue;
        const id = outbreak.spawnPedestrian(warm, { role: 'cashier', model: def.model, waypoints: [warm] }, false);
        const e = w.entities.get(id)!;
        e.civilian!.survivor = { key: def.key, mode: 'follow', slot, leader: 1, cover: false, waitAt: 0, foundAt: 0 };
        if (def.key === 'sam')
          e.civilian!.ally = {
            ...allyState('civilian'),
            weapon: 'hunting-rifle',
            gun: { damage: 40, shotS: 1.5, rangeM: 35, nearM: 12, hitNear: 0.8, hitFar: 0.3 },
            hold: true,
          };
        this.seat(e);
      }
    s.roster = (vehicle.passengers ?? []).map(p => p.id).filter(id => !!w.entities.get(id)?.civilian);
    s.samId =
      s.roster.find(id => alive(w.entities.get(id)) && ['sam', 'reyes'].includes(w.entities.get(id)?.civilian?.survivor?.key ?? '')) ?? 0;
    s.megaId = w.infected!.spawn('infected.alpha', { x: -430, z: 0 }, { state: 'chase', variant: 'inf.mega-alpha', offNav: true });
    const mega = w.entities.get(s.megaId)!;
    mega.hidden = true;
    mega.infected!.hidden = true;
    mega.attachedTo = this.car.entity.id;
    mega.health.current = mega.health.max = 3000;
    w.spatial.delete(mega.id);
    // Warm the bus with the starting scene, before its offscreen road entry.
    const busAt = { x: -570, z: -120 };
    s.busId = w.vehicles!.spawn('vehicle.school-bus', busAt);
    const bus = w.vehicles!.cars.get(s.busId)!;
    bus.entity.hidden = true;
    bus.entity.vehicle!.braced = true;
    bus.physics.body.setEnabled(false);
    for (let i = 0; i < 6; i++) {
      const id = w.infected!.spawn(i % 2 ? 'infected.sprinter' : 'infected.runner', busAt, { state: 'chase', offNav: true }),
        e = w.entities.get(id)!;
      e.hidden = true;
      e.infected!.hidden = true;
      e.attachedTo = s.busId;
      s.busPassengers.push(id);
      w.spatial.delete(id);
    }
    for (let i = 0; i < 3; i++) {
      const truck = spawnSetPiece(w, 'veh.military-truck', {
        x: cfg.evacuation.truckX + i * 9,
        z: cfg.evacuation.truckZ,
        yaw: Math.PI / 2,
      });
      s.trucks.push(truck.id);
    }
    for (let i = 0; i < 4; i++) {
      // Prewarm the cast in resident navigation; the bridgehead is streamed
      // later. Hidden truck occupants are deployed before that camp is visible.
      const id = outbreak.spawnPedestrian(warm, { role: 'soldier', model: 'npc.national-guard', waypoints: [warm] }, false),
        e = w.entities.get(id)!;
      e.hidden = true;
      e.passengerOf = s.trucks[i % 3];
      w.spatial.delete(id);
      // Post beyond the north-side boarding row: the guard line can engage the
      // horde without standing in the evacuees' narrow egress path.
      e.civilian!.ally = {
        ...allyState('soldier', null),
        post: { x: 447 + i * 4, z: 16 },
        hold: true,
        range: 35,
        gun: { damage: 20, shotS: 0.7, rangeM: 35, nearM: 12, hitNear: 0.75, hitFar: 0.3 },
      };
      s.soldiers.push(id);
    }
    if (!s.samId) {
      // Reyes joins from the guard line after the civilians leave. Adding him
      // to an already full arriving APC would overwrite a real passenger seat.
      s.samId = s.soldiers[0];
      s.roster.push(s.samId);
      w.entities.get(s.samId)!.civilian!.survivor = {
        key: 'reyes',
        mode: 'follow',
        slot: s.roster.length - 1,
        leader: 1,
        cover: false,
        waitAt: 0,
        foundAt: 0,
      };
    }
    this.spawnSetPieces();
    this.rebuild();
  }

  /** The static set pieces: gas station, railway crossings aligned to their routes, tanker and crater, gates and road obstacles. */
  private spawnSetPieces(): void {
    const s = this.state,
      w = this.w;
    spawnSetPiece(w, 'bld.gas-station', { x: 418, z: 41 });
    // Each route crosses the railway at the stall plane. Align each crossing's
    // road axis to its actual segment, including the two diagonal return legs.
    for (const route of crossing.routes) {
      const i = route.points.findIndex((p, index) => index > 0 && route.points[index - 1][0] <= cfg.railX && p[0] >= cfg.railX);
      if (i < 1) continue;
      const [ax, az] = route.points[i - 1],
        [bx, bz] = route.points[i];
      const z = az + ((bz - az) * (cfg.railX - ax)) / (bx - ax);
      spawnSetPiece(w, 'kit.rail-crossing', { x: cfg.railX, z, y: -0.54, yaw: -dAtan2(bz - az, bx - ax) });
    }
    s.tankerId = spawnSetPiece(w, 'veh.fuel-truck', { ...cfg.tanker, yaw: Math.PI / 2 }).id;
    const crater = spawnSetPiece(w, 'decay.fuel-truck-crater', cfg.tanker);
    crater.hidden = true;
    s.tankerWreckId = crater.id;
    s.gateId = spawnSetPiece(w, 'l9.evac-gate', cfg.gate).id;
    s.bridgeGateId = spawnSetPiece(w, 'l9.bridge-gate', { x: cfg.bridgeGate.x, z: 0 }).id;
    // The reusable obstacle owner handles native collision, fracture and debris.
    for (const [x, z, kind] of [
      [-468, -4, 'barricade'],
      [-468, -1.5, 'barricade'],
      [-468, 1, 'barricade'],
      [-468, 3.5, 'barricade'],
      [-478, -11, 'jersey-barrier'],
      [-478, 11, 'jersey-barrier'],
      [-155, -330, 'barricade'],
      [-155, -327.5, 'barricade'],
      [-155, -332.5, 'barricade'],
      [-130, 240, 'fence'],
      [-130, 242.4, 'fence'],
      [-130, 237.6, 'fence'],
      [cfg.gate.x, cfg.gate.sideZ, 'fence'],
      [cfg.gate.x, -cfg.gate.sideZ, 'fence'],
    ] as const)
      s.obstacleIds.push(w.vehicles!.obstacles.spawn(kind, { x, z }));
  }
  private seat(e: EntitySnapshot): void {
    const car = this.car,
      vehicle = car.entity.vehicle!;
    (vehicle.passengers ??= []).push({
      id: e.id,
      seat: vehicle.passengers?.length ?? 0,
      phase: 'seated',
      started: this.w.tick,
      from: { ...e.transform },
      pauseUntil: 0,
    });
    seatHidden(this.w, e, car.entity.id);
  }
  /** Restored native fixtures share the ordinary entity state and checkpoint. */
  rebuild(): void {
    const w = this.w,
      s = this.state;
    this.car.physics.enableTransportShell();
    w.vehicles!.cars.get(s.busId)?.physics.enableTransportShell();
    for (const handle of this.rampHandles) w.physics.removeBlocker(handle);
    this.rampHandles.length = 0;
    for (const [i, ramp] of cfg.ramps.entries()) {
      // The landing block is 0.5 m high (was 1 m): a floored APC (~9.5 m/s) lands at +9..+12 m, on the block's front edge, nose-first.
      const angle = 0.18;
      this.rampHandles.push(
        w.physics.world!.createCollider(
          RAPIER.ColliderDesc.cuboid(6, 0.16, 3.3)
            .setTranslation(ramp.x, 1.23, ramp.z)
            .setRotation({ x: 0, y: 0, z: dSin(angle / 2), w: dCos(angle / 2) }),
        ).handle,
      );
      this.rampHandles.push(w.physics.addBlocker({ x: ramp.x + 12, y: 0.25, z: ramp.z, halfX: 3, halfY: 0.25, halfZ: 3.2 }));
      w.events.emit({
        type: 'world.blocker.changed',
        tick: w.tick,
        id: -900_900 - i,
        blocked: true,
        wall: { x: ramp.x + 6, y: 1, z: ramp.z, halfX: 12, halfY: 1, halfZ: 3.3 },
      });
    }
    w.interactables!.unblock(s.gateId);
    w.interactables!.unblock(s.bridgeGateId);
    const gate = w.entities.get(s.gateId),
      bridgeGate = w.entities.get(s.bridgeGateId);
    if (gate) gate.health.current = s.gateClosed ? 1 : 0;
    if (bridgeGate) bridgeGate.health.current = s.evacuationDone ? 0 : 1;
    if (s.gateClosed) w.interactables!.block(s.gateId, { x: cfg.gate.x, y: 0.8, z: 0, halfX: 0.25, halfY: 0.8, halfZ: cfg.gate.halfZ });
    if (!s.evacuationDone)
      w.interactables!.block(s.bridgeGateId, { x: cfg.bridgeGate.x, y: 1, z: 0, halfX: 0.35, halfY: 1, halfZ: cfg.bridgeGate.halfZ });
    for (const id of s.trucks) {
      w.interactables!.unblock(id);
      const truck = w.entities.get(id);
      if (truck && !s.evacuationDone)
        w.interactables!.block(id, { x: truck.transform.x, z: truck.transform.z, y: 0.9, halfX: 1.429, halfY: 0.9, halfZ: 3.464 });
    }
    w.interactables!.unblock(s.tankerId);
    if (!s.tankerExploded)
      w.interactables!.block(s.tankerId, { ...cfg.tanker, y: 1, halfX: 1.4, halfY: 1, halfZ: 4, entityId: s.tankerId });
    if (s.busId && s.busLineAt === null) {
      const bus = w.vehicles!.cars.get(s.busId);
      if (bus) {
        bus.physics.body.setEnabled(false);
        bus.entity.hidden = true;
      }
    } else if (s.busId && s.busStoppedAt === null) w.vehicles!.autopilot.set(s.busId, this.busIntent);
  }
  /** True when nothing solid lies on the APC's heading (or `yaw`) for `metres`; `bodies` false ignores moving bodies (infected, vehicles). */
  laneClear(metres = 8, yaw = this.car.entity.transform.yaw, bodies = true): boolean {
    const w = this.w,
      car = this.car,
      p = car.entity.transform,
      r = car.physics.def.width / 2 + 0.2;
    // Probe discs start just past the nose (the hull and its nav margin are not an obstacle) and reach `metres` beyond it.
    for (let d = car.physics.def.length / 2 + r + 0.5; d <= car.physics.def.length / 2 + r + metres; d += 1) {
      const x = p.x + dCos(yaw) * d,
        z = p.z - dSin(yaw) * d;
      if (!w.infected!.nav.clear(x, z, r) || !w.solids.clear({ x, y: p.y, z }, r, car.entity.id, bodies)) return false;
    }
    return true;
  }
  /**
   * r30-l9bridge (P2 "the APC starts nose-to-tail behind the school bus inside a horde"): the `bridge` snapshot is taken where the
   * player happened to park in the bay, with the chasing bus alongside. A retry (`always`) or a resume whose lane is blocked puts the
   * APC on the authored bridge-start pose (clear lane east to the deck), sets the bus back 40-60 m on the approach road and lets
   * nearby infected lose the courier for the usual respawn delay. No infected stat or count changes.
   */
  safeBridgeStart(always: boolean): void {
    const s = this.state,
      w = this.w;
    if (!s.evacuationDone || l9Of(this.mission)!.state.phase !== 'driving') return;
    const car = this.car,
      p = car.entity.transform,
      a = cfg.bridgeStart;
    if (p.x >= cfg.bridge.x) return;
    const bus = s.busId ? w.vehicles!.cars.get(s.busId) : undefined;
    const busNear = !!bus && !bus.entity.hidden && dHypot(bus.entity.transform.x - p.x, bus.entity.transform.z - p.z) < 18;
    if (!always && !busNear && this.laneClear()) return;
    const place = (c: { entity: EntitySnapshot; physics: typeof car.physics }, x: number, z: number, yaw: number) => {
      const y = c.physics.def.suspension + c.physics.def.wheelRadius + 0.15,
        pose = { x, y, z, yaw };
      Object.assign(c.entity.transform, pose);
      Object.assign(c.physics.previous, pose);
      c.physics.body.setTranslation(pose, true);
      c.physics.body.setRotation({ x: 0, y: dSin(yaw / 2), z: 0, w: dCos(yaw / 2) }, true);
      c.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      c.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      c.physics.speed = c.physics.forwardSpeed = 0;
      if (c.entity.vehicle) c.entity.vehicle.speed = c.entity.vehicle.forwardSpeed = 0;
      w.spatial.set(c.entity.id, x, z);
    };
    if (bus) {
      let spot: { x: number; z: number } | null = null;
      for (const behind of a.busBehindM)
        for (const z of a.busZ) {
          const x = a.x - behind;
          if (!spot && w.chunks?.resident(x, z) && w.infected!.nav.clear(x, z, 3) && w.solids.clear({ x, y: 0.7, z }, 3, bus.entity.id))
            spot = { x, z };
        }
      if (spot) place(bus, spot.x, spot.z, 0);
    }
    place(car, a.x, a.z, a.yaw);
    const player = w.entities.get(1)!;
    Object.assign(player.transform, { x: a.x, z: a.z, yaw: a.yaw });
    w.physics.playerBody!.setTranslation(player.transform, true);
    w.previousPlayer = { ...player.transform };
    w.spatial.set(1, a.x, a.z);
    for (const id of car.entity.vehicle!.attached) {
      const e = w.entities.get(id);
      if (e) {
        e.transform.x = a.x;
        e.transform.z = a.z;
        w.spatial.set(id, a.x, a.z);
      }
    }
    clearThreat(w, a);
  }
  private recoveryAt: number[] = [];
  private lastRecovery = 0;
  /**
   * r39-markers (r38-vqa P2-2: 'APC stood still for 53 s, nose on a jersey barrier, school bus behind it, two leapers on the hull; the
   * stuck recovery did not reverse it out'). The reverse recovery (Vehicles: stuck -> 1.5 s of reverse) has nowhere to go when the
   * rear is a bus and a pile, and it repeats forever. Third recovery within 20 s with the hull still crawling: set the APC on the
   * nearest pose with 8 m of clear lane (behind, then to the sides, at 6-18 m), facing the clearest heading with a bias east.
   * Boarders ride along; no infected stat changes and nobody is removed.
   */
  /** Per evacuee, failed route ticks and how many truck spots were skipped (transient; a restore starts over). */
  private readonly spotFail = new Map<number, number>();
  private readonly spotSkip = new Map<number, number>();
  private readonly truckApproach = new Map<number, { x: number; z: number }>();
  /**
   * Progress at the evacuation checkpoint that survives a death reload (the mission snapshot rewinds it). The passive courier at
   * the open hatch died every ~23 s and each reload restarted the 30 s hold: a loop. From the 2nd death on, the reload keeps the hold
   * and wait progress and the survivors already at the trucks.
   */
  /** Evacuation fail-forward ledger (outside the seam): deaths at the evacuation checkpoint, the hold progress and the
   * seated evacuees to re-apply. */
  private evac = freshEvacLedger();
  /**
   * r42-l9pin follow-up (orchestrator: 'find why the deployed guards don't thin the pack'): the line held its fixed posts at
   * (447-459, -7). The APC stops anywhere in the bay, so the pack at its door was 10-25 m away and mostly behind the hull: 36-44 hits in
   * 90 s from four rifles, and the door never cleared. During the evacuation the guards take a fan of posts 7 m out from the passenger
   * door (clear nav cells only), facing it, with the hull behind the pack instead of between.
   */
  private coverDoor(): void {
    const s = this.state,
      w = this.w;
    if (s.evacuationAt === null || s.evacuationDone) return;
    const c = this.car.entity.transform,
      door = w.vehicles!.passengerDoor(this.car.entity.id),
      nav = w.infected!.nav;
    const dx = door.x - c.x,
      dz = door.z - c.z,
      len = dHypot(dx, dz) || 1,
      nx = dx / len,
      nz = dz / len;
    const guards = s.soldiers.filter(
      id =>
        id !== s.samId &&
        alive(w.entities.get(id)) &&
        w.entities.get(id)!.passengerOf === undefined &&
        !!w.entities.get(id)!.civilian?.ally,
    );
    guards.forEach((id, i) => {
      const a = w.entities.get(id)!.civilian!.ally!,
        side = (i - (guards.length - 1) / 2) * 3;
      const want = { x: door.x + nx * cfg.evacuation.guardOutM - nz * side, z: door.z + nz * cfg.evacuation.guardOutM + nx * side };
      if (a.post && dist(a.post, want) < 1.5) return;
      const cell = nav.nearestCell(want.x, want.z, 0.35);
      if (cell < 0) return;
      a.post = { x: nav.x(cell), z: nav.z(cell) };
    });
  }
  /** Evacuees are still seated in the APC inside the wait window. */
  private waiting(): boolean {
    const s = this.state;
    const courier = this.w.entities.get(1)!,
      waited = s.evacuationAt === null ? 0 : this.w.tick - s.evacuationAt;
    if (courier.health.current <= courier.health.max * cfg.evacuation.releaseCourierHp) return false;
    // l9-evac-redesign: they wait inside for a clear door at most `doorWaitTicks`, then walk under the guard line (the countdown never stretches).
    return (
      s.evacuationAt !== null &&
      !s.evacuationDone &&
      waited < cfg.evacuation.doorWaitTicks &&
      (this.car.entity.vehicle!.passengers ?? []).some(
        p => p.id !== s.samId && !this.w.entities.get(p.id)?.companion && p.phase === 'seated',
      )
    );
  }
  /** Live infected at the passenger door or on the hull; survivors wait inside while any are there. */
  doorThreats(): number {
    const w = this.w,
      door = w.vehicles!.passengerDoor(this.car.entity.id),
      carId = this.car.entity.id;
    let n = 0;
    for (const e of w.infected!.active)
      if (
        e.health.current > 0 &&
        !e.hidden &&
        !e.infected?.hidden &&
        (e.attachedTo === carId || dist(e.transform, door) < cfg.evacuation.doorClearM)
      )
        n++;
    return n;
  }
  /** Where the hull stood when the driver last made progress with the gas held. */
  private pin: { x: number; z: number; tick: number } | null = null;
  private breakFree(): void {
    const w = this.w,
      car = this.car,
      state = car.entity.vehicle!,
      p = car.entity.transform,
      tick = w.tick;
    if (state.recoveringUntil !== this.lastRecovery) {
      this.lastRecovery = state.recoveringUntil;
      if (state.recoveringUntil > tick) this.recoveryAt = [...this.recoveryAt.filter(t => tick - t < 1200), tick];
    }
    const driving = w.vehicles!.active === car.entity.id && !this.holding(car.entity.id) && l9Of(this.mission)!.state.phase === 'driving';
    // r42-l9pin (r41-vqa P1-1: APC frozen 330 s at the bay with the gas held, no recovery ever counted). The recovery count depends on
    // the stuck window, which a held brake, an impact stall or the handbrake keep clearing or pausing. Watch the driver's own input
    // instead: gas held (W, stick, or LMB in mouse-only) and the hull not `pin.moveM` from where it stood `pin.ticks` ago = pinned.
    const input = w.inputFrame,
      gas = Math.abs(input.drive?.throttle ?? 0) > 0.5 || dHypot(input.move.x, input.move.z) > 0.5 || input.left.held;
    if (!driving || !gas) this.pin = null;
    else if (!this.pin || dist(p, this.pin) > cfg.pin.moveM) this.pin = { x: p.x, z: p.z, tick };
    // l9-evac-redesign: leaving the bay after the gate opens must never feel stuck; a pinned hull there is set free after 2.5 s.
    const pinTicks = this.state.evacuationDone && p.x < cfg.bridge.x ? cfg.pin.bayTicks : cfg.pin.ticks;
    const pinned = !!this.pin && tick - this.pin.tick >= pinTicks;
    if (!driving || (!pinned && (this.recoveryAt.length < 3 || car.physics.speed > 1.5))) return;
    const def = car.physics.def,
      r = def.width / 2 + 0.3;
    // The whole hull (rear bumper to nose) plus an 8 m lane ahead must be clear; r41 put the rear half inside the shut gate. `bodies`
    // false on the second pass: a pile around the hull must not veto every pose (boarders ride along, the rest are shoved by the hull).
    const fits = (x: number, z: number, yaw: number, bodies: boolean) => {
      if (!w.chunks?.resident(x, z)) return false;
      for (let d = -def.length / 2 - 0.3; d <= def.length / 2 + 8; d += 1) {
        const px = x + dCos(yaw) * d,
          pz = z - dSin(yaw) * d;
        if (!w.infected!.nav.clear(px, pz, r) || !w.solids.clear({ x: px, y: p.y, z: pz }, r, car.entity.id, bodies)) return false;
      }
      return true;
    };
    // Prefer no hop through a wall: the straight move from here to the new pose crosses no static solid (gate, fence, barrier).
    const reach = (x: number, z: number) => {
      const length = dHypot(x - p.x, z - p.z);
      for (let d = 0.5; d < length; d += 0.5)
        if (!w.solids.clear({ x: p.x + ((x - p.x) * d) / length, y: p.y, z: p.z + ((z - p.z) * d) / length }, 0.2, car.entity.id, false))
          return false;
      return true;
    };
    const yaws = [0, p.yaw, p.yaw + 0.6, p.yaw - 0.6, p.yaw + 1.2, p.yaw - 1.2, p.yaw + Math.PI].sort(
      (a, b) => dCos(b) - dCos(a) + (b === p.yaw ? 0.25 : 0) - (a === p.yaw ? 0.25 : 0),
    );
    // Passes: clear of bodies and reachable; reachable through a pile; last resort (a closed pocket) any clear pose.
    for (const [bodies, straight] of [
      [true, true],
      [false, true],
      [false, false],
    ] as const)
      for (const dist of [6, 9, 12, 15, 18])
        for (const side of [-Math.PI, -Math.PI / 2, Math.PI / 2, -Math.PI * 0.75, Math.PI * 0.75, (Math.PI / 4) * 0]) {
          const x = p.x + dCos(p.yaw + side) * dist,
            z = p.z - dSin(p.yaw + side) * dist;
          if (straight && !reach(x, z)) continue;
          for (const yaw of yaws) {
            if (!fits(x, z, yaw, bodies)) continue;
            this.pin = null;
            car.physics.body.wakeUp();
            this.placeCar(car, x, z, yaw);
            const player = w.entities.get(1)!;
            Object.assign(player.transform, { x, z, yaw });
            w.physics.playerBody!.setTranslation(player.transform, true);
            w.previousPlayer = { ...player.transform };
            w.spatial.set(1, x, z);
            for (const id of state.attached) {
              const e = w.entities.get(id);
              if (e) {
                e.transform.x = x;
                e.transform.z = z;
                w.spatial.set(id, x, z);
              }
            }
            state.recoveringUntil = 0;
            car.physics.clearStuck();
            this.recoveryAt = [];
            w.events.emit({ type: 'vehicle.recovering', tick, sourceId: car.entity.id });
            return;
          }
        }
  }
  private placeCar(c: { entity: EntitySnapshot; physics: VehicleBody }, x: number, z: number, yaw: number): void {
    const w = this.w,
      y = c.physics.def.suspension + c.physics.def.wheelRadius + 0.15,
      pose = { x, y, z, yaw };
    Object.assign(c.entity.transform, pose);
    Object.assign(c.physics.previous, pose);
    c.physics.body.setTranslation(pose, true);
    c.physics.body.setRotation({ x: 0, y: dSin(yaw / 2), z: 0, w: dCos(yaw / 2) }, true);
    c.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    c.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    c.physics.speed = c.physics.forwardSpeed = 0;
    if (c.entity.vehicle) c.entity.vehicle.speed = c.entity.vehicle.forwardSpeed = 0;
    w.spatial.set(c.entity.id, x, z);
  }
  /** The APC is on a boost strip's 4 s engine boost. */
  boosting(id: number): boolean {
    return id === l9Of(this.mission)?.state.carId && this.w.tick < (this.state.boostUntil ?? -1) && !this.holding(id);
  }
  /** The run from the bay to the bridge head (evacuation done): heavy contacts no longer stop the hull. */
  bridgeRun(id: number): boolean {
    return id === l9Of(this.mission)?.state.carId && this.state.evacuationDone && l9Of(this.mission)!.state.phase === 'driving';
  }
  holding(id: number): boolean {
    if (id !== l9Of(this.mission)?.state.carId) return false;
    const s = this.state;
    return (s.stallAt !== null && !s.restarted) || s.repairActive || (s.evacuationAt !== null && !s.evacuationDone);
  }
  claims(e: EntitySnapshot): boolean {
    return this.state.roster.includes(e.id) && (e.passengerOf !== undefined || this.state.evacuationAt !== null);
  }
  protectsCrew(e: EntitySnapshot): boolean {
    if (e.id === 1) return false; // The courier is exposed when she opens the hatch.
    const l9 = l9Of(this.mission)!,
      s = this.state;
    return (
      (e.id === s.samId && l9.state.phase !== 'driving') ||
      (e.passengerOf === l9.state.carId && !!this.car.entity.vehicle!.passengers?.some(p => p.id === e.id && p.phase === 'seated'))
    );
  }
  ownsPose(e: EntitySnapshot): boolean {
    return (
      e.passengerOf !== undefined ||
      (!!e.companion && e.contactExempt !== undefined) ||
      (e.id === this.state.samId && l9Of(this.mission)!.state.phase !== 'driving')
    );
  }
  /** The cab stays occupied; only the stopped, open hatch exposes the courier and her carried arsenal. */
  get hatch(): boolean {
    return (
      l9Of(this.mission)?.state.phase === 'driving' &&
      this.w.vehicles!.active === this.car.entity.id &&
      this.holding(this.car.entity.id) &&
      !!this.state.hatchOpen
    );
  }
  canRepair(): boolean {
    return (
      dist(this.car.entity.transform, cfg.repair) < cfg.repair.radius &&
      this.car.physics.speed < 1 &&
      this.state.restarted &&
      this.state.evacuationAt === null &&
      this.state.repairTicks < cfg.repair.ticks
    );
  }
  update(): void {
    const s = this.state,
      w = this.w,
      car = this.car,
      p = car.entity.transform,
      tick = w.tick;
    for (const id of s.soldiers) {
      // The guards were found unhidden but still riding their truck at the level start (-550, 0): the old `hidden` test
      // skipped them, so the bay had no guard line and the survivors walked out into the pack alone. A truck passenger deploys.
      // r42-l9pin follow-up: deployed as soon as the camp streamed in, the line stood alone for minutes and the ambient pack killed
      // all four before the APC arrived (seed 2: dead at ticks 19504-20560, APC at the bay at 24082). They take post when the APC nears.
      if (p.x < cfg.gate.x - cfg.guardDeployM) break;
      const e = w.entities.get(id);
      if (!e?.passengerOf || !s.trucks.includes(e.passengerOf) || !e.civilian?.ally?.post) continue;
      const nav = w.infected!.nav,
        post = e.civilian.ally.post;
      if (!w.chunks?.resident(post.x, post.z)) continue;
      const cell = nav.nearestCell(post.x, post.z, 0.35);
      if (cell < 0) continue;
      Object.assign(e.transform, { x: nav.x(cell), z: nav.z(cell), y: 0.7 });
      e.civilian.ally.post = { x: e.transform.x, z: e.transform.z };
      e.hidden = false;
      delete e.passengerOf;
      w.solids.admit(e, 'l9.guard-post');
      w.spatial.set(id, e.transform.x, e.transform.z);
    }
    if (!s.boardersCalled && car.entity.vehicle!.attached.length) {
      s.boardersCalled = true;
      if (s.roster.some(id => alive(w.entities.get(id)) && w.entities.get(id)!.civilian?.survivor?.key === 'mia')) this.line('L9.clingers');
    }
    if (!s.route && p.x > -340) {
      s.route = p.z < -150 ? 'road' : p.z > 120 ? 'countryside' : 'dry-shortcut';
      this.signal(`route.${s.route}`);
    }
    this.course();
    this.bus();
    this.breakFree();
    this.setPieces.update(
      (s.setPieces ??= emptySetPieces()),
      s.restarted ? null : s.stallAt,
      this.holding(car.entity.id) && s.stallAt === null,
    );
    if (tick % 10 === 0) for (const id of [...s.waves, ...s.busPassengers.slice(0, s.busReleased)]) pursueCrossingVehicle(w, id);
    if (p.x >= cfg.gate.announceX && s.gateAt === null) {
      s.gateAt = tick;
      this.line('L9.gate');
      this.signal('gate-countdown');
    }
    if (s.gateAt !== null && !s.gateClosed && tick - s.gateAt >= cfg.gate.seconds * 60) {
      s.gateClosed = true;
      this.rebuild();
      this.signal('gate-closed');
    }
    if (p.x > cfg.gate.x + 3 && Math.abs(p.z) > cfg.gate.halfZ) s.fenceBroken = true;
    // Rail lines cross every route. A damaged engine stalls here once; Sam's
    // restart is temporary and never defeats the 0-HP driveable floor.
    if (!s.restarted && s.stallAt === null && p.x >= cfg.railX - 3) {
      s.stallAt = tick;
      s.hatchOpen = true;
      s.hatchInteractHeld = false;
      this.line('L9.stall.sam');
      this.signal('rail-stall');
      this.checkpoint('mid-crossing');
    }
    if (s.stallAt !== null && !s.restarted && tick - s.stallAt >= stallTicks) {
      s.restarted = true;
      this.line('L9.stall.restart');
      this.signal('engine-restarted');
    }
    car.entity.vehicle!.boardSpacing =
      (s.stallAt !== null && !s.restarted) || (s.evacuationAt !== null && !s.evacuationDone) ? tuneStall.boardSpacingTicks : 0;
    s.repairActive = this.canRepair() && (w.inputFrame.interactHeld ?? w.inputFrame.interact);
    if (s.repairActive) {
      s.repairTicks++;
      car.entity.health.current = Math.min(car.entity.health.max, car.entity.health.current + cfg.repair.durability / cfg.repair.ticks);
      if (s.repairTicks === 1) this.signal('repair-started');
      if (s.repairTicks === cfg.repair.ticks) this.signal('repair-finished');
    }
    this.evacuate();
    this.coverDoor();
    this.waves();
    // Once the stopped crew opens it, a bus nudge cannot magically close the
    // hatch and disable the player's weapon in the middle of the defence.
    // PO 2026-11-25: "This kind of fighting is not fun. I cannot move." During a hold (stall, evacuation) the hatch stays open and
    // E climbs out: she fights on foot around the APC and gets back in at the door; the hold runs on either way.
    car.entity.vehicle!.exitOpen = this.holding(car.entity.id) && car.physics.speed < 1;
    if (!this.holding(car.entity.id)) s.hatchOpen = false;
    else if (car.physics.speed < 1 && s.hatchOpen === undefined) s.hatchOpen = true;
    s.hatchInteractHeld = !!w.inputFrame.interact;
    this.poseHatch();
    for (const id of this.hatch ? s.roster : []) {
      const e = w.entities.get(id);
      if (alive(e) && e.civilian?.ally) updateAlly(w, e, (a, b, target) => w.combat!.query.visible(a, b, target), this.hatch);
    }
  }
  updateDialogue(): void {
    const s = this.state,
      tick = this.w.tick;
    if (s.lines[0] && tick >= s.lines[0].at && (!this.mission.state.subtitle || this.mission.state.subtitle.until <= tick))
      this.mission.radio(s.lines.shift()!.id);
  }
  poseHatch(): void {
    const player = this.w.entities.get(1)!;
    if (!this.hatch) {
      // Closing the hatch hides the courier inside the cab; it must not clear
      // her seat ownership. Checkpoint restore and combat both consult this
      // relation, while Vehicles.active remains the authoritative driver link.
      if (this.w.vehicles!.active === this.car.entity.id) {
        player.hidden = true;
        player.passengerOf = this.car.entity.id;
      }
      return;
    }
    const p = this.car.entity.transform,
      aim = this.w.inputFrame.aim;
    // Lift the full character above the roof line so the hatch reads as a
    // deliberate firing position. Passengers remain seated and hidden inside.
    Object.assign(player.transform, {
      x: p.x - dCos(p.yaw) * 0.5,
      z: p.z + dSin(p.yaw) * 0.5,
      y: p.y + 1.1,
      yaw: aim ? -dAtan2(aim.z, aim.x) : p.yaw,
    });
    player.hidden = false;
    player.passengerOf = this.car.entity.id;
    this.w.physics.playerBody!.setTranslation(player.transform, true);
    this.w.physics.playerBody!.setNextKinematicTranslation(player.transform);
    // No passenger is rendered through the hull during the hatch defense.
  }
  private course(): void {
    const w = this.w,
      s = this.state,
      car = this.car,
      p = car.entity.transform;
    const tanker = w.entities.get(s.tankerId);
    if (tanker && !s.tankerExploded) {
      // r32-l9fun near miss: the leaking tanker catches as the APC comes within 30 m and goes up just after it has passed
      // (or 2 s after a scrape), so the blast and its slow-motion land behind the hull instead of under it.
      const gap = car.physics.hullDistance(tanker.transform.x, tanker.transform.z),
        scraped = gap < 3;
      if (s.tankerFuseAt === null && (scraped || (gap < 30 && p.x < tanker.transform.x))) {
        s.tankerFuseAt = w.tick + (scraped ? 120 : 300);
        this.signal('tanker-armed', tanker.id);
        w.events.emit({ type: 'vfx.effect', tick: w.tick, kind: 'fire', position: { ...tanker.transform }, radius: 1.5 });
      }
      if (s.tankerFuseAt !== null && s.tankerFuseAt - w.tick > 120 && scraped) s.tankerFuseAt = w.tick + 120;
      if (s.tankerFuseAt !== null && (w.tick >= s.tankerFuseAt || (s.tankerFuseAt - w.tick > 120 && p.x > tanker.transform.x + 10))) {
        s.tankerExploded = true;
        tanker.health.current = 0;
        tanker.hidden = true;
        w.entities.get(s.tankerWreckId)!.hidden = false;
        w.interactables!.unblock(s.tankerId);
        w.explosions!.blast('explosion.gas-tanks', tanker.transform, { sourceId: tanker.id });
        this.signal('tanker-exploded', tanker.id);
      }
    }
    if (!s.stampede.length && s.route === 'dry-shortcut' && p.x > -210 && p.x < -110) {
      const at = { x: -80, z: -115 };
      if (dist(at, p) >= 105 && w.chunks?.resident(at.x, at.z)) {
        for (let i = 0; i < 5 && w.infected!.population.living < w.infected!.population.cap && w.infected!.pool.length; i++) {
          const start = { x: at.x + (i - 2) * 4, z: at.z - (i % 2) * 5 };
          if (dist(start, p) < 105 || !w.infected!.director.safe('infected.zebra', start)) continue;
          const id = w.infected!.spawn('infected.zebra', start, { state: 'chase', yaw: -Math.PI / 2 });
          w.entities.get(id)!.infected!.scripted = { x: start.x, z: 100 };
          s.stampede.push(id);
        }
        if (s.stampede.length) {
          this.signal('zebra-stampede');
          this.mission.radio('L9.zoo-stampede');
        } // PO 2026-11-21: "Why there are zebras in level 9?"
      }
    }
    if (s.fireAt === null && dist(p, cfg.fire) < 95) {
      s.fireAt = w.tick;
      this.signal('fire-countdown');
    }
    if (s.fireAt !== null && !s.fireIds.length && w.tick - s.fireAt >= cfg.fire.closeTicks) {
      for (let z = 232; z <= 248; z += 3) s.fireIds.push(w.hazards!.spawn('fire', { x: cfg.fire.x, z }, { radius: 3, duration: 3600 }));
      this.signal('fire-closed');
    }
    if (s.fireIds.length && Math.abs(p.x - cfg.fire.x) < 5 && Math.abs(p.z - cfg.fire.z) < 12 && w.tick % 30 === 0)
      w.vehicles!.damage(car.entity.id, 20);
    // r32-l9fun boost strips: crossing one at speed gives a 4 s engine boost (Vehicles reads boosting()).
    for (const b of cfg.boosts)
      if (
        Math.abs(p.x - b.x) < cfg.boost.halfX &&
        Math.abs(p.z - b.z) < cfg.boost.halfZ &&
        car.physics.speed > cfg.boost.minSpeed &&
        !(w.tick < (s.boostUntil ?? -1))
      ) {
        s.boostUntil = w.tick + cfg.boost.ticks;
        this.signal('boost');
      }
    const flying = car.physics.wheels.every(wheel => !wheel.contact);
    for (const ramp of cfg.ramps) {
      if (s.jumped.includes(ramp.id) || Math.abs(p.z - ramp.z) > 5) continue;
      if (p.x > ramp.x - 3 && p.x < ramp.x + 8 && p.y > 2) s.jump ??= { id: ramp.id, airborne: true };
      // Airtime: all four wheels off the ground after the ramp lip (r32-l9fun jump proof).
      if (s.jump?.id === ramp.id && flying) s.takeoffAt ??= w.tick;
      if (s.jump?.id === ramp.id && p.x > ramp.x + 16 && p.y < 1.8 && !flying) {
        const hard = car.physics.speed < 7;
        (s.airtime ??= []).push({
          id: ramp.id,
          ticks: s.takeoffAt == null ? 0 : w.tick - s.takeoffAt,
          speed: Math.round(car.physics.speed * 10) / 10,
          hard,
        });
        s.jumped.push(ramp.id);
        s.jump = null;
        s.takeoffAt = null;
        this.signal(`jump.${ramp.id}`);
        if (hard) w.vehicles!.damage(car.entity.id, 40);
      }
    }
  }
  private readonly busIntent = (intent: DriveIntent, bus: EntitySnapshot): void => {
    if ((this.state.busStunUntil ?? 0) > this.w.tick) {
      intent.throttle = 0;
      intent.brake = true;
      intent.steer = 0;
      return;
    }
    let nearestX = bus.transform.x,
      nearestDistance = Infinity;
    for (let i = 1; i < this.busRoad.length; i++) {
      const a = this.busRoad[i - 1]!,
        b = this.busRoad[i]!;
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((bus.transform.x - a[0]) * dx + (bus.transform.z - a[1]) * dz) / (dx * dx + dz * dz)));
      const x = a[0] + dx * t,
        z = a[1] + dz * t;
      const gap = dHypot(bus.transform.x - x, bus.transform.z - z);
      if (gap < nearestDistance) {
        nearestDistance = gap;
        nearestX = x;
      }
    }
    const target = this.busRoadTarget(nearestX + 6);
    if (bus.transform.x >= 450) target.z = 3;
    const dx = target.x - bus.transform.x,
      dz = target.z - bus.transform.z;
    const delta = dAtan2(dSin(-dAtan2(dz, dx) - bus.transform.yaw), dCos(-dAtan2(dz, dx) - bus.transform.yaw));
    intent.throttle = 1;
    intent.brake = false;
    intent.steer = Math.max(-1, Math.min(1, delta * 2));
    const approachingBend = this.busRoad.slice(1, -1).some(point => point[0] >= nearestX && point[0] - nearestX < 18);
    if (approachingBend && (bus.vehicle?.speed ?? 0) > 7) {
      intent.throttle = 0;
      intent.brake = true;
    }
    const turning = Math.abs(delta) > 0.15;
    if (turning && (bus.vehicle?.speed ?? 0) > 5) {
      intent.throttle = 0;
      intent.brake = true;
    }
    const roadHere = this.busRoadTarget(nearestX),
      roadAhead = this.busRoadTarget(nearestX + 1);
    const roadLength = dHypot(roadAhead.x - roadHere.x, roadAhead.z - roadHere.z) || 1;
    const followingX = (12 * Math.abs(roadAhead.x - roadHere.x)) / roadLength;
    if (bus.transform.x >= this.car.entity.transform.x - followingX) {
      intent.throttle = 0;
      intent.brake = true;
    }
    // The road chase delivers its infected beside the authored rail crossing.
    // Let them disembark there so the hatch defense does not depend on a ram or
    // on the APC having stayed on the asphalt.
    if (this.state.stallAt !== null && !this.state.restarted && bus.transform.x >= cfg.railX - 10) {
      intent.throttle = 0;
      intent.brake = true;
    }
    // l9-evac-redesign: the guard line stops the chase at the evacuation gate; the bus never follows the APC into the bay.
    if (this.state.evacuationAt !== null && bus.transform.x >= cfg.gate.x - busGateStopM) {
      intent.throttle = 0;
      intent.brake = true;
    }
    if (this.state.evacuationAt !== null && !this.state.evacuationDone) {
      const gap =
        this.car.physics.hullDistance(bus.transform.x, bus.transform.z) -
        this.w.vehicles!.cars.get(this.state.busId)!.physics.def.length / 2;
      const allowed = 2.5 + Math.max(0, gap - 4.5) * 0.6;
      if (gap <= 4.5 || (bus.vehicle?.speed ?? 0) > allowed) {
        intent.throttle = 0;
        intent.brake = true;
      }
    }
  };
  private busRoadTarget(x: number): { x: number; z: number } {
    const points = this.busRoad;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      if (x <= b[0]) {
        const t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
        return { x, z: a[1] + (b[1] - a[1]) * t };
      }
    }
    const end = points.at(-1)!;
    return { x: end[0], z: end[1] };
  }
  /** Collision residency follows the bus independently of the APC's chosen terrain. */
  busSupport(): { x: number; z: number } | null {
    const car = this.w.vehicles?.cars.get(l9Of(this.mission)!.state.carId);
    if (!car) return null;
    const s = this.state,
      p = car.entity.transform;
    if (s.busLineAt === null) return p.x > 110 && p.x < 330 ? this.busRoadTarget(p.x - 125) : null;
    return this.w.vehicles!.cars.get(s.busId)?.entity.transform ?? null;
  }
  private bus(): void {
    const s = this.state,
      w = this.w,
      car = this.car,
      p = car.entity.transform;
    this.megaSightings();
    this.startBusLine();
    if (s.busLineAt === null) return;
    const bus = w.vehicles!.cars.get(s.busId);
    if (!bus) return;
    if (s.busStoppedAt === null && w.tick % 6 === 0) emitEngine(w, s.busId, bus.physics.speed);
    const ramAt = s.busRamAt ?? 0;
    if (
      s.evacuationAt !== null &&
      s.busStoppedAt === null &&
      !bus.entity.hidden &&
      (bus.physics.speed < 1.5 || bus.entity.transform.x >= cfg.gate.x - busGateStopM)
    ) {
      // l9-evac-redesign (PO 2026-11-30: "I can see the bus, but the bus is not doing anything"): the chase has a visible end. The
      // guards shoot the bus to a burning wreck where it stands (no blast near the courier); its infected spill out as part of the hold.
      s.busStoppedAt = w.tick;
      s.busRamAt = 0;
      w.vehicles!.autopilot.delete(s.busId);
      stopEngine(w, s.busId);
      w.vehicles!.damage(s.busId, Math.max(0, bus.entity.health.current - bus.entity.health.max * 0.1));
      this.signal('bus-wrecked', s.busId);
    }
    this.busRam(bus, ramAt);
    let blocked = false;
    if (bus.physics.stuck)
      w.physics.world!.contactPairsWith(bus.physics.collider, collider => {
        if (collider.handle === car.physics.collider.handle) return;
        w.physics.world!.contactPair(bus.physics.collider, collider, manifold => {
          if (Math.abs(manifold.normal().y) < 0.7) blocked = true;
        });
      });
    if (s.busStoppedAt === null && ((bus.physics.stuck && blocked) || bus.entity.health.current <= 0)) {
      s.busStoppedAt = w.tick;
      w.vehicles!.autopilot.delete(s.busId);
      stopEngine(w, s.busId);
      this.signal('bus-stopped', s.busId);
    }
    for (let i = s.busReleased; i < s.busPassengers.length; i++) {
      const e = w.entities.get(s.busPassengers[i]);
      if (!e) continue;
      Object.assign(e.transform, bus.entity.transform);
      const delivering = this.holding(car.entity.id) && dist(bus.entity.transform, p) < 30 && bus.physics.speed < 6;
      if (
        (delivering || bus.physics.speed < 3 || s.busStoppedAt !== null) &&
        w.tick % (delivering ? 15 : 90) === 0 &&
        i === s.busReleased
      ) {
        e.transform.z += 2.1;
        e.transform.x -= 2;
        e.hidden = false;
        e.infected!.hidden = false;
        delete e.attachedTo;
        w.spatial.set(e.id, e.transform.x, e.transform.z);
        w.infected!.pursueTarget(e.id, 1);
        pursueCrossingVehicle(w, e.id);
        s.busReleased++;
        this.signal('bus-spill', e.id);
        break;
      }
    }
  }
  /** Three staged glimpses of the Mega: across the road behind the APC, then pacing the distant fields (it cannot block or fight). */
  private megaSightings(): void {
    const s = this.state,
      w = this.w,
      car = this.car,
      p = car.entity.transform;
    // The first glimpse crosses the road behind the APC; the next two pace
    // the distant fields. The staged actor cannot block or fight the convoy.
    const sightings = (s.megaSightings ??= []),
      mega = w.entities.get(s.megaId);
    if (mega && p.x < 400) {
      if (!s.megaSighting)
        for (const [index, x] of [-260, -90, 100].entries()) {
          if (sightings.includes(index) || p.x < x || p.x > x + 24) continue;
          sightings.push(index);
          s.megaSighting = { index, startedAt: w.tick, roadZ: p.z };
          if (index === 0) {
            this.line('L9.mega-what');
            this.line('L9.mega-drive', 120);
          }
          this.signal(`mega-sighting-${index + 1}`, mega.id);
          break;
        }
      const sighting = s.megaSighting;
      if (sighting) {
        const t = (w.tick - sighting.startedAt) / 180;
        if (t < 1) {
          const z = sighting.index === 0 ? sighting.roadZ - 12 + t * 24 : p.z + (sighting.index === 1 ? -26 : 28);
          Object.assign(mega.transform, { x: p.x - 20, y: 0.7, z, yaw: sighting.index === 0 ? -Math.PI / 3 : p.yaw });
          mega.hidden = false;
          mega.infected!.hidden = false;
          mega.infected!.state = 'chase';
          mega.contactExempt = car.entity.id;
          mega.combat!.damageMultiplier = 0;
          w.spatial.set(mega.id, mega.transform.x, mega.transform.z);
        } else {
          mega.hidden = true;
          mega.infected!.hidden = true;
          w.spatial.delete(mega.id);
          delete s.megaSighting;
        }
      }
    }
  }
  /** The school bus enters well behind the courier on the authored asphalt and starts its chase. */
  private startBusLine(): void {
    const s = this.state,
      w = this.w,
      car = this.car,
      p = car.entity.transform;
    if (s.busLineAt === null && p.x > 110 && p.x < 330) {
      // Spawn at a point well behind the courier on the authored asphalt, even
      // when the APC has taken a gravel shortcut or a wide off-road detour.
      const at = this.busRoadTarget(p.x - 125);
      if (!w.chunks?.resident(at.x, at.z) || !w.infected!.nav.clear(at.x, at.z, 2)) return;
      const bus = w.vehicles!.cars.get(s.busId)!;
      const tangent = this.busRoadTarget(at.x + 2);
      const yaw = -dAtan2(tangent.z - at.z, tangent.x - at.x);
      // Admit the complete bus hull beyond the widest camera envelope, rather
      // than relying on the APC setback alone to hide a tall transport.
      for (let along = -bus.physics.def.length / 2; along <= bus.physics.def.length / 2; along += 1) {
        for (const side of [-bus.physics.def.width / 2, 0, bus.physics.def.width / 2])
          for (const y of [0, 2, 4]) {
            const point = {
              x: at.x + dCos(yaw) * along + dSin(yaw) * side,
              z: at.z - dSin(yaw) * along + dCos(yaw) * side,
              y,
            };
            if (w.infected!.director.inFrame(point, 1.2, true)) return;
          }
      }
      const pose = { ...at, y: bus.physics.def.suspension + bus.physics.def.wheelRadius + 0.15, yaw };
      Object.assign(bus.entity.transform, pose);
      Object.assign(bus.physics.previous, pose);
      bus.physics.body.setTranslation(pose, true);
      bus.physics.body.setRotation({ x: 0, y: dSin(yaw / 2), z: 0, w: dCos(yaw / 2) }, true);
      bus.physics.body.setEnabled(true);
      bus.entity.hidden = false;
      bus.entity.vehicle!.braced = false;
      w.vehicles!.autopilot.set(s.busId, this.busIntent);
      s.busLineAt = w.tick;
      // PO 2026-11-21: "Why is there a school bus coming out of nowhere?" Every run explains the infected bus; Dale's
      // personal beat follows when he is aboard.
      this.line('L9.bus.warning');
      if (s.roster.some(id => alive(w.entities.get(id)) && w.entities.get(id)!.civilian?.survivor?.key === 'dale')) {
        this.line('L9.bus.dale', 150);
        this.line('L9.bus.dale-beat', 330);
      }
      this.signal('bus-chase', s.busId);
    }
  }
  /** The bus telegraphs and rams the APC (capped, spaced), then falls back; a stalled ram ends at its timer. */
  private busRam(bus: NonNullable<ReturnType<NonNullable<SimWorld['vehicles']>['cars']['get']>>, ramAt: number): void {
    const s = this.state,
      w = this.w,
      car = this.car,
      p = car.entity.transform;
    if (
      s.busStoppedAt === null &&
      !ramAt &&
      !this.holding(car.entity.id) &&
      s.busRams < busRamCap &&
      w.tick - s.busHitAt >= 300 &&
      Math.max(bus.physics.speed, car.physics.speed) > 2 &&
      dist(bus.entity.transform, p) < Math.max(18, 42 - bus.physics.speed * 2) &&
      Math.abs(bus.entity.transform.z - p.z) < 8
    ) {
      s.busRamAt = w.tick + busTelegraphTicks;
      s.busRamZ = p.z;
      this.signal('bus-ram-windup', bus.entity.id);
      w.events.emit({
        type: 'vehicle.sound',
        tick: w.tick,
        sourceId: bus.entity.id,
        position: { x: bus.entity.transform.x, y: bus.entity.transform.y, z: bus.entity.transform.z },
        velocity: { x: bus.physics.forwardSpeed, z: 0 },
        rpm: 0,
        speed: bus.physics.speed,
        health: bus.entity.health.current / bus.entity.health.max,
        phase: 'horn',
      });
      // Reuse the pooled directional telegraph renderer for a broad red lane
      // on the road, aimed along the APC's current heading.
      w.events.emit({
        type: 'telegraph',
        tick: w.tick,
        sourceId: bus.entity.id,
        attackId: 0x4000_0000 + w.tick,
        special: 'alpha.charge',
        move: 'alpha.charge',
        duration: busTelegraphTicks / 60,
        target: { id: 1, x: p.x, z: p.z },
        area: { x: p.x, z: p.z, dx: dCos(p.yaw), dz: -dSin(p.yaw), radius: 2.5 },
      });
    } else if (ramAt && w.tick >= ramAt) {
      const lateral = Math.abs(p.z - (s.busRamZ ?? p.z));
      s.busRamAt = 0;
      s.busHitAt = w.tick;
      s.busRams++;
      let physicalContact = false;
      for (let i = 0; i < bus.physics.body.numColliders(); i++)
        for (let j = 0; j < car.physics.body.numColliders(); j++) {
          w.physics.world!.contactPair(bus.physics.body.collider(i), car.physics.body.collider(j), manifold => {
            if (Math.abs(manifold.normal().y) < 0.7 && manifold.numContacts() > 0) physicalContact = true;
          });
        }
      if (lateral > 4.5 || !physicalContact) {
        w.vehicles!.damage(s.busId, 600);
        // Brake after a missed ram. A sideways impulse here used to launch
        // the bus off the asphalt even when its steering followed the road.
        s.busStunUntil = w.tick + 180;
        this.signal('bus-ram-missed', bus.entity.id);
        if (bus.entity.health.current <= 0) {
          s.busStoppedAt = w.tick;
          w.vehicles!.autopilot.delete(s.busId);
          stopEngine(w, s.busId);
          this.signal('bus-wrecked', s.busId);
        }
      } else if (s.busRams <= busRamCap) {
        w.vehicles!.damage(car.entity.id, 40);
        this.signal('bus-ram', bus.entity.id);
      }
    }
  }
  updateConvoy(): void {
    const s = this.state,
      w = this.w;
    if (!s.evacuationDone) return;
    for (const id of s.trucks) {
      const truck = w.entities.get(id);
      if (!truck || truck.transform.z < -70) continue;
      truck.transform.z -= 5 / 60;
      if (w.tick % 6 === 0) emitEngine(w, id, 5);
    }
  }
  private evacuate(): void {
    const w = this.w,
      s = this.state,
      p = this.car.entity.transform;
    const inBay = p.x >= cfg.bay.x0 && p.x <= cfg.bay.x1 && Math.abs(p.z) <= cfg.bay.halfZ;
    // l9-evac-redesign: driving into the ring starts the hand-off at any speed (`holding` brakes the hull to a scripted stop, no hunting
    // for a stop speed); a stop anywhere else in the bay starts it too. The hatch opens for the countdown.
    if (
      s.evacuationAt === null &&
      (dist(p, cfg.evacuation) < cfg.evacuation.radius || (inBay && this.car.physics.speed < 1)) &&
      w.vehicles!.active === this.car.entity.id
    ) {
      s.evacuationAt = w.tick;
      s.hatchOpen = true;
      this.checkpoint('evac-point');
      this.signal('evacuation-started');
    }
    if (s.evacuationAt === null) return;
    if (s.evacuationDone) {
      this.walkers(w.tick - s.evacuationAt);
      return;
    }
    this.evac.progress = Math.max(this.evac.progress, w.tick - s.evacuationAt);
    for (const id of s.evacuated) if (!this.evac.saved.includes(id)) this.evac.saved.push(id);
    this.keepSaved();
    const passengers = this.car.entity.vehicle!.passengers ?? [];
    // Defence completion ends the clear-door wait; release the remaining passengers at the existing stagger.
    // A courier at the open hatch at or below half health ends the wait at once: with the crew inside, the pack bit her instead and
    // the W-only probe looped 12 deaths (each reloads evac-point and restarts the hold).
    const waited = w.tick - s.evacuationAt,
      courier = w.entities.get(1)!,
      hurt = courier.health.current <= courier.health.max * cfg.evacuation.releaseCourierHp;
    // A dense crowd can make every ordinary disembark slot fail its clearance
    // test. After the same ten-second grace window, stage a real stand-up/exit
    // animation to the nearest clear point beside the passenger door.
    if (waited >= cfg.evacuation.fallbackTicks) this.forceDisembark(passengers);
    if (w.tick % 45 === 0 && (this.doorThreats() === 0 || hurt || !this.waiting())) {
      const next = passengers.find(
        p => p.id !== s.samId && alive(w.entities.get(p.id)) && !w.entities.get(p.id)?.companion && p.phase === 'seated',
      );
      if (next && w.vehicles!.disembarkPassenger(this.car.entity.id, next.id)) s.evacuating.push(next.id);
    }
    this.walkers(waited);
    const living = s.roster.filter(id => id !== s.samId && alive(w.entities.get(id)));
    if (s.living !== undefined && living.length < s.living) {
      const gone = s.roster.find(
        id =>
          id !== s.samId &&
          !alive(w.entities.get(id)) &&
          !s.evacuated.includes(id) &&
          w.entities.get(id)?.civilian?.survivor?.key !== s.lost?.key,
      );
      const key = w.entities.get(gone ?? -1)?.civilian?.survivor?.key ?? 'a survivor';
      s.lost = { key, at: w.tick };
      this.signal('survivor-lost', gone);
    }
    s.living = living.length;
    const corgi = [...w.entities.iterate()].find(e => e.companion);
    const rosaWaiting = s.roster.some(id => {
      const e = w.entities.get(id);
      return alive(e) && e.civilian?.survivor?.key === 'rosa' && !s.hugDone;
    });
    if (corgi && corgi.passengerOf === undefined && !rosaWaiting) {
      if (corgi.contactExempt !== undefined) {
        delete corgi.contactExempt;
        delete corgi.companion!.transitionUntil;
        corgi.transform.y = 0.3;
      }
      corgi.companion!.transitionUntil = w.tick + 2;
      const door = w.vehicles!.passengerDoor(this.car.entity.id);
      w.followers.move(corgi, door, 2.5, corgi.companion!, 0.15);
      w.vehicles!.boardPassenger(this.car.entity.id, corgi.id, this.doorReach(corgi, door));
    }
    const dogAboard = !corgi || this.car.entity.vehicle!.passengers?.some(p => p.id === corgi.id && p.phase === 'seated');
    const research = w.entities.get(s.samId);
    if (alive(research) && research.passengerOf !== this.car.entity.id) {
      w.followers.move(research, w.vehicles!.passengerDoor(this.car.entity.id), 3, research.civilian!, 0.2);
      w.vehicles!.boardPassenger(this.car.entity.id, research.id, this.doorReach(research, w.vehicles!.passengerDoor(this.car.entity.id)));
    }
    const researchAboard = !alive(research) || this.car.entity.vehicle!.passengers?.some(p => p.id === research.id && p.phase === 'seated');
    // l9-evac-redesign: the countdown is the whole hold. At zero the gate opens whatever happened: anyone still seated hands over to the
    // trucks through the APC's rear door, walkers finish their walk visibly (walkers()), and the corgi and Sam climb in at once.
    if (w.tick - s.evacuationAt >= cfg.evacuation.defendTicks) {
      if (!dogAboard || !researchAboard || living.some(id => !s.evacuated.includes(id))) this.release(corgi);
      s.evacuationDone = true;
      s.boostUntil = w.tick + 420;
      this.line('L9.sam-stays');
      this.rebuild();
      this.signal('evacuation-complete');
      // A bridge retry restarts on the authored bridge-start pose (safeBridgeStart), so the checkpoint records that pose.
      this.checkpoint('bridge', { x: cfg.bridgeStart.x, z: cfg.bridgeStart.z });
    }
  }
  /** Countdown over: nobody holds the gate. Seated evacuees transfer to their truck, the corgi and Sam board the APC immediately. */
  /** A dense crowd can fail every ordinary disembark slot: stage a real stand-up/exit to the nearest clear point beside the door. */
  private forceDisembark(passengers: NonNullable<NonNullable<EntitySnapshot['vehicle']>['passengers']>): void {
    const w = this.w,
      s = this.state;
    for (const id of s.roster) {
      const actor = w.entities.get(id);
      if (id === s.samId || !alive(actor) || s.evacuated.includes(id)) continue;
      if (actor.passengerOf !== this.car.entity.id) {
        if (actor.passengerOf !== undefined && s.trucks.includes(actor.passengerOf)) s.evacuated.push(id);
        else if (!s.evacuating.includes(id)) s.evacuating.push(id);
        continue;
      }
      const passenger = passengers.find(row => row.id === id);
      if (!passenger || passenger.phase !== 'seated') continue;
      const door = w.vehicles!.passengerDoor(this.car.entity.id),
        truck = s.trucks
          .map(tid => w.entities.get(tid)!)
          .reduce((best, candidate) =>
            dist(candidate.transform, actor.transform) < dist(best.transform, actor.transform) ? candidate : best,
          );
      const angle = dAtan2(truck.transform.z - door.z, truck.transform.x - door.x),
        offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, Math.PI];
      let exit: { x: number; z: number } | undefined;
      for (const radius of [1.6, 2.4, 3.2, 4.2])
        for (const offset of offsets) {
          const spot = { x: door.x + dCos(angle + offset) * radius, z: door.z + dSin(angle + offset) * radius };
          if (
            !exit &&
            w.infected!.nav.clear(spot.x, spot.z, 0.5) &&
            w.solids.clear({ ...spot, y: actor.transform.y }, 0.35, id, false) &&
            ![...w.entities.iterate()].some(
              other =>
                other.id !== id &&
                !other.hidden &&
                other.health.current > 0 &&
                (other.civilian || other.survivor) &&
                dist(other.transform, spot) < 1.1,
            )
          )
            exit = spot;
        }
      if (!exit) continue;
      passenger.phase = 'exit';
      passenger.side = 1;
      passenger.started = w.tick;
      passenger.from = { ...actor.transform };
      passenger.to = { ...exit, y: actor.transform.y, yaw: this.car.entity.transform.yaw };
      if (!s.evacuating.includes(id)) s.evacuating.push(id);
    }
  }
  private release(corgi: EntitySnapshot | undefined): void {
    const w = this.w,
      s = this.state,
      car = this.car,
      vehicle = car.entity.vehicle!;
    for (const id of s.roster) {
      const e = w.entities.get(id);
      if (id === s.samId || !alive(e) || s.evacuated.includes(id) || e.passengerOf !== car.entity.id) continue;
      vehicle.passengers = (vehicle.passengers ?? []).filter(p => p.id !== id);
      this.toTruck(e);
    }
    if (!s.hugDone) {
      s.hugDone = true;
      const rosa = s.roster.map(id => w.entities.get(id)).find(e => e?.civilian?.survivor?.key === 'rosa');
      if (rosa?.civilian?.story?.clip === 'npc-hug') rosa.civilian.story = null;
    }
    if (corgi && corgi.passengerOf === undefined) {
      delete corgi.contactExempt;
      delete corgi.companion!.transitionUntil;
      corgi.transform.y = 0.3;
      w.vehicles!.boardPassenger(car.entity.id, corgi.id, Infinity);
    }
    const research = w.entities.get(s.samId);
    if (alive(research) && research.passengerOf === undefined) w.vehicles!.boardPassenger(car.entity.id, research.id, Infinity);
  }
  /** Evacuees on foot walk to the truck row and sit in (also after the gate opened: a late walker finishes visibly, never teleports). */
  private walkers(waited: number): void {
    const w = this.w,
      s = this.state;
    for (const id of s.evacuating) {
      const e = w.entities.get(id);
      if (!alive(e) || e.passengerOf || s.evacuated.includes(id)) continue;
      if (e.civilian?.survivor?.key === 'rosa' && !s.hugDone && !this.hugCorgi(e)) continue;
      const slot = s.roster.filter(other => other !== s.samId).indexOf(id);
      // The bus can push the camp wreck into the eastern boarding lane.
      // Use the clear side of the actual truck, outside its body/nav margin;
      // routing to the blocked side only reaches a nearby cell and circles.
      // An APC parked in the truck lane covered the slot (and its 5 m fallback): Mia had no route and the evacuation never
      // finished. Try the slot, its fallback, then the far side of each truck, and take the first open spot.
      const base = { x: cfg.evacuation.truckX + (slot % 3) * 9 + 2.5, z: cfg.evacuation.truckZ + 1 + Math.floor(slot / 3) * 1.1 };
      const spots = [
        base,
        { x: base.x - 5, z: base.z },
        ...[0, 1, 2].flatMap(i => [
          { x: cfg.evacuation.truckX + i * 9 + 2.5, z: cfg.evacuation.truckZ - 1.5 },
          { x: cfg.evacuation.truckX + i * 9 - 2.5, z: cfg.evacuation.truckZ - 1.5 },
        ]),
      ];
      const open = (p: { x: number; z: number }) =>
        w.infected!.nav.clear(p.x, p.z, 0.5) && w.solids.clear({ ...p, y: e.transform.y }, 0.35, e.id, false);
      const usable = spots.filter(open),
        skip = this.spotSkip.get(id) ?? 0;
      const cached = this.truckApproach.get(id);
      const nearest =
        waited >= cfg.evacuation.doorWaitTicks && usable.length > 0 && (cached !== undefined || s.truckEntering[id] === undefined);
      // Lock the closest clear lane after defence. Indexing a filtered list
      // changes the destination when the bus moves a wreck into another slot.
      let target = nearest
        ? cached && open(cached)
          ? cached
          : usable.reduce((best, spot) => (dist(e.transform, spot) < dist(e.transform, best) ? spot : best))
        : usable.length
          ? usable[skip % usable.length]
          : base;
      if (nearest && target !== cached) {
        this.truckApproach.set(id, target);
        e.civilian!.path.length = 0;
        e.civilian!.goal = -1;
        e.civilian!.pathIndex = 0;
      }
      e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
      if (e.civilian!.survivor) e.civilian!.survivor!.mode = 'hidden';
      // After ten seconds of post-defense routing, visibly walk the remaining
      // survivor to the nearest clear boarding point. This is a movement beat,
      // not a relocation: the actor remains alive, targetable, and in the world.
      const fallback = (s.fallbackBoarding ??= {})[id];
      let usingFallback = false;
      if (waited >= cfg.evacuation.fallbackTicks) {
        usingFallback = true;
        target = this.fallbackWalk(e, id, fallback, usable, target);
      }
      // The far truck sits beyond the bridge-gate wall end: from an APC parked north of the bay the walk
      // around it exceeds the default 1600-node search (r27-l9apc, --zero run: Okafor stood forever).
      const before = { x: e.transform.x, z: e.transform.z };
      // Boarding is only valid while the survivor remains beside the truck.
      // Combat knockdowns and body pushes can interrupt the 45-tick sit-down
      // animation; retaining the timestamp in that case strands the survivor
      // because the movement code below treats them as already arrived.
      const boardingRange = usingFallback ? 4 : 1.2;
      if (s.truckEntering[id] !== undefined && dist(e.transform, target) >= boardingRange) {
        delete s.truckEntering[id];
        if (e.civilian!.story?.clip === 'npc-sit-down') e.civilian!.story = null;
      }
      const approaching = s.truckEntering[id] === undefined;
      // A shortcut stop can disembark west of the closed gate and its side
      // fence. Approach the open end before turning east toward the trucks.
      const approach =
        e.transform.x < cfg.gate.x + 1 && target.x > cfg.gate.x && e.transform.z < 15 ? { x: cfg.gate.x - 3, z: 16 } : target;
      const moved = approaching && !usingFallback && w.followers.move(e, approach, cfg.evacuation.runMs, e.civilian!, 0.6, 8000);
      // A reachable nearby cell can still leave an evacuee stationary short of the truck.
      if (approaching && !usingFallback && (!moved || (dist(e.transform, target) >= 1.2 && dist(e.transform, before) < 0.001))) {
        // No route to this spot for 1.5 s: take the next open one.
        const failed = (this.spotFail.get(id) ?? 0) + 1;
        this.spotFail.set(id, failed);
        if (failed >= 90) {
          this.spotFail.set(id, 0);
          this.spotSkip.set(id, skip + 1);
          if (usable.length) this.truckApproach.set(id, usable[(skip + 1) % usable.length]);
          // Crowd pushes can strand the actor away from its cached corridor.
          // A new boarding approach needs a route from the current position.
          e.civilian!.path.length = 0;
          e.civilian!.goal = -1;
          e.civilian!.pathIndex = 0;
        }
      } else this.spotFail.set(id, 0);
      w.spatial.set(id, e.transform.x, e.transform.z);
      if (dist(e.transform, target) < boardingRange) {
        s.truckEntering[id] ??= w.tick;
        e.civilian!.story = { clip: 'npc-sit-down', start: s.truckEntering[id] };
        if (usingFallback && dist(e.transform, target) >= 1.2) {
          const dx = target.x - e.transform.x,
            dz = target.z - e.transform.z,
            length = dHypot(dx, dz),
            step = Math.min(length, 4 / 45);
          if (length) {
            w.solids.wrote(e, 'npc.move');
            e.transform.x += (dx / length) * step;
            e.transform.z += (dz / length) * step;
            e.transform.yaw = dAtan2(dz, dx);
            w.spatial.set(id, e.transform.x, e.transform.z);
          }
        }
        if (w.tick - s.truckEntering[id] < 45) continue;
        s.evacuated.push(id);
        seatHidden(
          w,
          e,
          s.trucks.reduce((best, truck) =>
            dist(w.entities.get(truck)!.transform, e.transform) < dist(w.entities.get(best)!.transform, e.transform) ? truck : best,
          ),
        );
        this.signal('survivor-evacuated', id);
        if (e.civilian?.survivor?.key === 'okafor') this.line('L9.okafor');
      }
    }
  }
  /** Put survivors that were already at the trucks before a reload back there (hidden in the truck, out of the APC). */
  /** After ten seconds of post-defence routing the survivor visibly walks to the nearest reachable clear boarding point. */
  private fallbackWalk(
    e: EntitySnapshot,
    id: number,
    fallback: { x: number; z: number } | undefined,
    usable: { x: number; z: number }[],
    target: { x: number; z: number },
  ): { x: number; z: number } {
    const w = this.w,
      s = this.state;
    let rescueTarget = fallback;
    if (!rescueTarget) {
      const nav = w.infected!.nav,
        from = nav.nearestCell(e.transform.x, e.transform.z, 0.5);
      const routeLength = (spot: { x: number; z: number }) => {
        const path: number[] = [];
        return from >= 0 && nav.reachPath(from, spot, path, Infinity) ? path.length : Infinity;
      };
      const reachable = usable.map(spot => ({ spot, length: routeLength(spot) })).filter(item => Number.isFinite(item.length));
      rescueTarget = reachable.length
        ? reachable.reduce((best, item) => (item.length < best.length ? item : best)).spot
        : usable
            .filter(spot => w.infected!.nav.visible(e.transform, spot, 0.45))
            .reduce((best, spot) => (dist(e.transform, spot) < dist(e.transform, best) ? spot : best), target);
      s.fallbackBoarding![id] = rescueTarget;
    }
    const dx = rescueTarget.x - e.transform.x,
      dz = rescueTarget.z - e.transform.z,
      remaining = dHypot(dx, dz);
    e.hidden = false;
    delete e.passengerOf;
    if (remaining >= 1.2) {
      e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
      w.followers.move(e, rescueTarget, 7, e.civilian!, 0.6, 8000);
    }
    this.spotFail.set(id, 0);
    return rescueTarget;
  }
  /** A seated APC evacuee moves straight into its truck (slot by roster order). */
  private toTruck(e: EntitySnapshot): void {
    const s = this.state,
      slot = s.roster.filter(other => other !== s.samId).indexOf(e.id);
    seatHidden(this.w, e, s.trucks[Math.max(0, slot) % 3]);
    s.evacuated.push(e.id);
    s.evacuating = s.evacuating.filter(other => other !== e.id);
    this.signal('survivor-evacuated', e.id);
  }
  private keepSaved(): void {
    const w = this.w,
      s = this.state;
    if (!this.evac.reapply.length) return;
    const vehicle = this.car.entity.vehicle!,
      seatedIds = new Set(this.evac.reapply);
    this.evac.reapply = [];
    for (const id of seatedIds) {
      const e = w.entities.get(id);
      if (!alive(e) || s.evacuated.includes(id)) continue;
      vehicle.passengers = (vehicle.passengers ?? []).filter(p => p.id !== id);
      this.toTruck(e);
    }
  }
  /**
   * A diagonally parked APC puts the passenger door inside the hull's nav margin, so a companion routed to it
   * halts on the nearest clear cell, 1.3 to 3 m out, just beyond the default 1.2 m / 0.7 m boarding radius, and the evacuation
   * never completes. A companion standing on the outer side of the door (farther from the hull centre than the door) within
   * 2 m may board; one beyond or across the hull may not.
   */
  private doorReach(e: EntitySnapshot, door: { x: number; z: number }): number | undefined {
    const c = this.car.entity.transform;
    const outside = dHypot(e.transform.x - c.x, e.transform.z - c.z) >= dHypot(door.x - c.x, door.z - c.z);
    return outside ? 2 : undefined;
  }
  private hugCorgi(rosa: EntitySnapshot): boolean {
    const w = this.w,
      s = this.state,
      corgi = [...w.entities.iterate()].find(e => e.companion);
    if (!corgi) {
      s.hugDone = true;
      return true;
    }
    // An unstarted goodbye cannot hold the evacuation after defence. Crowds
    // can keep the pair apart even when both positions are clear.
    // l9-evac-redesign: the goodbye is a quiet beat; with infected closing in she runs for the trucks instead.
    const pressed =
      s.hugAt === null &&
      w.infected!.active.some(i => i.health.current > 0 && !i.hidden && dist(i.transform, rosa.transform) < cfg.evacuation.hugClearM);
    if (s.hugAt === null && s.evacuationAt !== null && (pressed || w.tick - s.evacuationAt >= cfg.evacuation.fallbackTicks)) {
      s.hugDone = true;
      rosa.civilian!.story = null;
      delete corgi.contactExempt;
      delete corgi.companion!.transitionUntil;
      return true;
    }
    // Rosa can already be beside the rear entry when the dog's exit ends.
    // Their shared embrace space must be exempt during disembarking too.
    corgi.contactExempt = rosa.id;
    if (corgi.passengerOf) {
      w.vehicles!.disembarkPassenger(this.car.entity.id, corgi.id);
      return false;
    }
    const p = this.car.entity.transform,
      c = dCos(p.yaw),
      side = dSin(p.yaw),
      nav = w.infected!.nav;
    const clear = (spot: NonNullable<L9DrivingState['hugSpot']>) =>
      nav.clear(spot.x, spot.z, 0.35) &&
      nav.clear(spot.dogX, spot.dogZ, 0.9) &&
      w.solids.clear({ ...spot, y: 0.7 }, 0.35, rosa.id, false) &&
      w.solids.clear({ x: spot.dogX, z: spot.dogZ, y: 0.3 }, 0.9, corgi.id, false);
    if (s.hugAt === null && s.hugSpot && !clear(s.hugSpot)) delete s.hugSpot;
    if (!s.hugSpot) {
      // Prefer space beside Rosa: an APC against a barrier can separate two
      // individually clear points into different walking pockets.
      for (const radius of [0, 0.8, 1.6, 2.4]) {
        for (let i = 0; i < 8; i++) {
          const angle = (i * Math.PI) / 4;
          const x = rosa.transform.x + dCos(angle) * radius,
            z = rosa.transform.z + dSin(angle) * radius;
          const candidate = { x, z, dogX: x + 0.7, dogZ: z };
          if (clear(candidate)) {
            s.hugSpot = candidate;
            break;
          }
        }
        if (s.hugSpot) break;
      }
    }
    if (!s.hugSpot) {
      // A clear point across the hull can be unreachable from Rosa's exit.
      // Keep the paired goodbye on her side before trying the opposite side.
      const nearSide = (rosa.transform.x - p.x) * side + (rosa.transform.z - p.z) * c >= 0 ? 1 : -1;
      search: for (const sign of [nearSide, -nearSide])
        for (const along of [-1, -2, 0, 1])
          for (const across of [3.5, 4.5, 5.5]) {
            const x = p.x + c * along + side * across * sign,
              z = p.z - side * along + c * across * sign;
            const candidate = { x, z, dogX: x + side * 0.7 * sign, dogZ: z + c * 0.7 * sign };
            if (clear(candidate)) {
              s.hugSpot = candidate;
              break search;
            }
          }
    }
    const spot = s.hugSpot;
    if (!spot) return false;
    // They must enter each other's personal space before the authored lift.
    // Keep the same paired exemption through approach and embrace.
    corgi.contactExempt = rosa.id;
    corgi.companion!.transitionUntil = w.tick + 2;
    w.followers.move(rosa, spot, 2, rosa.civilian!, 0.4);
    if (s.hugAt === null) w.followers.move(corgi, { x: spot.dogX, z: spot.dogZ }, 2.5, corgi.companion!, 0.25);
    if (dist(rosa.transform, spot) > 0.8 || (s.hugAt === null && dist(corgi.transform, rosa.transform) > 1.2)) return false;
    s.hugAt ??= w.tick;
    rosa.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
    rosa.civilian!.story = { clip: 'npc-hug', start: s.hugAt };
    corgi.contactExempt = rosa.id;
    corgi.companion!.transitionUntil = w.tick + 2;
    const facing = rosa.transform.yaw;
    Object.assign(corgi.transform, {
      x: rosa.transform.x + dCos(facing) * 0.3,
      y: 1.05,
      z: rosa.transform.z - dSin(facing) * 0.3,
      yaw: facing + Math.PI / 2,
    });
    w.solids.wrote(corgi, 'l9.corgi-goodbye');
    w.spatial.set(corgi.id, corgi.transform.x, corgi.transform.z);
    if (w.tick - s.hugAt < 120) return false;
    s.hugDone = true;
    rosa.civilian!.story = null;
    corgi.transform.y = 0.3;
    delete corgi.contactExempt;
    delete corgi.companion!.transitionUntil;
    this.signal('corgi-goodbye', rosa.id);
    return true;
  }
  /** Reinforcements enter from beyond the largest driving frame, then run in. */
  private waves(): void {
    const w = this.w,
      s = this.state;
    // No reinforcements while the evacuees wait inside for a clear door: with waves every 6 s the guards never cleared it
    // and the 45 s fallback walked them into the refilled pack (14 of 19 losses at 47-55 s). Waves resume once they are out.
    const handoff = s.evacuationAt !== null && !s.evacuationDone;
    // l9-evac-redesign: the hand-off gets two authored packs (handoffWaves), not a wave every 6 s for as long as the hold lasts.
    let size = 8;
    if (handoff) {
      const due = handoffWaves.findIndex(wave => w.tick - s.evacuationAt! >= wave.at && s.nextWave <= s.evacuationAt! + wave.at);
      if (due < 0) return;
      size = handoffWaves[due].size;
      s.nextWave = s.evacuationAt! + handoffWaves[due].at + 1;
    } else if (w.tick < s.nextWave || !this.holding(this.car.entity.id)) return;
    const at = this.car.entity.transform,
      ai = w.infected!;
    for (let i = 0; i < size && ai.population.living + 1 < ai.population.cap && ai.pool.length; i++) {
      const angle = Math.PI + (i - 3.5) * 0.13,
        p = { x: at.x + dCos(angle) * 105, z: at.z + dSin(angle) * 105 },
        archetype = ['infected.sprinter', 'infected.dog', 'infected.runner', 'infected.armored'][i % 4];
      if (!w.chunks?.resident(p.x, p.z) || !ai.director.safe(archetype, p)) continue;
      const id = ai.spawn(archetype, p, { state: 'chase' });
      ai.pursueTarget(id, 1);
      pursueCrossingVehicle(w, id);
      s.waves.push(id);
    }
    if (!handoff) s.nextWave = w.tick + 360;
  }
  text(): string {
    const s = this.state,
      p = this.car.entity.transform,
      tick = this.w.tick;
    if (s.evacuationAt !== null && !s.evacuationDone) {
      // l9-evac-redesign: one line says what is happening, what to do and exactly how long: the gate countdown never stretches.
      const living = s.roster.filter(id => id !== s.samId && alive(this.w.entities.get(id))).length;
      const remaining = Math.max(0, cfg.evacuation.defendTicks - (tick - s.evacuationAt)),
        seconds = Math.ceil(remaining / 60);
      const filled = Math.ceil((remaining / cfg.evacuation.defendTicks) * 10),
        bar = `[${'■'.repeat(filled)}${'·'.repeat(10 - filled)}]`;
      const head = `Hold the bridgehead · gate opens in 0:${String(seconds).padStart(2, '0')} ${bar} · ${s.evacuated.length}/${living} survivors at the trucks`;
      const hint =
        this.w.vehicles!.active === this.car.entity.id
          ? 'shoot from the hatch · E climb out'
          : 'fight by the APC · E next to it to get back in';
      // r42-l9pin (r41-vqa P2-4: survivors died with no word on the HUD): name the loss for 4 s.
      if (s.lost && tick - s.lost.at < 240)
        return `${s.lost.key === 'a survivor' ? 'A survivor' : s.lost.key[0].toUpperCase() + s.lost.key.slice(1)} was bitten · ${head}`;
      if (s.busStoppedAt !== null && s.busStoppedAt >= s.evacuationAt && tick - s.busStoppedAt < busCalloutTicks)
        return `Guards stopped the infected bus at the gate · ${head}`;
      return `${head} · ${hint}`;
    }
    if (
      s.evacuationDone &&
      p.x < cfg.bridge.x &&
      l9Of(this.mission)?.state.phase === 'driving' &&
      this.w.vehicles!.active !== this.car.entity.id
    )
      return 'Gate open · get back in the APC (E next to it)';
    if (s.stallAt !== null && !s.restarted) {
      const remaining = Math.max(0, stallTicks - tick + s.stallAt),
        seconds = Math.ceil(remaining / 60),
        filled = Math.ceil((remaining / stallTicks) * 10);
      const bar = `[${'■'.repeat(filled)}${'·'.repeat(10 - filled)}]`;
      return `Engine stalled — hold out (0:${String(seconds).padStart(2, '0')}) ${bar} · ${w1(this.w)}`;
    }
    if ((s.busRamAt ?? 0) > tick && !this.holding(this.car.entity.id))
      return `School bus lining up a ram · dodge now! ${Math.ceil(((s.busRamAt ?? tick) - tick) / 60)} s`;
    if (s.stallAt !== null && s.restarted && tick - s.stallAt < stallTicks + 180)
      return this.w.vehicles!.active === this.car.entity.id
        ? 'Engine restarted — drive! (W)'
        : 'Engine restarted — back in the APC (E at the door)';
    const alphas = s.setPieces?.alphas ?? [];
    if (alphas.some(a => a.phase === 'hull') && !this.holding(this.car.entity.id))
      return 'Leaper on the hull · swerve hard or handbrake (Space) to throw it off';
    if (this.car.entity.vehicle!.attached.length && !this.holding(this.car.entity.id))
      return 'Shake off boarders · swerve or handbrake (Space) while moving';
    if (
      alphas.some(a => a.role === 'thrower' && (a.phase === 'throw' || (a.phase === 'cool' && a.uses < 4))) &&
      !this.holding(this.car.entity.id)
    )
      return 'Thrower ahead · dodge the debris or smash through';
    if (s.evacuationDone) return p.x < cfg.bridge.x ? 'Gate open · drive onto the bridge' : 'Drive onto the bridge';
    if (s.tankerFuseAt !== null && !s.tankerExploded && dist(p, cfg.tanker) < 30)
      return `Get clear of the tanker · ${Math.max(0, Math.ceil((s.tankerFuseAt - tick) / 60))} s`;
    if (s.fireAt !== null && !s.fireIds.length && dist(p, cfg.fire) < 70)
      return `Cross the fire line · ${Math.max(0, Math.ceil((cfg.fire.closeTicks - tick + s.fireAt) / 60))} s`;
    if (dist(p, cfg.repair) < 15) return `Hold E to repair from the hatch · ${Math.round((s.repairTicks / cfg.repair.ticks) * 100)}%`;
    if (p.x > cfg.gate.x - 12) return 'Drive into the evacuation bay';
    if (this.boosting(this.car.entity.id)) return 'Boost · open road, floor it';
    if (s.gateAt !== null)
      return `Reach the evacuation gate · ${s.gateClosed ? 'Gate shut · ram the side fence' : `${Math.max(0, Math.ceil(cfg.gate.seconds - (tick - s.gateAt) / 60))} s`}`;
    return 'Drive to the evacuation point';
  }
  /** After the seam restored (and rebased, `l9DrivingTicks`) the state: the evacuation fail-forward ledger. */
  restore(): void {
    const s = this.state;
    if (s.evacuationAt !== null && !s.evacuationDone) {
      // A death at the evacuation checkpoint. The 1st reload starts the hold over; from the 2nd on it keeps the progress (fail forward).
      const deaths = this.evac.deaths + 1;
      if (deaths >= 2) {
        s.evacuationAt -= Math.min(this.evac.progress, cfg.evacuation.capTicks + cfg.evacuation.defendTicks);
        this.evac.deaths = deaths;
        this.evac.reapply = [...this.evac.saved];
      } else this.evac = { ...freshEvacLedger(), deaths, reapply: this.evac.reapply };
    } else this.evac = { ...freshEvacLedger(), reapply: this.evac.reapply };
    if (s.setPieces) this.setPieces.restore(s.setPieces);
  }
}

function freshEvacLedger(): { deaths: number; progress: number; saved: number[]; reapply: number[] } {
  return { deaths: 0, progress: 0, saved: [], reapply: [] };
}

/** Test-only seam: the same LevelNineDriving typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelNineDriving) => target as unknown as { busIntent: LevelNineDriving['busIntent'] };
