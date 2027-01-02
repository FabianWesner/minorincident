import { derivePopulationPolicy } from '../../sim/level/worldFlags';
import { Boarding, boardingTicks, type BoardingState } from '../../sim/vehicles/Boarding';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { l9Course as cfg, l9Population, l9SetPieceTuning } from './data';
import { survivorRoster } from '../../data/survivorRoster';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import { updateAlly } from '../../sim/outbreak/Allies';
import { allyState, isHealthySurvivor } from '../../sim/npc/types';
import { emitEngine } from '../../sim/vehicles/EngineSound';
import type { Mission } from '../../sim/missions/Mission';
import type { EntitySnapshot } from '../../sim/world/types';
import type { DriveIntent } from '../../sim/vehicles/VehicleBody';
import type { Car } from '../../sim/vehicles/types';
import { pursueCrossingVehicle } from './LevelNineEncounters';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { clearThreat } from '../../sim/missions/Respawn';
import { LevelNineSetPieces, emptySetPieces, setPieceTicks, type L9SetPieceState } from './LevelNineSetPieces';
import { tickFields } from '../../core/ticks';
import { crossing } from '../../content/districts/crossing';
import { dist } from '../../core/maths';
import { l9Of } from './access';
import { dAtan2, dSin, dCos, dHypot } from '../../core/deterministicMath';
import { spawnSetPieces, seat, coverDoor, breakFree, course, waves } from './driving/course';
import type { MegaGlimpse } from './driving/glimpse';
import { busRoadTarget, bus, warmBus } from './driving/bus';
import { train, type TrainHit } from './driving/train';
import { evacuate, publishSeparation } from './driving/evacuation';
import { megaAlphaHp } from '../../data/megaAlpha';

