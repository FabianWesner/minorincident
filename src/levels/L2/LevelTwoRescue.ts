import { Boarding, emptyBoarding, seatHidden, type BoardingSpot } from '../../sim/vehicles/Boarding';
import { vehicleDoors } from '../../data/vehicleDoors';
import { L2TruckDrive } from './L2TruckDrive';
import { Rng } from '../../core/Rng';
import { l2, l2WeaponPickup } from './data';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { hidersStep } from '../../sim/outbreak/hiders';
import type { Mission } from '../../sim/missions/Mission';
import { emitBlocker, setWall } from '../../sim/missions/kit/blockers';
import { snapToClear } from '../../core/findClear';
import type { L2State } from './state';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import type { CoverWall } from '../../sim/combat/HitQuery';
import { ticks } from '../../core/maths';
import { setTransition } from '../../sim/vehicles/levelCommands';
import { emitGunfire } from '../../sim/missions/kit/props';
import { deriveStoryLock, derivePopulationPolicy, type LevelWorldFlags } from '../../sim/level/worldFlags';
import { storyBeat, type StoryShot } from '../../sim/missions/story';
import { RespawnRelief, takeCalmCheckpoints } from '../../sim/missions/kit/relief';
import { recordEmergence } from '../../sim/missions/kit/emergence';
import { hiddenNear } from '../../sim/missions/kit/hiddenWays';
import { blockerIds } from './ids';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
import { spawnTruck, kinematic, parkNav, spawnStation, spawnCheckpoint, spawnCorpses, spawnTrapped } from './rescue/cast';
import { crewBoarding, takeAxe, board, routeInfo, nearRoute, offRoute, ride } from './rescue/ride';
import { spawnRoute, emergeAmbush, emerge, retireDistantAmbush } from './rescue/ambush';
import type { OpenDoorway } from '../../sim/npc/walkOut';
import { alarmPhase, arrivedPhase, doorsOpenPhase, standClear, tripsUpdate, playCue } from './rescue/phases';
import { lurkersAttack, trappedPanic, checkpointGate, relief, mercy } from './rescue/checkpoint';

export const NAV_TRUCK = blockerIds.navTruck;
/** Prepare streets during break-away, before the unchanged25m radio trigger. */
export const ESCAPE_PREPARE_M = 12,
  ESCAPE_PREPARE_LEAD_S = 15;
