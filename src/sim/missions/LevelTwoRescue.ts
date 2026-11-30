import { L2TruckDrive } from '../vehicles/L2TruckDrive';
import { Rng } from '../../core/Rng';
import { l2, l2Station, l2StationLooks, l2Truck, l2TruckRoute, l2WeaponPickup, type GlassRole } from '../../data/l2';
import { Outbreak, ownsTurnSlot } from '../outbreak/Outbreak';
import { allyState } from '../outbreak/Allies';
import { seatAnchor } from '../npc/seats';
import { groundAgent } from '../locomotion/AgentMotion';
import { l2Dressing } from '../../levels/L2/layout';
import { clearOfL2Script } from '../../levels/continuity';
import type { Mission } from './Mission';
import { emitBlocker, relocatePlayer, setWall, snapToClear } from './missionHelpers';
import type { L2State } from './types';
import type { EntitySnapshot } from '../world/types';
import type { CivilianActivity, Point } from '../npc/types';
import type { CoverWall } from '../combat/HitQuery';

const TICKS = 60,
  ticks = (s: number) => Math.round(s * TICKS);
const NAV_TRUCK = 900_201;
/** Prepare streets during break-away, before the unchanged25m radio trigger. */
const ESCAPE_PREPARE_M = 12,
  ESCAPE_PREPARE_LEAD_S = 15;
