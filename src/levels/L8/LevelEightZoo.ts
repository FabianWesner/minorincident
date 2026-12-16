import { arenaBoss, bossDetails, editBossDetails, setCarrierTarget } from './actorState';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
import { policeAllies } from '../../data/allyRoster';
import { l8PlazaCell, l8Route, inRect } from './data/bosses';
import { l8Population } from './data';
import type { Mission } from '../../sim/missions/Mission';
import { derivePopulationPolicy, type LevelWorldFlags } from '../../sim/level/worldFlags';
import { storyBeat, type StoryShot } from '../../sim/missions/story';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import type { NavGrid } from '../../sim/nav/NavGrid';
import type { Point } from '../../sim/npc/types';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { zooStaffLook } from './data/zooStaff';
import { l8LegWaves } from './data/legWaves';
import { allyState, isHealthySurvivor } from '../../sim/npc/types';
import type { HouseEmergence } from '../../sim/outbreak/HouseEmergence';
import { requireClearPoint } from '../../sim/missions/kit/placement';
import type { FollowPlan, PaceRule } from '../../sim/followers/types';
import { L8BossArenas, arenaTicks, type L8ArenaState } from './L8BossArenas';
import { tickFields } from '../../core/ticks';
import { dist as distance } from '../../core/maths';
import { Boarding, approachBesideHull, boardingTicks } from '../../sim/vehicles/Boarding';
import { prepareGroup, prepareVisitors, prepareAnimals } from './zoo/prepare';
import { reachable, moveAnchor, boardingRing, syncPerimeterGates, releaseGate, recycleStranded, trySeal } from './zoo/gates';
import { guide, story } from './zoo/story';
import {
  departure,
  breachWhenDue,
  updateMarker,
  tunnelPressure,
  pickupNearbyResidents,
  escortGuards,
  reyesFallback,
  refreshRoster,
} from './zoo/escape';
import { apcBoarding, waitRoute, waitSlot } from './zoo/boarding';
import { migrateL8Seam } from './saveRecord';
import { installElephantBody } from './arenas/elephantBody';
/** Boarding and escort jams: under 0.25 m of travel in 1.5 s (the one stall detector, one window). */
export const jamWindow = { mode: 'moved', ticks: 90, minM: 0.25, strikes: 1 } as const;

export interface L8ZooState {
  arenas: L8ArenaState[];
  startedAt: number;
  breachedAt: number;
  nextWave: number;
  alphas: number;
  carId: number;
  busId: number;
  roster: number[];
  guards: number[];
  animals: number[];
  outlets: HouseEmergence[];
  perimeterOutlets?: Point[];
  arrivals: { id: number; outlet: number; tick: number; alpha: boolean }[];
  escapeCheckpoint: boolean;
  keeperId: number;
  pondKeeperId: number;
  haleId: number;
  reyesId: number;
  dogId: number;
  broadcastAt: number;
  greetingAt: number;
  lionSpoken: boolean;
  haleGreetingAt: number;
  gateToastAt?: number;
  heavyWeaponsSurrendered?: boolean;
  departureAt: number;
  chaseAt: number;
  departureFrom: Transform | null;
  haleFallAt: number;
  turnedAnimalId: number;
  animalInterceptionId: number;
  animalBiteStarted: boolean;
  keeperAttacked: boolean;
  /** Nadia's guided walk: 0 leading, 1 aborted (she is gone/turned), 2 arrived at the entry gate. */
  guideDone: number;
  guideLeg: number;
  guideArrivedAt: number;
  guideWaiting: boolean;
  lionUntil: number;
  /** Current escape objective wording, owned by zoo/escape.ts. */
  escapeObjectiveText?: string;
  guideRouteVersion?: number;
  guideAnimalLines?: number;
  infectionSetupAt?: number;
  infectionFeedLineAt?: number;
  infectionStoryLines?: number;
  lastJoinCue?: number;
  /** Keeper killed during the breach, retained in the lion enclosure. */
  lionStoryKeeperId?: number;
  /** Outbreak arrivals already placed inside the broken zebra paddock. */
  zebraStoryAttackers?: number[];
  perimeterGateBreaks?: (number | null)[];
  perimeterGateReleased?: boolean[];
  perimeterGateSounded?: boolean[];
  gateBreachLineAt?: number;
  /** Tick the plaza doors shut (0 = not yet), the route-marker leg/node, and the regions whose first walk-in wave has run (bit 1 north, 2 south, 4 east). */
  sealedAt: number;
  routeStage: number;
  routeNode: number;
  legWaves: number;
  /** Next try for a leg cohort that found no entry point. */
  legRetryAt?: number;
  plazaWaveAt: number;
  plazaBursts: number;
  driverAt?: number;
  departureRun?: number;
  /** Ticks of the "Protect the group" hold the courier spent away from the plaza (the hold pauses meanwhile). */
  protectAway?: number;
  /** Ordinary infected returned to the pool while stranded out of view behind the sealed route gates. */
  strandedRecycled?: number;
}
/** Tick fields of the zoo state (`departureRun`, `protectAway` are durations). */
const l8ZooTicks = tickFields<L8ZooState>({
  arenas: { each: { obj: arenaTicks } },
  startedAt: 'tick',
  breachedAt: 'tick',
  nextWave: 'tick',
  legRetryAt: 'tick',
  arrivals: { each: { obj: { tick: 'tick' } } },
  broadcastAt: 'tick',
  greetingAt: 'tick',
  haleGreetingAt: 'tick',
  gateToastAt: 'tick',
  departureAt: 'tick',
  chaseAt: 'tick',
  haleFallAt: 'tick',
  guideArrivedAt: 'tick',
  lionUntil: 'tick',
  infectionSetupAt: 'tick',
  infectionFeedLineAt: 'tick',
  lastJoinCue: 'tick',
  perimeterGateBreaks: { each: 'tick' },
  gateBreachLineAt: 'tick',
  sealedAt: 'tick',
  plazaWaveAt: 'tick',
  driverAt: 'tick',
});
/** One-way perimeter loop on the public lanes, ending at the ticket-gate approach. */
export const guideRoute: Point[] = [
  { x: -24, z: 64 },
  { x: -24, z: 0 },
  { x: 24, z: 0 },
  { x: 24, z: 64 },
  { x: 0, z: 64 },
  { x: 0, z: 70 },
];
export const guideIntroTicks = 4 * 60,
  guideRestTicks = 15 * 60,
  guideMaxCalmTicks = 180 * 60;