/** The marked checkpoint ring (anchor l2-gate-inside, radius 3 in levels/L2/mission.ts). */
export const RING = [79.5, 30] as const;
/** Market openings (front east, loading south) and the checkpoint entrances (main gate, north and south side gates). */
/** An open market door stands out at a right angle to the shop front, a leaf on either side (DistrictMechanisms.marketDoors). */
const leaf = (door: OpenDoorway, side: 1 | -1): CoverWall => {
  const out = 0.75,
    aside = side * 1.295,
    [along, across] = [0.58, 0.12];
  return {
    x: door.x + door.nx * out + door.nz * aside,
    y: 0.9,
    z: door.z + door.nz * out + door.nx * aside,
    halfX: door.nx ? along : across,
    halfY: 0.9,
    halfZ: door.nz ? along : across,
  };
};
export const WALLS: Record<string, CoverWall> = {
  'door-front': { x: -51.3 + l2.marketShiftX, y: 0.9, z: -42.2, halfX: 0.2, halfY: 0.9, halfZ: 4.6 },
  'door-loading': { x: -55.6 + l2.marketShiftX, y: 0.9, z: -37.6, halfX: 4.3, halfY: 0.9, halfZ: 0.2 },
  'gate-main': { x: l2.checkpoint.gateX, y: 0.9, z: 30.1, halfX: 0.25, halfY: 0.9, halfZ: 5.6 },
  'gate-north': { x: 82, y: 0.9, z: 24.6, halfX: 3.1, halfY: 0.9, halfZ: 0.25 },
  // Join the fence post at x=83.6. The old 0.715 m jamb gap admitted a .7 m
  // body; keep its permitted 2 cm contact depth outside the checkpoint edge too.
  'gate-south': { x: 81.9, y: 0.9, z: 35.05, halfX: 1.7, halfY: 0.9, halfZ: 0.25 },
  'leaf-front-a': leaf(l2.rescue.doorways.front, 1),
  'leaf-front-b': leaf(l2.rescue.doorways.front, -1),
  'leaf-loading-a': leaf(l2.rescue.doorways.loading, 1),
  'leaf-loading-b': leaf(l2.rescue.doorways.loading, -1),
};
const leaves = Object.keys(WALLS).filter(id => id.startsWith('leaf'));
const fresh = (): L2State => ({
  phase: 'calm',
  alarmAt: 0,
  departAt: 0,
  arrivedAt: 0,
  crewExitAt: 0,
  atDoorsAt: 0,
  doorsOpenAt: 0,
  radioAt: 0,
  crossedAt: 0,
  gateClosedAt: 0,
  truckId: 0,
  seated: false,
  axe: false,
  rideS: 0,
  rideV: 0,
  crewIds: [],
  benchIds: [],
  trappedIds: [],
  officerIds: [],
  lineIds: [],
  doorIds: [],
  gateIds: [],
  released: 0,
  ambush: [],
  ambushIds: [],
  pending: [],
  escapeIds: [],
  clusterIds: [],
  escapeSpawned: false,
  clusterSpawned: false,
  clusterReached: false,
});
type Pending = L2State['pending'][number];
/** Stateless seeded hash in [0, 1): presentation timing that survives checkpoints without extra state. */
export const hash = (n: number): number => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};
export const DEG = Math.PI / 180;
/** Rescue set-piece shouts (speech bubbles): beat anchor, seconds after it, speaker (crew index or glass index), line. */
export const SHOUTS: readonly (readonly ['arrived' | 'exit' | 'doors', number, 'crew' | 'glass', number, string])[] = [
  ['arrived', 0.4, 'glass', 0, 'Help! Please, get us out!'],
  ['exit', 0.3, 'crew', 0, 'Hang on! We’re getting you out!'],
  ['doors', 0.2, 'crew', 1, 'Stand back from the glass!'],
  ['doors', 1.8, 'glass', 5, 'They’re inside! Hurry!'],
  ['doors', 3.1, 'crew', 4, 'Chain’s going! Stand clear!'],
];

/**
 * L2 "The Failed Rescue" controller (specs/epic-20 sections 4 and 5). Scripted only up to `l2.doorsOpen`: the calm bay, the
 * alarm, boarding, the kinematic truck ride, the crew forcing the doors and the release of the trapped civilians; then the
 * ambush emerges from three building doors and the E19 outbreak rules (sight-only perception, bites, transformations,
 * allied fighters) take over. The escape population and the bridge cluster emerge out of view during the ride; the
 * checkpoint gate closes behind the player. All state lives in `mission.state.l2`, so checkpoints restore it.
 */
export class LevelTwoRescue {
  private readonly walls = new Map<string, number>();
  driver: L2TruckDrive | null = null;
  route: { pts: Point[]; cum: number[]; length: number } | null = null;
  readonly alarmDelayTicks: number;
  boardingService?: Boarding;
  /** Flank spot per boarding member (crew by seat order, the corgi after them); the truck is parked while they board. */
  readonly seats = new Map<number, BoardingSpot>();
  constructor(readonly mission: Mission) {
    const [min, max] = l2.calm.alarmS;
    this.alarmDelayTicks = ticks(min + new Rng(mission.world.seed, 'l2-story').next() * (max - min));
  }
  get s(): L2State {
    return this.mission.state.l2!;
  }
  get world() {
    return this.mission.world;
  }
  anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  /** Two of the market wave's existing slots stay available for firefighter turns through +90 s. */
  firefighterTurnReserve(): number {
    const s = this.s;
    if (!s.doorsOpenAt || this.world.tick - s.doorsOpenAt > ticks(90)) return 0;
    const turning = s.crewIds.filter(id => {
      const e = this.world.entities.get(id);
      return !!e?.infection || !!e?.infected;
    }).length;
    return Math.max(0, 2 - turning);
  }
  /** Pending arrivals own slots before bites. A later encounter reserves its
   * quota only once queued, so the rescue still has room for systemic turns. */
  reserveArrivals(): void {
    // The finite market alarm owns its slots before ambient street arrivals or bites fill the cap.
    let count = this.s.doorsOpenAt
      ? Math.max(0, this.s.ambush.filter(a => !a.id).length - this.firefighterTurnReserve())
      : l2.rescue.ambushDoors.reduce((n, [, size]) => n + size, 0);
    count += this.s.pending.filter(q => q.id === 0 && q.door.startsWith('l2-route-edge-')).length;
    if (this.s.escapeSpawned) for (const q of this.s.pending) if (q.id === -2) count++;
    this.world.systems.infected!.population.reserve('L2.arrivals', count);
  }
  /** The ride holds the courier's input from boarding until the dismount pose ends. */
  story(): StoryShot | null {
    const s = this.mission.state.l2;
    const held = !!s && (s.seated || (s.phase === 'arrived' && this.world.entities.get(1)?.survivor?.scriptedClip === 'dismount'));
    return held ? storyBeat('l2-ride') : null;
  }
  /** The escape caps (E20 §5.5: 30 low / 60 high, the population budget halves levelCap on the low tier) with get-ups
   * holding their living slot. */
  worldFlags(): LevelWorldFlags {
    return {
      population: {
        levelCap: l2.escape.cap,
        strict: true,
      },
    };
  }
  dispose(): void {
    this.world.systems.infected?.population.release('L2.arrivals');
  }
  outbreak(): Outbreak {
    return this.world.systems.npcs!.civilians.outbreak!;
  }