/** The marked checkpoint ring (anchor l2-gate-inside, radius 3 in levels/L2/mission.ts). */
const RING = [79.5, 30] as const;
/** Market openings (front east, loading south) and the checkpoint entrances (main gate, north and south side gates). */
const WALLS: Record<string, CoverWall> = {
  'door-front': { x: -51.3 + l2.marketShiftX, y: 0.9, z: -42.2, halfX: 0.2, halfY: 0.9, halfZ: 4.6 },
  'door-loading': { x: -55.6 + l2.marketShiftX, y: 0.9, z: -37.6, halfX: 4.3, halfY: 0.9, halfZ: 0.2 },
  'gate-main': { x: l2.checkpoint.gateX, y: 0.9, z: 30.1, halfX: 0.25, halfY: 0.9, halfZ: 5.6 },
  'gate-north': { x: 82, y: 0.9, z: 24.6, halfX: 3.1, halfY: 0.9, halfZ: 0.25 },
  // Join the fence post at x=83.6. The old 0.715 m jamb gap admitted a .7 m
  // body; keep its permitted 2 cm contact depth outside the checkpoint edge too.
  'gate-south': { x: 81.9, y: 0.9, z: 35.05, halfX: 1.7, halfY: 0.9, halfZ: 0.25 },
};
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
const hash = (n: number): number => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};
const DEG = Math.PI / 180;
/** Rescue set-piece shouts (speech bubbles): beat anchor, seconds after it, speaker (crew index or glass index), line. */
const SHOUTS: readonly (readonly ['arrived' | 'exit' | 'doors', number, 'crew' | 'glass', number, string])[] = [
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
  private reservedArrivals = 0;
  private driver: L2TruckDrive | null = null;
  private route: { pts: Point[]; cum: number[]; length: number } | null = null;
  private readonly alarmDelayTicks: number;
  constructor(private readonly mission: Mission) {
    const [min, max] = l2.calm.alarmS;
    this.alarmDelayTicks = ticks(min + new Rng(mission.world.seed, 'l2-story').next() * (max - min));
  }
  private get s(): L2State {
    return this.mission.state.l2!;
  }
  private get world() {
    return this.mission.world;
  }
  private anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  /** Two of the market wave's existing slots stay available for firefighter turns through +90 s. */
  private firefighterTurnReserve(): number {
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
  private reserveArrivals(): void {
    const ai = this.world.infected!;
    // The finite market alarm owns its slots before ambient street arrivals or bites fill the cap.
    let count = this.s.doorsOpenAt
      ? Math.max(0, this.s.ambush.filter(a => !a.id).length - this.firefighterTurnReserve())
      : l2.rescue.ambushDoors.reduce((n, [, size]) => n + size, 0);
    count += this.s.pending.filter(q => q.id === 0 && q.door.startsWith('l2-route-edge-')).length;
    if (this.s.escapeSpawned) for (const q of this.s.pending) if (q.id === -2) count++;
    ai.director.reserved += count - this.reservedArrivals;
    this.reservedArrivals = count;
  }
  dispose(): void {
    if (this.world.infected) this.world.infected.director.reserved -= this.reservedArrivals;
    this.reservedArrivals = 0;
  }
  /** Nearest point with `r` clearance (ring search, 0.5 m steps up to 6 m). */
  private snap(p: Point, r = 0.4): Point {
    return snapToClear(this.world, p, r);
  }
  private outbreak(): Outbreak {
    return this.world.npcs!.civilians.outbreak!;
  }

  prepare(): void {
    const { world, state } = this.mission;
    state.l2 = fresh();
    if (!world.infected || !world.npcs) return;
    const tier = world.infected.director.tier;
    // Refuges are the town edges only: houses near the rescue are locked, so fleeing people run long streets.
    const edges = l2.rescue.refuges.map(id => ({ id, ...this.anchor(id) }));
    const outbreak = world.npcs.civilians.outbreak ?? new Outbreak(world, { refuges: edges, tier });
    world.npcs.civilians.outbreak = outbreak;
    // The shared director halves its level cap for low quality; use the
    // authored tier limits (E20 §5.5: 30 low / 60 high).
    world.infected.director.levelCap = tier === 'low' ? l2.escape.caps.low * 2 : l2.escape.caps.high;
    // L2 recovery uses its separate bounded pool; get-ups wait for a living
    // slot, so admissions and recoveries both preserve the standing cap.
    world.infected.director.strict = true;
    this.reserveArrivals();
    world.npcs.setAmbient(0);
    // L2-default progression: the bat from L1 is in hand (a campaign load has already applied its racks).
    if (!world.progression || !world.entities.get(1)!.weapons) world.combat?.setLoadout(['weapon.bat'], ['weapon.fists']);
    // The axe is only owned after the rack pickup, even when a replay/Continue save already carries it.
    world.combat?.withholdPickups(l2WeaponPickup);
    this.spawnTruck();
    this.spawnStation();
    this.spawnCheckpoint();
    // Checkpoint gunfire is a loud event (E21 rule): non-chasing infected within 20 m head for the shot, so the attack piles up
    // at the barricade and, once it is shut, at the closed gate.
    world.events.on('ally.attack', e => {
      if (e.type !== 'ally.attack' || !e.from || !this.s.officerIds.includes(e.sourceId)) return;
      const s = this.s,
        c = l2.checkpoint,
        last = (s.lastShot ??= {})[e.sourceId] ?? -Infinity;
      if (!s.keepBackAt && s.radioAt) {
        s.keepBackAt = world.tick;
        this.mission.radio('L2.keepBack');
      }
      if (world.tick - last < ticks(c.gunfireGapS)) return;
      s.lastShot[e.sourceId] = world.tick;
      world.events.emit({
        type: 'outbreak.distraction',
        tick: world.tick,
        id: 310_000 + world.tick * 8 + (e.sourceId % 8),
        kind: 'gunfire',
        position: { x: e.from.x, z: e.from.z },
        radius: c.gunfireM,
        until: world.tick + ticks(c.gunfireHoldS),
      });
    });
    this.spawnCorpses();
    this.s.trappedIds = this.spawnTrapped(tier === 'low' ? l2.rescue.trapped.low : l2.rescue.trapped.high);
    for (const id of ['door-front', 'door-loading']) this.wall(id, true);
    this.mission.radio('L2.briefing');
  }

  // ---------------------------------------------------------------------------------------------------------- setup
  private spawnTruck(): void {
    const v = this.world.vehicles!,
      a = this.anchor('l2-truck'),
      id = v.spawn('vehicle.fire-engine', a, l2Truck.yaw);
    this.s.truckId = id;
    this.kinematic();
    this.parkNav(true);
  }
  /** The truck is a ride, never a drivable car: kinematic body, doors inert. */
  private kinematic(): void {
    const car = this.world.vehicles!.cars.get(this.s.truckId);
    if (!car) return;
    this.driver = new L2TruckDrive(this.world, this.s);
    this.driver.prepare();
  }
  private parkNav(blocked: boolean): void {
    const car = this.world.vehicles!.cars.get(this.s.truckId);
    if (!car) return;
    const p = car.entity.transform,
      d = car.physics.def,
      c = Math.abs(Math.cos(p.yaw)),
      s = Math.abs(Math.sin(p.yaw));
    this.world.events.emit({
      type: 'world.blocker.changed',
      tick: this.world.tick,
      id: NAV_TRUCK,
      blocked,
      wall: { x: p.x, z: p.z, y: 0.7, halfX: (c * d.length + s * d.width) / 2, halfY: 0.7, halfZ: (s * d.length + c * d.width) / 2 },
    });
  }
  private schedule(at: Point, facing: Point, kind: CivilianActivity['activity'] = 'look', seat?: Point): CivilianActivity[] {
    return [{ activity: kind, anchor: 'l2/station', target: at, facing, ticks: 60 * 60, ...(seat ? { seat } : {}) }];
  }
  private spawnStation(): void {
    const o = this.outbreak();
    // Six named firefighters: checking gear, washing the truck, eating, chatting. Allies, not protected.
    const looks: Point[] = l2StationLooks.map(([x, z]) => ({ x, z }));
    for (let i = 1; i <= 6; i++) {
      const p = this.snap(this.anchor(`l2-crew-${i}`));
      const id = o.spawnPedestrian(p, {
        role: 'firefighter',
        model: 'npc.firefighter-alive',
        tint: ['#c4473d', '#d4ad32', '#c4473d', '#2f4858', '#d4ad32', '#c4473d'][i - 1],
        tier: 'average',
        schedule: this.schedule(p, looks[i - 1], i === 3 || i === 4 ? 'chat' : i === 5 ? 'water' : 'look'),
      });
      const e = this.world.entities.get(id)!;
      e.civilian!.ally = allyState('firefighter');
      e.health = { current: l2.allies.firefighter.hp, max: l2.allies.firefighter.hp };
      this.s.crewIds.push(id);
    }
    // Three to five frightened, lightly injured civilians on the benches.
    for (let i = 1; i <= l2.calm.civiliansOnBenches; i++) {
      // Seated facing out of the bays (station-local +x).
      const bench = this.anchor(`l2-bench-${Math.min(4, i)}`),
        district = this.world.districts!.districts[0],
        [ox, oz] = district.origin;
      const prop = district.layout.placements
        .filter(q => q.id.startsWith('l2-station-') && q.assetId === 'prop.bench')
        .sort(
          (a, b) =>
            Math.hypot(a.position[0] + ox - bench.x, a.position[2] + oz - bench.z) -
            Math.hypot(b.position[0] + ox - bench.x, b.position[2] + oz - bench.z),
        )[0];
      // The hip target and the root lift come from the bench's own seat anchor (lift is relative to the ground the sitter stands on).
      const hip = prop && seatAnchor(prop.assetId, prop.position, prop.yaw, prop.scale, { x: ox, z: oz });
      const seat = { x: bench.x, z: bench.z },
        p = this.snap(seat, 0.35);
      const schedule = this.schedule(p, { x: p.x + Math.cos(l2Station.yaw) * 3, z: p.z - Math.sin(l2Station.yaw) * 3 }, 'sit', seat);
      if (hip) schedule[0].seatLift = hip.lift;
      const id = o.spawnPedestrian(p, { tier: 'frail', schedule });
      this.s.benchIds.push(id);
    }
  }
  private spawnCheckpoint(): void {
    const o = this.outbreak();
    // Behind the line, back from the gate: out of sight (> 16 m) of the cluster's block, close enough to cover the gate.
    const posts: Point[] = [
      { x: 79.4, z: 27.4 },
      { x: 79.4, z: 32.8 },
      { x: 80.6, z: 29.2 },
      { x: 80.6, z: 31.2 },
    ];
    for (const post of posts.slice(0, l2.checkpoint.officers)) {
      const p = this.snap(post, 0.35);
      const id = o.spawnPedestrian(p, {
        role: 'officer',
        model: 'npc.police-officer',
        tint: '#2f4858',
        tier: 'average',
        schedule: [{ activity: 'look', anchor: 'l2/post', target: p, facing: { x: 60, z: 30 }, ticks: 60 * 60 }],
      });
      const e = this.world.entities.get(id)!;
      e.civilian!.ally = { ...allyState('officer', p, true), gun: { ...l2.checkpoint.gun } };
      e.transform.yaw = Math.PI;
      this.s.officerIds.push(id);
    }
    const line: Point[] = [
      { x: 82.2, z: 28.6 },
      { x: 82.6, z: 30.6 },
      { x: 83.2, z: 27.4 },
      { x: 84, z: 29.6 },
      { x: 83.4, z: 31.8 },
      { x: 84.2, z: 33.2 },
      { x: 82.2, z: 33 },
      { x: 84.4, z: 27.8 },
    ];
    for (const at of line.slice(0, l2.checkpoint.civilians)) {
      const p = this.snap(at, 0.35);
      this.s.lineIds.push(
        o.spawnPedestrian(p, { schedule: [{ activity: 'look', anchor: 'l2/line', target: p, facing: { x: 95, z: 30 }, ticks: 60 * 60 }] }),
      );
    }
  }
  /** W1 dead bystanders: pedestrians already finished when L2 starts (lying in the crowd's death pose, never targets). */
  private spawnCorpses(): void {
    const o = this.outbreak();
    for (const d of l2Dressing)
      if (d.entity && d.kind === 'corpse') {
        const p = this.snap({ x: d.x, z: d.z }, 0.35),
          id = o.spawnPedestrian(p, { model: d.assetId, yaw: d.yaw, schedule: this.schedule(p, p) }),
          e = this.world.entities.get(id)!;
        e.civilian!.state = 'finished';
        e.civilian!.entered = this.world.tick - 600;
        e.appearance!.handProp = null;
      }
    // Campaign continuity: the pedestrians who died in this run's L1 still lie where they fell (src/levels/continuity.ts).
    for (const body of this.world.aftermath?.bodies ?? [])
      if (clearOfL2Script(body)) {
        const p = this.snap({ x: body.x, z: body.z }, 0.35),
          id = o.spawnPedestrian(p, { model: body.model, tint: body.tint, yaw: body.yaw, schedule: this.schedule(p, p) }),
          e = this.world.entities.get(id)!;
        e.civilian!.state = 'finished';
        e.civilian!.entered = this.world.tick - 600;
        e.appearance!.handProp = null;
      }
  }
  /** Every trapped civilian panics inside the market, then leaves through the forced doors. */
  private spawnTrapped(count: number): number[] {
    const o = this.outbreak(),
      ids: number[] = [],
      out = this.snap({ x: -49.6, z: -42.2 });
    for (let i = 0; i < count; i++) {
      const glass = l2.rescue.atGlass[i];
      // Protected children use the authored child proportions at native scale (E08 rule).
      const id = o.spawnPedestrian(
        out,
        { schedule: this.schedule(out, { x: -44, z: -36 }), ...(glass?.[3] === 'child' ? { model: 'npc.civilian-kid', child: true } : {}) },
        false,
      );
      const e = this.world.entities.get(id)!;
      e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
      ids.push(id);
      // Every prepared identity has an authored panic pose behind the glass.
      if (glass) {
        Object.assign(e.transform, { x: glass[0], z: glass[1], yaw: glass[2] });
        this.world.spatial.set(id, glass[0], glass[1]);
        if (glass[3] === 'child') e.civilian!.adult = false;
        e.civilian!.story = { clip: this.glassClip(glass[3], i, this.world.tick), start: this.world.tick - ((i * 23) % 50) };
        // Admit the final indoor pose, not the shared street staging point.
        // Search only inside the shop; generic admission can otherwise project
        // a crowded pose through the loading wall or the refrigerator bank.
        const poses: { x: number; z: number }[] = [];
        for (let x = -59.1 + l2.marketShiftX; x <= -52.3 + l2.marketShiftX; x += 0.25)
          for (let z = -46; z <= -38.95; z += 0.25) poses.push({ x, z });
        poses.sort((a, b) => Math.hypot(a.x - glass[0], a.z - glass[1]) - Math.hypot(b.x - glass[0], b.z - glass[1]));
        let admitted = false;
        for (const pose of [{ x: glass[0], z: glass[1] }, ...poses]) {
          if (pose.x < -59.1 + l2.marketShiftX || pose.x > -52.3 + l2.marketShiftX || pose.z < -46 || pose.z > -38.95) continue;
          Object.assign(e.transform, pose);
          groundAgent(this.world, e);
          if (!this.world.solids.clear(e.transform, e.combat!.radius, id)) continue;
          if (this.world.solids.admit(e, 'l2.trapped.pose', 0, false)) {
            admitted = true;
            break;
          }
        }
        if (!admitted) this.world.solids.admit(e, 'l2.trapped.pose', 0, false);
        if (!e.pendingAdmission) this.world.spatial.set(id, e.transform.x, e.transform.z);
        continue;
      }
      e.hidden = true;
      e.transform.x = -55.6 + l2.marketShiftX + ((i % 5) - 2) * 1.2;
      e.transform.z = -42.2 + ((Math.floor(i / 5) % 6) - 2.5) * 1.1;
      this.world.spatial.delete(id);
    }
    return ids;
  }
  /** Static collider + navigation blocker; recreated from state on checkpoint restore. */
  private wall(id: string, blocked: boolean): void {
    setWall(this.world, this.walls, id, 900_300 + Object.keys(WALLS).indexOf(id), WALLS[id], blocked);
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  /** Called by the mission when an objective completes (before its onComplete actions). */
  completed(id: string): void {
    if (!this.mission.state.l2) return;
    if (id === 'calm' && this.s.phase === 'calm') this.alarm();
    if (id === 'board') this.board();
    if (id === 'axe') this.takeAxe();
    if (id === 'ride' && (this.s.phase === 'ride' || this.s.phase === 'alarm')) {
      for (const c of this.s.crewIds) {
        const e = this.world.entities.get(c);
        if (e && e.health.current > 0 && !e.infected) {
          e.hidden = true;
          e.passengerOf = this.s.truckId;
          e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
          this.world.spatial.delete(c);
        }
      }
      if (!this.s.seated) this.board();
      this.s.phase = 'ride';
      this.s.departAt ||= this.world.tick;
      this.s.rideS = this.routeInfo().length;
      this.ride();
    }
    if (id === 'doors' && !this.s.doorsOpenAt) this.openDoors();
  }
  private alarm(): void {
    if (this.s.phase !== 'calm') return;
    const { world } = this.mission,
      tick = world.tick;
    // A few people still out on the streets, trying to get somewhere (civilians only: the town has no infected yet).
    // Never on or beside the truck's route lane (it is a kinematic ride that must not meet anybody).
    for (const [x, z] of l2.escape.civilians) {
      const p = this.offRoute(this.snap({ x, z }, 0.4));
      let q = this.offRoute(this.snap({ x: p.x + 6, z: p.z }, 0.4));
      if (this.nearRoute({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 })) q = this.offRoute(this.snap({ x: p.x + 2, z: p.z + 2 }, 0.4));
      this.outbreak().spawnPedestrian(p, { waypoints: [p, q] });
    }
    this.s.phase = 'alarm';
    this.s.alarmAt = tick;
    world.events.emit({ type: 'l2.alarm', tick });
    if (!this.mission.state.states.alarm) this.mission.setState('alarm', true);
    this.mission.radio('L2.call');
    // The crew drops everything and runs to the truck (within 2 s), then boards.
    for (const [i, id] of this.s.crewIds.entries()) {
      const e = world.entities.get(id),
        a = e?.civilian?.ally;
      if (!a) continue;
      e!.civilian!.story = null;
      a.run = this.seat(i);
      a.runSpeed = l2.calm.crewRunMs;
    }
  }
  /** Boarding points along the camera-facing (+x) flank (crew) and the crew door (player): the boarding reads from the screen side. */
  private seat(i: number): Point {
    const t = this.world.entities.get(this.s.truckId)!.transform,
      side = 1,
      along = -3.9 - (i % 2) * 0.6;
    return this.snap(
      {
        x: t.x + Math.cos(t.yaw) * along + Math.sin(t.yaw) * side * (1.4 + Math.floor(i / 2) * 0.65),
        z: t.z - Math.sin(t.yaw) * along + Math.cos(t.yaw) * side * (1.4 + Math.floor(i / 2) * 0.65),
      },
      0.35,
    );
  }
  /** The protected corgi uses its normal deterministic path and trot before boarding last. */
  boardCompanion(e: EntitySnapshot): boolean {
    const s = this.mission.state.l2,
      c = e.companion;
    if (!s || !c) return false;
    if (e.health.current <= 0 || e.infected) return false;
    if (s.phase === 'arrived' && e.passengerOf === s.truckId && s.companionExit) {
      const t = this.world.entities.get(s.truckId)!.transform,
        elapsed = this.world.tick - s.arrivedAt;
      const start = ticks(0.8 + s.crewIds.length * 0.6),
        u = Math.max(0, Math.min(1, (elapsed - start) / ticks(0.5)));
      if (elapsed < start) return true;
      e.hidden = false;
      e.transform.x = t.x + (s.companionExit.x - t.x) * (0.55 + 0.45 * u);
      e.transform.z = t.z + (s.companionExit.z - t.z) * (0.55 + 0.45 * u);
      e.transform.y = 0.3 + 0.45 * (1 - u);
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      if (u >= 1) {
        delete e.passengerOf;
        this.world.solids.admit(e, 'l2.companion.exit');
      }
      return true;
    }
    if (!s.companionBoard || s.phase !== 'alarm' || !s.seated) return false;
    const target = s.companionBoard!,
      reached = Math.hypot(e.transform.x - target.x, e.transform.z - target.z) < 1;
    let crewAboard = true;
    for (const id of s.crewIds) {
      const rider = this.world.entities.get(id);
      if (rider && rider.health.current > 0 && !rider.infected && !rider.hidden) {
        crewAboard = false;
        break;
      }
    }
    if (!s.companionEnter && reached && crewAboard && this.world.tick >= (s.boardingAt ?? this.world.tick) + ticks(2.4))
      s.companionEnter = { tick: this.world.tick, x: e.transform.x, z: e.transform.z };
    if (s.companionEnter) {
      const t = this.world.entities.get(s.truckId)!.transform,
        u = Math.min(1, (this.world.tick - s.companionEnter.tick) / ticks(0.25));
      const doorX = t.x - Math.cos(t.yaw) * 3.5 + Math.sin(t.yaw) * 0.35,
        doorZ = t.z + Math.sin(t.yaw) * 3.5 + Math.cos(t.yaw) * 0.35;
      e.transform.x = s.companionEnter.x + (doorX - s.companionEnter.x) * u;
      e.transform.z = s.companionEnter.z + (doorZ - s.companionEnter.z) * u;
      e.transform.y = 0.3 + 0.45 * u;
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      if (u >= 1) {
        e.hidden = true;
        e.passengerOf = s.truckId;
        if (c.velocity) c.velocity.x = c.velocity.z = 0;
        this.world.spatial.delete(e.id);
      }
    } else this.world.npcs!.move(e, target, 4.4, c, 0.3, 2400);
    return true;
  }
  private takeAxe(): void {
    const combat = this.world.combat;
    if (!combat || this.s.axe) return;
    this.s.axe = true;
    const left = combat.runner.loadout.state.LEFT.rack.map(s => s.id).filter(id => id !== l2WeaponPickup && id !== 'weapon.kick');
    const right = combat.runner.loadout.state.RIGHT.rack.map(s => s.id);
    combat.setLoadout([l2WeaponPickup, ...left].slice(0, Math.max(2, combat.rackCapacity)), right);
    combat.runner.loadout.state.selectedSide = 'LEFT';
    this.world.events.emit({
      type: 'pickup.collected',
      tick: this.world.tick,
      sourceId: 1,
      pickupId: 0,
      side: 'LEFT',
      actionId: l2WeaponPickup,
      replaced: null,
    });
  }
  private board(): void {
    const { world } = this.mission,
      player = world.entities.get(1)!,
      tick = world.tick;
    if (this.s.seated || this.s.phase !== 'alarm') return;
    if (!this.s.axe) this.mission.state.steps.axe.status = 'cancelled';
    if (world.vehicles) world.vehicles.transition = { carId: this.s.truckId, kind: 'enter', tick, side: 1, from: { ...player.transform } };
    this.s.seated = true;
    this.s.boardingAt = tick;
    this.s.companionBoard = this.seat(0);
    player.hidden = false;
    player.survivor!.scriptedClip = 'enter-car';
    player.survivor!.animationTick = tick;
    this.s.crewBoardFrom = this.s.crewIds.map(() => null);
    world.physics.playerCollider!.setEnabled(false);
    world.player!.locomotion.reset();
    this.mission.setState('boarded', true);
    world.storyLock = { scripted: null, skip: false };
    world.events.emit({ type: 'vehicle.entered', tick, sourceId: this.s.truckId, targetId: 1, role: 'passenger' });
  }
  private routeInfo() {
    if (!this.route) {
      const pts = l2TruckRoute.map(([x, z]) => ({ x, z })),
        cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      this.route = { pts, cum, length: cum.at(-1)! };
    }
    return this.route;
  }
  /** True within `m` metres of the truck route polyline. */
  private nearRoute(p: Point, m = 5): boolean {
    const r = this.routeInfo();
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        abx = b.x - a.x,
        abz = b.z - a.z,
        t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / (abx * abx + abz * abz)));
      if (Math.hypot(p.x - a.x - abx * t, p.z - a.z - abz * t) < m) return true;
    }
    return false;
  }
  /** The nearest clear point at least 5 m from the route (the point itself when it already is). */
  private offRoute(p: Point): Point {
    if (!this.nearRoute(p)) return p;
    const nav = this.world.infected!.nav;
    for (let d = 1; d <= 14; d++)
      for (let k = 0; k < 16; k++) {
        const x = p.x + Math.cos((k * Math.PI) / 8) * d,
          z = p.z + Math.sin((k * Math.PI) / 8) * d;
        if (!this.nearRoute({ x, z }) && nav.clear(x, z, 0.4)) return { x, z };
      }
    return p;
  }
  /** Continuous, right-lane curved motion shared with the isolated Scene Lab QA. */
  private ride(): void {
    const car = this.world.vehicles!.cars.get(this.s.truckId);
    if (!car) return;
    this.driver ??= new L2TruckDrive(this.world, this.s);
    const arrived = this.driver.step(),
      t = car.entity.transform;
    this.carry(t.x, t.z);
    if (arrived) this.arrive();
  }
  /** Seated player, crew and corgi ride with the truck (hidden, no input). */
  private carry(x: number, z: number): void {
    const { world } = this.mission;
    if (this.s.seated) {
      relocatePlayer(world, x, z);
    }
    for (const e of world.entities.iterate())
      if (e.hidden && e.passengerOf === this.s.truckId && e.health.current > 0 && !e.infected) {
        e.transform.x = x;
        e.transform.z = z;
        world.spatial.delete(e.id);
      }
  }
  private arrive(): void {
    const { world } = this.mission,
      tick = world.tick,
      s = this.s;
    s.phase = 'arrived';
    s.arrivedAt = tick;
    s.rideV = 0;
    world.events.emit({ type: 'l2.truckArrived', tick });
    this.parkNav(true);
    // The courier steps down at the crew door, then control returns with the
    // authored dismount pose; crew leave the compartment in their own stagger.
    const t = world.entities.get(s.truckId)!.transform,
      player = world.entities.get(1)!;
    const side = (lx: number, lz: number) =>
      this.snap({ x: t.x + Math.cos(t.yaw) * lx + Math.sin(t.yaw) * lz, z: t.z - Math.sin(t.yaw) * lx + Math.cos(t.yaw) * lz }, 0.45);
    const out = side(0.6, -1.9);
    if (world.vehicles) world.vehicles.transition = { carId: s.truckId, kind: 'exit', tick, side: -1, from: { ...t } };
    Object.assign(player.transform, { x: out.x, z: out.z });
    player.hidden = false;
    player.survivor!.scriptedClip = 'dismount';
    player.survivor!.animationTick = tick;
    s.seated = false;
    world.solids.admit(player, 'l2.vehicle.exit');
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    world.physics.playerCollider!.setEnabled(true);
    world.player!.locomotion.reset();
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, out.x, out.z);
    world.player!.setCheckpoint(player.transform);
    world.storyLock = { scripted: null, skip: false };
    world.clearInput();
    world.events.emit({ type: 'vehicle.exited', tick, sourceId: s.truckId, targetId: 1, role: 'passenger' });
    s.companionExit = side(-1.6, -2.2);
    if (!this.mission.state.states.arrived) this.mission.setState('arrived', true);
  }
  private crewExit(): void {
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
        (s.crewExitTo ??= [])[i] = this.snap(
          { x: t.x + Math.cos(t.yaw) * lx + Math.sin(t.yaw) * lz, z: t.z - Math.sin(t.yaw) * lx + Math.cos(t.yaw) * lz },
          0.35,
        );
        e.civilian.story = { clip: 'npc-stand-up', start: tick };
      }
      const p = s.crewExitTo[i]!,
        u = Math.min(1, elapsed / ticks(0.6)),
        weight = u * u * (3 - 2 * u);
      const y = s.crewBoardFrom?.[i]?.y ?? 0.7;
      e.hidden = false;
      e.transform.x = t.x + (p.x - t.x) * (0.55 + 0.45 * weight);
      e.transform.z = t.z + (p.z - t.z) * (0.55 + 0.45 * weight);
      e.transform.y = y + 0.65 * (1 - weight);
      world.spatial.set(id, e.transform.x, e.transform.z);
      if (u < 1) continue;
      delete e.passengerOf;
      world.solids.admit(e, 'l2.passenger.exit');
      e.civilian.story = null;
      // Three to the chained front doors, three to the loading door: an urgent run, not a jog.
      const [x, z] = l2.rescue.crewDoors[i];
      e.civilian!.ally.run = this.snap({ x, z }, 0.35);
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
    this.clearLurkers();
    s.say = null;
    for (const door of ['l2-door-front', 'l2-door-loading']) this.cue('prop.break', this.anchor(door), 1);
    world.events.emit({ type: 'gate.changed', tick, id: 'l2-door-front', open: true });
    world.events.emit({ type: 'gate.changed', tick, id: 'l2-door-loading', open: true });
    world.events.emit({ type: 'l2.doorsOpen', tick });
    this.mission.radio('L2.doors');
    world.toys?.armAlarms();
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
      for (let i = 0; i < count; i++) s.ambush.push({ id: 0, door, at: tick + ticks(0.05 + i * 0.45 + (k++ % 3) * 0.1) });
    this.emergeAmbush(tick);
    if (!this.mission.state.states['doors-open']) this.mission.setState('doors-open', true);
    this.mission.requestCheckpoint('doors');
  }
  private spawnRoute(): void {
    const s = this.s,
      scale = (this.world.infected!.director.tier === 'low' ? l2.escape.lowScale : 1) * (1 - this.relief());
    this.world.infected!.director.strict = true;
    // These corners must be populated before the walk: waiting for the radio can put the first one in view.
    for (const [i, [x, z, size]] of l2.escape.scattered.entries()) {
      for (let n = 0; n < Math.ceil(size * scale); n++) s.pending.push({ id: 0, door: `l2-route-edge-${i + 1}`, at: 0, home: { x, z } });
    }
    this.reserveArrivals();
    this.emergePending(true);
  }
  private emergeAmbush(tick: number): void {
    const s = this.s;
    for (const a of s.ambush)
      if (!a.id && tick >= a.at) {
        // Future arrivals wait behind two real conversion slots. Once firefighters
        // turn, their freed reservation admits the deferred members of this same wave.
        const turning = [...this.world.entities.iterate()].filter(ownsTurnSlot).length;
        if (this.world.infected!.director.count + turning >= this.world.infected!.director.cap - this.firefighterTurnReserve()) continue;
        // Each street runs at the exit nearest to it (the crowd streaming out), not at the courier.
        const [x, z] = l2.rescue.ambushRush[a.door] ?? [-46.5, -38],
          id = this.emerge(a.door, { x, z });
        // Cap/admission pressure defers this identity; it must not cancel an authored arrival.
        if (id) {
          a.id = id;
          s.ambushIds.push(id);
          this.reserveArrivals();
        }
      }
  }
  /**
   * An infected comes out of a building door: a pedestrian turned in place (same pipeline as L1), stumbling out two metres
   * and joining the ordinary AI toward `toward` (an event position, never a tracked target). Returns the id or 0 at the cap.
   */
  private emerge(door: string, toward: Point, home?: Point): number {
    const { world } = this.mission,
      ai = world.infected!,
      o = this.outbreak(),
      a = this.anchor(door);
    // Later street batches share the cap, but cannot consume the still-staggered market alarm's quota.
    const alarmSlots = home && !this.s.radioAt ? this.s.ambush.filter(a => !a.id).length : 0;
    if (!a || ai.director.count >= ai.director.cap - alarmSlots || !ai.pool.length) return 0;
    const out = this.snap({ x: a.x, z: a.z }, 0.45);
    const id = o.spawnPedestrian(out),
      e = world.entities.get(id)!;
    o.turnNow(e);
    if (!e.infected) return 0;
    if (e.combat) e.combat.staggerUntil = world.tick + 30;
    if (door.startsWith('refuge-door-'))
      world.events.emit({ type: 'gate.changed', tick: world.tick, id: door.replace('refuge-door-', 'door-'), open: true });
    const brain = e.infected.l1;
    // Street population: home + leash only (no rush, which would start the panic flow). The ambush runs at the forecourt.
    if (brain && home) {
      brain.homeX = home.x;
      brain.homeZ = home.z;
      brain.leashM = l2.escape.leashM;
      if (door.startsWith('l2-street-edge-') || door.startsWith('l2-route-edge-')) {
        if (door.startsWith('l2-route-edge-')) brain.leashM = 1.5;
        // Singles watch their approach. A street group looks in different
        // directions instead of all four immediately facing the same courier.
        const yaw = door.startsWith('l2-street-edge-')
          ? hash(id * 17 + world.seed) * Math.PI * 2
          : Math.abs(home.x + 30) <= 5 || home.x === -64
            ? Math.PI / 2
            : Math.PI;
        e.transform.yaw = brain.lookYaw = yaw;
        brain.looking = true;
        brain.pauseUntil = world.tick + ticks(l2.escape.streetLookS);
      } else {
        // Door exits walk onto their street instead of drifting behind the buildings.
        ai.rush(id, home, world.tick + ticks(18));
      }
    }
    // The northern door needs a long route around its block, not a 30 m straight line.
    else ai.rush(id, toward, world.tick + ticks(30), true);
    return id;
  }
  /** Escape population and the bridge cluster: planned at the alarm, each member emerges once its door is out of view. */
  private spawnEscape(): void {
    this.retireDistantAmbush(true);
    // The rescue fight needs room for bite-derived infections. Queue the
    // street singles on break-away, before the courier reaches their corners,
    // rather than occupying all six remaining low-tier slots at doors-open.
    const s = this.s,
      doors = Object.keys(this.mission.def.anchors).filter(n => n.startsWith('refuge-door-') || n.startsWith('l2-street-edge-'));
    // Admissions and get-ups share the unchanged living cap.
    this.world.infected!.director.strict = true;
    const forecourt = this.anchor('l2-forecourt'),
      market = this.anchor('l2-door-front');
    const near = (home: Point) =>
      doors
        .map(d => ({ d, a: this.anchor(d) }))
        .filter(({ a }) => Math.hypot(a.x - forecourt.x, a.z - forecourt.z) >= 42 && Math.hypot(a.x - market.x, a.z - market.z) >= 42)
        .sort((p, q) => Math.hypot(p.a.x - home.x, p.a.z - home.z) - Math.hypot(q.a.x - home.x, q.a.z - home.z));
    // Death-loop relief: a courier who keeps dying on the break-away meets a thinner street population.
    const scale = (this.world.infected!.director.tier === 'low' ? l2.escape.lowScale : 1) * (1 - this.relief());
    // Prepare the unchanged bridge quota after the current street encounter.
    const cluster: Pending[] = [];
    const [cx, cz] = l2.cluster.home,
      home = { x: cx, z: cz },
      list = near(home)
        .filter(e => e.d.startsWith('refuge-door-'))
        .slice(0, 4);
    // The bridge cluster is a fixed authored encounter (12–16 identities in both tiers); low tier
    // difficulty comes from damage/attack tuning, not thinning its visual and tactical formation.
    for (let i = 0; i < l2.cluster.count; i++) cluster.push({ id: -2, door: list[i % list.length].d, at: 0, home });
    for (const [x, z, size] of [...l2.escape.groups].sort((a, b) => b[2] - a[2])) {
      const home = { x, z },
        list = near(home).slice(0, 1);
      // Low-tier formations need four actual admissions, including the two
      // outlying homes that otherwise became singletons. Their queue still
      // shares the unchanged cap with the rescue and bridge populations.
      const formation = this.world.infected!.director.tier === 'low' ? Math.max(4, size) : size;
      const count = formation >= 4 ? Math.ceil(formation * (1 - this.relief())) : Math.ceil(size * scale);
      for (let i = 0; i < count; i++) s.pending.push({ id: 0, door: list[i % list.length].d, at: 0, home });
    }
    // Singles keep their authored corners, but do not split the three street
    // formations into partial groups at the low cap.
    this.spawnRoute();
    // The street formations are the current encounter; the bridge quota waits
    // behind them until the courier leaves those streets out of view.
    s.pending.push(...cluster);
    s.escapeSpawned = true;
    this.reserveArrivals();
    this.emergePending(true);
  }
  private emergePending(all = false): void {
    const { world } = this.mission,
      s = this.s,
      ai = world.infected!,
      p = world.entities.get(1)!.transform;
    if (!all && world.tick % 10 !== 0) return;
    let spawned = 0;
    for (const q of s.pending as Pending[]) {
      if (q.id > 0 || q.id === -1 || (!all && spawned >= 2)) continue;
      const a = this.anchor(q.door);
      // Route corners use the director's normal 18 m exclusion: a courier waiting at the truck
      // is only 22 m from the first corner. The full silhouette must still be outside the frame.
      const exclusionM = q.door.startsWith('l2-route-edge-') ? 18 : 25;
      if (!ai.director.offscreen(a) || Math.hypot(a.x - p.x, a.z - p.z) < exclusionM) continue;
      const cluster = q.id === -2,
        id = this.emerge(q.door, q.home, q.home);
      if (!id) {
        if (ai.director.count >= ai.director.cap) break;
        continue;
      }
      const e = world.entities.get(id)!;
      q.id = id;
      q.at = world.tick;
      q.x = e.transform.x;
      q.z = e.transform.z;
      q.seen = !ai.director.offscreen(e.transform);
      spawned++;
      (cluster ? s.clusterIds : s.escapeIds).push(id);
    }
    this.reserveArrivals();
  }

  /** Like L3's street retirement, offscreen actors free slots for the next
   * encounter. Preserve visible actors, bodies, biters and courier pursuers. */
  private retireDistantAmbush(starting = false): void {
    const { world } = this.mission,
      ai = world.infected!,
      p = world.entities.get(1)!.transform;
    if (!starting && (!this.s.escapeSpawned || world.tick % 10 !== 0 || !this.s.pending.some(q => q.id === -2 || q.id === 0))) return;
    // Preserve the first staggered arrivals while they reach the rescue fight.
    // Once that opening has played, ordinary offscreen retirement can yield
    // their surplus slots to the prepared streets before the radio call.
    const collapseAttackers = new Set(this.s.ambushIds.slice(0, 10));
    const marketAmbushers = new Set(this.s.ambushIds);
    const rescue = new Set([...this.s.ambushIds, ...this.s.trappedIds, ...this.s.crewIds]);
    for (const id of [...rescue, ...this.s.escapeIds]) {
      const e = world.entities.get(id),
        b = e?.infected,
        brain = b?.l1;
      if (!e || !b || e.health.current <= 0 || b.recoverAt >= 0 || brain?.mode === 'bite' || brain?.targetId === 1) continue;
      // Every authored market ambusher must finish its approach and remain
      // available through the rescue fight before it can be recycled for
      // later street capacity. The first-ten opening grace below is not
      // sufficient: later staggered arrivals can still be offscreen after
      // that grace expires. The fight's own streets box preserves them
      // through the doors window; once that window has played out, only the
      // 60 m rule does. Past it (the courier has broken away; the fight is
      // offscreen behind her — the same offscreen contract as the street
      // retirement below), the unengaged leftovers would mill behind an
      // abandoned fight holding their slots through the whole escape; they
      // free them for the prepared street formations instead (L2-11's slot
      // recycling lever). While the courier stands at the doors the 60 m
      // rule still preserves the whole fight.
      const doorsWindowDone = world.tick - this.s.doorsOpenAt >= ticks(l2.rescue.radioAfterS);
      if (
        marketAmbushers.has(id) &&
        (Math.hypot(p.x - e.transform.x, p.z - e.transform.z) <= 60 ||
          (!doorsWindowDone && (e.transform.x < -64 || e.transform.x > -36 || e.transform.z < -52 || e.transform.z > -24)))
      )
        continue;
      // Street preparation may begin during the collapse, but its quota must
      // not retire its opening attackers before their first approach completes.
      if (!this.s.radioAt && world.tick - this.s.doorsOpenAt < ticks(4) && collapseAttackers.has(id)) continue;
      if (!rescue.has(id)) {
        // Prepared street formations belong to the next encounter. Preserve
        // them through its opening census before recycling distant members.
        if (starting || !this.s.radioAt) continue;
        const origin = this.anchor('l2-forecourt');
        // A distant group ahead still belongs to the walk. Only retire street
        // groups after the courier has advanced beyond their rescue distance.
        if (
          Math.hypot(p.x - origin.x, p.z - origin.z) <= Math.hypot(e.transform.x - origin.x, e.transform.z - origin.z) ||
          Math.hypot(e.transform.x - p.x, e.transform.z - p.z) <= 60
        )
          continue;
      }
      if (ai.director.offscreen(e.transform, e.transform.y - 0.7)) ai.release(e);
    }
  }

  // ---------------------------------------------------------------------------------------------------------- tick
  update(): void {
    const { world, state } = this.mission,
      s = state.l2;
    if (!s) return;
    const tick = world.tick,
      player = world.entities.get(1)!;
    this.retireDistantAmbush();
    if (player.hidden) this.mission.setState('boarded', true);
    if (!s.escapeSpawned) this.reserveArrivals();
    if (s.phase === 'calm') {
      if (tick === this.mission.state.steps.axe.started + ticks(8)) this.mission.radio('L2.captain');
      if (tick - state.steps.calm.started >= this.alarmDelayTicks) this.alarm();
      return;
    }
    if (s.phase === 'alarm') {
      if (s.seated && !player.hidden) {
        const boardedAt = s.boardingAt ?? tick;
        if (tick >= boardedAt + ticks(2)) {
          player.hidden = true;
          delete player.survivor!.scriptedClip;
          player.survivor!.animation = 'idle';
          player.survivor!.animationTick = tick;
        } else {
          player.survivor!.scriptedClip = 'enter-car';
          player.survivor!.animationTick = boardedAt;
        }
      }
      for (const [i, id] of s.crewIds.entries()) {
        const e = world.entities.get(id),
          a = e?.civilian?.ally;
        if (!e || !a || e.hidden) continue;
        if (e.health.current <= 0 || e.infected) continue;
        // Seated crew have no station routine: its expiry otherwise makes them exit inside the moving truck.
        // Wait for the courier's interaction, then finish the existing walk
        // clip with the authored sit-down/climb pose, staggered by seat order.
        const start = (s.boardingAt ?? tick) + i * 24;
        // The truck's navigation clearance can stop a runner short of the
        // target cell. Hand off to the step animation once within reach.
        if (s.seated && a.run && Math.hypot(a.run.x - e.transform.x, a.run.z - e.transform.z) < 1.2) a.run = null;
        let earlierBoarded = true;
        for (let j = 0; j < i; j++) {
          const previous = world.entities.get(s.crewIds[j]);
          if (previous && previous.health.current > 0 && !previous.infected && !previous.hidden) {
            earlierBoarded = false;
            break;
          }
        }
        if (s.seated && !a.run && tick >= start && earlierBoarded) {
          const story = e.civilian!.story;
          if (story?.clip !== 'npc-sit-down') {
            e.civilian!.story = { clip: 'npc-sit-down', start: tick };
            (s.crewBoardFrom ??= [])[i] = { x: e.transform.x, y: e.transform.y, z: e.transform.z };
            e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
          } else if (tick - story.start >= ticks(0.4)) {
            e.hidden = true;
            e.passengerOf = s.truckId;
            e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
            world.spatial.delete(id);
          } else {
            const from = s.crewBoardFrom?.[i],
              truck = world.entities.get(s.truckId)!.transform;
            if (from) {
              const u = (tick - story.start) / ticks(0.4),
                weight = u * u * (3 - 2 * u);
              // Cross the rear sill into the enclosed body before hiding.
              const doorX = truck.x - Math.cos(truck.yaw) * 3.5 + Math.sin(truck.yaw) * 0.35;
              const doorZ = truck.z + Math.sin(truck.yaw) * 3.5 + Math.cos(truck.yaw) * 0.35;
              e.transform.x = from.x + (doorX - from.x) * weight;
              e.transform.z = from.z + (doorZ - from.z) * weight;
              e.transform.y = from.y + 0.65 * weight;
              world.spatial.set(id, e.transform.x, e.transform.z);
            }
          }
        }
      }
      const crewIn = s.crewIds.every(id => {
        const e = world.entities.get(id);
        return !e || e.health.current <= 0 || !!e.infected || e.hidden === true;
      });
      let companionIn = true;
      for (const e of world.entities.iterate())
        if (e.companion && e.health.current > 0 && !e.infected && e.hidden !== true) {
          companionIn = false;
          break;
        }
      if (s.seated && player.hidden && crewIn && companionIn) {
        s.phase = 'ride';
        s.departAt = tick;
        this.parkNav(false);
        world.events.emit({ type: 'l2.truckDeparted', tick });
      }
      if (s.seated && player.hidden) this.carry(world.entities.get(s.truckId)!.transform.x, world.entities.get(s.truckId)!.transform.z);
    }
    if (s.phase === 'ride') this.ride();
    if (s.pending.length) this.emergePending();
    if (s.phase === 'arrived') {
      if (tick - s.arrivedAt >= ticks(0.5) && player.survivor?.scriptedClip === 'dismount') {
        delete player.survivor.scriptedClip;
        world.storyLock = null;
      }
      if (
        !s.atDoorsAt &&
        tick - s.arrivedAt >= ticks(0.8) &&
        (!s.crewExitAt || s.crewIds.some(id => world.entities.get(id)?.passengerOf === s.truckId))
      )
        this.crewExit();
      if (s.crewExitAt && !s.atDoorsAt) {
        const crew = s.crewIds
          .map(id => world.entities.get(id))
          .filter((e): e is EntitySnapshot => !!e?.civilian?.ally && e.health.current > 0 && !e.infected);
        let companionOut = true;
        for (const e of world.entities.iterate())
          if (e.companion && e.health.current > 0 && !e.infected && e.passengerOf === s.truckId) {
            companionOut = false;
            break;
          }
        if (
          (companionOut &&
            crew.every(
              e =>
                !e.hidden &&
                e.passengerOf !== s.truckId &&
                (!e.civilian!.ally!.run ||
                  Math.hypot(e.civilian!.ally!.run.x - e.transform.x, e.civilian!.ally!.run.z - e.transform.z) < 1.5),
            )) ||
          tick - s.crewExitAt > ticks(8)
        ) {
          s.atDoorsAt = tick;
          s.phase = 'doors';
          world.events.emit({ type: 'l2.firefightersAtDoors', tick });
          for (const e of crew) {
            const a = e.civilian!.ally!,
              role = l2.rescue.crewDoors[s.crewIds.indexOf(e.id)]?.[2];
            a.forceUntil = tick + ticks(l2.rescue.forceDoorsS);
            a.run = null;
            a.forceClip = role === 'direct' ? 'npc-stand-back' : undefined;
            e.transform.yaw = e.transform.x > -52 ? Math.PI : Math.PI / 2;
          }
        }
      }
    }
    if (!s.doorsOpenAt) this.trappedPanic(tick);
    if (s.phase === 'doors' && tick - s.atDoorsAt >= ticks(l2.rescue.forceDoorsS)) this.openDoors();
    if (s.trips?.length) this.tripsUpdate(tick);
    if (s.flee?.length)
      for (const f of s.flee)
        if (f.at === tick) {
          const e = this.world.entities.get(f.id);
          if (e) this.outbreak().panic(e, this.anchor('l2-door-front'));
        }
    if (s.doorsOpenAt) {
      this.emergeAmbush(tick);
      this.release(tick);
      const door = this.anchor('l2-door-front'),
        away = Math.hypot(player.transform.x - door.x, player.transform.z - door.z) >= l2.rescue.radioAwayM;
      // The street population exists once the courier breaks away or the fall-back call goes out (+45 s): the outbreak is
      // already in the streets, whatever happens at the doors. Under the shared cap it waits for free slots.
      const radioDue = tick - s.doorsOpenAt >= ticks(l2.rescue.radioAfterS);
      const preparing = Math.hypot(player.transform.x - door.x, player.transform.z - door.z) >= ESCAPE_PREPARE_M;
      const prepareDue = tick - s.doorsOpenAt >= ticks(l2.rescue.radioAfterS - ESCAPE_PREPARE_LEAD_S);
      if (!s.escapeSpawned && (preparing || prepareDue || s.radioAt || radioDue)) this.spawnEscape();
      if (!s.radioAt) {
        const forecourt = this.anchor('l2-forecourt'),
          living = world.infected!.active.filter(e => e.health.current > 0);
        // An early break-away must wait for actual street admissions under
        // the shared cap, rather than announce the next encounter half-filled.
        const escapeReady =
          living.filter(e => Math.hypot(e.transform.x - forecourt.x, e.transform.z - forecourt.z) >= 40).length >= 25 &&
          living.filter(e => e.infected?.l1?.mode === 'chase' && e.infected.l1.targetId === 1).length <= living.length * 0.2;
        // The bridge census reads the street population at this call. The doors
        // fight holds the shared living cap, so the street formations admit one
        // member per recycled slot and the call waits for that authored admission
        // to finish — groups first, then the walk's singles at their corners —
        // rather than read the streets half-formed (the L2-11 low-tier street
        // admission window; no count, cap or formation changes). A stalled doors
        // clear-down cannot stall the story: past the backstop the call goes out
        // with whatever stands.
        const streetPending = s.pending.some(
          q => q.id === 0 && (q.door.startsWith('l2-street-edge-') || q.door.startsWith('l2-route-edge-')),
        );
        const backstop = tick - s.doorsOpenAt >= ticks(l2.rescue.radioAfterS + 45);
        // The courier standing at the marked checkpoint spot never waits for the street census: the call goes out at once.
        const atCheckpoint = this.inZone(player.transform);
        if (atCheckpoint || ((radioDue || (away && escapeReady)) && (!streetPending || backstop))) {
          s.radioAt = tick;
          s.phase = 'escape';
          // The collapse window has ended. Free only safely distant actors so
          // prepared street groups can complete the bridge census at radio.
          this.retireDistantAmbush(true);
          this.emergePending(true);
          world.events.emit({ type: 'l2.radio', tick });
          this.mission.radio('L2.radio');
          this.mission.setState('radio', true);
          (s.cpWait ??= []).push('escape');
        }
      }
    }
    if (s.radioAt && !s.clusterReached) {
      const [cx, cz] = l2.cluster.home;
      if (Math.hypot(player.transform.x - cx, player.transform.z - cz) <= l2.cluster.triggerM) {
        s.clusterReached = true;
        s.cpWait = ['cluster']; /* supersedes a still-waiting escape checkpoint */
      }
    }
    if (this.mercyDue) this.mercy();
    this.calmCheckpoint(player);
    // The bridge receives a horde on arrival, even when the courier used the riverside bypass.
    // A fixed event position draws the approach group; ordinary sight still chooses every human target.
    const bridge = this.anchor('l2-gate');
    if (
      s.radioAt &&
      !s.clusterSpawned &&
      Math.hypot(player.transform.x - bridge.x, player.transform.z - bridge.z) < l2.checkpoint.hordeTriggerM
    ) {
      s.clusterSpawned = true;
      for (const id of s.clusterIds)
        world.infected!.rush(id, { x: l2.checkpoint.gateX - 8, z: 30 }, tick + ticks(l2.checkpoint.hordeRushS));
    }
    this.checkpointGate(tick, player);
    // Officers cover the courier's approach (they hold fire otherwise) and wave them in while nothing threatens the line.
    const gate = this.anchor('l2-gate'),
      cover = s.gateClosedAt > 0 || Math.hypot(player.transform.x - gate.x, player.transform.z - gate.z) <= l2.checkpoint.coverM;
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
      Math.hypot(player.transform.x - gate.x, player.transform.z - gate.z) <= l2.checkpoint.coverM &&
      world.infected!.active.some(
        e => e.health.current > 0 && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 10,
      )
    ) {
      s.runKidAt = tick;
      this.mission.radio('L2.runKid');
    }
    if (s.radioAt && !s.gateClosedAt)
      for (const id of s.officerIds) {
        const e = world.entities.get(id),
          c = e?.civilian;
        if (!c?.ally || c.ally.targetId) continue;
        const near = Math.hypot(player.transform.x - e!.transform.x, player.transform.z - e!.transform.z) < 30;
        if (near && c.story?.clip !== 'npc-wave-in') c.story = { clip: 'npc-wave-in', start: tick };
        else if (!near && c.story) c.story = null;
      }
  }
  /**
   * Trapped civilians burst out through both doors over ~11 s, starting the tick the doors open: they run (their own flee
   * speed) in a fan away from their door, on to a farther point, then turn and look back at the shop until something
   * frightens them. Every `tripEvery`-th one trips after a few metres; the next person out of that door stops to help.
   */
  private release(tick: number): void {
    const s = this.s,
      total = s.trappedIds.length,
      r = l2.rescue;
    if (s.released >= total) return;
    // `released` counts people through the doors; those at the glass were already visible.
    const due = Math.min(total, 1 + Math.floor((tick - s.doorsOpenAt) / (ticks(r.releaseOverS) / total)));
    for (; s.released < due; s.released++) {
      const i = s.released,
        id = s.trappedIds[i],
        e = this.world.entities.get(id);
      if (!e?.civilian) continue;
      const front = i % 2 === 0,
        k = Math.floor(i / 2) % 5;
      const at = front ? { x: -50.4, z: -44 + k * 0.9 } : { x: -57.4 + k * 0.9, z: -36.8 };
      // Search outwards from this door. An unconstrained nearest-point search
      // may choose the market interior when the doorstep is crowded.
      for (let d = 0; d <= 4; d += 0.25) {
        const x = at.x + (front ? d : 0),
          z = at.z + (front ? 0 : d);
        const y = 0.7 + (this.world.districts?.groundHeight(x, z) ?? 0);
        if (this.world.solids.clear({ x, y, z }, 0.35, id)) {
          at.x = x;
          at.z = z;
          break;
        }
      }
      Object.assign(e.transform, at);
      e.transform.yaw = front ? 0 : -Math.PI / 2;
      e.hidden = false;
      this.world.spatial.set(id, at.x, at.z);
      e.transform.y = 0.7 + (this.world.districts?.groundHeight(at.x, at.z) ?? 0);
      // This is a release through the door, rather than motion from the old
      // glass pose. Admit it so congestion cannot roll the civilian back inside.
      this.world.solids.admit(e, 'l2.rescue.release', 0);
      const c = e.civilian;
      c.pauseUntil = tick;
      c.scheduleStep = 0;
      c.activityUntil = 0;
      c.story = null;
      if (c.l1) c.l1.walkSpeed = c.l1.fleeSpeed * (0.85 + hash(id * 3 + this.world.seed) * 0.15);
      // A fan away from the door (front: east, loading: south), each person its own heading and distance.
      const heading = (front ? 0 : Math.PI / 2) + (((i * 0.618 + hash(id + this.world.seed * 31)) % 1) * 2 - 1) * r.burstSpreadDeg * DEG;
      const d1 = r.burstM[0] + hash(id * 5) * (r.burstM[1] - r.burstM[0]),
        burst = this.snap({ x: at.x + Math.cos(heading) * d1, z: at.z + Math.sin(heading) * d1 }, 0.35);
      const look = r.lookBackS[0] + hash(id * 7) * (r.lookBackS[1] - r.lookBackS[0]);
      c.schedule = [
        { activity: 'walk', anchor: 'l2/out', target: burst, ticks: 1 },
        { activity: 'look', anchor: 'l2/out', target: burst, facing: this.anchor('l2-door-front'), ticks: ticks(look + 30) },
      ];
      // Then the checkpoint, along one of three streets (by street logic, not by knowing where the infected are).
      const route = r.fleeRoutes[(i + Math.floor(hash(id * 13 + this.world.seed) * 3)) % r.fleeRoutes.length].map(([x, z]) => ({ x, z }));
      const hb = r.havenBehind,
        haven = this.snap({ x: hb.x[0] + hash(id * 17) * (hb.x[1] - hb.x[0]), z: hb.z[0] + hash(id * 19) * (hb.z[1] - hb.z[0]) }, 0.35);
      if (c.l1) c.l1.haven = { route, leg: 0, ...haven };
      (s.flee ??= []).push({
        id,
        at: tick + ticks(d1 / Math.max(1, c.l1?.walkSpeed ?? 3) + 0.4 + look) + (i % r.tripEvery === 3 ? ticks(1.5) : 0),
      });
      if (i % r.tripEvery === 3)
        (s.trips ??= []).push({ id, at: tick + ticks(0.55 + hash(id * 11) * 0.35), helper: s.trappedIds[i + 2] ?? 0 });
    }
  }
  /** Tripped: down (knockdown) for half a second, back up, running on; the helper runs over and waves them up. */
  private tripsUpdate(tick: number): void {
    const s = this.s,
      trips = s.trips!;
    for (const t of trips) {
      const e = this.world.entities.get(t.id),
        c = e?.civilian;
      if (!c || c.state !== 'calm') continue;
      const helper = this.world.entities.get(t.helper)?.civilian;
      if (tick === t.at) {
        c.pauseUntil = tick + ticks(1.5);
        c.story = { clip: 'knockdown', start: tick };
        this.cue('l1.chaos.fall', e!.transform, 0.8);
        const h = this.world.entities.get(t.helper);
        if (h && helper?.state === 'calm' && !h.hidden && Math.hypot(h.transform.x - e!.transform.x, h.transform.z - e!.transform.z) < 9) {
          const side = this.snap({ x: e!.transform.x + 0.8, z: e!.transform.z + 0.5 }, 0.35);
          helper.schedule = [
            { activity: 'look', anchor: 'l2/help', target: side, facing: { x: e!.transform.x, z: e!.transform.z }, ticks: ticks(1) },
            ...(helper.schedule ?? []).slice(-2),
          ];
          helper.scheduleStep = 0;
          helper.activityUntil = 0;
          helper.pauseUntil = tick;
          helper.story = { clip: 'npc-wave-in', start: tick };
        }
      }
      if (tick === t.at + ticks(0.5)) c.story = { clip: 'get-up', start: tick };
      if (tick === t.at + ticks(1.5)) {
        c.story = null;
        if (helper?.story?.clip === 'npc-wave-in') helper.story = null;
      }
    }
  }
  // ------------------------------------------------------------------------------------------------- rescue presentation
  /** Behaviour of a trapped person at the glass this tick: a seeded loop per person, more frantic once the truck is there. */
  private glassClip(role: GlassRole, i: number, tick: number): string {
    const h = hash(i * 7 + 1 + this.world.seed * 131),
      period = ticks(3.2 + h * 2.6),
      t = (tick + Math.floor(h * period)) % period;
    const urgent = !!this.mission.state.l2?.arrivedAt,
      glance = t > period - ticks(1.25);
    switch (role) {
      case 'bang':
        return glance ? 'npc-glance' : urgent || t < period / 2 ? 'npc-bang' : 'npc-press';
      case 'press':
        return glance ? 'npc-glance' : urgent && t < period * 0.4 ? 'npc-bang' : 'npc-press';
      case 'plead':
        return glance ? 'npc-glance' : 'npc-plead';
      case 'look':
        return urgent && t < period * 0.45 ? 'npc-plead' : 'npc-glance';
      case 'hug':
        return 'npc-hug';
      default:
        return 'npc-cower';
    }
  }
  /** Audio-only set-piece sound at a world point (existing licensed banks; `lowpass` muffles it behind the glass). */
  private cue(cue: string, at: Point, gain?: number, lowpass?: number): void {
    this.world.events.emit({
      type: 'l2.cue',
      tick: this.world.tick,
      cue,
      position: { x: at.x, z: at.z },
      ...(gain === undefined ? {} : { gain }),
      ...(lowpass === undefined ? {} : { lowpass }),
    });
  }
  private say(id: number, text: string, seconds = 1.9): void {
    const e = this.world.entities.get(id),
      tick = this.world.tick;
    if (!e || e.hidden) return;
    this.s.say = { id, text, at: tick, until: tick + ticks(seconds) };
    this.world.events.emit({ type: 'story.say', tick, id, text, position: { x: e.transform.x, z: e.transform.z } });
  }
  private clearLurkers(): void {
    for (const id of this.s.lurkers ?? []) {
      this.world.spatial.delete(id);
      this.world.entities.delete(id);
    }
    this.s.lurkers = [];
  }
  /**
   * Until the doors open (PO 10-08 "there is no emergency"): the people behind the glass panic on desynced loops, muffled
   * banging and screams come through the glass, the crew shouts and heaves on the chains, the radio crackles, and the town
   * gets louder around the forecourt: distant screams, a car alarm, a snarl, figures crossing a far street end that vanish.
   */
  private trappedPanic(tick: number): void {
    const s = this.s,
      r = l2.rescue,
      glassN = Math.min(r.atGlass.length, s.trappedIds.length);
    if (tick % 6 === 0)
      for (let i = 0; i < glassN; i++) {
        const c = this.world.entities.get(s.trappedIds[i])?.civilian;
        if (!c) continue;
        const clip = this.glassClip(r.atGlass[i][3], i, tick);
        if (c.story?.clip !== clip) c.story = { clip, start: tick - ((i * 23) % 50) };
      }
    if (!s.arrivedAt) return;
    const market = this.anchor('l2-market'),
      since = (at: number, sec: number) => at > 0 && tick === at + ticks(sec);
    // Behind the glass: fists on the panes, screams and a crowd in panic, muffled.
    const bangers = r.atGlass.slice(0, glassN).flatMap(([x, z, , role]) => (role === 'bang' || role === 'press' ? [{ x, z }] : []));
    if (bangers.length && hash(tick * 3 + 1) < 0.055)
      this.cue('l1.glass.rattle', bangers[Math.floor(hash(tick) * bangers.length)], 0.55, 2400);
    if (hash(tick * 5 + 2) < 0.009) this.cue('l1.scream', market, 0.4, 1300);
    if ((tick - s.arrivedAt) % ticks(1.6) === 0) this.cue('l1.chaos.distant', market, 0.55, 900);
    if (since(s.arrivedAt, 1.4)) this.mission.radio('L2.dispatch');
    for (const [anchor, sec, who, index, text] of SHOUTS) {
      const at = anchor === 'arrived' ? s.arrivedAt : anchor === 'exit' ? s.crewExitAt : s.atDoorsAt;
      if (since(at, sec)) this.say(who === 'crew' ? s.crewIds[index] : s.trappedIds[index], text);
    }
    if (s.phase !== 'doors') return;
    // The forcing: metal on metal and the chain creaking at both doors, the crew grunting on each heave.
    const pryers = s.crewIds
      .map(id => this.world.entities.get(id))
      .filter((e): e is EntitySnapshot => e?.civilian?.story?.clip === 'ff-pry');
    for (const [k, e] of pryers.entries()) {
      const beat = (tick - s.atDoorsAt + k * 13) % ticks(0.9);
      if (beat === 0) this.cue(k % 2 ? 'prop.creak' : 'impact.body.metal', e.transform, 0.6);
      if (beat === 20 && k % 2 === 0) this.cue('bark.male.effort', e.transform, 0.45);
    }
    // Danger rising during the 4 s: only sounds and far figures (nothing hunts the courier before the doors open).
    const d = r.danger;
    for (const [sec, x, z] of d.screams) if (since(s.atDoorsAt, sec)) this.cue('ambient.scream', { x, z }, 1);
    for (let b = 0; b < d.carAlarm.beeps; b++)
      if (since(s.atDoorsAt, d.carAlarm.atS + b * d.carAlarm.everyS)) this.cue('l1.chaos.car-alarm', d.carAlarm, 0.9);
    if (since(s.atDoorsAt, d.snarl.atS)) this.cue('l1.chaos.infected', d.snarl, 0.7);
    for (const [sec, x0, z0, x1, z1] of d.lurkers)
      if (since(s.atDoorsAt, sec)) {
        const from = this.snap({ x: x0, z: z0 }, 0.4),
          to = this.snap({ x: x1, z: z1 }, 0.4);
        const id = this.outbreak().spawnPedestrian(from, {
          walkSpeed: 1.05,
          yaw: -Math.atan2(to.z - from.z, to.x - from.x),
          schedule: [
            { activity: 'walk', anchor: 'l2/lurk', target: to, ticks: 1 },
            { activity: 'inside', anchor: 'l2/lurk', target: to, ticks: ticks(60) },
          ],
        });
        const e = this.world.entities.get(id)!,
          c = e.civilian!;
        c.pauseUntil = tick;
        c.veins = 0.9;
        c.eyesGlow = true;
        c.story = { clip: 'shamble', start: tick };
        e.appearance!.handProp = null;
        (s.lurkers ??= []).push(id);
      }
  }
  /** The crossing registers anywhere on the marked ring (l2-gate-inside) or in the gate opening beyond the line: no narrower hidden trigger. */
  private inZone(p: Point): boolean {
    const [z0, z1] = l2.checkpoint.gateZ,
      [rx, rz] = RING;
    const ring = Math.hypot(p.x - rx, p.z - rz) <= 3 && p.x >= l2.checkpoint.gateX + 0.5;
    return ring || (p.x >= l2.checkpoint.gateX + 0.6 && p.z >= z0 + 0.3 && p.z <= z1 - 0.3);
  }
  private checkpointGate(tick: number, player: EntitySnapshot): void {
    const s = this.s;
    if (!s.radioAt || s.phase === 'done') return;
    if (!s.crossedAt && player.health.current > 0 && this.inZone(player.transform)) {
      s.crossedAt = tick;
      s.phase = 'checkpoint';
      this.mission.radio('L2.checkpoint');
    }
    if (
      s.crossedAt &&
      !s.gateClosedAt &&
      tick - s.crossedAt >= ticks(0.6) &&
      this.world.npcs!.companion.insideBeforeClosing(
        { x: l2.checkpoint.gateX, z: player.transform.z },
        { x: l2.checkpoint.gateX + 1, z: player.transform.z },
      )
    ) {
      // L2-15: the slam must not depenetrate a pursuer pressed against the gate
      // through the new collider to the protected side (one infected crossed
      // inside in the closure tick). Clear living bodies out of the gate strip
      // before the colliders exist, on the same relocation contract as the
      // respawn threat clear.
      const [z0, z1] = l2.checkpoint.gateZ;
      for (const e of this.world.infected!.active) {
        if (e.health.current <= 0 || e.corpse) continue;
        if (
          e.transform.x < l2.checkpoint.gateX - 1.6 ||
          e.transform.x > l2.checkpoint.gateX + 1.6 ||
          e.transform.z < z0 - 1.2 ||
          e.transform.z > z1 + 1.2
        )
          continue;
        const to = snapToClear(
          this.world,
          { x: l2.checkpoint.gateX - 2.4, z: Math.min(z1 - 0.6, Math.max(z0 + 0.6, e.transform.z)) },
          e.combat?.radius ?? 0.45,
        );
        if (this.world.solids.relocate(e, { x: to.x, z: to.z, y: e.transform.y }, 'l2.gate-close-clear', 1.5)) {
          this.world.spatial.set(e.id, e.transform.x, e.transform.z);
          if (e.locomotion) {
            e.locomotion.vx = e.locomotion.vz = 0;
          }
          if (e.infected) {
            e.infected.path.length = 0;
            e.infected.goal = -1;
          }
        }
      }
      s.gateClosedAt = tick;
      for (const id of ['gate-main', 'gate-north', 'gate-south']) this.wall(id, true);
      // People still on their way can no longer get in: they make for the front of the closed gate instead.
      const g = l2.rescue.havenGate;
      for (const [k, id] of s.trappedIds.entries()) {
        const e = this.world.entities.get(id),
          h = e?.civilian?.l1?.haven;
        if (!e || !h || this.inZone(e.transform)) continue;
        Object.assign(h, this.snap({ x: g.x, z: g.z[0] + ((k % 9) / 8) * (g.z[1] - g.z[0]) }, 0.35), {
          leg: Math.min(h.leg, h.route.length),
        });
        if (e.civilian!.state === 'calm' && Math.hypot(e.transform.x - h.x, e.transform.z - h.z) > 1.5 && h.leg > 0)
          this.outbreak().panic(e, { x: e.transform.x - 5, z: e.transform.z });
      }
      for (const id of ['l2-gate-main', 'l2-gate-north', 'l2-gate-south'])
        this.world.events.emit({ type: 'gate.changed', tick, id, open: false });
      this.world.events.emit({ type: 'l2.gateClosed', tick });
    }
    if (s.gateClosedAt && tick - s.gateClosedAt >= ticks(l2.checkpoint.holdS) && !this.mission.state.states.crossed) {
      s.phase = 'done';
      this.mission.setState('crossed', true);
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
  private calmCheckpoint(player: EntitySnapshot): void {
    const s = this.s,
      w = this.world;
    if (!s.cpWait?.length || w.tick % 10 !== 0) return;
    const p = player.transform;
    if (
      player.health.current <= 0 ||
      player.health.current < player.health.max * l2.mercy.calmHealth ||
      w.infected!.active.some(e => e.health.current > 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < l2.mercy.calmM)
    )
      return;
    const ids = s.cpWait;
    s.cpWait = [];
    for (const id of ids) this.mission.requestCheckpoint(id);
  }
  /** Death-loop relief (data: `l2.mercy`), applied on the first tick after a respawn. */
  private mercyDue = false;
  private readonly respawns: Record<string, number> = {};
  private mercy(): void {
    this.mercyDue = false;
    const { world } = this.mission,
      s = this.s,
      ai = world.infected,
      frac = this.relief();
    if (frac <= 0 || !ai) return;
    const p = world.entities.get(1)!.transform;
    const distance = (e: EntitySnapshot) => Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
    const thin = <T>(items: T[], remove: (item: T) => void) =>
      items.forEach((item, i) => {
        if (Math.floor((i + 1) * frac) > Math.floor(i * frac)) remove(item);
      });
    // Recovering bodies keep cap slots too. Remove the closest share so repeated
    // retries open breathing room instead of leaving a dense inner ring by ID order.
    const nearby = [...ai.active].filter(
      e => (e.health.current > 0 || (s.escapeSpawned && (e.infected?.recoverAt ?? -1) >= 0)) && distance(e) < l2.mercy.nearM,
    );
    if (s.escapeSpawned) {
      nearby.sort((a, b) => distance(a) - distance(b) || a.id - b.id);
      for (const e of nearby.slice(0, Math.floor(nearby.length * frac))) ai.release(e);
    } else
      thin(
        nearby.sort((a, b) => a.id - b.id),
        e => ai.release(e),
      );
    // The doors ambush still waiting behind its doors thins too.
    thin(
      s.ambush.filter(a => !a.id),
      a => {
        a.id = -1;
      },
    );
  }
  /** Share of the infected spared at this respawn: grows by `stepFrac` per respawn at the same checkpoint from the `fromDeaths`-th on. */
  private relief(): number {
    const m = l2.mercy;
    return Math.max(
      0,
      Math.min(m.maxFrac, m.stepFrac * ((this.respawns[this.mission.state.checkpoint ?? 'start'] ?? 0) - m.fromDeaths + 1)),
    );
  }
  /** Checkpoint restore: shift the timeline, re-seat or re-park the truck, rebuild the walls from state. */
  restore(delta: number): void {
    const s = this.mission.state.l2;
    if (!s) return;
    this.reserveArrivals();
    this.world.infected!.director.strict = true;
    this.mercyDue = true;
    {
      const id = this.mission.state.checkpoint ?? 'start';
      this.respawns[id] = (this.respawns[id] ?? 0) + 1;
    }
    for (const key of [
      'alarmAt',
      'departAt',
      'arrivedAt',
      'crewExitAt',
      'atDoorsAt',
      'doorsOpenAt',
      'radioAt',
      'crossedAt',
      'gateClosedAt',
    ] as const)
      if (s[key]) s[key] += delta;
    if (s.boardingAt) s.boardingAt += delta;
    for (const a of s.ambush) if (a.at) a.at += delta;
    for (const q of s.pending) if (q.at) q.at += delta;
    for (const t of s.trips ?? []) t.at += delta;
    for (const f of s.flee ?? []) f.at += delta;
    s.say = null;
    this.kinematic();
    for (const id of Object.keys(WALLS)) {
      const handle = this.walls.get(id);
      if (handle !== undefined) {
        this.world.physics.removeBlocker(handle);
        this.walls.delete(id);
      }
      const closed = id.startsWith('door') ? !s.doorsOpenAt : !!s.gateClosedAt;
      if (closed) this.wall(id, true);
      else emitBlocker(this.world, 900_300 + Object.keys(WALLS).indexOf(id), false, WALLS[id]);
    }
    this.parkNav(s.phase !== 'ride');
    const player = this.world.entities.get(1)!;
    if (s.seated) {
      player.hidden = true;
      this.world.physics.playerCollider!.setEnabled(false);
      this.world.storyLock = { scripted: null, skip: false };
    } else this.world.storyLock = null;
  }
}