/** PO 2026-11-26 ("This 'follow Nadia' doesn't lead to anywhere. Just skip these non-sense first 2 minutes"): no guided tour; the gates break this long after arrival. */
export const arrivalCalmTicks = 20 * 60;
export const guideRemarks: { at: Point; radius: number; bit: number; line: string }[] = [
  { at: { x: 24, z: 32 }, radius: 18, bit: 8, line: 'L8.nadia-zebra-pass' },
  { at: { x: -24, z: 32 }, radius: 18, bit: 64, line: 'L8.nadia-elephant-pass' },
];
export const perimeterGates = [
  { x: 0, z: -86, halfX: 2.7, halfZ: 0.4, spawn: { x: 0, z: -115 } },
  { x: 0, z: 86, halfX: 2.7, halfZ: 0.4, spawn: { x: 0, z: 108 } },
  { x: -116, z: 0, halfX: 0.4, halfZ: 2.7, spawn: { x: -126.8, z: 0 } },
  { x: 116, z: 80, halfX: 0.4, halfZ: 2.7, spawn: { x: 126.8, z: 80 } },
];
/** The APC-approach retry point: only at the vehicle door (12 m) once every animal arena is cleared (phase 3). */
export function escapeRouteCheckpointDue(arenas: readonly { phase: number }[], doorM: number): boolean {
  return doorM < 12 && arenas.every(arena => arena.phase === 3);
}

/** The breached party's walked trail (FollowPlan formation; level8Rules.followers.trail records a point every 0.5 m):
 * Three columns 1.2 m apart, with a uniform 0.9 m row pitch from 2.3 m back.
 * Loose offsets on compressed rows put targets inside body contact at cage turns. */
// g-l8-globals 12-14: no trail-centre fallback. It kept a late recruit exactly in its rear slot at the courier's pace while
// the rest of the column walked the 4.8 base, so that recruit read as a slow follower (passive threat route, follower 24 at
// 94 % of the group); without it the passive column is within 97.5 % and the skilled route is main's.
const l8Trail = {
  firstM: 2.3,
  rowM: 1.2,
  sideM: 1.2,
  natural: false,
  compressAfterRows: 0,
  compressM: 0.3,
};
/** The zoo's one escort pace: 4.8 m/s plus 0.6 per metre beyond 2 m of the slot, at most 6.4; near a moving courier at most
 * 1.18x her pace (1.2x beyond 5 m) so nearby evacuees walk with her instead of sprinting into their slots.
 * g-l8-globals 12-14: was 1.12x; the front row capped at 1.12x fell below 95 % of the group on the passive threat route
 * (followers 5/6). 1.18x stays below the 1.2x catch-up beyond 5 m. */