  prepare(): void {
    const { world, state } = this.mission;
    state.l2 = fresh();
    if (!world.systems.infected || !world.systems.npcs) return;
    // Refuges are the town edges only: houses near the rescue are locked, so fleeing people run long streets.
    const edges = l2.rescue.refuges.map(id => ({ id, exit: true as const, ...this.anchor(id) }));
    const outbreak = world.systems.npcs.civilians.outbreak ?? new Outbreak(world, { refuges: edges });
    world.systems.npcs.civilians.outbreak = outbreak;
    // The shared director halves its level cap for low quality; use the
    // authored tier limits (E20 §5.5: 30 low / 60 high).
    derivePopulationPolicy(world);
    this.reserveArrivals();
    world.systems.npcs.setAmbient(0);
    // L2-default progression: the bat from L1 is in hand (a campaign load has already applied its racks).
    if (!world.systems.progression || !world.entities.get(1)!.weapons) world.systems.combat?.setLoadout(['weapon.bat'], ['weapon.fists']);
    // The axe is only owned after the rack pickup, even when a replay/Continue save already carries it.
    world.systems.combat?.withholdPickups(l2WeaponPickup);
    spawnTruck(this);
    spawnStation(this);
    spawnCheckpoint(this);
    // Checkpoint gunfire is a loud event (E21 rule): non-chasing infected within 20 m head for the shot, so the attack piles up
    // at the barricade and, once it is shut, at the closed gate.
    world.events.on('ally.attack', e => {
      if (e.type !== 'ally.attack' || !e.from || !this.s.officerIds.includes(e.sourceId)) return;
      const s = this.s,
        c = l2.checkpoint;
      if (!s.keepBackAt && s.radioAt) {
        s.keepBackAt = world.tick;
        this.mission.radio('L2.keepBack');
      }
      emitGunfire(world, (s.lastShot ??= {}), e.sourceId, e.from, {
        idBase: 310_000,
        slots: 8,
        radius: c.gunfireM,
        minGapS: c.gunfireGapS,
        holdS: c.gunfireHoldS,
      });
    });
    spawnCorpses(this);
    this.s.trappedIds = spawnTrapped(this, l2.rescue.trapped);
    for (const id of ['door-front', 'door-loading']) this.wall(id, true);
    this.mission.radio('L2.briefing');
  }
  /** Static collider + navigation blocker; recreated from state on checkpoint restore. */
  wall(id: string, blocked: boolean): void {
    setWall(this.world, this.walls, id, blockerIds.walls + Object.keys(WALLS).indexOf(id), WALLS[id], blocked);
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  /** Called by the mission when an objective completes (before its onComplete actions). */
  completed(id: string): void {
    if (!this.mission.state.l2) return;
    if (id === 'calm' && this.s.phase === 'calm') this.alarm();
    if (id === 'board') board(this);
    if (id === 'axe') takeAxe(this);
    if (id === 'ride' && (this.s.phase === 'ride' || this.s.phase === 'alarm')) {
      for (const c of this.s.crewIds) {
        const e = this.world.entities.get(c);
        if (e && e.health.current > 0 && !e.infected) seatHidden(this.world, e, this.s.truckId);
      }
      if (!this.s.seated) board(this);
      this.s.phase = 'ride';
      this.s.departAt ||= this.world.tick;
      this.s.rideS = routeInfo(this).length;
      ride(this);
    }
    if (id === 'doors' && !this.s.doorsOpenAt) this.openDoors();
  }
  private readonly besideRoute = (p: Point): boolean => !nearRoute(this, p);
  private alarm(): void {
    if (this.s.phase !== 'calm') return;
    const { world } = this.mission,
      tick = world.tick;
    // A few people still out on the streets, trying to get somewhere (civilians only: the town has no infected yet).
    // Never on or beside the truck's route lane (it is a kinematic ride that must not meet anybody).
    for (const [x, z] of l2.escape.civilians) {
      const p = offRoute(this, snapToClear(this.world.systems.infected!.nav, { x, z }, 0.4));
      let q = offRoute(this, snapToClear(this.world.systems.infected!.nav, { x: p.x + 6, z: p.z }, 0.4));
      if (nearRoute(this, { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 })) q = offRoute(this, snapToClear(this.world.systems.infected!.nav, { x: p.x + 2, z: p.z + 2 }, 0.4));
      this.outbreak().spawnPedestrian(hiddenNear(world, p, l2.rescue.emergence.ambushClearM, this.besideRoute) ?? p, { waypoints: [p, q] });
    }
    this.s.phase = 'alarm';
    this.s.alarmAt = tick;
    world.events.emit({ type: 'l2.alarm', tick });
    if (!this.mission.state.states.alarm) this.mission.setState('alarm', true);
    this.mission.radio('L2.call');
    // The crew drops everything and runs to the truck (within 2 s), then boards once the courier is in (crewBoarding).
    this.s.boarding = emptyBoarding();
  }
  /** A crew member's alarm tick (the civilian 'free' takeover): it walks to its flank spot and boards once the courier is in. */
  boardCrew(e: EntitySnapshot): boolean {
    const s = this.mission.state.l2;
    if (!s || s.phase !== 'alarm' || !s.crewIds.includes(e.id)) return false;
    return !!crewBoarding(this)?.walk(e, { admit: s.seated });
  }
  /** Follow the same steps the courier climbs down, mirrored to the market side. */
  private stepDown(e: EntitySnapshot, end: Point, u: number, height: number): void {
    const truck = this.world.entities.get(this.s.truckId)!,
      t = truck.transform,
      [road, , sill] = vehicleDoors[truck.archetype].way,
      c = dCos(t.yaw),
      s = dSin(t.yaw);
    // Clear the jamb before fanning out to the original running marks.
    const down = Math.min(1, u * 2),
      across = Math.max(0, u * 2 - 1),
      out = sill[2] + (road[2] - sill[2]) * down,
      x = t.x + c * sill[0] - s * out,
      z = t.z - s * sill[0] - c * out;
    e.hidden = false;
    e.transform.x = x + (end.x - x) * across;
    e.transform.z = z + (end.z - z) * across;
    e.transform.y = height + sill[1] * (1 - down);
    e.transform.yaw = t.yaw + Math.PI / 2;
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
  }
  /** The corgi's boarding (crewBoarding, last aboard) and its exit at the arrival. */
  boardCompanion(e: EntitySnapshot): boolean {
    const s = this.mission.state.l2,
      c = e.companion;
    if (!s || !c) return false;
    if (e.health.current <= 0 || e.infected) return false;
    if (s.phase === 'arrived' && e.passengerOf === s.truckId && s.companionExit) {
      const elapsed = this.world.tick - s.arrivedAt;
      const start = ticks(0.8 + s.crewIds.length * 0.6),
        u = Math.max(0, Math.min(1, (elapsed - start) / ticks(0.5)));
      if (elapsed < start) return true;
      this.stepDown(e, s.companionExit, u, 0.3);
      if (u >= 1) {
        delete e.passengerOf;
        this.world.solids.admit(e, 'l2.companion.exit');
      }
      return true;
    }
    if (s.phase !== 'alarm' || !s.seated) return false;
    const boarding = crewBoarding(this);
    if (!boarding) return false;
    // The corgi boards last: after the crew, 2.4 s after the courier climbed in.
    boarding.walk(e, { admit: boarding.done(s.crewIds) && this.world.tick >= (s.boardingAt ?? this.world.tick) + ticks(2.4) });
    if (boarding.aboard(e.id) && c.velocity) c.velocity.x = c.velocity.z = 0;
    return true;
  }
  arrive(): void {
    const { world } = this.mission,
      tick = world.tick,
      s = this.s;
    s.phase = 'arrived';
    s.arrivedAt = tick;
    s.rideV = 0;
    world.events.emit({ type: 'l2.truckArrived', tick });
    parkNav(this, true);
    // The courier steps down at the crew door, then control returns with the
    // authored dismount pose; crew leave the compartment in their own stagger.
    const t = world.entities.get(s.truckId)!.transform,
      player = world.entities.get(1)!;
    const side = (lx: number, lz: number) =>
      snapToClear(this.world.systems.infected!.nav, { x: t.x + dCos(t.yaw) * lx + dSin(t.yaw) * lz, z: t.z - dSin(t.yaw) * lx + dCos(t.yaw) * lz }, 0.45);
    const out = side(0.6, -1.9);
    if (world.systems.vehicles) setTransition(world.systems.vehicles, { carId: s.truckId, kind: 'exit', tick, side: -1, from: { ...t } });
    Object.assign(player.transform, { x: out.x, z: out.z });
    player.hidden = false;
    player.survivor!.scriptedClip = 'dismount';
    player.survivor!.animationTick = tick;
    s.seated = false;
    world.solids.admit(player, 'l2.vehicle.exit');
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    world.physics.playerCollider!.setEnabled(true);
    world.systems.player!.locomotion.reset();
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, out.x, out.z);
    world.systems.player!.setCheckpoint(player.transform);
    deriveStoryLock(world);
    world.clearInput();
    world.events.emit({ type: 'vehicle.exited', tick, sourceId: s.truckId, targetId: 1, role: 'passenger' });
    s.companionExit = side(-1.6, -2.2);
    if (!this.mission.state.states.arrived) this.mission.setState('arrived', true);
  }
  crewExit(): void {
    const { world } = this.mission,
      tick = world.tick,
      s = this.s,
      t = world.entities.get(s.truckId)!.transform;
    if (!s.crewExitAt) {
      s.crewExitAt = tick;
      world.events.emit({ type: 'l2.crewExit', tick });
    }
    for (const [i, id] of s.crewIds.entries()) {
      const e = world.entities.get(id);
      if (!e?.civilian?.ally) continue;
      if (e.health.current <= 0 || e.infected) continue;
      const elapsed = tick - s.crewExitAt - i * ticks(0.6);
      if (elapsed < 0 || (e.passengerOf !== s.truckId && !e.hidden)) continue;
      if (elapsed === 0 || !s.crewExitTo?.[i]) {
        const lx = 2.8 - i * 1.15,
          lz = -1.9 - (i % 2) * 0.9;
        (s.crewExitTo ??= [])[i] = snapToClear(this.world.systems.infected!.nav,
          { x: t.x + dCos(t.yaw) * lx + dSin(t.yaw) * lz, z: t.z - dSin(t.yaw) * lx + dCos(t.yaw) * lz },
          0.35,
        );
        e.civilian.story = { clip: 'npc-stand-up', start: tick };
      }
      const p = s.crewExitTo[i]!,
        u = Math.min(1, elapsed / ticks(0.6));
      const y = (world.systems.districts?.groundHeight(p.x, p.z) ?? 0) + 0.7;
      this.stepDown(e, p, u, y);
      if (u < 1) continue;
      delete e.passengerOf;
      world.solids.admit(e, 'l2.passenger.exit');
      e.civilian.story = null;
      // Three to the chained front doors, three to the loading door: an urgent run, not a jog.
      const [x, z] = l2.rescue.crewDoors[i];
      e.civilian!.ally.run = snapToClear(this.world.systems.infected!.nav, { x, z }, 0.35);
      e.civilian!.ally.runSpeed = l2.rescue.crewRunMs;
      e.civilian!.pauseUntil = 0;
    }
  }
  private openDoors(): void {
    const { world } = this.mission,
      tick = world.tick,
      s = this.s;
    s.phase = 'collapse';
    s.doorsOpenAt = tick;
    for (const id of ['door-front', 'door-loading']) this.wall(id, false);
    for (const id of leaves) this.wall(id, true);
    s.say = null;
    for (const door of ['l2-door-front', 'l2-door-loading']) playCue(this, 'prop.break', this.anchor(door), 1);
    world.events.emit({ type: 'gate.changed', tick, id: 'l2-door-front', open: true });
    world.events.emit({ type: 'gate.changed', tick, id: 'l2-door-loading', open: true });
    world.events.emit({ type: 'l2.doorsOpen', tick });
    this.mission.radio('L2.doors');
    world.systems.toys?.armAlarms();
    // The crew turns into fighters: engage whatever they see, regroup at the forecourt.
    for (const id of s.crewIds) {
      const a = world.entities.get(id)?.civilian?.ally;
      if (a) {
        a.engaged = true;
        a.run = null;
        a.forceUntil = 0;
        a.post = { ...this.anchor('l2-forecourt') };
        a.runSpeed = l2.allies.firefighter.moveMs;
      }
    }
    // The ambush, keyed to this exact moment: 24 infected from three building doors, >= 60 degrees apart.
    let k = 0;
    // Keep all 24 authored infected and all three directions, but let the
    // first firefighters reach infected before the wave consumes every live
    // slot. Later admissions wait behind bites during the turn window.
    for (const [door, count] of l2.rescue.ambushDoors)
      for (let i = 0; i < count; i++) s.ambush.push({ id: 0, door, at: tick + ticks(Math.max(0.05, 0.05 + i * 0.45 + (k++ % 3) * 0.1 - l2.rescue.ambushLeadS[door])) });
    lurkersAttack(this);
    emergeAmbush(this, tick);
    if (!this.mission.state.states['doors-open']) this.mission.setState('doors-open', true);
    this.mission.requestCheckpoint('doors');
  }
  /** Escape population and the bridge cluster: planned at the alarm, each member emerges once its door is out of view. */
  spawnEscape(): void {
    retireDistantAmbush(this, true);
    // The rescue fight needs room for bite-derived infections. Queue the
    // street singles on break-away, before the courier reaches their corners,
    // rather than occupying all six remaining low-tier slots at doors-open.
    const s = this.s,
      doors = Object.keys(this.mission.def.anchors).filter(n => n.startsWith('refuge-door-') || n.startsWith('l2-street-edge-'));
    const forecourt = this.anchor('l2-forecourt'),
      market = this.anchor('l2-door-front');
    const near = (home: Point) =>
      doors
        .map(d => ({ d, a: this.anchor(d) }))
        .filter(({ a }) => dHypot(a.x - forecourt.x, a.z - forecourt.z) >= 42 && dHypot(a.x - market.x, a.z - market.z) >= 42)
        .sort((p, q) => dHypot(p.a.x - home.x, p.a.z - home.z) - dHypot(q.a.x - home.x, q.a.z - home.z));
    // Death-loop relief: a courier who keeps dying on the break-away meets a thinner street population.
    const scale = 1 - relief(this);
    // Prepare the unchanged bridge quota after the current street encounter.
    const cluster: Pending[] = [];
    const [cx, cz] = l2.cluster.home,
      home = { x: cx, z: cz },
      list = near(home)
        .filter(e => e.d.startsWith('refuge-door-'))
        .slice(0, 4);
    // The bridge cluster is a fixed authored encounter (12–16 identities).
    for (let i = 0; i < l2.cluster.count; i++) cluster.push({ id: -2, door: list[i % list.length].d, at: 0, home });
    for (const [x, z, size] of [...l2.escape.groups].sort((a, b) => b[2] - a[2])) {
      const home = { x, z },
        list = near(home).slice(0, 1);
      const count = Math.ceil(size * scale);
      for (let i = 0; i < count; i++) s.pending.push({ id: 0, door: list[i % list.length].d, at: 0, home });
    }
    // Singles keep their authored corners, but do not split the three street
    // formations into partial groups at the low cap.
    spawnRoute(this);
    // The street formations are the current encounter; the bridge quota waits
    // behind them until the courier leaves those streets out of view.
    s.pending.push(...cluster);
    s.escapeSpawned = true;
    this.reserveArrivals();
    this.emergePending(true);
  }
  emergePending(all = false): void {
    const { world } = this.mission,
      s = this.s,
      ai = world.systems.infected!;
    if (!all && world.tick % 10 !== 0) return;
    let spawned = 0;
    for (const q of s.pending as Pending[]) {
      if (q.id > 0 || q.id === -1 || (!all && spawned >= 2)) continue;
      const a = this.anchor(q.door);
      // Route corners use the director's normal 18 m exclusion: a courier waiting at the truck
      // is only 22 m from the first corner.
      const exclusionM = q.door.startsWith('l2-route-edge-') ? l2.rescue.emergence.routeEdgeExclusionM : l2.rescue.emergence.exclusionM;
      const from = hiddenNear(world, a, exclusionM);
      if (!from) continue;
      const cluster = q.id === -2,
        id = emerge(this, q.door, q.home, q.home, from);
      if (!id) {
        if (!ai.population.admits(1, 'reserved')) break;
        continue;
      }
      recordEmergence(world, q, id);
      spawned++;
      (cluster ? s.clusterIds : s.escapeIds).push(id);
    }
    this.reserveArrivals();
  }