export interface L9DrivingState {
  prepared: boolean;
  roster: number[];
  samId: number;
  megaId: number;
  soldiers: number[];
  trucks: number[];
  /** The first glimpse of the Mega, between two lorries (driving/glimpse.ts). */
  glimpse?: MegaGlimpse;
  megaSightings?: number[];
  megaSighting?: { index: number; startedAt: number; /** It crosses from the other edge of the road: a wall stands on this one. */ mirrored?: true };
  boardersCalled: boolean;
  route: string | null;
  checkpoints: string[];
  /** The APC crossed the railway (the drive-through mid-crossing checkpoint). */
  railCrossed?: boolean;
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
  /** Evacuees on foot boarding the trucks (the boarding service's state; truckBoarding). */
  walk?: BoardingState;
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
  /** l9-train: every hit the burning train dealt (APC, other vehicles, the courier on foot). */
  trainHits?: TrainHit[];
}
/** Tick fields of the crossing state (`repairTicks` is a duration). */
export const l9DrivingTicks = tickFields<L9DrivingState>({
  glimpse: { obj: { startedAt: 'tick' } },
  megaSighting: { obj: { startedAt: 'tick' } },
  gateAt: 'tick',
  evacuationAt: 'tick',
  hugAt: 'tick',
  walk: { obj: boardingTicks },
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
  trainHits: { each: { obj: { at: 'tick' } } },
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
export const busRamCap = 3;
export const busTelegraphTicks = 90;
/**
 * l9-evac-redesign (PO 2026-11-30) + l9-fun-drive (PO 2026-12-16 "no forced stop"): the bridgehead hand-off is a short drop-off
 * (`defendTicks`, 3 s): the APC stops in the bay with the hatch shut, the survivors jump out and run to the trucks under the guard line,
 * the guards stop the chasing bus at the gate, and the bridge gate opens. Whoever is still seated transfers through the rear door.
 */
/** Departing evacuation trucks (military truck footprint, metres) and the clear strip they need ahead of the nose. */
const convoyTruck = { halfX: 1.43, halfZ: 3.46, lookM: 1.2, gapM: 0.3 } as const;
const busCalloutTicks = 240;
/** The chasing bus brakes this far before the evacuation gate once the hand-off has started. */
export const busGateStopM = 14;

/** L9's physical road challenges, exposed hatch defense and visible bridgehead handoff. */
export class LevelNineDriving {
  /** The pursuing bus has its own authored asphalt route; APC shortcuts never steer it off the road. */
  readonly busRoad = crossing.routes.find(route => route.id === 'road')!.points;
  private readonly rampHandles: number[] = [];
  readonly setPieces: LevelNineSetPieces;
  constructor(readonly mission: Mission) {
    this.setPieces = new LevelNineSetPieces(
      mission.world,
      () => l9Of(this.mission)!.state.carId,
      () => this.state.route,
      (name, actorId) => this.signal(name, actorId),
    );
  }
  get w() {
    return this.mission.world;
  }
  get state(): L9DrivingState {
    return (l9Of(this.mission)!.state.driving ??= emptyDriving());
  }
  get car() {
    return this.w.systems.vehicles!.cars.get(l9Of(this.mission)!.state.carId)!;
  }
  signal(name: string, actorId?: number) {
    this.w.events.emit({ type: 'mission.signal', tick: this.w.tick, name: `l9.${name}`, ...(actorId === undefined ? {} : { actorId }) });
  }
  line(id: string, delay = 0): void {
    this.state.lines.push({ id, at: this.w.tick + delay });
  }
  checkpoint(id: string, anchor?: { x: number; z: number }): void {
    if (
      this.w.entities.get(1)!.health.current > 0 &&
      this.w.systems.vehicles!.active === l9Of(this.mission)!.state.carId &&
      !this.state.checkpoints.includes(id)
    ) {
      this.state.checkpoints.push(id);
      this.mission.checkpoint(id, anchor);
    }
  }
  prepare(): void {
    const s = this.state,
      w = this.w;
    w.systems.npcs!.setAmbient(0);
    const civilians = w.systems.npcs!.civilians,
      existingOutbreak = civilians.outbreak;
    const outbreak = (civilians.outbreak ??= new Outbreak(w, { refuges: [] }));
    l9Of(this.mission)!.populationCap = existingOutbreak ? l9Population.existingOutbreakCap : w.systems.infected!.population.levelCap;
    derivePopulationPolicy(w);
    w.systems.infected!.configureHumanBrain(outbreak.humans);
    w.systems.npcs!.companion.forceSafe = true;
    if (s.prepared) {
      this.rebuild();
      return;
    }
    s.prepared = true;
    const vehicle = this.car.entity.vehicle!;
    const nav = w.systems.infected!.nav,
      warmCell = nav.nearestCell(this.car.entity.transform.x, this.car.entity.transform.z, 0.35);
    if (warmCell < 0) throw new Error('L9 cast needs resident entry navigation');
    const warm = { x: nav.x(warmCell), z: nav.z(warmCell) };
    // Standalone level starts use the surviving campaign keys; transferred occupants keep their identities and losses from the zoo.
    if (!w.systems.progression?.campaign?.transport)
      for (const [slot, def] of survivorRoster.entries()) {
        if (!(w.systems.progression?.campaign?.survivors ?? survivorRoster.map(r => r.key)).includes(def.key)) continue;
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
        seat(this, e);
      }
    s.roster = (vehicle.passengers ?? []).map(p => p.id).filter(id => !!w.entities.get(id)?.civilian);
    s.samId =
      s.roster.find(
        id => isHealthySurvivor(w.entities.get(id)) && ['sam', 'reyes'].includes(w.entities.get(id)?.civilian?.survivor?.key ?? ''),
      ) ?? 0;
    s.megaId = w.systems.infected!.spawn('infected.alpha', { x: -430, z: 0 }, { state: 'chase', variant: 'inf.mega-alpha', offNav: true });
    const mega = w.entities.get(s.megaId)!;
    mega.hidden = true;
    mega.infected!.hidden = true;
    delete mega.infected!.alphaType;
    mega.attachedTo = this.car.entity.id;
    mega.health.current = mega.health.max = megaAlphaHp;
    w.spatial.delete(mega.id);
    warmBus(this);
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
    spawnSetPieces(this);
    this.rebuild();
  }
  /** Restored native fixtures share the ordinary entity state and checkpoint. */
  rebuild(): void {
    const w = this.w,
      s = this.state;
    publishSeparation(this);
    this.car.physics.enableTransportShell();
    w.systems.vehicles!.cars.get(s.busId)?.physics.enableTransportShell();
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
    w.systems.interactables!.unblock(s.gateId);
    w.systems.interactables!.unblock(s.bridgeGateId);
    const gate = w.entities.get(s.gateId),
      bridgeGate = w.entities.get(s.bridgeGateId);
    if (gate) gate.health.current = s.gateClosed ? 1 : 0;
    if (bridgeGate) bridgeGate.health.current = s.evacuationDone ? 0 : 1;
    if (s.gateClosed)
      w.systems.interactables!.block(s.gateId, { x: cfg.gate.x, y: 0.8, z: 0, halfX: 0.25, halfY: 0.8, halfZ: cfg.gate.halfZ });
    if (!s.evacuationDone)
      w.systems.interactables!.block(s.bridgeGateId, {
        x: cfg.bridgeGate.x,
        y: 1,
        z: 0,
        halfX: 0.35,
        halfY: 1,
        halfZ: cfg.bridgeGate.halfZ,
      });
    for (const id of s.trucks) {
      w.systems.interactables!.unblock(id);
      const truck = w.entities.get(id);
      if (truck && !s.evacuationDone)
        w.systems.interactables!.block(id, { x: truck.transform.x, z: truck.transform.z, y: 0.9, halfX: 1.429, halfY: 0.9, halfZ: 3.464 });
    }
    w.systems.interactables!.unblock(s.tankerId);
    if (!s.tankerExploded)
      w.systems.interactables!.block(s.tankerId, { ...cfg.tanker, y: 1, halfX: 1.4, halfY: 1, halfZ: 4, entityId: s.tankerId });
    if (s.busId && s.busLineAt === null) {
      const bus = w.systems.vehicles!.cars.get(s.busId);
      if (bus) {
        bus.physics.body.setEnabled(false);
        bus.entity.hidden = true;
      }
    } else if (s.busId && s.busStoppedAt === null) w.systems.vehicles!.autopilot.set(s.busId, this.busIntent);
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
      if (!w.systems.infected!.nav.clear(x, z, r) || !w.solids.clear({ x, y: p.y, z }, r, car.entity.id, bodies)) return false;
    }
    return true;
  }
  /**
   * r30-l9bridge (P2 "the APC starts nose-to-tail behind the school bus inside a horde"): the `bridge` snapshot is taken where the
   * player happened to park in the bay, with the chasing bus alongside. A retry (`always`) or a resume whose lane is blocked puts the
   * APC on the authored bridge-start pose (clear lane east to the deck), sets the bus back 40-60 m on the approach road and lets
   * nearby infected lose the courier for the usual respawn delay. No infected stat or count changes.
   */
  /** Put a vehicle at rest on a pose (respawn and QA staging). */
  placeVehicle(c: Pick<Car, 'entity' | 'physics'>, x: number, z: number, yaw: number): void {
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
    this.w.spatial.set(c.entity.id, x, z);
  }
  safeBridgeStart(always: boolean): void {
    const s = this.state,
      w = this.w;
    if (!s.evacuationDone || l9Of(this.mission)!.state.phase !== 'driving') return;
    const car = this.car,
      p = car.entity.transform,
      a = cfg.bridgeStart;
    if (p.x >= cfg.bridge.x) return;
    const bus = s.busId ? w.systems.vehicles!.cars.get(s.busId) : undefined;
    const busNear = !!bus && !bus.entity.hidden && dHypot(bus.entity.transform.x - p.x, bus.entity.transform.z - p.z) < 18;
    if (!always && !busNear && this.laneClear()) return;
    const place = (c: { entity: EntitySnapshot; physics: typeof car.physics }, x: number, z: number, yaw: number) =>
      this.placeVehicle(c, x, z, yaw);
    if (bus) {
      let spot: { x: number; z: number } | null = null;
      for (const behind of a.busBehindM)
        for (const z of a.busZ) {
          const x = a.x - behind;
          if (
            !spot &&
            w.systems.chunks?.resident(x, z) &&
            w.systems.infected!.nav.clear(x, z, 3) &&
            w.solids.clear({ x, y: 0.7, z }, 3, bus.entity.id)
          )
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
  recoveryAt: number[] = [];
  lastRecovery = 0;
  /**
   * r39-markers (r38-vqa P2-2: 'APC stood still for 53 s, nose on a jersey barrier, school bus behind it, two leapers on the hull; the
   * stuck recovery did not reverse it out'). The reverse recovery (Vehicles: stuck -> 1.5 s of reverse) has nowhere to go when the
   * rear is a bus and a pile, and it repeats forever. Third recovery within 20 s with the hull still crawling: set the APC on the
   * nearest pose with 8 m of clear lane (behind, then to the sides, at 6-18 m), facing the clearest heading with a bias east.
   * Boarders ride along; no infected stat changes and nobody is removed.
   */
  boardingService?: Boarding;
  /**
   * Progress at the evacuation checkpoint that survives a death reload (the mission snapshot rewinds it). The passive courier at
   * the open hatch died every ~23 s and each reload restarted the 30 s hold: a loop. From the 2nd death on, the reload keeps the hold
   * and wait progress and the survivors already at the trucks.
   */
  /** Evacuation fail-forward ledger (outside the seam): deaths at the evacuation checkpoint, the hold progress and the
   * seated evacuees to re-apply. */
  evac = freshEvacLedger();
  /** Live infected at the passenger door or on the hull; survivors wait inside while any are there. */
  doorThreats(): number {
    const w = this.w,
      door = w.systems.vehicles!.passengerDoor(this.car.entity.id),
      carId = this.car.entity.id;
    let n = 0;
    for (const e of w.systems.infected!.active)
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
  pin: { x: number; z: number; tick: number } | null = null;
  /** Consecutive ticks the hull stood (< cfg.shove.speedMs) with the gas held (course.ts `shoveStall`). */
  stallTicks = 0;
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
    return s.repairActive || (s.evacuationAt !== null && !s.evacuationDone);
  }
  claims(e: EntitySnapshot): boolean {
    return this.state.roster.includes(e.id) && (e.passengerOf !== undefined || this.state.evacuationAt !== null);
  }
  /** Whether the named armed survivor (Sam, or Private Reyes after the guard-line handoff) is alive and human. */
  researchAlive(): boolean {
    const e = this.w.entities.get(this.state.samId);
    return !!e && isHealthySurvivor(e) && !e.infected && !e.infection;
  }
  protectsCrew(e: EntitySnapshot): boolean {
    if (e.id === 1) return false; // The courier is exposed when she opens the hatch.
    // Armed survivors/soldiers are fighters and keep ordinary health/damage rules; only unarmed passengers seated inside
    // the armoured APC remain protected story/rescue cast.
    if (e.civilian?.ally) return false;
    const l9 = l9Of(this.mission)!;
    return e.passengerOf === l9.state.carId && !!this.car.entity.vehicle!.passengers?.some(p => p.id === e.id && p.phase === 'seated');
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
      this.w.systems.vehicles!.active === this.car.entity.id &&
      this.holding(this.car.entity.id) &&
      !!this.state.hatchOpen
    );
  }
  canRepair(): boolean {
    return (
      dist(this.car.entity.transform, cfg.repair) < cfg.repair.radius &&
      this.car.physics.speed < 1 &&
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
      const nav = w.systems.infected!.nav,
        post = e.civilian.ally.post;
      if (!w.systems.chunks?.resident(post.x, post.z)) continue;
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
      if (s.roster.some(id => isHealthySurvivor(w.entities.get(id)) && w.entities.get(id)!.civilian?.survivor?.key === 'mia'))
        this.line('L9.clingers');
    }
    if (!s.route && p.x > -340) {
      s.route = p.z < -150 ? 'road' : p.z > 120 ? 'countryside' : 'dry-shortcut';
      this.signal(`route.${s.route}`);
    }
    course(this);
    bus(this);
    train(this);
    breakFree(this);
    this.setPieces.update((s.setPieces ??= emptySetPieces()), this.holding(car.entity.id));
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
    if (p.x >= cfg.roadX) this.checkpoint('river-road');
    // l9-fun-drive (PO 2026-12-16: "no forced stop which makes everything super weird. Just let me drive nicely"): the railway is a
    // drive-through. Crossing it records the mid-crossing checkpoint; nothing holds the APC.
    if (!s.railCrossed && p.x >= cfg.railX) {
      s.railCrossed = true;
      this.signal('rail-crossed');
      this.checkpoint('mid-crossing');
    }
    car.entity.vehicle!.boardSpacing = this.holding(car.entity.id) ? l9SetPieceTuning.hold.boardSpacingTicks : 0;
    s.repairActive = this.canRepair() && (w.inputFrame.interactHeld ?? w.inputFrame.interact);
    if (s.repairActive) {
      s.repairTicks++;
      car.entity.health.current = Math.min(car.entity.health.max, car.entity.health.current + cfg.repair.durability / cfg.repair.ticks);
      if (s.repairTicks === 1) this.signal('repair-started');
      if (s.repairTicks === cfg.repair.ticks) this.signal('repair-finished');
    }
    evacuate(this);
    publishSeparation(this);
    coverDoor(this);
    waves(this);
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
      if (isHealthySurvivor(e) && e.civilian?.ally)
        updateAlly(w, e, (a, b, target) => w.systems.combat!.query.visible(a, b, target), this.hatch);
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
      if (this.w.systems.vehicles!.active === this.car.entity.id) {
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
  readonly busIntent = (intent: DriveIntent, bus: EntitySnapshot): void => {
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
    const target = busRoadTarget(this, nearestX + 6);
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
    const roadHere = busRoadTarget(this, nearestX),
      roadAhead = busRoadTarget(this, nearestX + 1);
    const roadLength = dHypot(roadAhead.x - roadHere.x, roadAhead.z - roadHere.z) || 1;
    const followingX = (12 * Math.abs(roadAhead.x - roadHere.x)) / roadLength;
    if (bus.transform.x >= this.car.entity.transform.x - followingX) {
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
        this.w.systems.vehicles!.cars.get(this.state.busId)!.physics.def.length / 2;
      const allowed = 2.5 + Math.max(0, gap - 4.5) * 0.6;
      if (gap <= 4.5 || (bus.vehicle?.speed ?? 0) > allowed) {
        intent.throttle = 0;
        intent.brake = true;
      }
    }
  };
  /** Collision residency follows the bus independently of the APC's chosen terrain. */
  busSupport(): { x: number; z: number } | null {
    const car = this.w.systems.vehicles?.cars.get(l9Of(this.mission)!.state.carId);
    if (!car) return null;
    const s = this.state,
      p = car.entity.transform;
    if (s.busLineAt === null) return p.x > 110 && p.x < 330 ? busRoadTarget(this, p.x - 125) : null;
    return this.w.systems.vehicles!.cars.get(s.busId)?.entity.transform ?? null;
  }
  updateConvoy(): void {
    const s = this.state,
      w = this.w;
    if (!s.evacuationDone) return;
    // l9-fun-drive: with the 3 s drop-off the last evacuees are still walking when the gate opens; the convoy waits for them.
    if (s.evacuating.some(id => !s.evacuated.includes(id) && isHealthySurvivor(w.entities.get(id)))) return;
    for (const id of s.trucks) {
      const truck = w.entities.get(id);
      if (!truck || truck.transform.z < -70 || !this.convoyClear(id, truck.transform)) continue;
      truck.transform.z -= 5 / 60;
      if (w.tick % 6 === 0) emitEngine(w, id, 5);
    }
  }
  /**
   * PO 2026-12-16 ("One car is driving through the other"): the departing trucks are scripted poses, not physics bodies, so they drove
   * straight through the APC, the bus or a parked wreck in the bay. A truck only rolls on while the strip just ahead of its nose is clear
   * of every vehicle hull, the other trucks, the authored wrecks and static solids; otherwise it waits.
   */
  private convoyClear(id: number, t: { x: number; z: number }): boolean {
    const w = this.w,
      vehicles = w.systems.vehicles!,
      nose = t.z - convoyTruck.halfZ;
    for (const lateral of [-convoyTruck.halfX, 0, convoyTruck.halfX])
      for (const ahead of [convoyTruck.gapM + 0.2, convoyTruck.lookM]) {
        const x = t.x + lateral,
          z = nose - ahead;
        for (const car of vehicles.cars.values()) if (!car.entity.hidden && car.physics.hullDistance(x, z) < convoyTruck.gapM) return false;
        for (const other of this.state.trucks) {
          const o = other === id ? undefined : w.entities.get(other)?.transform;
          if (o && Math.abs(o.x - x) < convoyTruck.halfX + convoyTruck.gapM && Math.abs(o.z - z) < convoyTruck.halfZ + convoyTruck.gapM)
            return false;
        }
        for (const boxes of vehicles.wrecks.values())
          for (const b of boxes)
            if (Math.abs(b.x - x) < b.halfX + convoyTruck.gapM && Math.abs(b.z - z) < b.halfZ + convoyTruck.gapM) return false;
        if (!w.solids.clear({ x, y: 0.9, z }, 0.3, id, false)) return false;
      }
    return true;
  }
  text(): string {
    const s = this.state,
      p = this.car.entity.transform,
      tick = this.w.tick;
    if (s.evacuationAt !== null && !s.evacuationDone) {
      // l9-evac-redesign: one line says what is happening, what to do and exactly how long: the gate countdown never stretches.
      const living = s.roster.filter(id => id !== s.samId && isHealthySurvivor(this.w.entities.get(id))).length;
      const remaining = Math.max(0, cfg.evacuation.defendTicks - (tick - s.evacuationAt)),
        seconds = Math.ceil(remaining / 60);
      const filled = Math.ceil((remaining / cfg.evacuation.defendTicks) * 10),
        bar = `[${'■'.repeat(filled)}${'·'.repeat(10 - filled)}]`;
      const head = `Survivors out · gate opens in 0:${String(seconds).padStart(2, '0')} ${bar} · ${s.evacuated.length}/${living} survivors at the trucks`;
      const hint =
        this.w.systems.vehicles!.active === this.car.entity.id ? 'gatling covers them (LMB)' : 'E next to the APC to get back in';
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
      this.w.systems.vehicles!.active !== this.car.entity.id
    )
      return 'Gate open · get back in the APC (E next to it)';
    if ((s.busRamAt ?? 0) > tick && !this.holding(this.car.entity.id))
      return `School bus lining up a ram · dodge now! ${Math.ceil(((s.busRamAt ?? tick) - tick) / 60)} s`;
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
    publishSeparation(this);
  }
}

function freshEvacLedger(): { deaths: number; progress: number; saved: number[]; reapply: number[] } {
  return { deaths: 0, progress: 0, saved: [], reapply: [] };
}

/** Test-only seam: the same LevelNineDriving typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelNineDriving) => target as unknown as { busIntent: LevelNineDriving['busIntent'] };