export const l8FollowerPace: PaceRule = {
  baseMs: 4.8,
  ramp: { fromM: 2, perM: 0.6 },
  capMs: 6.4,
  courier: { nearK: 1.18, farK: 1.2, splitM: 5, withinM: 10, movingMs: 0.8 },
};
const sIsClosed = (breakAt: number | null | undefined, tick: number) => breakAt == null || tick < breakAt;
/** Zoo story owns timing/entrances; the shared outbreak owns all bites, rescues and same-id transformations. */
export class LevelEightZoo {
  /** Height of the tour climbing routine; the breach lowers active climbers. */
  climbHeightM = 1.15;
  /** The breach brings separated companions onto the flow field sooner. */
  flowFromM = Infinity;
  readonly bosses: L8BossArenas;
  state: L8ZooState = {
    arenas: [],
    startedAt: 0,
    breachedAt: 0,
    nextWave: 0,
    alphas: 0,
    carId: 0,
    busId: 0,
    roster: [],
    guards: [],
    animals: [],
    outlets: [],
    arrivals: [],
    escapeCheckpoint: false,
    keeperId: 0,
    pondKeeperId: 0,
    haleId: 0,
    reyesId: 0,
    dogId: 0,
    broadcastAt: 0,
    greetingAt: 0,
    lionSpoken: false,
    haleGreetingAt: 0,
    departureAt: 0,
    chaseAt: 0,
    departureFrom: null,
    haleFallAt: 0,
    turnedAnimalId: 0,
    animalInterceptionId: 0,
    animalBiteStarted: false,
    keeperAttacked: false,
    guideDone: 0,
    guideLeg: 0,
    guideArrivedAt: 0,
    guideWaiting: false,
    lionUntil: 0,
    infectionStoryLines: 0,
    sealedAt: 0,
    routeStage: -1,
    routeNode: 0,
    legWaves: 0,
    plazaWaveAt: 0,
    plazaBursts: 0,
  };
  private prepared = false;
  /** The flood of an ally's follower-grid component (`reachable`), valid for one grid revision. */
  reach: { nav: NavGrid; revision: number; flood: Uint8Array } | null = null;
  rosterCacheTick = -1;
  rosterCacheRevision = -1;
  rosterCache: number[] = [];
  passengersCache: number[] = [];
  boardingService?: Boarding;
  private readonly cacheStops: (() => void)[] = [];
  constructor(readonly mission: Mission) {
    this.bosses = new L8BossArenas(mission);
    this.cacheStops.push(installElephantBody(mission.world, () => this.state.arenas.find(a => a.id === 'elephant')?.ids ?? []));
    const invalidate = () => {
      this.rosterCacheTick = -1;
      this.rosterCacheRevision = -1;
    };
    for (const type of ['entity.spawned', 'civilian.state', 'civilian.finished', 'combat.kill'] as const)
      this.cacheStops.push(mission.world.events.on(type, invalidate));
    this.cacheStops.push(
      mission.world.events.on('outbreak.bite', event => {
        if (event.type !== 'outbreak.bite' || !event.turns || !this.state.animals.includes(event.targetId)) return;
        const animal = mission.world.entities.get(event.targetId);
        if (animal?.civilian?.enclosureAnimal && !animal.infection && !animal.infected)
          mission.world.systems.npcs?.civilians.outbreak?.infect(animal, event.sourceId);
      }),
    );
    // Any gorilla hit on the courier (slam, pound, roar or a thrown prop) opens a 2.5 s grace before its next move.
    this.cacheStops.push(
      mission.world.events.on('combat.hit', event => {
        if (event.type === 'combat.hit' && event.amount > 0 && event.damageType === 'melee') {
          const target = mission.world.entities.get(event.targetId);
          if (target && arenaBoss(target)) editBossDetails(target).shakeHits = (bossDetails(target).shakeHits ?? 0) + 1;
        }
        if (event.type === 'combat.hit' && event.targetId === 1 && event.amount > 0) this.bosses.courierHit(event.sourceId);
        else if (event.type === 'combat.hit' && event.amount > 0 && event.sourceId === 1)
          this.bosses.animalHit(event.targetId, event.sourceId);
      }),
    );
    this.cacheStops.push(
      mission.world.events.on('civilian.turned', event => {
        if (event.type !== 'civilian.turned' || !this.state.animals.includes(event.id)) return;
        this.state.turnedAnimalId ||= event.id;
        this.bosses.turned(event.id);
        mission.world.systems.infected!.pursueTarget(event.id, 1);
      }),
    );
  }
  dispose(): void {
    this.cacheStops.splice(0).forEach(stop => stop());
    const outbreak = this.w.systems.npcs?.civilians.outbreak;
    if (outbreak) this.climbHeightM = 1.15;
    if (this.w.systems.npcs) this.flowFromM = Infinity;
  }
  get w() {
    return this.mission.world;
  }
  /** The outbreak has started. Read this, not `state.breachedAt`: a breach on tick 0 (the route fixtures' advance()) leaves that
   * tick falsy, which handed the breached column back to ordinary civilian self-defence (an armed Hale/Reyes then stood beside a
   * nearby turned animal instead of walking to their arena wait spot). */
  get breached() {
    return !!this.mission.state.states.breached;
  }
  point(at: Point, radius = 0.4): Point {
    return requireClearPoint(this.w, at, radius, 8, 'zoo');
  }
  /** The departure holds the courier's input until the APC has left. */
  storyShot(): StoryShot | null {
    return this.state.departureFrom && !this.mission.state.states.departed ? storyBeat('l8-departure') : null;
  }
  /** The zoo cap with get-ups holding their slot. */
  worldFlags(): LevelWorldFlags {
    return { population: { levelCap: l8Population.concurrentCap, strict: true } };
  }
  prepare(): void {
    if (this.prepared) return;
    this.prepared = true;
    const w = this.w,
      s = this.state,
      ai = w.systems.infected!,
      civilians = w.systems.npcs!.civilians;
    w.systems.npcs!.setAmbient(0);
    const outbreak = (civilians.outbreak = new Outbreak(w, { refuges: [] }));
    this.climbHeightM = this.breached ? 0 : 1.15;
    this.flowFromM = this.breached ? 6 : Infinity;
    this.cacheStops.push(
      outbreak.events.on('infection.started', event => {
        if (w.systems.missions !== this.mission) return;
        const animal = w.entities.get(event.entityId);
        if (
          animal?.civilian?.enclosureAnimal === 'flamingo' &&
          this.bosses.state.some(arena => arena.id === 'flamingo' && arena.phase > 0 && arena.phase < 3)
        )
          outbreak.completeInfection(animal);
      }),
    );
    ai.configureHumanBrain(outbreak.humans);
    derivePopulationPolicy(w);
    ai.population.reserve('L8.spare', 1);
    const start = this.mission.def.anchors.arrival;
    prepareGroup(this, outbreak);
    prepareVisitors(this, outbreak);
    prepareAnimals(this);
    this.bosses.prepare();
    const tour = [
      { x: 24, z: 64 },
      { x: 24, z: 0 },
      { x: 45, z: 0 },
      { x: -45, z: 0 },
      { x: 0, z: 0 },
    ];
    const keeper = this.point({ x: 3, z: 66 }),
      staff = zooStaffLook(6);
    s.keeperId = outbreak.spawnPedestrian(keeper, {
      ...staff,
      walkSpeed: 4.6,
      waypoints: tour,
      schedule: [
        ...tour.map(target => ({ activity: 'walk' as const, anchor: 'zoo/tour', target, ticks: 1 })),
        { activity: 'look', anchor: 'zoo/plaza', target: tour.at(-1)!, facing: { x: -4, z: 0 }, ticks: 36_000 },
      ],
    });
    const pondPost = this.point({ x: 0, z: -57 });
    s.pondKeeperId = outbreak.spawnPedestrian(pondPost, { ...zooStaffLook(0), waypoints: [pondPost, { x: 1, z: -57 }] });
    // The keeper stands outside the pond's north fence, reachable by the
    // opening cohort and still rescuable through ordinary outbreak rules.
    w.entities.get(s.pondKeeperId)!.civilian!.panic!.haven = { ...pondPost, route: [], leg: 0 };
    for (const [key, x] of [
      ['majorHale', -4],
      ['privateReyes', -2],
    ] as const) {
      const at = this.point({ x, z: 64 });
      const id = outbreak.spawnPedestrian(at, {
        role: 'soldier',
        model: 'npc.national-guard',
        handProp: 'rifle',
        waypoints: [at, { x, z: 66 }],
      });
      w.entities.get(id)!.civilian!.ally = { ...allyState('soldier', at), gun: { ...policeAllies.gun }, weapon: 'rifle' };
      this.mission.state.actors[key] = id;
      if (key === 'majorHale') s.haleId = id;
      else s.reyesId = id;
    }
    this.mission.state.actors.nadia = s.keeperId;
    // Service tunnel mouths remain scenery, but never emit infected. All four
    // perimeter gates own the outbreak entry and their native blockers.
    s.outlets = [];
    s.perimeterGateBreaks = [null, null, null, null];
    s.perimeterGateReleased = [false, false, false, false];
    s.perimeterGateSounded = [false, false, false, false];
    s.outlets = [];
    s.perimeterOutlets = perimeterGates.map(({ x, z }) => ({ x, z }));
    syncPerimeterGates(this);
    this.mission.placeAnchor('l8-route', { x: 0, z: 0, radius: 6 });
    this.bosses.updateGates();
    // The carried group has just unloaded from L7's evacuation bus inside the perimeter.
    // Leave the APC's west-side driver door clear for the final approach.
    const busX = start.x - 16;
    const bus = spawnSetPiece(w, 'veh.evac-bus', { x: busX, z: start.z, y: w.systems.districts!.groundHeight(busX, start.z) + 0.7 });
    s.busId = bus.id;
    const wall = { x: bus.transform.x, y: 1.5, z: bus.transform.z, halfX: 4.68, halfY: 1.5, halfZ: 1.48 };
    w.physics.addBlocker(wall);
    w.events.emit({ type: 'world.blocker.changed', tick: w.tick, id: bus.id, blocked: true, wall });
    s.carId = w.systems.vehicles!.spawn('vehicle.military-apc', this.point({ x: 96, z: 74 }, 3.5), -Math.PI / 2);
    moveAnchor(this, 'exit', boardingRing(this), { radius: 2 });
    this.mission.state.actors.apc = s.carId;
  }
  begin(): void {
    const s = this.state,
      t = this.w.tick;
    s.startedAt = t;
    s.greetingAt = t + 9 * 60;
    s.lionSpoken = false;
    s.broadcastAt = t + 20 * 60;
    s.haleGreetingAt = t + 38 * 60;
    // The guided tour is skipped; the opening objective points at the real breach gate.
    moveAnchor(this, 'l8-route', this.mission.def.anchors['zoo-gate']);
    this.mission.checkpoint('sanctuary');
  }
  door(): Point {
    const car = this.w.systems.vehicles!.cars.get(this.state.carId)!,
      p = car.entity.transform,
      def = car.physics.def,
      z = def.width / 2 + 1;
    return { x: p.x + dCos(p.yaw) * def.doorX + dSin(p.yaw) * z, z: p.z - dSin(p.yaw) * def.doorX + dCos(p.yaw) * z };
  }
  /** Animal carriers enter through an already broken perimeter gate, never a service door. */
  arenaCarriers(targetId: number, count = 1): number[] {
    const nearest = perimeterGates
      .map((gate, index) => ({ index, d: distance(gate.spawn, this.w.entities.get(targetId)!.transform) }))
      .sort((a, b) => a.d - b.d)
      .find(row => !sIsClosed(this.state.perimeterGateBreaks?.[row.index], this.w.tick));
    return nearest ? releaseGate(this, nearest.index, count, targetId) : [];
  }
  /** PO 2026-12-16 (elephant: "only two zombies came"): one summoned wave of `count` runners hunting the courier, through the
   * `turn`-th nearest broken perimeter gate (turns rotate, so waves come from several directions). */
  arenaWave(count: number, turn: number): number[] {
    const p = this.w.entities.get(1)!.transform;
    const open = perimeterGates
      .map((gate, index) => ({ index, d: distance(gate.spawn, p) }))
      .filter(row => !sIsClosed(this.state.perimeterGateBreaks?.[row.index], this.w.tick))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    return open.length ? releaseGate(this, open[turn % open.length].index, count, 1) : [];
  }
  /** The living group: companions and rescued survivors that are not aboard. */
  followers(): EntitySnapshot[] {
    return this.passengers()
      .map(id => this.w.entities.get(id))
      .filter((e): e is EntitySnapshot => isHealthySurvivor(e) && !e.companion && e.passengerOf === undefined);
  }
  /** One keeper line: Nadia while she lives, otherwise a soldier. */
  say(key: string): void {
    const keeper = this.w.entities.get(this.state.keeperId),
      alive = !!keeper?.civilian && !keeper.infection && keeper.health.current > 0;
    this.mission.radio(alive ? key : `${key}.soldier`);
  }
  /** Tunnel runners that walk in from the region the courier is crossing (north path, south field, east lane); the plaza, the lion and the primate leg have none. */
  region(p: Point): number {
    if (inRect(p, l8PlazaCell)) return 8;
    if (p.x >= 82) return p.z > -64 ? 4 : 0;
    if (p.z < -52 && p.x < 14) return 1;
    if (p.z > 12 && !inRect(p, l8Route[2].zone) && !inRect(p, l8Route[3].zone)) return 2;
    return l8LegWaves.find(leg => inRect(p, leg.rect))?.bit ?? 0;
  }
  /** The opening shock keeps the group in the plaza before the APC route appears. */
  protecting(): boolean {
    return this.breached && this.w.tick < this.state.breachedAt + 30 * 60;
  }
  /** The opening hold is fought where the convoy unloads, beside Nadia at the zoo arrival gate. */
  awayFromPlaza(): boolean {
    const p = this.w.entities.get(1)!.transform,
      c = this.mission.def.anchors.arrival;
    return distance(p, c) > 12;
  }
  passengersSeated(): boolean {
    const seats = this.w.entities.get(this.state.carId)!.vehicle!.passengers ?? [];
    return this.passengers().every(id => seats.some(seat => seat.id === id && seat.phase === 'seated'));
  }
  /** The calm lasts a minute, but never ends before Nadia has led the group into the plaza and they have had a moment to settle. */
  calmTicks(): number {
    if (arrivalCalmTicks) return arrivalCalmTicks;
    const s = this.state;
    if (s.guideDone === 0) return guideMaxCalmTicks;
    return s.guideDone === 2 ? Math.max(3600, s.guideArrivedAt - s.startedAt + guideRestTicks) : 3600;
  }
  update(): void {
    const w = this.w,
      s = this.state,
      ai = w.systems.infected!,
      t = w.tick;
    syncPerimeterGates(this);
    this.bosses.update();
    if (t % 6 === 0) pickupNearbyResidents(this);
    const hale = w.entities.get(s.haleId);
    if (
      this.breached &&
      s.arenas.every(a => a.phase === 3) &&
      !this.mission.state.states['hale-keys'] &&
      hale?.civilian &&
      hale.health.current > 0 &&
      distance(hale.transform, this.door()) > 1.8
    ) {
      // Hale's retreat remains physical while he fires. Repeated rifle windups
      // must not pin him hundreds of metres behind the final door staging.
      if (!approachBesideHull(w, hale, s.carId, this.door(), 6))
        w.followers.move(hale, reachable(this, hale, this.door()), 6, hale.civilian, 0.2, 48000);
    }
    if (!this.breached) guide(this);
    else trySeal(this);
    story(this);
    breachWhenDue(this);
    if (s.gateBreachLineAt && t >= s.gateBreachLineAt) {
      s.gateBreachLineAt = 0;
      this.mission.radio('L8.hale-enclosures');
    }
    if (this.breached)
      for (let i = 0; i < perimeterGates.length; i++) {
        if (sIsClosed(s.perimeterGateBreaks?.[i], t)) continue;
        if (!s.perimeterGateSounded![i]) {
          const gate = perimeterGates[i],
            id = 8200 + i,
            position = { x: gate.x, y: 1.5, z: gate.z };
          w.events.emit({ type: 'barricade.sound', tick: t, sourceId: id, position, phase: 'break', hp: 0, maxHp: 100 });
          w.events.emit({ type: 'vfx.effect', tick: t, kind: 'objective', position, radius: 2 });
          s.perimeterGateSounded![i] = true;
        }
        const arrivals = s.perimeterGateReleased?.[i] ? [] : releaseGate(this, i, 6);
        if (arrivals.length) {
          s.perimeterGateReleased![i] = true;
          if (i === 0 && !s.animalInterceptionId && s.animals[5]) {
            s.animalInterceptionId = arrivals[0];
            setCarrierTarget(w.entities.get(arrivals[0])!, s.animals[5]);
            ai.pursueTarget(arrivals[0], s.animals[5]);
          }
        }
        if (i === 0 && !s.dogId) {
          const id = releaseGate(this, i, 1, s.pondKeeperId, 'infected.dog')[0];
          if (id) {
            w.entities.get(id)!.infected!.variant = 'inf.dog-k9';
            s.dogId = id;
          }
        }
      }
    if (this.breached) reyesFallback(this);
    this.mission.setState('apc-destroyed', w.entities.get(s.carId)!.health.current <= 0);
    const seated = this.w.systems.vehicles!.active === s.carId;
    this.mission.setState('player-boarded', seated);
    // While the group is under the opening shock the marker rings the plaza where they stand (it was blank for the first 30 s).
    updateMarker(this, seated);
    if (!this.breached) return;
    escortGuards(this);
    if (s.sealedAt && t % 30 === 0) recycleStranded(this);
    if (t >= s.nextWave) {
      // The animal arenas carry the outbreak after the first tunnel surge (PO 11-08).
      // Four ordinary arrivals sustain the opening, without turning the zoo into another horde slaughter.
      s.nextWave = t + 36_000;
      for (let i = 0; i < perimeterGates.length; i++) releaseGate(this, i, 1);
    }
    tunnelPressure(this);
    // Use the real grab window and same-ID infection timer at the public flamingo gate.
    if (!s.animalBiteStarted && s.animalInterceptionId) {
      const attacker = w.entities.get(s.animalInterceptionId),
        animal = w.entities.get(s.animals[5]);
      if (
        attacker?.infected &&
        !attacker.emerging &&
        attacker.health.current > 0 &&
        animal?.civilian &&
        !animal.infection &&
        distance(attacker.transform, animal.transform) <= 2.4
      ) {
        w.systems.npcs!.civilians.outbreak!.grab(animal, attacker);
        s.animalBiteStarted = true;
      }
    }
    const player = w.entities.get(1)!;
    // The APC stands in the elephant yard: while an animal fight is still open, a courier passing its door must keep the
    // arena checkpoint, or a death there restores the elephant unwounded (retainOnRetry keys on arena checkpoints) and the
    // retries never end (g-l8-globals seed 1: 12 deaths, tick budget).
    if (
      !s.escapeCheckpoint &&
      this.mission.state.steps.escape.status === 'active' &&
      escapeRouteCheckpointDue(s.arenas, distance(player.transform, this.door()))
    ) {
      s.escapeCheckpoint = true;
      this.mission.checkpoint('escape-route');
    }
    departure(this);
    if (w.systems.vehicles!.groupBoarded(s.carId, this.passengers()) && !s.departureAt) this.mission.setState('aboard', true);
  }
  passengers(): number[] {
    refreshRoster(this);
    return [...this.passengersCache];
  }
  /** The unarmed cab would remove the courier's cover fire before the queue is safe. */
  canBoardDriver(): boolean {
    const car = this.w.entities.get(this.state.carId)?.vehicle;
    return (
      this.breached &&
      this.state.arenas.every(a => a.phase === 3) &&
      (this.mission.state.steps.escape.status === 'active' || this.mission.state.steps.depart.status === 'active') &&
      this.passengers().every(id => car?.passengers?.some(p => p.id === id && p.phase === 'seated'))
    );
  }
  /** E30 departure starts only after the breach and the complete group has boarded. */
  canDrive(): boolean {
    return (
      this.breached &&
      this.state.arenas.every(a => a.phase === 3) &&
      this.mission.state.steps.sanctuary.status === 'completed' &&
      this.w.systems.vehicles!.groupBoarded(this.state.carId, this.passengers())
    );
  }
  /** The completed boarding group shares the courier's run-out protection until handover. */
  departing(): boolean {
    return !!this.state.departureFrom || this.mission.state.runOutUntil !== undefined || this.mission.state.phase !== 'playing';
  }
  /** At the pickup, the evacuation queue owns movement instead of civilian flee/defence. */
  boarding(): boolean {
    return (
      this.breached &&
      this.state.arenas.every(a => a.phase === 3) &&
      !this.protecting() &&
      (this.mission.state.steps.escape.status === 'active' || this.mission.state.steps.depart.status === 'active') &&
      (this.w.systems.vehicles!.active === this.state.carId || distance(this.w.entities.get(1)!.transform, this.door()) < 12)
    );
  }
  /** Cheat/test path (`completeObjective` before the breach): call the real tunnel breach; ordinary completion still requires the plaza rendezvous. */
  advance(): boolean {
    if (this.mission.state.states.breached) return false;
    this.state.startedAt = this.w.tick - guideMaxCalmTicks;
    this.state.guideDone ||= 1;
    this.update();
    return !!this.mission.state.states.breached;
  }
  /** The companion boards with the group during the escape (the level companion takeover). */
  companion(e: EntitySnapshot): boolean {
    return (this.boarding() || !!this.boardingService?.owns(e)) && apcBoarding(this).walk(e);
  }
  /** Newly rescued zoo residents also belong to the complete living group. */
  roster(): number[] {
    refreshRoster(this);
    return [...this.rosterCache];
  }
  /** A zoo follower's plan (LevelFollowerHooks.plan): the authored stops (plaza gathering, wait spots outside the next
   * cage), the formation (the walked trail while the breached party moves, compressed rows otherwise, a short regroup
   * slot beyond 10 m) and the one escort pace; boarding the APC is the level's own (mode 'boarding'). */
  plan(e: EntitySnapshot): FollowPlan {
    const w = this.w,
      s = this.state,
      c = e.civilian!,
      p = w.entities.get(1)!;
    if ((this.boarding() || this.boardingService?.owns(e)) && apcBoarding(this).walk(e)) return { mode: 'boarding' };
    const slot = c.survivor!.slot;
    // Catch-up and the tightly spaced APC queue need the shared follower response: civilian steering overshoots these
    // changing targets.
    const common = {
      calm: true,
      brisk: this.breached,
      pace: l8FollowerPace,
      ally: c.ally ? { engaged: this.breached } : undefined,
    } as const;
    const plaza = this.mission.anchor('l8-route');
    // The one-way route ends at the zoo entry gate; the party gathers around
    // that fixed destination while Nadia delivers the safe-zone line.
    if (!this.breached && s.guideDone === 2 && distance(p.transform, plaza) <= (plaza.radius ?? 6) + 4) {
      const angle = slot * 2.399,
        r = Math.min(4.6, 1.8 + 0.72 * Math.sqrt(slot + 1));
      const at = { x: plaza.x + dCos(angle) * r, z: plaza.z + dSin(angle) * r };
      const target = w.systems.infected!.nav.clear(at.x, at.z, 0.35) ? at : p.transform;
      return { mode: 'hold', ...common, slot: { x: target.x, z: target.z, reachM: 0, startM: 0.3 }, budget: 2400 };
    }
    const wait = waitSlot(this, e, slot);
    if (wait) return { mode: 'hold', ...common, slot: { ...wait, reachM: 0, startM: 0.3 }, ...waitRoute(this, e, wait) };
    // A follower more than 10 m behind has lost the courier's direct line. The 0.65 m infected bake closes slots a
    // survivor's 0.35 m body walks through (the primate door beside the Primate House is 1.6 m), and the short search
    // gives up on the zoo's long cell detours: it walks the long-range body grid and is nudged when it stalls.
    const separated = this.breached && distance(e.transform, p.transform) > 10;
    return {
      mode: 'formation',
      ...common,
      // While the courier walks, the breached group walks her trail: a rigid formation swung its rear rows round every
      // bend of the zoo's gated lanes faster than she walked. Uniform rows retain body clearance through the turns.
      // Regroup outside the full line's span so rear followers do not alternate between their tail slot and the
      // courier's shoulder. The formation sits 0.9 m closer to her.
      formation: this.breached
        ? {
            trail: { ...l8Trail, active: dHypot(p.survivor!.velocity.x, p.survivor!.velocity.z) > 0.8 },
            natural: false,
            compressAfterRows: 0,
            compressM: 0.3,
            forwardM: 0.9,
            regroup: { beyondM: 14, backM: 2.5, sideM: 1.1 },
            blocked: 'courier',
            reachM: 0,
            startM: 0.3,
          }
        : { natural: true, blocked: 'courier', reachM: 0, startM: 0.3 },
      nav: separated ? 'body' : undefined,
      budget: separated ? 16000 : 2400,
      unjam: separated,
    };
  }
  /** Reachable arena wait spot per follower (key = stage:slot); transient. */
  readonly waitSlots = new Map<number, { key: string; at: Point }>();
  /** The corgi's escort spot: on the walked trail 1.2 m behind the courier, 1.4 m to her left (ahead of the survivors' first row). */
  escortShoulder(): Point | null {
    if (!this.breached) return null;
    const p = this.w.entities.get(1)!.transform;
    return this.w.followers.trail.point(p, 1.2, -1.4);
  }
  /** The seated group as a transfer payload; null when nobody is seated (only the debug objective cheat completes the escape unboarded). */
  transferOrNull() {
    try {
      return this.w.systems.vehicles!.transfer(this.state.carId);
    } catch {
      return this.mission.state.states.aboard ? this.w.systems.vehicles!.transfer(this.state.carId) : null;
    }
  }
  result() {
    const transport = this.transferOrNull();
    if (!transport) return { rescued: 0, escapedSurvivors: [] };
    const escaped = transport.occupants.filter(e => e.id !== 1 && !e.companion);
    if (this.w.systems.progression?.campaign) this.w.systems.progression.campaign.transport = transport;
    return {
      rescued: escaped.length,
      escapedSurvivors: escaped,
    };
  }
  snapshot() {
    return {
      state: structuredClone(this.state),
      prepared: this.prepared,
      doors: [...this.w.doors.opened].map(([id, door]) => ({ id, door: { ...door } })),
      boarding: this.boardingService?.snapshot(),
    };
  }
  /** Tick fields of the snapshot (the checkpoint seam rebases them before `restore`). */
  readonly ticks = tickFields<ReturnType<LevelEightZoo['snapshot']>>({
    state: { obj: l8ZooTicks },
    doors: { each: { obj: { door: { obj: { at: 'tick' } } } } },
    boarding: { obj: boardingTicks },
  });
  /** Upgrade a pre-F7 checkpoint seam (`migrateL8Seam`); the seam owns its payload's old shape. */
  migrate(saved: unknown): ReturnType<LevelEightZoo['snapshot']> {
    return migrateL8Seam(saved) as ReturnType<LevelEightZoo['snapshot']>;
  }
  restore(saved: unknown): void {
    const data = saved as ReturnType<LevelEightZoo['snapshot']>;
    this.state = structuredClone(data.state);
    const outbreak = this.w.systems.npcs?.civilians.outbreak;
    if (outbreak) this.climbHeightM = this.breached ? 0 : 1.15;
    if (this.w.systems.npcs) this.flowFromM = this.breached ? 6 : Infinity;
    this.state.arenas ??= [];
    this.prepared = data.prepared;
    if (!data.state.arenas) {
      this.bosses.prepare();
      for (const arena of this.state.arenas)
        for (const id of arena.ids)
          if (this.w.entities.get(id)?.infected && this.w.entities.get(id)!.health.current > 0) this.bosses.turned(id);
    }
    this.bosses.restore();
    this.boardingService = undefined;
    if (data.boarding) apcBoarding(this).restore(data.boarding);
    if (!this.breached) {
      const guide = guideRoute.at(-1)!;
      moveAnchor(this, 'l8-route', { x: guide.x, z: guide.z });
      this.mission.setMarker('l8-route');
    }
    this.w.doors.opened.clear();
    for (const { id, door } of data.doors) this.w.doors.opened.set(id, { ...door });
    if (!this.state.guideDone && this.state.guideRouteVersion !== 6) {
      const keeper = this.w.entities.get(this.state.keeperId);
      if (keeper)
        this.state.guideLeg = guideRoute.reduce(
          (best, point, index) => (distance(keeper.transform, point) < distance(keeper.transform, guideRoute[best]) ? index : best),
          0,
        );
      this.state.lionUntil = 0;
      this.state.guideRouteVersion = 6;
    }
    if (!this.breached) moveAnchor(this, 'l8-route', this.mission.def.anchors['zoo-gate']);
    this.state.outlets = [];
    this.state.perimeterOutlets = perimeterGates.map(({ x, z }) => ({ x, z }));
    syncPerimeterGates(this);
    this.w.systems.infected!.population.reserve('L8.spare', 1);
  }
}

declare module '../../sim/world/types' {
  interface LevelStateSnapshots {
    l8?: L8ZooState;
  }
}

/** A follower leaves its arena wait: the survivor and ally hold, post and run orders are released. */
export function releaseArenaWait(c: NonNullable<EntitySnapshot['civilian']>): void {
  const ally = c.ally;
  delete c.survivor!.arenaWait;
  if (ally?.arenaWait) {
    delete ally.arenaWait;
    ally.post = null;
    ally.run = null;
    ally.hold = false;
  }
}