  // ---------------------------------------------------------------------------------------------------------- tick
  update(): void {
    const { world, state } = this.mission,
      s = state.l2;
    if (!s) return;
    const tick = world.tick,
      player = world.entities.get(1)!;
    retireDistantAmbush(this);
    if (player.hidden) this.mission.setState('boarded', true);
    if (!s.escapeSpawned) this.reserveArrivals();
    if (s.phase === 'calm') {
      if (tick === this.mission.state.steps.axe.started + ticks(8)) this.mission.radio('L2.captain');
      if (tick - state.steps.calm.started >= this.alarmDelayTicks) this.alarm();
      return;
    }
    if (s.phase === 'alarm') alarmPhase(this, tick, player);
    if (s.phase === 'ride') ride(this);
    if (s.pending.length) this.emergePending();
    if (s.escapeSpawned && !s.crossedAt) hidersStep(world, this.outbreak(), l2.escape.hiding, (s.hidersUsed ??= []));
    if (s.phase === 'arrived') arrivedPhase(this, tick, player);
    if (!s.doorsOpenAt) trappedPanic(this, tick);
    if (s.phase === 'doors') standClear(this, tick);
    if (s.phase === 'doors' && tick - s.atDoorsAt >= ticks(l2.rescue.forceDoorsS)) this.openDoors();
    if (s.trips?.length) tripsUpdate(this, tick);
    if (s.flee?.length)
      for (const f of s.flee)
        if (f.at === tick) {
          // Held up in the doorway: he looks back once he is out.
          if (this.world.entities.get(f.id)?.civilian?.walkOut) {
            f.at += 10;
            continue;
          }
          const e = this.world.entities.get(f.id);
          if (e) this.outbreak().panic(e, this.anchor('l2-door-front'));
        }
    if (s.doorsOpenAt) doorsOpenPhase(this, tick, player);
    if (s.radioAt && !s.clusterReached) {
      const [cx, cz] = l2.cluster.home;
      if (dHypot(player.transform.x - cx, player.transform.z - cz) <= l2.cluster.triggerM) {
        s.clusterReached = true;
        s.cpWait = ['cluster']; /* supersedes a still-waiting escape checkpoint */
      }
    }
    if (this.mercyDue) mercy(this);
    takeCalmCheckpoints(this.world, this.s, player, l2.mercy, id => this.mission.requestCheckpoint(id));
    // The bridge receives a horde on arrival, even when the courier used the riverside bypass.
    // A fixed event position draws the approach group; ordinary sight still chooses every human target.
    const bridge = this.anchor('l2-gate');
    if (
      s.radioAt &&
      !s.clusterSpawned &&
      dHypot(player.transform.x - bridge.x, player.transform.z - bridge.z) < l2.checkpoint.hordeTriggerM
    ) {
      s.clusterSpawned = true;
      for (const id of s.clusterIds)
        world.systems.infected!.rush(id, { x: l2.checkpoint.gateX - 8, z: 30 }, tick + ticks(l2.checkpoint.hordeRushS));
    }
    checkpointGate(this, tick, player);
    // Officers cover the courier's approach (they hold fire otherwise) and wave them in while nothing threatens the line.
    const gate = this.anchor('l2-gate'),
      cover = s.gateClosedAt > 0 || dHypot(player.transform.x - gate.x, player.transform.z - gate.z) <= l2.checkpoint.coverM;
    // Always: anything at the line itself. Covering: the whole 15 m in front of the gate.
    for (const id of s.officerIds) {
      const a = world.entities.get(id)?.civilian?.ally;
      if (a) {
        a.engaged = true;
        a.range = cover ? l2.checkpoint.shootM : l2.checkpoint.lineM;
      }
    }
    // Barks: the first shots at the line, and the courier running the last stretch with infected on their heels.
    if (
      s.radioAt &&
      !s.crossedAt &&
      !s.runKidAt &&
      dHypot(player.transform.x - gate.x, player.transform.z - gate.z) <= l2.checkpoint.coverM &&
      world.systems.infected!.active.some(
        e => e.health.current > 0 && dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 10,
      )
    ) {
      s.runKidAt = tick;
      this.mission.radio('L2.runKid');
    }
    // One forward post calls her through. The other three keep covering the road.
    const guide = world.entities.get(s.officerIds[1]);
    const c = guide?.civilian;
    if (guide && c?.ally) {
      const signal = s.radioAt && !s.gateClosedAt && !c.ally.targetId &&
        dHypot(player.transform.x - guide.transform.x, player.transform.z - guide.transform.z) < 30;
      if (signal && c.story?.clip !== 'npc-wave-in') c.story = { clip: 'npc-wave-in', start: tick };
      else if (!signal && c.story?.clip === 'npc-wave-in') c.story = null;
    }
  }

  /** Cheat/test path (`completeObjective` in the gap after the doors, the only step without an active objective): fires the radio now. Never used by gameplay or bots. */
  advance(): boolean {
    const s = this.mission.state.l2;
    if (!s || s.radioAt) return false;
    const tick = this.world.tick;
    s.radioAt = tick;
    s.phase = 'escape';
    this.world.events.emit({ type: 'l2.radio', tick });
    this.mission.radio('L2.radio');
    this.mission.setState('radio', true);
    (s.cpWait ??= []).push('escape');
    return true;
  }
  /**
   * PO 10-09 (as L3): the escape and cluster checkpoints used to be saved the moment the break-away began, with the horde on the courier's heels,
   * so every death respawned her into the same scrum. They now wait for a calm moment: nothing alive within `calmM` and health >= `calmHealth`.
   */
  /** Death-loop relief (data: `l2.mercy`), applied on the first tick after a respawn. */
  mercyDue = false;
  readonly respawnRelief = new RespawnRelief(l2.mercy);
  /** Checkpoint restore: shift the timeline, re-seat or re-park the truck, rebuild the walls from state. */
  restore(): void {
    const s = this.mission.state.l2;
    if (!s) return;
    this.reserveArrivals();
    this.mercyDue = true;
    this.respawnRelief.count(this.mission.state.checkpoint ?? 'start');
    s.say = null;
    kinematic(this);
    for (const id of Object.keys(WALLS)) {
      const handle = this.walls.get(id);
      if (handle !== undefined) {
        this.world.physics.removeBlocker(handle);
        this.walls.delete(id);
      }
      const closed = id.startsWith('door') ? !s.doorsOpenAt : id.startsWith('leaf') ? !!s.doorsOpenAt : !!s.gateClosedAt;
      if (closed) this.wall(id, true);
      else emitBlocker(this.world, blockerIds.walls + Object.keys(WALLS).indexOf(id), false, WALLS[id]);
    }
    parkNav(this, s.phase !== 'ride');
    const player = this.world.entities.get(1)!;
    if (s.seated) {
      player.hidden = true;
      this.world.physics.playerCollider!.setEnabled(false);
    }
  }
}

/** Test-only seam: the same LevelTwoRescue typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelTwoRescue) =>
  target as unknown as {
    arrive: LevelTwoRescue['arrive'];
    crewExit: LevelTwoRescue['crewExit'];
    openDoors: LevelTwoRescue['openDoors'];
    spawnEscape: LevelTwoRescue['spawnEscape'];
    emergePending: LevelTwoRescue['emergePending'];
  };
