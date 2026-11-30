import { angleDelta } from '../locomotion/MotionResponse';
import { alphaTypeFor } from '../../data/alphaTypes';
import type { InfectedSystem } from '../ai/infected/InfectedSystem';
import type { Combat } from '../combat/Combat';
import { survivor } from '../../data/survivor';
import { l4PerimeterSegments, l4WallSlots, l4BreachOf, l4Breaches, l4BreachSite, type L4BreachSide } from '../../data/l4Perimeter';
import { Rng } from '../../core/Rng';
import {
  l4,
  l4ArrivalRoster,
  l4InfectedArchetypes,
  l4InfectedLooks,
  l4FirefighterLooks,
  l4Anchors,
  l4Cars,
  l4CellarDistance,
  l4CollapseGroups,
  l4EncounterRoster,
  l4EncounterDraw,
  l4Crowd,
  l4Edges,
  l4Emergence,
  l4OffscreenMouths,
  l4BreachApproaches,
  l4Pockets,
  l4Posts,
  l4Route,
  l4RoutePose,
  l4ConvoyStations,
  l4ConvoyGate,
  l4ConvoyPose,
  type L4Weapon,
} from '../../data/l4';
import { balancedCrowdModel } from '../../data/crowdAppearance';
import { l4AlphaEmergence } from '../../levels/L4/layout';
import { infectedDef } from '../../data/infected';
import { Outbreak, ownsTurnSlot } from '../outbreak/Outbreak';
import { populateGrove } from '../outbreak/Population';
import { allyState } from '../outbreak/Allies';
import { emitEngine, stopEngine } from '../vehicles/ConvoySound';
import { L4Spectacle, spawnSetPiece } from './L4Spectacle';
import { convoyFootprint, L4ConvoyClearance } from './L4ConvoyClearance';
import { respawnRule } from './Respawn';
import { L4Collapse, freshDirector, postLine } from './L4Collapse';
import type { Mission } from './Mission';
import type { L4State } from './types';
import type { EntitySnapshot } from '../world/types';
import type { CivilianActivity, Point } from '../npc/types';
import type { CoverWall } from '../combat/HitQuery';

const ticks = (s: number) => Math.round(s * 60);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const NAV_CONVOY = 900_500,
  NAV_GATE = 900_520;
const WEAPONS: readonly L4Weapon[] = [
  'pistol',
  'hunting-rifle',
  'pistol',
  'pipe',
  'hunting-rifle',
  'bat',
  'pistol',
  'crowbar',
  'hunting-rifle',
  'pipe',
];
const fresh = (): L4State => ({
  phase: 'convoy',
  rideAt: 0,
  arrivedAt: 0,
  gunAt: 0,
  turnDueAt: 0,
  turnAt: 0,
  warAt: 0,
  lineBreakAt: 0,
  lineCause: '',
  descendAt: 0,
  barredAt: 0,
  doneAt: 0,
  markerAt: 0,
  convoyIds: [],
  convoyS: [],
  convoyV: 0,
  seated: false,
  evacueeIds: [],
  turnerIds: [],
  soldierIds: [],
  qmId: 0,
  hmgIds: [],
  residentIds: [],
  medkitIds: [],
  armed: [],
  soldiersAtTurn: 0,
  civiliansAtTurn: 0,
  infectedAtT30: -1,
  killsAtBreak: 0,
  infectedAtBreak: 0,
  soldiersAtBreak: 0,
  soldiersAtCellar: 0,
  alphaIds: [],
  alphaAnchors: [],
  wave: 0,
  waveAt: 0,
  pend: [0, 0, 0, 0, 0, 0, 0],
  carIds: [],
  emergedIds: [],
  collapseWaveAt: 0,
  collapseIds: [],
  collapseWaves: 0,
  collapseEdgeCursor: 0,
  pendingDoor: [],
  pockets: [],
  pocketSpawned: {},
  edgeNext: [0, 0, 0, 0, 0, 0, 0],
  edgeCursor: [0, 0, 0, 0, 0, 0, 0],
  perimeterAt: 0,
  perimeterCursor: 0,
  perimeterPending: 0,
  origin: {},
  alarmPending: 0,
  alarmCursor: 0,
  gateIds: [],
  barkAt: 0,
  tankId: 0,
  tankS: 0,
  tankFireAt: 0,
  tankShots: 0,
  tankPhase: 'off',
  heliId: 0,
  heliAngle: 0,
  heliPhase: 'off',
  heliAt: 0,
  heliBurstAt: 0,
  heliBurst: 0,
  heliShots: 0,
  heliTarget: null,
  hmgBursts: 0,
  hmgLastAt: {},
  fuelId: 0,
  craterId: 0,
  burning: [],
  fires: 0,
  glass: [],
  scorch: 0,
  lastShot: {},
  kills: { player: 0, soldiers: 0, armedCivilians: 0, unarmedCivilians: 0, heli: 0, tank: 0, other: 0 },
  director: freshDirector(),
});

/**
 * L4 "The Safe City Falls" controller (specs/epic-22 sections 4 and 5). Scripted up to the first turn (the convoy ride, the calm plaza,
 * the quartermaster's machine gun); from there the war is systemic with a few scripted spectacles: the street-edge waves, soldiers and armed
 * civilians fighting (allied fighters v3), the tank, the helicopter and the HMG nests, the collapse director's three line losses and the final fall-back that detonates the fuel truck, the collapse along both routes, and the cellar of Kessler's Hardware.
 * All state lives in `mission.state.l4`, so checkpoints restore it.
 */
export class LevelFourWar {
  private readonly cellarGuide = { path: [] as number[], goal: -1, pathIndex: 0 };
  private readonly route = l4Route();
  private readonly stations = l4ConvoyStations(this.route.length);
  private readonly clearance: L4ConvoyClearance;
  private readonly spectacle: L4Spectacle;
  private readonly director: L4Collapse;
  private readonly infected: InfectedSystem;
  private readonly combat: Combat;
  constructor(private readonly mission: Mission) {
    this.infected = mission.world.requireInfected();
    this.combat = mission.world.requireCombat();
    this.clearance = new L4ConvoyClearance(mission.world, () => this.s, this.route);
    this.spectacle = new L4Spectacle(
      mission.world,
      () => this.s,
      () => this.allyEntities(),
    );
    this.director = new L4Collapse({
      mission,
      s: () => this.s,
      low: () => this.low,
      snap: (p, r) => this.snap(p, r),
      emerge: (p, push) => this.emerge(p, push),
      human: e => this.human(e),
      insideRing: p => this.insideRing(p),
      doors: () => this.doors(),
      fallBack: () => this.lineBreak('beats'),
      breachOpen: side => this.breachOpen(side),
      breachSegments: side =>
        l4Breaches[side].segments.map(i => this.wallSegment(i)).filter((e): e is EntitySnapshot => !!e?.barricade?.intact),
      announceBreach: (side, id) => this.announceBreach(side, id),
    });
  }
  private get s(): L4State {
    return this.mission.state.l4!;
  }
  private get world() {
    return this.mission.world;
  }
  /** The street turn can lie behind reception furniture. Show its reachable approach. */
  cellarDistance(next: Point): number {
    const p = this.world.entities.get(1)!.transform,
      distance = l4CellarDistance(p, next);
    this.cellarApproach(next);
    return distance;
  }
  /** Reachable approach to an escape corner when street furniture blocks its direct bearing. */
  cellarApproach(next: Point): void {
    const p = this.world.entities.get(1)!.transform;
    const nav = this.infected.nav.forPlayer(survivor.radius + 0.02, 0.25);
    // Hints must use A*: routed movement owns the resumable nearest-reachable
    // flood. A second flood to the hint cancels the player's pending route
    // every frame at obstructed corners, including after a collapse respawn.
    if (!nav.visible(p, next, survivor.radius)) {
      nav.steer(p, next, this.cellarGuide, survivor.radius, next, 3000);
      // A grid corner can be closer than the displayed ring's arrival area.
      // Lead through it along the same clear bearing instead of asking the
      // player to resolve the navigator's 12 cm cell tolerance.
      const distance = dist(p, next);
      if (distance > 0.01 && distance < 0.65) {
        const onward = { x: p.x + ((next.x - p.x) * 1.5) / distance, z: p.z + ((next.z - p.z) * 1.5) / distance };
        if (nav.visible(p, onward, survivor.radius)) Object.assign(next, onward);
      }
    }
  }
  private anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  private outbreak(): Outbreak {
    return this.world.npcs!.civilians.outbreak!;
  }
  /** The longer collapse shares the existing cap with the camp. Its street
   * slots survive real bites and remain reserved until each authored group arrives. */
  private streetReserve(): number {
    if (this.s.phase === 'collapse') {
      let slots = 0;
      for (const q of this.s.pendingDoor) if (q.reserved && q.id === 0) slots++;
      return slots;
    }
    if (this.s.phase === 'cellar' || this.s.phase === 'done') return 0;
    return l4CollapseGroups.reduce((sum, group) => sum + Math.ceil((group[3] ?? 0) * (this.low ? 0.5 : 1)), 0);
  }
  private reserveSlots(): void {
    const ai = this.infected,
      s = this.s;
    const pockets = s.phase === 'collapse' ? s.pockets.reduce((sum, i) => sum + (this.low ? 3 : 6) - (s.pocketSpawned?.[i] ?? 0), 0) : 0;
    // A living-only cap (low; high since PO 2026-11-30) needs living pressure now. Keep the later
    // street quotas pending, reserving their capacity once the collapse actually starts.
    const streets = ai.director.downedExcluded && s.phase !== 'collapse' ? 0 : this.streetReserve();
    // Hold the next two collapse cohorts during the last defensive line too;
    // otherwise ordinary arrivals fill every character slot before Fall back.
    const collapse =
      s.phase === 'collapse' || (s.phase === 'war' && this.director.current() === 2)
        ? 2 * Math.ceil(l4.war.collapseWaveSize * (this.low ? 0.5 : 1)) * l4.war.edgesPerWave
        : 0;
    const wanted = l4.alphas.count[this.low ? 'low' : 'high'] - s.alphaIds.length + streets + pockets + this.spearheadNeed() + collapse;
    // A bitten human already owns a future slot; scripted emergence must count
    // it just as the ordinary spawn director does (otherwise streets deadlock).
    let turning = 0;
    for (const e of this.world.entities.iterate()) if (ownsTurnSlot(e)) turning++;
    ai.director.pendingTurns = turning;
    // Pending authored cohorts keep their quotas; only free living capacity can
    // be reserved. A recovering body never creates extra low-tier capacity.
    ai.director.reserved = ai.director.downedExcluded
      ? Math.min(wanted, Math.max(0, ai.director.cap - ai.director.count - turning))
      : wanted;
  }
  /** Slots owed to the first three bodies of each breach. LOW holds these before
   * opening: persistent recovering bodies can otherwise occupy every slot first.
   * Like L6's announced cohorts, this spearhead outranks other emergence for the next free slots (the cap is unchanged). */
  private spearheadNeed(): number {
    const s = this.s;
    if ((!this.low && !s.perimeterPending) || !(s.phase === 'war' || (s.phase === 'collapse' && !this.low))) return 0;
    let need = 0;
    for (const side of ['west', 'north', 'south'] as const) {
      const b = s.breaches?.[side];
      if (this.low || b?.openAt) need += Math.max(0, 3 - (b?.arrivals ?? 0));
    }
    return need;
  }
  /** fix69-r: a breach still without its spearhead two seconds after opening at a full cap retires distant,
   * off-screen, non-engaged ordinary infected (never Alphas or authored collapse set pieces) for it, as L6 does. */
  private retireIdleForSpearhead(fresh: readonly ('west' | 'north' | 'south')[]): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      player = world.entities.get(1)!.transform;
    if (!fresh.some(side => world.tick - s.breaches![side]!.openAt >= ticks(2))) return;
    // Match the ceiling used by emergenceRoom() for an owed breach slot.
    // Retiring against the raw cap leaves the staged alive-share and other
    // reservations untouched, so a full early phase can still reject all but
    // a stray spearhead despite having three slots reserved for this breach.
    const reservedAdmission = Math.min(1, ai.director.reserved);
    const capacity = this.low
      ? // LOW cannot retain a reservation once the hard cap is full. In that
        // case, make one slot before retrying the first member of its cohort.
        Math.floor(ai.director.cap * this.director.aliveShare()) -
        (ai.director.reserved - reservedAdmission) -
        ai.director.pendingTurns -
        (s.director.cutOffPending ?? 0) -
        (reservedAdmission ? 0 : 1)
      : ai.director.cap - this.spearheadNeed();
    if (ai.director.count + ai.director.pendingTurns <= capacity) return;
    // `emergedIds` is the ordinary dynamic horde as well as breach arrivals;
    // protecting the whole list left no reclaimable population at the cap.
    // Only authored set pieces and collapse encounters are exempt.
    const authored = new Set<number>([...s.alphaIds, ...s.collapseIds, ...(!this.low ? s.emergedIds : [])]);
    for (const e of [...ai.active]) {
      if (ai.director.count + ai.director.pendingTurns <= capacity) break;
      const b = e.infected;
      if (
        !b ||
        authored.has(e.id) ||
        e.health.current <= 0 ||
        e.corpse ||
        e.hidden ||
        e.emerging ||
        e.infectionRise ||
        b.recoverAt >= 0 ||
        (!this.low && (b.scripted || b.breachApproach || (b.state !== 'idle' && b.state !== 'wander'))) ||
        ['chase', 'bite'].includes(b.l1?.mode ?? '') ||
        e.combat?.attacking ||
        b.specialAttack ||
        e.archetype === 'infected.alpha' ||
        dist(e.transform, player) <= 25 ||
        !ai.director.offscreen(e.transform, e.transform.y - 0.7)
      )
        continue;
      ai.release(e);
    }
    this.reserveSlots();
  }
  /** Collapse waves share the hard tier cap with distant war fillers. Yield only
   * offscreen, unengaged ordinary infected for the newly announced cohort. */
  private retireIdleForCollapse(): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      player = world.entities.get(1)!.transform;
    if (s.collapseRetireWave === s.collapseWaves || !s.collapsePend?.some(n => n > 0)) return;
    s.collapseRetireWave = s.collapseWaves;
    const needed = Math.min(
      3,
      s.collapsePend.reduce((sum, n) => sum + n, 0),
    );
    const capacity = ai.director.cap - ai.director.pendingTurns - needed;
    if (ai.director.count <= capacity) return;
    const protectedIds = new Set(s.alphaIds);
    for (const e of [...ai.active]) {
      if (ai.director.count <= capacity) break;
      const b = e.infected;
      if (
        !b ||
        protectedIds.has(e.id) ||
        e.health.current <= 0 ||
        e.corpse ||
        e.hidden ||
        e.emerging ||
        e.infectionRise ||
        b.recoverAt >= 0 ||
        b.scripted ||
        b.breachApproach ||
        (b.state !== 'idle' && b.state !== 'wander') ||
        ['chase', 'bite'].includes(b.l1?.mode ?? '') ||
        e.combat?.attacking ||
        b.specialAttack ||
        e.archetype === 'infected.alpha' ||
        dist(e.transform, player) <= 32 ||
        !ai.director.offscreen(e.transform, e.transform.y - 0.7)
      )
        continue;
      ai.release(e);
    }
    this.reserveSlots();
  }
  /** PO 2026-11-30 (binding): "Low and high should not make any difference to the gameplay." L4 plays the one (former high-tier) war
   * on both quality tiers; the tier only changes rendering. Kept as a getter so the old tier branches read as one path. */
  private get low(): boolean {
    return false;
  }
  /** Legacy convoy riders have an explicit owner in the existing seated/roster state. */
  passengerHull(e: EntitySnapshot): number | undefined {
    const s = this.mission.state.l4;
    if (!s?.seated || !e.hidden || e.pendingAdmission || !(e.id === 1 || e.companion || s.evacueeIds.includes(e.id))) return undefined;
    return s.convoyIds[this.playerBus()];
  }
  /** The shared admission/contact owner preserves the convoy's existing posed clearance. */
  clearOfConvoy(at: Point, e: EntitySnapshot, radius: number): boolean {
    if (e.passengerOf !== undefined || e.attachedTo !== undefined || this.passengerHull(e) !== undefined) return true;
    return !this.clearance.overlaps(at, Math.max(radius, convoyFootprint(e)));
  }
  private snap(p: Point, r = 0.4): Point {
    const nav = this.infected.nav;
    for (let d = 0; d <= 6; d += 0.5)
      for (let k = 0; k < (d ? 16 : 1); k++) {
        const x = p.x + Math.cos((k * Math.PI) / 8) * d,
          z = p.z + Math.sin((k * Math.PI) / 8) * d;
        if (nav.clear(x, z, Math.max(r, 0.36))) return { x, z };
      }
    return { x: p.x, z: p.z };
  }
  private doors(): { name: string; x: number; z: number }[] {
    return Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('refuge-door-'))
      .map(name => ({ name, ...this.anchor(name) }));
  }
  private human(e: EntitySnapshot | undefined): boolean {
    return !!e && e.health.current > 0 && !!e.civilian && !e.infection && e.civilian.state !== 'finished' && !e.hidden;
  }
  private liveSoldiers(): EntitySnapshot[] {
    return this.s.soldierIds.map(id => this.world.entities.get(id)).filter((e): e is EntitySnapshot => this.human(e));
  }
  private allyEntities(): EntitySnapshot[] {
    const out = this.liveSoldiers();
    for (const a of this.s.armed) {
      const e = this.world.entities.get(a.id);
      if (this.human(e) && e!.civilian!.ally) out.push(e!);
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------------------- setup
  prepare(): void {
    const { world, state } = this.mission;
    state.l4 = fresh();
    if (!world.infected || !world.npcs) return;
    const tier = world.infected.director.tier;
    const edges = Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('edge-in-'))
      .map(id => ({ id, ...this.anchor(id) }));
    // PO 10-13: at the alarm the people "panik and try to hide": the shop and house doors are refuges as well as the street edges.
    const refuges = [...edges, ...this.doors().map(d => ({ id: d.name, x: d.x, z: d.z }))];
    const outbreak = world.npcs.civilians.outbreak ?? new Outbreak(world, { refuges, tier });
    world.npcs.civilians.outbreak = outbreak;
    // PO #119 ("Why are all peds here?"): the solid perimeter cuts the camp off from every street refuge, so panicking civilians inside it
    // ran at the wall and piled up with the soldiers. During the war they only flee to shelter spots inside the camp (spread by refugeSpot).
    const per = l4.perimeter,
      within = (p: Point) => p.x > per.x0 && p.x < per.x1 && p.z > per.z0 && p.z < per.z1;
    for (const [k, [x, z]] of l4.campShelters.entries())
      if (!outbreak.refuges.some(r => r.id === `refuge-door-camp-${k + 1}`))
        outbreak.refuges.push({ id: `refuge-door-camp-${k + 1}`, x, z });
    outbreak.options.reachable = (from, r) => this.s.phase !== 'war' || within(from) === within(r);
    world.infected.director.levelCap = l4.war.caps.infected.high;
    world.infected.director.strict = true;
    // L4-04 amendment: the low tier excludes recovering bodies from its living cap (get-ups stay bounded by
    // admission); the high tier keeps strict reserved slots, so its shipped horde behaviour is unchanged.
    world.infected.director.downedExcluded = l4.war.caps.downedExcluded[this.low ? 'low' : 'high'];
    this.reserveSlots();
    world.npcs.setAmbient(0);
    // L4-default progression (bat, axe, handgun) unless a campaign load already applied its racks.
    if (!world.progression || !world.entities.get(1)!.weapons)
      world.combat?.setLoadout(['weapon.fire-axe', 'weapon.bat'], ['weapon.handgun', 'weapon.kick']);
    world.combat?.withholdPickups(l4.machineGun.id);
    this.spawnConvoy();
    this.spawnPeople();
    this.spawnSoldiers();
    this.spawnCars();
    this.spawnMedkits();
    this.spectacle.spawnFuelTruck();
    this.clearance.install();
    // PO 10-23: the wall is the front. A segment breaks only by logged E26 damage; its body/nav blockers go and the horde floods in.
    world.events.on('barricade.broken', e => {
      if (e.type === 'barricade.broken' && e.groupId === 'l4-wall') this.wallBroken(e.slotId);
    });
    this.mission.radio('L4.briefing');
    // Gunfire is a loud event (E22 section 5): the player's machine gun 30 m, HMG 40 m, every other shot 20 m.
    world.events.on('combat.attack', e => {
      if (e.type === 'combat.attack' && e.sourceId === 1 && e.actionId === l4.machineGun.id) this.gunshot(1, e.position, 30);
    });
    world.events.on('ally.attack', e => {
      if (e.type !== 'ally.attack' || !e.from || e.role === 'heli') return;
      this.gunshot(e.sourceId, e.from, e.weapon === 'hmg' || e.role === 'tank' ? 40 : 20);
      if (e.weapon === 'hmg') this.hmgShot(e.sourceId);
    });
    // Every knockdown or kill counts as a "kill" for the war balance (the infected recover: PO rule), credited to who dealt it.
    world.events.on('combat.kill', e => {
      if (e.type === 'combat.kill') this.killed(e.sourceId, e.targetId);
    });
    this.director.listen();
    // Build the small-capsule route grid while loading, before the first click can hitch.
    world.infected.nav.forPlayer(survivor.radius + 0.02, 0.25);
  }
  private spawnConvoy(): void {
    const { world } = this.mission,
      s = this.s;
    for (const [i, v] of l4.convoy.vehicles.entries()) {
      const p = l4RoutePose(this.route, this.stations.start[i]);
      s.convoyIds.push(spawnSetPiece(world, v.asset, { x: p.x, z: p.z, yaw: p.yaw }).id);
      s.convoyS.push(this.stations.start[i]);
    }
    this.board();
    this.spawnEvacuees();
  }
  private playerBus(): number {
    return l4.convoy.vehicles.findIndex(v => v.player);
  }
  /** The courier rides as a passenger (hidden, no input) in the last bus, so she passes the army gate first and sees the whole convoy ahead. */
  private board(): void {
    const { world } = this.mission,
      player = world.entities.get(1)!,
      s = this.s;
    s.seated = true;
    player.hidden = true;
    world.physics.playerCollider!.setEnabled(false);
    world.player!.locomotion.reset();
    world.storyLock = { scripted: null, skip: false };
    world.events.emit({
      type: 'vehicle.entered',
      tick: world.tick,
      sourceId: s.convoyIds[this.playerBus()],
      targetId: 1,
      role: 'passenger',
    });
    const t = world.entities.get(s.convoyIds[this.playerBus()])!.transform;
    this.carry(t.x, t.z);
    s.rideAt = world.tick;
    world.events.emit({ type: 'l4.convoyStarted', tick: world.tick });
  }
  private spawnEvacuees(): void {
    const o = this.outbreak(),
      s = this.s,
      n = this.low ? l4.calm.evacuees.low : l4.calm.evacuees.high;
    const slots = [...l4Crowd.queue.line1, ...l4Crowd.queue.line2, ...l4.calm.waiting];
    for (let i = 0; i < n; i++) {
      const at = this.snap({ x: -26, z: -8 }, 0.35);
      const id = o.spawnPedestrian(at, { tier: 'average', schedule: this.queueSchedule(slots[i % slots.length]) });
      const e = this.world.entities.get(id)!;
      // Inside the buses until they stop (hidden, parked at the bus, no routine).
      e.hidden = true;
      e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
      this.world.spatial.delete(id);
      e.appearance!.origin = 'L3-bus';
      s.evacueeIds.push(id);
    }
  }
  private alarmInfected(): number {
    return this.low ? l4.calm.alarmInfected.low : l4.calm.alarmInfected.high;
  }
  private queueSchedule(slot: readonly number[]): CivilianActivity[] {
    const p = this.snap({ x: slot[0], z: slot[1] }, 0.35),
      table = { x: l4Crowd.queue.table[0], z: l4Crowd.queue.table[1] };
    return [
      { activity: 'walk', anchor: 'l4/queue', target: p, ticks: 1 },
      { activity: 'look', anchor: 'l4/queue', target: p, facing: table, ticks: 60 * 60 * 6 },
    ];
  }
  private spawnPeople(): void {
    const o = this.outbreak(),
      s = this.s,
      residents = this.low ? l4.calm.residents.low : l4.calm.residents.high;
    // Strollers, sitters and doorstep groups on every pavement (the Population layer), then the plaza's own chatting pairs.
    const pairs = this.low ? 3 : 6;
    s.residentIds.push(...populateGrove(o, Math.max(0, residents - pairs * 2)));
    for (let i = 0; i < pairs; i++) {
      const c = { x: l4Crowd.chats[i][0], z: l4Crowd.chats[i][1] };
      for (let k = 0; k < 2; k++) {
        const at = this.snap({ x: c.x + (k ? 0.55 : -0.55), z: c.z }, 0.35),
          facing = { x: c.x + (k ? -3 : 3), z: c.z };
        s.residentIds.push(
          o.spawnPedestrian(at, {
            yaw: k ? Math.PI : 0,
            schedule: [{ activity: 'chat', anchor: 'l4/chat', target: at, facing, ticks: 60 * 60 * 6 }],
          }),
        );
      }
    }
    // Armed from the start (weapons stowed until the turn): 40 % of the people, pistols, hunting rifles and improvised melee in turn.
    const ids = [...s.residentIds, ...s.evacueeIds],
      armedN = Math.ceil(ids.length * l4.civilians.armedShare);
    const rng = new Rng(this.world.seed, 'l4-armed'),
      order = ids
        .map((id, i) => ({ id, k: rng.next() + i * 0 }))
        .sort((a, b) => a.k - b.k)
        .slice(0, armedN);
    for (const [i, { id }] of order.entries()) s.armed.push({ id, weapon: WEAPONS[i % WEAPONS.length], armedAt: 0 });
  }
  private spawnSoldiers(): void {
    const o = this.outbreak(),
      s = this.s,
      limit = this.low ? l4.calm.soldiers.low : l4.calm.soldiers.high;
    let posts = l4Posts.slice();
    const names = new Map<string, number>();
    if (this.low) posts = posts.filter((p, i) => p.role === 'qm' || p.role === 'hmg' || i % 2 === 0);
    for (const post of posts.slice(0, limit)) {
      const p = this.snap({ x: post.at[0], z: post.at[1] }, 0.35),
        face = { x: post.face[0], z: post.face[1] };
      const id = o.spawnPedestrian(p, {
        role: 'soldier',
        model: 'npc.national-guard',
        tint: '#4b5a3a',
        tier: 'average',
        yaw: -Math.atan2(face.z - p.z, face.x - p.x),
        schedule: [{ activity: 'look', anchor: 'l4/post', target: p, facing: face, ticks: 60 * 60 * 6 }],
      });
      const e = this.world.entities.get(id)!,
        hmg = post.role === 'hmg';
      e.civilian!.ally = {
        ...allyState('soldier', p, true),
        gun: { ...(hmg ? l4.soldiers.hmg : l4.soldiers.rifle) },
        weapon: hmg ? 'hmg' : 'rifle',
        range: hmg ? l4.soldiers.hmgRangeM : l4.soldiers.postRangeM,
        runSpeed: l4.soldiers.moveMs,
      };
      e.health = { current: l4.soldiers.hp, max: l4.soldiers.hp };
      e.appearance!.handProp = 'rifle';
      e.transform.yaw = -Math.atan2(face.z - p.z, face.x - p.x);
      s.soldierIds.push(id);
      if (post.role === 'qm') s.qmId = id;
      if (hmg) s.hmgIds.push(id);
      const line = postLine(post.role);
      if (line >= 0) s.director.lines[line].soldierIds.push(id);
      names.set(post.name, id);
    }
    this.offDuty(names);
  }
  /**
   * PO 10-13: "before the alarm let solidiers be relaxed": until the turn the soldiers are off duty (no held post, so their routine runs):
   * chatting pairs, coffee, short patrols; everybody else (quartermaster, HMG crews, gate guards) stands at the post. Rifles are lowered
   * while not engaged (CivilianCrowd). At the turn `toPosts` sends everyone to the post.
   */
  private offDuty(names: Map<string, number>): void {
    const { world } = this,
      o = l4.calm.offDuty,
      look = 60 * 60 * 6;
    const soldier = (name: string) => {
      const id = names.get(name);
      return id === undefined ? undefined : world.entities.get(id);
    };
    const relax = (e: EntitySnapshot, schedule: CivilianActivity[]) => {
      const c = e.civilian!;
      c.ally!.hold = false;
      c.schedule = schedule;
      c.scheduleStep = 0;
      c.activityUntil = 0;
    };
    for (const [a, b, at] of o.chat) {
      const ea = soldier(a),
        eb = soldier(b);
      if (!ea || !eb) continue;
      for (const [k, e] of [ea, eb].entries()) {
        const p = this.snap({ x: at[0] + (k ? 0.6 : -0.6), z: at[1] }, 0.35),
          facing = { x: at[0] + (k ? -3 : 3), z: at[1] };
        relax(e, [{ activity: 'chat', anchor: 'l4/off-duty', target: p, facing, ticks: look }]);
      }
    }
    for (const [name, at, face] of o.coffee) {
      const e = soldier(name);
      if (!e) continue;
      relax(e, [
        {
          activity: 'look',
          anchor: 'l4/off-duty',
          target: this.snap({ x: at[0], z: at[1] }, 0.35),
          facing: { x: face[0], z: face[1] },
          prop: 'coffee',
          ticks: look,
        },
      ]);
    }
    for (const [name, a, b] of o.patrol) {
      const e = soldier(name);
      if (!e) continue;
      const pa = this.snap({ x: a[0], z: a[1] }, 0.35),
        pb = this.snap({ x: b[0], z: b[1] }, 0.35),
        out = (p: Point) => ({ x: p.x + (p.x - l4.map.centre.x) * 0.5, z: p.z + (p.z - l4.map.centre.z) * 0.5 });
      relax(e, [
        { activity: 'walk', anchor: 'l4/patrol', target: pa, ticks: 1 },
        { activity: 'look', anchor: 'l4/patrol', target: pa, facing: out(pa), ticks: ticks(o.patrolLookS) },
        { activity: 'walk', anchor: 'l4/patrol', target: pb, ticks: 1 },
        { activity: 'look', anchor: 'l4/patrol', target: pb, facing: out(pb), ticks: ticks(o.patrolLookS) },
      ]);
    }
  }
  /**
   * The alarm (the turn): every soldier runs to the post (at the soldiers' run speed) and takes the war footing; a soldier with a coffee
   * drops the cup. Holding the post again, so the routine no longer runs.
   */
  private toPosts(): void {
    const { world } = this;
    for (const id of this.s.soldierIds) {
      const e = world.entities.get(id),
        c = e?.civilian,
        a = c?.ally;
      if (!e || !this.human(e) || !a || !a.post) continue;
      if (c!.schedule?.[c!.scheduleStep ?? 0]?.prop === 'coffee')
        world.entities.create({
          kind: 'dropped-prop',
          archetype: 'prop.coffee',
          faction: 'environment',
          health: { current: 1, max: 1 },
          transform: { ...e.transform, y: e.transform.y - 0.7 },
          droppedProp: 'coffee',
        });
      const post = l4Posts.find(p => Math.hypot(p.at[0] - a.post!.x, p.at[1] - a.post!.z) < 1.5),
        face = post ? { x: post.face[0], z: post.face[1] } : l4.map.centre;
      c!.schedule = [{ activity: 'look', anchor: 'l4/post', target: { ...a.post }, facing: face, ticks: 60 * 60 * 6 }];
      c!.scheduleStep = 0;
      c!.activityUntil = 0;
      a.hold = true;
      if (Math.hypot(a.post.x - e.transform.x, a.post.z - e.transform.z) > 0.4) {
        a.run = { ...a.post };
        a.runSpeed = l4.soldiers.moveMs;
      }
    }
  }
  private spawnCars(): void {
    const v = this.world.vehicles;
    if (!v) return;
    for (const c of l4Cars) {
      const id = v.spawn(c.def, { x: c.at[0], z: c.at[1] }, c.yaw);
      this.s.carIds.push(id);
      v.cars.get(id)!.noEnterUntil = Number.MAX_SAFE_INTEGER;
    }
  }
  private spawnMedkits(): void {
    for (const [x, z] of l4.medkits.positions) {
      const snapped = this.snap({ x, z }, 0.3),
        p = this.world.trapRescue?.nearestReachable(snapped) ?? snapped,
        id = this.world.pickups!.spawn('medkit', p);
      const e = this.world.entities.get(id)!;
      if (e.pickup && 'kind' in e.pickup) e.pickup.amount = l4.medkits.heal;
      this.s.medkitIds.push(id);
    }
  }

  // ---------------------------------------------------------------------------------------------------------- the ride
  /** Seated courier and corgi ride with the bus (hidden, no input). */
  private carry(x: number, z: number): void {
    const { world } = this.mission,
      player = world.entities.get(1)!;
    if (this.s.seated) {
      player.transform.x = x;
      player.transform.z = z;
      world.physics.playerBody!.setTranslation(player.transform, true);
      world.physics.playerBody!.setNextKinematicTranslation(player.transform);
      Object.assign(world.previousPlayer!, player.transform);
      world.spatial.set(1, x, z);
    }
    for (const e of world.entities.iterate())
      if (e.companion) {
        e.hidden = true;
        e.transform.x = x;
        e.transform.z = z;
        world.spatial.delete(e.id);
      }
    for (const id of this.s.evacueeIds) {
      const e = world.entities.get(id);
      if (e?.hidden) {
        e.transform.x = x;
        e.transform.z = z;
      }
    }
  }
  private ride(): void {
    const { world } = this.mission,
      s = this.s,
      c = l4.convoy,
      travel = this.stations.travel,
      done = s.convoyS[0] - this.stations.start[0];
    const remaining = travel - done;
    let target: number = c.speedMs;
    // Stop with margin (80 % of the braking limit): the speed follows the curve down to a crawl, never into a dead stop at the end of the route.
    target = Math.min(target, Math.sqrt(2 * c.brakeMs2 * 0.8 * Math.max(0, remaining)));
    // Slow for the corner any vehicle is on or about to enter (all five share one speed, so the column keeps its shape).
    for (const at of s.convoyS)
      for (let d = 0; d <= 14; d += 1) {
        const limit = l4RoutePose(this.route, at + d).limit;
        if (limit < Infinity && s.convoyV * s.convoyV - limit * limit <= 2 * c.brakeMs2 * Math.max(0, d - 1)) continue;
        target = Math.min(target, limit);
      }
    if (remaining > 0.02) target = Math.max(target, 0.12);
    this.clearance.constrain();
    target = Math.min(target, this.clearance.speedLimit());
    s.convoyV += Math.max(-c.brakeMs2 / 60, Math.min(c.accelMs2 / 60, target - s.convoyV));
    let step = Math.min(remaining, s.convoyV / 60);
    const poses = s.convoyS.map((at, i) => {
      const p = l4ConvoyPose(this.route, at + step, i, this.stations.end[i]),
        t = world.entities.get(s.convoyIds[i])!.transform;
      const d = angleDelta(t.yaw, p.yaw);
      return { x: p.x, y: t.y, z: p.z, yaw: t.yaw + d * 0.2 };
    });
    if (!this.clearance.canAdvance(poses)) {
      step = 0;
      s.convoyV = 0;
    } else
      for (let i = 0; i < s.convoyS.length; i++) {
        s.convoyS[i] += step;
        Object.assign(world.entities.get(s.convoyIds[i])!.transform, poses[i]);
      }
    const bus = world.entities.get(s.convoyIds[this.playerBus()])!;
    this.carry(bus.transform.x, bus.transform.z);
    if (remaining - step < 0.02 && s.convoyV < 0.15) this.arrive();
  }
  /** Engines of the convoy: all five drive, the courier's bus is muffled; they idle for a few seconds after the stop, then are switched off. */
  private convoySound(tick: number): void {
    const { world } = this.mission,
      s = this.s,
      idleTicks = ticks(6);
    if (tick % 6 !== 0 || !s.convoyIds.length) return;
    if (s.phase === 'convoy') for (const [i, id] of s.convoyIds.entries()) emitEngine(world, id, s.convoyV, i === this.playerBus());
    else if (s.phase === 'plaza' && tick < s.arrivedAt + idleTicks) for (const id of s.convoyIds) emitEngine(world, id, 0);
    else if (s.arrivedAt && tick >= s.arrivedAt + idleTicks && tick < s.arrivedAt + idleTicks + 6)
      for (const id of s.convoyIds) stopEngine(world, id);
  }
  private parkNav(blocked: boolean): void {
    const { world } = this.mission,
      s = this.s;
    for (const [i, v] of l4.convoy.vehicles.entries()) {
      const e = world.entities.get(s.convoyIds[i]);
      if (!e) continue;
      const c = Math.abs(Math.cos(e.transform.yaw)),
        n = Math.abs(Math.sin(e.transform.yaw));
      // NPC routes use a .35 m capsule. Add the remaining posed-body radius
      // plus vehicle clearance, so their paths agree with the rendered-hull guard.
      const margin = 0.85;
      const wall: CoverWall = {
        x: e.transform.x,
        y: 0.9,
        z: e.transform.z,
        halfX: (c * v.len + n * v.wid) / 2 + margin,
        halfY: 0.9,
        halfZ: (n * v.len + c * v.wid) / 2 + margin,
        playerHalfX: (c * v.len + n * v.wid) / 2 + 0.3,
        playerHalfZ: (n * v.len + c * v.wid) / 2 + 0.3,
      };
      world.solids.aliasBlocker(NAV_CONVOY + i, e.id);
      world.events.emit({ type: 'world.blocker.changed', tick: world.tick, id: NAV_CONVOY + i, blocked, wall });
    }
  }
  /** The bus stops: everybody out (the courier at the plaza end at once, evacuees at the doors), the loudspeaker welcome follows. */
  private arrive(): void {
    const { world } = this.mission,
      tick = world.tick,
      s = this.s;
    if (s.phase !== 'convoy') return;
    s.phase = 'plaza';
    s.arrivedAt = tick;
    s.convoyV = 0;
    s.turnDueAt = 0;
    this.parkNav(true);
    // PO 10-13 ("Let the user exit the 1st bus which is ON the military area"): she steps off the side of the bus that faces the plaza.
    const bus = world.entities.get(s.convoyIds[this.playerBus()])!,
      player = world.entities.get(1)!,
      side = this.plazaSide(bus.transform);
    // At its rear corner: the follow camera looks from the south-east, so beside the middle of the bus she would stand behind it, unseen.
    const spec = l4.convoy.vehicles[this.playerBus()],
      off = spec.wid / 2 + 0.9,
      back = spec.len / 2 - 0.2,
      f = { x: Math.cos(bus.transform.yaw), z: -Math.sin(bus.transform.yaw) };
    const out = this.clearance.safePoint(
      this.snap({ x: bus.transform.x + side.x * off - f.x * back, z: bus.transform.z + side.z * off - f.z * back }, 0.45),
      0.9,
    );
    Object.assign(player.transform, { x: out.x, z: out.z });
    player.hidden = false;
    s.seated = false;
    world.solids.admit(player, 'l4.vehicle.exit');
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    world.physics.playerCollider!.setEnabled(true);
    world.player!.locomotion.reset();
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, out.x, out.z);
    world.player!.setCheckpoint(player.transform);
    world.storyLock = null;
    world.clearInput();
    world.events.emit({ type: 'vehicle.exited', tick, sourceId: s.convoyIds[this.playerBus()], targetId: 1, role: 'passenger' });
    // The corgi beside her, toward the camera (not behind her in the follow view).
    for (const e of world.entities.iterate())
      if (e.companion) {
        e.hidden = false;
        const p = this.clearance.safePoint(
          this.snap({ x: out.x + side.x * 0.9 - f.x * 1.2, z: out.z + side.z * 0.9 - f.z * 1.2 }, 0.4),
          0.95,
        );
        Object.assign(e.transform, p);
        world.solids.admit(e, 'l4.relocation');
      }
    // Evacuees step off both buses (on the plaza side, along the doors) and walk to the registration queue.
    const buses = l4.convoy.vehicles
      .map((v, i) => ({ v, i }))
      .filter(b => b.v.asset === 'veh.evac-bus')
      .map(b => world.entities.get(s.convoyIds[b.i])!.transform);
    for (const [k, id] of s.evacueeIds.entries()) {
      const e = world.entities.get(id);
      if (!e) continue;
      const b = buses[k % buses.length],
        n = this.plazaSide(b),
        f = { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) },
        along = ((k % 5) - 2) * 1.4,
        w = 2.6 + (k % 2) * 0.6;
      const p = this.clearance.safePoint(this.snap({ x: b.x + n.x * w + f.x * along, z: b.z + n.z * w + f.z * along }, 0.4), 0.9);
      e.hidden = false;
      Object.assign(e.transform, p);
      world.solids.admit(e, 'l4.passenger.exit');
      e.civilian!.pauseUntil = 0;
    }
    this.clearance.parkRoutines();
    this.clearance.rememberUnloaded();
    if (!this.mission.state.states.arrived) this.mission.setState('arrived', true);
    this.closeGate();
    world.events.emit({ type: 'l4.convoyArrived', tick });
  }
  /** Unit normal of a parked vehicle toward the plaza centre (the side the courier and the evacuees step off). */
  private plazaSide(t: { x: number; z: number; yaw: number }): Point {
    const n = { x: Math.sin(t.yaw), z: Math.cos(t.yaw) },
      c = l4.map.centre,
      sign = (c.x - t.x) * n.x + (c.z - t.z) * n.z >= 0 ? 1 : -1;
    return { x: n.x * sign, z: n.z * sign };
  }

  // ---------------------------------------------------------------------------------------------------------- the perimeter (PO 10-13)
  private fence: number[] = [];
  private fenceWorld: object | null = null;
  /**
   * The military wall (PO 10-13 solid perimeter; PO 10-23 "make them destructable, so Zombies or alphas can tear them down"): every
   * segment is an E26 slot (physics, nav and its HP), plus the full-height wire as a body barrier. No vaulting: the horde piles up at
   * the wire and claws at it until an Alpha tears a breach open (`l4Breaches`).
   */
  private perimeter(on: boolean): void {
    const physics = this.world.physics,
      barricades = this.world.barricades;
    if (this.fenceWorld !== physics.world) {
      this.fence = [];
      this.fenceWorld = physics.world;
    }
    const t = this.world.entities.get(1)!.transform,
      r = l4.perimeter;
    const inside = t.x >= r.x0 + 0.6 && t.x <= r.x1 - 0.6 && t.z >= r.z0 + 0.6 && t.z <= r.z1 - 0.6;
    this.infected.nav.setPlayerBounds(on && inside ? { x0: r.x0 + 0.2, x1: r.x1 - 0.2, z0: r.z0 + 0.2, z1: r.z1 - 0.2 } : null);
    if (!on) {
      // "Fall back!": the army opens the camp; the remaining wall stops blocking anyone (no break event: nothing was destroyed).
      for (const [i, slot] of l4WallSlots.entries()) {
        this.world.solids.setBarrier(slot.id, null);
        const e = this.wallSegment(i);
        if (!e?.barricade?.intact) continue;
        e.barricade.intact = false;
        e.kind = 'device';
        this.world.interactables!.unblock(e.id);
        this.world.spatial.delete(e.id);
      }
      this.fence = [];
      return;
    }
    if (this.fence.length || !physics.playerBody || !barricades) return;
    for (const [i, slot] of l4WallSlots.entries()) {
      let e = this.wallSegment(i);
      if (!e && !this.s.lineBreakAt) {
        e = this.world.entities.get(barricades.spawn(slot))!;
        e.faction = 'military-wall';
        if (e.interactable) e.interactable.enabled = false;
      }
      if (!e?.barricade?.intact) continue;
      const seg = l4PerimeterSegments[i],
        alongX = seg.yaw === 0;
      this.world.solids.setBarrier(slot.id, {
        x: seg.x,
        z: seg.z,
        y: 0.56,
        halfY: 0.56,
        halfX: alongX ? seg.length / 2 + 0.01 : 0.2,
        halfZ: alongX ? 0.2 : seg.length / 2 + 0.01,
      });
    }
    this.fence = [1];
  }
  private readonly wallIds: number[] = [];
  /** The wall segment's E26 entity (cached by slot index; checkpoint loads keep entity ids). */
  private wallSegment(i: number): EntitySnapshot | undefined {
    const cached = this.world.entities.get(this.wallIds[i]);
    if (cached?.barricade?.slot.id === l4WallSlots[i].id) return cached;
    const e = this.world.entities.values().find(x => x.barricade?.slot.id === l4WallSlots[i].id);
    if (e) this.wallIds[i] = e.id;
    return e;
  }
  /** Some segment of this breach site is down (infected can path through it). */
  breachOpen(side: L4BreachSide): boolean {
    return l4Breaches[side].segments.some(i => {
      const e = this.wallSegment(i);
      return !!e && !e.barricade?.intact;
    });
  }
  /** A breach segment fell: the wire goes with it, and the first fall at a site is the beat (radio, camera, objective ring at the gap). */
  private wallBroken(slotId: string): void {
    const i = l4WallSlots.findIndex(x => x.id === slotId);
    if (i < 0) return;
    this.world.solids.setBarrier(slotId, null);
    const side = l4BreachOf(i),
      s = this.s;
    if (!side || s.phase !== 'war') return;
    const breaches = (s.breaches ??= {}),
      b = (breaches[side] ??= { announcedAt: 0, openAt: 0 });
    if (b.openAt) return;
    b.openAt = this.world.tick;
    b.arrivals = 0;
    b.mouth = this.breachMouth(side);
    s.perimeterAt = this.world.tick;
    // The perimeter opening admits the horde. The defense line falls on the
    // director's separate casualty/deadline beat, 50–62 seconds after the turn.
    this.mission.radio(`L4.breach-${side}`);
    this.mission.state.marker = `l4-breach-${side}`;
  }
  /**
   * The wall's walkable layout gap can sit off a breach site's centre (the west site's clear band lies between
   * the fallen rail and the church frontage). Scan the site span for the nearest outside/inside shoulder pair
   * on clear ground whose straight line crosses it, so the low tier's inside leg steers straight through the
   * actual gap instead of queueing every body on the shared per-tick route budget behind the full horde
   * (a starved leg stands at the rail; see the l4-contact routing oracle).
   */
  private breachMouth(side: L4BreachSide): { outer: { x: number; z: number }; inner: { x: number; z: number } } {
    const { centre } = l4BreachSite(side),
      o = l4Breaches[side].out,
      nav = this.infected.nav;
    const along = { x: o.x ? 0 : 1, z: o.x ? 1 : 0 };
    for (let d = 0; d <= 6; d += 0.25)
      for (const sign of d ? [1, -1] : [1]) {
        const x = centre.x + along.x * d * sign,
          z = centre.z + along.z * d * sign;
        for (const ro of [2.2, 1.5, 1.0, 0.7])
          for (const ri of [0.7, 1.0, 1.5, 2.2]) {
            const outer = { x: x + o.x * ro, z: z + o.z * ro },
              inner = { x: x - o.x * ri, z: z - o.z * ri };
            if (!nav.clear(outer.x, outer.z, 0.45) || !nav.clear(inner.x, inner.z, 0.45)) continue;
            if (this.outsidePerimeter(inner) || !this.outsidePerimeter(outer) || !nav.visible(outer, inner, 0.45)) continue;
            return { outer, inner };
          }
      }
    return {
      outer: this.snap({ x: centre.x + o.x * 1.6, z: centre.z + o.z * 1.6 }, 0.45),
      inner: this.snap({ x: centre.x - o.x * 1.6, z: centre.z - o.z * 1.6 }, 0.45),
    };
  }
  /**
   * The flood (PO 10-23 "tear them down and then float oin"): once a breach is open, the pile clawing at the wire runs along it to the
   * nearest gap and pours through (outside point, then inside point; the order ends once inside). The wall is too long for the budgeted
   * detour search of a single attacker, so the controller sends them, as it sends the street groups.
   */
  private funnel(): void {
    const open = (['west', 'north', 'south'] as const).filter(side => this.breachOpen(side));
    const r = l4.perimeter,
      inside = (p: Point) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
    const intactWalls = l4WallSlots.map((_, i) => this.wallSegment(i)).filter(w => w?.barricade?.intact);
    const released = new Set<number>();
    // An attracted infected outside whose goal lies in the camp has no route while the wall stands: its goal becomes the wire in
    // front of it (the pile at the fence), where the E26 rule makes it claw at the segment in its way.
    for (const e of this.infected.active) {
      const b = e.infected!,
        l1 = b.l1,
        nativeArrival = !l1 && this.s.origin[e.id] !== undefined;
      const assigned = this.world.entities.get(b.l4FlankTarget ?? b.pressureTarget?.id ?? l1?.focusId ?? 1);
      if (this.s.phase === 'collapse' && assigned && !inside(assigned.transform)) {
        released.add(e.id);
        if (b.breachApproach) {
          delete b.scripted;
          delete b.breachApproach;
          if (e.health.current > 0) this.infected.press(e.id, assigned.id, this.world.tick + ticks(30));
        }
        continue;
      }
      if (e.health.current > 0 && !b.vault && inside(e.transform)) {
        const targetId = b.pressureTarget?.id ?? l1?.focusId ?? b.l4FlankTarget ?? 1;
        const target = this.world.entities.get(targetId)?.transform ?? this.world.entities.get(1)!.transform;
        // Crossing the wire completes the exterior leg even before an Alpha
        // breaks it. Keeping its outside goal sends a climber back into the rail.
        if (b.breachApproach === 'wire' || b.breachApproach === 'vault') {
          b.scripted = { x: target.x, z: target.z };
          b.breachApproach = 'inside';
        }
        if (l1?.mode === 'attracted' && l1.hasGoal && !inside({ x: l1.goalX, z: l1.goalZ })) {
          l1.goalX = target.x;
          l1.goalZ = target.z;
          l1.search.originX = target.x;
          l1.search.originZ = target.z;
        }
      }
      // Fast arrivals climb the authored low wire while the heavy horde waits
      // for the Alpha's breach. Scripted wire goals otherwise bypass the normal
      // barricade chase branch that starts a vault.
      // An actor already crossing an open breach must keep that route; trying
      // an adjacent intact rail can repeatedly fail against the physical wall.
      if (
        e.health.current > 0 &&
        !e.hidden &&
        !inside(e.transform) &&
        !(open.length && b.breachApproach === 'inside') &&
        e.archetype !== 'infected.crawler' &&
        (l4InfectedArchetypes as readonly string[]).includes(e.archetype)
      ) {
        const wall = intactWalls.find(w => {
          const inward = w!.barricade!.slot.inward!;
          // At a corner the first vault can leave the other rail ahead. Do
          // not vault back outward across the rail just crossed.
          return (
            (e.transform.x - w!.transform.x) * inward.x + (e.transform.z - w!.transform.z) * inward.z < 0 &&
            this.world.barricades!.withinReach(e, w!)
          );
        });
        if (wall && this.world.barricades!.vault(e, wall)) continue;
        // l4-contact LOW perimeter clause (from the parked l4-door-killzone lane): a body that reached its vault approach but cannot
        // vault there (the landing is clear for the slot sampler's clearance but not for its own radius) picks another one, else drops it;
        // before, it stood at the rail for good.
        const stuck = b.breachApproach === 'vault' && !!b.scripted && dist(e.transform, b.scripted) < 0.8;
        if (wall && (b.breachApproach !== 'vault' || stuck)) {
          // Walk along this rail to an actual landing between parked hulls.
          // Crossing at the nearest projected point can put a body in a bus;
          // taking the distant west breach instead makes this short approach
          // a full perimeter detour.
          const nav = this.infected.infectedNav,
            inward = wall.barricade!.slot.inward!;
          let approach: Point | undefined,
            best = Infinity;
          for (const segment of intactWalls) {
            const slot = segment!.barricade!.slot,
              normal = slot.inward!;
            if (normal.x !== inward.x || normal.z !== inward.z) continue;
            for (const t of [0.25, 0.5, 0.75]) {
              const x = slot.a.x + (slot.b.x - slot.a.x) * t,
                z = slot.a.z + (slot.b.z - slot.a.z) * t;
              const pad = (slot.depth ?? 0.7) / 2 + 0.7;
              const outside = { x: x - normal.x * pad, z: z - normal.z * pad };
              const landing = { x: x + normal.x * pad, z: z + normal.z * pad };
              if (
                !nav.clear(outside.x, outside.z, nav.clearance) ||
                !nav.clear(landing.x, landing.z, Math.max(nav.clearance, e.combat?.radius ?? 0)) ||
                (stuck && dist(outside, e.transform) < 1.2)
              )
                continue;
              const score = dist(e.transform, outside);
              if (score < best) {
                best = score;
                approach = outside;
              }
            }
          }
          if (approach) {
            b.scripted = approach;
            b.breachApproach = 'vault';
          } else if (stuck) {
            delete b.scripted;
            delete b.breachApproach;
          }
        }
      }
      if (
        (!nativeArrival && (!l1 || l1.mode !== 'attracted' || !l1.hasGoal || !inside({ x: l1.goalX, z: l1.goalZ }))) ||
        b.scripted ||
        e.health.current <= 0 ||
        inside(e.transform)
      )
        continue;
      // Native seeking stops at its attack clearance (~0.7 m), so its goal is
      // closer to the wire than a pedestrian search goal. Both bodies stop outside it.
      const margin = nativeArrival ? 0.6 : 1.2;
      const t = e.transform,
        x = Math.max(r.x0 - margin, Math.min(r.x1 + margin, t.x)),
        z = Math.max(r.z0 - margin, Math.min(r.z1 + margin, t.z));
      const wire = x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 ? { x: t.x < r.x0 ? r.x0 - margin : r.x1 + margin, z } : { x, z };
      if (nativeArrival) {
        b.scripted = wire;
        b.breachApproach = 'wire';
      } else {
        l1!.goalX = wire.x;
        l1!.goalZ = wire.z;
      }
    }
    if (!open.length) return;
    const sites = open.map(side => {
      const { centre } = l4BreachSite(side),
        o = l4Breaches[side].out,
        mouth = this.s.breaches?.[side]?.mouth;
      // LOW ends the outside leg at the site's actually walkable crossing, so the
      // inside leg is a clear straight step instead of a budgeted route search.
      // One gameplay for both tiers (PO 2026-11-30): every breach cohort stages through the site's walkable mouth (the former LOW
      // routing; the old HIGH per-body crossing left bodies standing at the west wire, l4-contact perimeter clause).
      return { outer: mouth ? mouth.outer : this.snap({ x: centre.x + o.x * 1.6, z: centre.z + o.z * 1.6 }, 0.45), mouth };
    });
    const player = this.world.entities.get(1)!.transform;
    for (const e of this.infected.active) {
      const b = e.infected!;
      if (released.has(e.id) || e.health.current <= 0 || e.hidden || e.archetype === 'infected.alpha' || b.specialAttack || b.vault)
        continue;
      if (b.breachApproach === 'wire') {
        b.scripted = sites.slice().sort((p, q) => dist(p.outer, e.transform) - dist(q.outer, e.transform))[0].outer;
        b.breachApproach = 'outside';
      }
      if (b.breachApproach === 'outside' && b.scripted && !inside(e.transform)) {
        // Later breaches can shorten an exterior detour substantially. Keeping
        // the first west waypoint sends north/south arrivals around the camp
        // even after the adjacent rail opens. Keep a margin to avoid oscillation.
        const nearest = sites.reduce((best, site) => (dist(site.outer, e.transform) < dist(best.outer, e.transform) ? site : best));
        if (dist(nearest.outer, e.transform) + 3 < dist(b.scripted, e.transform)) {
          b.scripted = nearest.outer;
          b.path.length = 0;
          b.goal = -1;
        }
      }
      if (b.breachApproach && b.scripted) {
        const target =
          this.low && !b.l4FlankTarget ? player : (this.world.entities.get(b.l4FlankTarget ?? b.l1?.focusId ?? 1)?.transform ?? player);
        const followsHold =
          this.s.phase === 'war' && this.s.origin[e.id] >= l4Emergence.length && !b.l4FlankTarget && (!b.l1?.focusId || b.l1.focusId === 1);
        const flip = b.breachApproach === 'outside' && (inside(e.transform) || dist(e.transform, b.scripted) < 1.4);
        // Follow a moving hold position while crossing the plaza. A cached
        // inside waypoint otherwise strands a slow cohort at the previous post.
        if (flip || (followsHold && b.breachApproach === 'inside' && inside(e.transform) && dist(b.scripted, target) > 10)) {
          // LOW stages the crossing through the walkable mouth: the flip happens
          // at the gap itself, so the inside leg steers straight in without a
          // per-body route the full horde can starve. HIGH keeps the direct hold
          // waypoint; its shipped behaviour must not change.
          const mouth =
            flip && !inside(e.transform)
              ? sites.reduce((best, site) => (dist(site.outer, e.transform) < dist(best.outer, e.transform) ? site : best)).mouth
              : undefined;
          b.scripted = mouth ? { x: mouth.inner.x, z: mouth.inner.z } : { x: target.x, z: target.z };
          b.breachApproach = 'inside';
        } else if (
          b.breachApproach === 'inside' &&
          (dist(e.transform, b.scripted) < 1.4 || (dist(e.transform, target) < 3 && this.infected.hearing.notices(e, target)))
        ) {
          delete b.scripted;
          delete b.breachApproach;
        }
        continue;
      }
      if (inside(e.transform)) continue;
      if (b.scripted) continue;
      const t = e.transform,
        wire = Math.min(Math.abs(t.x - r.x0), Math.abs(t.x - r.x1), Math.abs(t.z - r.z0), Math.abs(t.z - r.z1));
      // Native archetypes have no pedestrian complete-approach search. Once a
      // gap opens, route their authored street arrivals all the way from the mouth.
      const streetArrival = !b.l1 && this.s.origin[e.id] !== undefined;
      if (!streetArrival && (wire > 4 || t.x < r.x0 - 4 || t.x > r.x1 + 4 || t.z < r.z0 - 4 || t.z > r.z1 + 4)) continue;
      b.scripted = sites.sort((p, q) => dist(p.outer, t) - dist(q.outer, t))[0].outer;
      b.breachApproach = 'outside';
    }
  }
  /** An Alpha is on its way to a breach site: HUD line, minimap pin and ring at the wall, and its roar (heard off screen). */
  announceBreach(side: L4BreachSide, alphaId: number): void {
    const s = this.s,
      breaches = (s.breaches ??= {}),
      b = (breaches[side] ??= { announcedAt: 0, openAt: 0 });
    if (b.announcedAt || b.openAt || s.phase !== 'war') return;
    b.announcedAt = this.world.tick;
    this.mission.radio(`L4.alpha-${side}`);
    this.world.events.emit({
      type: 'telegraph',
      tick: this.world.tick,
      sourceId: alphaId,
      attackId: 0,
      special: 'alpha.roar',
      duration: 0.6,
    });
    if (!Object.values(breaches).some(x => x && x.openAt)) this.mission.state.marker = `l4-breach-${side}`;
  }
  private gateWalls(): CoverWall[] {
    return this.s.gateIds
      .map(id => this.world.entities.get(id))
      .filter((e): e is EntitySnapshot => !!e)
      .map(e => ({ x: e.transform.x, y: 0.5, z: e.transform.z, halfX: 0.4, halfY: 0.5, halfZ: 1.5 }));
  }
  /**
   * "The gate closes behind the convoy": jersey barriers close the gap the column turned in through, from the last bus inside to the south
   * (a navigation blocker for everyone, removed at the line break so the escape street opens), and the courier's perimeter goes up.
   */
  private closeGate(): void {
    const { world } = this,
      s = this.s,
      p = l4.perimeter;
    if (!s.gateIds.length)
      for (const z of l4ConvoyGate.z) s.gateIds.push(spawnSetPiece(world, p.barrier, { x: l4ConvoyGate.x, z, yaw: Math.PI / 2 }).id);
    this.gateNav(true);
  }
  private gateNav(blocked: boolean): void {
    for (const [k, wall] of this.gateWalls().entries())
      this.world.events.emit({ type: 'world.blocker.changed', tick: this.world.tick, id: NAV_GATE + k, blocked, wall });
  }
  /** "Fall back!": the soldiers open the gate (the barriers go) and the courier may leave. */
  private openGate(): void {
    this.perimeter(false);
    this.gateNav(false);
    for (const id of this.s.gateIds) {
      const e = this.world.entities.get(id);
      if (e) e.hidden = true;
    }
    this.perimeter(false);
  }
  /** A soldier calls her back when she leans on the perimeter (at most every `barkEveryS`). */
  private perimeterBark(): void {
    const s = this.s,
      tick = this.world.tick,
      p = l4.perimeter,
      t = this.world.entities.get(1)!.transform;
    if (!this.fence.length || t.x < p.x0 - 1 || t.x > p.x1 + 1 || t.z < p.z0 - 1 || t.z > p.z1 + 1) return;
    if (Math.min(t.x - p.x0, p.x1 - t.x, t.z - p.z0, p.z1 - t.z) > p.barkM && !this.clearance.overlaps(t, 1.35)) return;
    const input = this.world.inputFrame.move;
    const pushing =
      (t.x - p.x0 < p.barkM && input.x < -0.05) ||
      (p.x1 - t.x < p.barkM && input.x > 0.05) ||
      (t.z - p.z0 < p.barkM && input.z < -0.05) ||
      (p.z1 - t.z < p.barkM && input.z > 0.05);
    if (!pushing && !(this.world.controls.blockedMove && this.world.controls.blockedMove.until > tick)) return;
    if (pushing) this.world.controls.boundaryFeedback(this.infected.nav.clampPlayerTarget(t, 0.5));
    if (tick >= s.barkAt) {
      s.barkAt = tick + ticks(p.barkEveryS);
      this.mission.radio('L4.perimeter');
    }
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  completed(id: string): void {
    if (!this.mission.state.l4) return;
    if (id === 'ride' && this.s.phase === 'convoy') this.finishRide();
    if (id === 'quartermaster') this.issueGun();
    if (id === 'hold' && this.s.phase === 'war') this.lineBreak('forced');
    if (id === 'hide') this.descend();
    if (id === 'bar') this.bar();
  }
  /** Cheat/test completion of the ride: park the column at once. */
  private finishRide(): void {
    const { world } = this.mission,
      s = this.s;
    for (let i = 0; i < s.convoyS.length; i++) {
      s.convoyS[i] = this.stations.end[i];
      const p = l4ConvoyPose(this.route, s.convoyS[i], i, this.stations.end[i]),
        e = world.entities.get(s.convoyIds[i]);
      if (e) Object.assign(e.transform, { x: p.x, z: p.z, yaw: p.yaw });
    }
    s.convoyV = 0;
    this.arrive();
  }
  /** The machine gun joins the carried weapons (RIGHT rack, selected): no magazine, no reload, no overheat. */
  private issueGun(): void {
    const combat = this.world.combat,
      s = this.s;
    if (!combat || s.gunAt) return;
    s.gunAt = Math.max(1, this.world.tick);
    const left = combat.runner.loadout.state.LEFT.rack.map(r => r.id),
      right = combat.runner.loadout.state.RIGHT.rack.map(r => r.id).filter(id => id !== l4.machineGun.id);
    combat.setLoadout(left, [l4.machineGun.id, ...right].slice(0, Math.max(2, combat.rackCapacity)));
    combat.runner.loadout.state.selectedSide = 'RIGHT';
    this.world.events.emit({
      type: 'pickup.collected',
      tick: this.world.tick,
      sourceId: 1,
      pickupId: 0,
      side: 'RIGHT',
      actionId: l4.machineGun.id,
      replaced: null,
    });
    this.world.events.emit({ type: 'l4.gun', tick: this.world.tick });
    this.mission.radio('L4.gun');
    this.armCivilians();
    // PO 10-19: alarm and attack start on the pickup's simulation tick.
    s.turnDueAt = this.world.tick;
    this.turn();
    this.waves(); // Objective completion follows this tick's controller update: dispatch the attack now.
  }
  /**
   * PO 2026-10-12 ("the army arms the peds"): when the quartermaster issues the courier's gun, the civilians at the table are armed in view:
   * the four nearest get a handgun if they carry nothing, and every civilian holding a firearm shows it in hand (before, all weapons stayed stowed until the turn).
   */
  private armCivilians(): void {
    const { world } = this.mission,
      s = this.s,
      qm = { x: l4Anchors['l4-quartermaster'][0], z: l4Anchors['l4-quartermaster'][1] };
    const near = [...s.residentIds, ...s.evacueeIds]
      .map(id => world.entities.get(id))
      .filter(e => this.human(e) && !e!.civilian!.ally)
      .sort((a, b) => dist(a!.transform, qm) - dist(b!.transform, qm))
      .slice(0, 4);
    for (const e of near) {
      const entry = s.armed.find(a => a.id === e!.id);
      if (!entry) s.armed.push({ id: e!.id, weapon: 'pistol', armedAt: 0 });
      else if (entry.weapon !== 'pistol' && entry.weapon !== 'hunting-rifle') entry.weapon = 'pistol';
    }
    for (const entry of s.armed) {
      const e = world.entities.get(entry.id);
      if (this.human(e) && !e!.civilian!.ally && (entry.weapon === 'pistol' || entry.weapon === 'hunting-rifle'))
        e!.appearance!.handProp = entry.weapon;
    }
  }
  private turn(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    // The alarm announces the exterior horde; the evacuees remain human and panic.
    const first = { x: -25, z: -9 };
    const near = [...world.entities.iterate()].filter(e => this.human(e) && dist(e.transform, first) <= 10).length;
    this.perimeter(true);
    s.turnAt = s.warAt = Math.max(1, tick);
    s.phase = 'war';
    s.waveAt = tick + ticks(l4.war.fromS);
    s.soldiersAtTurn = this.liveSoldiers().length;
    s.civiliansAtTurn = [...world.entities.iterate()].filter(e => this.human(e)).length;
    const ids: number[] = [];
    // The alarm is supplied by infected already outside the perimeter. Never
    // stage bodies in reception tents or animate them through the flaps.
    s.alarmPending = this.alarmInfected();
    s.alarmCursor = 0;
    ids.push(...this.spawnAlarmStreet());
    world.events.emit({ type: 'l4.firstTurn', tick, ids, humansNear: near });
    this.mission.radio('L4.perimeter-active');
    if (!this.mission.state.states.turned) this.mission.setState('turned', true);
    this.engageAll();
    this.toPosts();
    this.panic(first);
    this.director.start();
    this.campCheckpoint('turn', 0);
  }
  /** Soldiers take their posts' war footing; armed civilians draw their weapons and fight where they stand. */
  private engageAll(): void {
    const { world } = this.mission,
      tick = world.tick;
    for (const id of this.s.soldierIds) {
      const a = world.entities.get(id)?.civilian?.ally;
      if (a) a.engaged = true;
    }
    // Register issued weapons before the same-tick alarm panics the crowd.
    // Otherwise these armed civilians are still ordinary pedestrians and drop
    // their new guns before the delayed rally can turn them into fighters.
    const c = l4.civilians;
    for (const entry of this.s.armed) {
      const e = world.entities.get(entry.id);
      if (!this.human(e) || e!.civilian!.ally || e!.civilian!.state === 'grabbed') continue;
      const gun = entry.weapon === 'pistol' ? c.pistol : entry.weapon === 'hunting-rifle' ? c.rifle : null,
        p = { x: e!.transform.x, z: e!.transform.z };
      e!.civilian!.state = 'calm';
      // PO #115 ("What are they doing?"): a sheltered civilian still carried the cower story, so the armed survivor crouched with the gun in hand. Stand and aim.
      e!.civilian!.story = null;
      e!.civilian!.schedule = [{ activity: 'look', anchor: 'l4/armed', target: p, ticks: 60 * 60 * 6 }];
      e!.civilian!.scheduleStep = 0;
      e!.civilian!.activityUntil = 0;
      e!.civilian!.ally = {
        ...allyState('civilian', gun ? p : null, !!gun),
        engaged: true,
        runSpeed: 3.4,
        ...(gun
          ? { gun: { ...gun }, weapon: entry.weapon as 'pistol' | 'hunting-rifle', range: gun.rangeM }
          : { melee: { ...c.melee }, range: 8 }),
      };
      e!.health = { current: Math.max(e!.health.current, c.hp), max: c.hp };
      e!.appearance!.handProp = entry.weapon;
      entry.armedAt = tick;
    }
  }
  /**
   * PO 10-13: "when the alarm is on, they panik and try to hide": every person who is not a soldier flees at the alarm, to the
   * nearest refuge away from the turn (a shop or house door, or out of the city along a street edge).
   */
  private panic(at: Point): void {
    const { world } = this,
      o = this.outbreak(),
      soldiers = new Set(this.s.soldierIds);
    for (const e of world.entities.iterate()) {
      const c = e.civilian;
      if (!this.human(e) || !c || c.ally || c.pet || soldiers.has(e.id) || c.state !== 'calm') continue;
      o.panic(e, { x: at.x, z: at.z });
    }
  }
  /** Room under the characters cap; `keep` slots stay free (the Alphas still to come, l4-po-round). */
  private spawnRoom(keep = 0, slots = 1): boolean {
    // Low leaves one character slot clear so arrivals and same-tick recoveries
    // cannot overlap at the authored ceiling.
    const limit = l4.war.caps.characters[this.low ? 'low' : 'high'] - (this.low ? 1 : 0) - keep - slots + 1;
    if (!(limit > 0)) return false;
    let count = 0;
    for (const e of this.world.entities.iterate()) {
      const character = this.low
        ? e.id === 1 || e.infected || e.companion || (e.civilian && !e.civilian.pet && !e.civilian.zooAnimal)
        : (!e.hidden || this.low) && (e.infected || e.civilian);
      if (e.health.current > 0 && !e.corpse && character && ++count >= limit) return false;
    }
    return true;
  }
  /** One infected out of view at `at`; `push` (the collapse director's pressure) may use the whole cap, waves only the stage's share. */
  private headroom(): number {
    return this.low ? l4.war.headroomLow : l4.war.headroom;
  }
  /** Keep breached groups moving with the nearest live defender or courier. Targets can move while the flood crosses the plaza. */
  private followBreachHorde(): void {
    const { world } = this.mission,
      tick = world.tick,
      ai = this.infected,
      player = world.entities.get(1)!;
    if (this.s.phase === 'collapse' || (!this.low && this.s.director.lines[2].brokeAt)) {
      const soldiers = this.liveSoldiers();
      if (!soldiers.length) return;
      // Street encounters keep their sight-driven courier job. The retreating
      // army must not pull the cellar approach group back into the camp.
      const streetArrivals = new Set(this.s.pendingDoor?.filter(q => q.id > 0).map(q => q.id));
      const assigned = new Map<number, number>();
      if (!this.low)
        for (const e of ai.active) {
          const id = e.infected?.l1?.focusId ?? e.infected?.l4FlankTarget ?? e.infected?.heardTargetId;
          if (id && e.health.current > 0 && !e.hidden) assigned.set(id, (assigned.get(id) ?? 0) + 1);
        }
      for (const e of ai.active) {
        if (streetArrivals.has(e.id)) continue;
        // A broken fallback line is still the hold: its breach cohorts keep
        // pressing the courier until "Fall back!" opens the escape phase.
        if (this.s.phase === 'war' && this.s.origin[e.id] >= l4Emergence.length) continue;
        if (
          e.archetype === 'infected.alpha' &&
          e.health.current > 0 &&
          !e.hidden &&
          !e.infected?.specialAttack &&
          dist(e.transform, player.transform) > l4.director.escape.nearM &&
          tick % 60 === e.id % 60
        ) {
          // Surviving Alphas finish the battle with the retreating army rather
          // than retaining their now-silent tank staging point forever.
          const target = soldiers.reduce((a, b) => (dist(a.transform, e.transform) < dist(b.transform, e.transform) ? a : b)),
            b = e.infected!;
          const dx = target.transform.x - e.transform.x,
            dz = target.transform.z - e.transform.z,
            d = Math.hypot(dx, dz) || 1;
          b.heardTargetId = target.id;
          if (d > 11 || !this.combat.query.visible(e.transform, target.transform)) b.scripted = this.snap(target.transform, 0.55);
          else {
            delete b.scripted;
            if (b.alphaType && b.alphaType !== 'brute') {
              ai.press(e.id, target.id, tick + 120);
              continue;
            }
            ai.startSpecial(
              e.id,
              d <= 3.5 ? 'alpha.ground-slam' : 'alpha.charge',
              { id: target.id, x: target.transform.x, z: target.transform.z },
              { x: e.transform.x, z: e.transform.z, radius: d <= 3.5 ? 4 : 1, dx: dx / d, dz: dz / d },
            );
          }
          continue;
        }
        const b = e.infected!,
          brain = b.l1;
        if (
          !brain &&
          e.archetype !== 'infected.alpha' &&
          e.health.current > 0 &&
          !e.hidden &&
          !e.emerging &&
          !b.specialAttack &&
          b.grabUntil <= tick &&
          b.state !== 'attack' &&
          (dist(e.transform, player.transform) > l4.director.escape.nearM || (b.l4FlankTarget ?? b.heardTargetId ?? 0) > 1) &&
          tick % 60 === e.id % 60
        ) {
          // The mixed native archetypes also finish the retreating army. Leaving
          // them on their alarm target made most of the flood ignore its survivors.
          const targets = soldiers.slice().sort((a, q) => dist(a.transform, e.transform) - dist(q.transform, e.transform));
          const current = soldiers.find(soldier => soldier.id === (b.l4FlankTarget ?? b.heardTargetId));
          // A marching cohort fights a defender it actually reaches. Retaining
          // a remote assignment made native bodies pass a soldier at arm's reach.
          const contact = targets.find(
            soldier => dist(e.transform, soldier.transform) <= 3.5 && this.combat.query.visible(e.transform, soldier.transform),
          );
          const target =
            contact ??
            (!current || (assigned.get(current.id) ?? 0) > 12 ? targets.find(soldier => (assigned.get(soldier.id) ?? 0) < 8) : undefined) ??
            current ??
            targets[0];
          if (target !== current) {
            if (current) assigned.set(current.id, (assigned.get(current.id) ?? 0) - 1);
            assigned.set(target.id, (assigned.get(target.id) ?? 0) + 1);
          }
          b.l4ArmyApproach = true;
          b.l4FlankTarget = b.heardTargetId = target.id;
          delete b.breachApproach;
          if (dist(e.transform, target.transform) > 3.5 || !this.combat.query.visible(e.transform, target.transform))
            b.scripted = this.snap(target.transform, 0.45);
          else {
            delete b.scripted;
            ai.press(e.id, target.id, tick + ticks(30));
          }
          continue;
        }
        if (
          !brain ||
          e.health.current <= 0 ||
          e.hidden ||
          e.emerging ||
          (e.infected?.scripted && !e.infected.breachApproach) ||
          (dist(e.transform, player.transform) <= l4.director.escape.nearM && (!brain.focusId || brain.focusId === 1)) ||
          tick % 60 !== e.id % 60 ||
          brain.mode === 'bite' ||
          e.infected?.state === 'attack'
        )
          continue;
        // Keep following a retreating defender after crossing the perimeter.
        // Completing an earlier approach must not freeze the target outside.
        if (e.infected?.breachApproach) {
          delete e.infected.scripted;
          delete e.infected.breachApproach;
        }
        const targets = soldiers.slice().sort((a, b) => dist(a.transform, e.transform) - dist(b.transform, e.transform));
        // Retain a cohort's assigned soldier while it moves. Re-ranking the
        // four nearest every second made runners zigzag between retreat groups.
        const current = soldiers.find(soldier => soldier.id === brain.focusId);
        // Preserve assignments while a cohort advances. Redirect only excess
        // pursuers: one remote pocket must not absorb the whole army's flood.
        const uncovered =
          !this.low && (!current || (assigned.get(current.id) ?? 0) > 12)
            ? targets.find(soldier => (assigned.get(soldier.id) ?? 0) < 8)
            : undefined;
        const target = uncovered ?? current ?? targets[0];
        if (target !== current) {
          if (current) assigned.set(current.id, (assigned.get(current.id) ?? 0) - 1);
          assigned.set(target.id, (assigned.get(target.id) ?? 0) + 1);
        }
        if (
          brain.focusId === target.id &&
          dist(target.transform, { x: brain.goalX, z: brain.goalZ }) < 2 &&
          (brain.focusUntil ?? 0) > tick + ticks(10)
        )
          continue;
        // The retreat is still a battle: distant groups pursue the army while
        // close pursuers remain with the courier in the escape corridor.
        brain.mode = 'wander';
        brain.targetId = 0;
        ai.press(e.id, target.id, tick + ticks(dist(e.transform, target.transform) / 1.6 + 20), 30);
        brain.search.completeApproach = true;
        brain.goalX = target.transform.x;
        brain.goalZ = target.transform.z;
        brain.search.originX = target.transform.x;
        brain.search.originZ = target.transform.z;
      }
      if (this.s.phase === 'collapse') return;
    }
    const defenders = [player, ...this.liveSoldiers().filter(e => this.insideRing(e.transform))].filter(
      e => e.health.current > 0 && !e.hidden,
    );
    for (const e of ai.active) {
      const origin = this.s.origin[e.id];
      // Street and wire groups track the courier or a nearby defender through
      // the hold. The collapse phase keeps its defender target so the lines
      // still engage and fall on their beats.
      const wirePressure = origin !== undefined && origin >= l4Emergence.length;
      if (origin === undefined || (wirePressure && this.s.phase !== 'war')) continue;
      const brain = e.infected?.l1;
      const refreshWire = this.s.phase === 'war' && wirePressure;
      const retargetEvery = refreshWire ? 180 : 60;
      if (
        !brain ||
        (!refreshWire && (!brain.focusId || !brain.focusUntil || tick >= brain.focusUntil)) ||
        e.health.current <= 0 ||
        e.hidden ||
        e.emerging ||
        tick % retargetEvery !== e.id % retargetEvery
      )
        continue;
      if (brain.mode === 'chase' || brain.mode === 'bite' || e.infected?.state === 'attack') continue;
      let target = player;
      if (this.low && e.infected!.l4FlankTarget) {
        const assigned = world.entities.get(e.infected!.l4FlankTarget!);
        const flank = this.human(assigned)
          ? assigned
          : this.liveSoldiers()
              .filter(soldier => dist(soldier.transform, player.transform) >= 20)
              .sort((a, b) => dist(a.transform, e.transform) - dist(b.transform, e.transform))[0];
        if (flank) {
          target = flank;
          e.infected!.l4FlankTarget = flank.id;
        } else delete e.infected!.l4FlankTarget;
      } else if (!this.low && !wirePressure) {
        const soldiers = defenders.filter(e => e.id !== 1);
        if (soldiers.length) target = soldiers.reduce((a, b) => (dist(a.transform, e.transform) < dist(b.transform, e.transform) ? a : b));
      } else if (!wirePressure && !Object.values(this.s.breaches ?? {}).some(b => b?.openAt)) {
        for (const candidate of defenders)
          if (dist(candidate.transform, e.transform) < dist(target.transform, e.transform)) target = candidate;
      }
      if (
        target.id === brain.focusId &&
        dist(target.transform, { x: brain.goalX, z: brain.goalZ }) < 2 &&
        (brain.focusUntil ?? 0) > tick + ticks(10)
      )
        continue;
      const until = tick + ticks(Math.max(l4.war.emergeLeashM, dist(e.transform, target.transform) / 1.6 + 20));
      ai.press(e.id, target.id, until, target.id === 1 ? 40 : 15);
      brain.search.completeApproach = true;
      if (wirePressure) {
        brain.goalX = target.transform.x;
        brain.goalZ = target.transform.z;
        brain.search.originX = target.transform.x;
        brain.search.originZ = target.transform.z;
      }
    }
  }
  private spawnAlarmStreet(): number[] {
    const { world } = this.mission,
      s = this.s,
      ids: number[] = [];
    const ai = this.infected,
      player = world.entities.get(1)!.transform;
    const mouths = [
      ...l4Emergence.map((entry, index) => ({ index, at: this.snap({ x: entry.at[0], z: entry.at[1] }, 0.45) })),
      ...l4BreachApproaches.map(({ at }, index) => ({ index: l4Emergence.length + index, at: this.snap({ x: at[0], z: at[1] }, 0.45) })),
    ]
      .filter(
        ({ at }) =>
          this.outsidePerimeter(at) &&
          (ai.director.offscreen(at) || ai.director.occluded(at)) &&
          dist(at, player) >= l4.war.perimeterPressure.minM &&
          !this.inGap(at),
      )
      .sort((a, b) => dist(a.at, player) - dist(b.at, player));
    while (s.alarmPending > 0 && mouths.length) {
      // The alarm uses the same small exterior groups as the later streets.
      // The authored alarm bodies leave in threes, never one bulk spawn.
      const mouth = mouths[Math.floor(s.alarmCursor / 3) % mouths.length];
      const lane = s.alarmCursor % 3,
        row = Math.floor(s.alarmCursor / (mouths.length * 3));
      const at = this.snap({ x: mouth.at.x + (lane - 1) * 0.9, z: mouth.at.z + row * 0.8 }, 0.45);
      // On the high-tier announced war-0 cohort, the first three bodies are
      // runners so a courier who keeps moving still gets an early attacker.
      // The cohort count, spawn mouths and cap remain unchanged.
      const spearhead = !this.low && s.alarmCursor < 3;
      const id = this.emerge(at, true, 0, false, spearhead ? l4.war.spearhead.archetypes : l4InfectedArchetypes);
      if (!id) {
        s.alarmCursor++;
        if (s.alarmCursor >= mouths.length * 6) break;
        continue;
      }
      ids.push(id);
      s.emergedIds.push(id);
      s.origin[id] = mouth.index;
      ai.press(id, 1, world.tick + ticks(30), 40);
      // PO 2026-11-30 (smaller living cap): the three alarm runners get the breach spearhead's grace (allies engage them only at contact
      // until their first windup), so the thinner opening still reaches a courier who stands in the camp (L4-07 <= 10 s, G-22).
      if (spearhead) {
        const b = world.entities.get(id)!.infected!;
        b.spearheadUntil = world.tick + ticks(l4.war.spearhead.untilS);
        if (b.l1) b.l1.search.completeApproach = true;
      }
      s.alarmPending--;
      s.alarmCursor++;
    }
    return ids;
  }
  private emergenceRoom(push = false, headroom: number = this.headroom(), reservedSlot = false, authored = false): number {
    const ai = this.infected;
    // An authored street encounter (r37) draws on the live cap itself: the quotas other cohorts reserve wait behind it.
    if (authored) return Math.max(0, ai.director.cap - ai.director.pendingTurns - ai.director.count);
    const reserved = Math.max(0, ai.director.reserved - (reservedSlot ? 1 : 0));
    const keep = reservedSlot ? 0 : Math.max(0, headroom - this.streetReserve());
    const retreatReserve = push ? 0 : (this.s.director.cutOffPending ?? 0);
    return Math.max(
      0,
      Math.floor(ai.director.cap * (push ? 1 : this.director.aliveShare())) -
        reserved -
        keep -
        ai.director.pendingTurns -
        retreatReserve -
        ai.director.count,
    );
  }
  private emerge(
    at: Point,
    push = false,
    headroom: number = this.headroom(),
    reservedSlot = false,
    roster: readonly string[] = l4InfectedArchetypes,
    authored = false,
  ): number {
    const { world } = this.mission,
      ai = this.infected;
    // Every authored pressure path shares this guard, including collapse-director flanks.
    if (!this.outsidePerimeter(at)) return 0;
    // Scripted mouths must respect the same view rule as ordinary requests.
    // Callers keep their pending count when no source is safe, so the group is
    // retried at a later eligible mouth instead of being dropped.
    if (!(ai.director.offscreen(at) || ai.director.occluded(at))) return 0;
    // A reserved breach arrival consumes one character-cap reservation too;
    // otherwise the director slot is available but the parallel character
    // guard still holds it back.
    const characterReserve = this.low ? 0 : Math.max(0, ai.director.reserved - (reservedSlot ? 1 : 0));
    if (
      !this.spawnRoom(characterReserve) ||
      !this.emergenceRoom(push, headroom, reservedSlot, authored) ||
      !ai.pool.length ||
      this.inGap(at)
    )
      return 0;
    // These arrivals were already infected before entering the district.
    // Use the existing infected pool/model batches; real camp civilians still
    // turn in place with their own identity, clothes and accessories.
    // The arrival roster mixes silhouette and combat archetypes at the source.
    // Refill the least represented living archetype so slower survivors cannot dominate later waves.
    const neighbours = ai.active.filter(e => e.health.current > 0 && !e.hidden);
    // PO 11-10: the default roster offers only two rotating heavies (l4ArrivalRoster); explicit rosters (spearhead) are unchanged.
    const seed = this.s.emergedIds.length + this.s.collapseIds.length;
    const near = neighbours.map(e => ({ model: e.archetype!, x: e.transform.x, z: e.transform.z }));
    let offered = roster === l4InfectedArchetypes ? l4ArrivalRoster(seed) : roster === l4EncounterRoster ? l4EncounterDraw(seed) : roster;
    // PO 2026-11-30 ("let's not have so many chefs"): the 900 HP butchers outlive the rest of the opening crowd and gathered around the
    // courier (~4 standing in the line-1 frame). Until the first line falls at most one butcher is alive at a time; stats are unchanged.
    if (
      this.s.phase === 'war' &&
      !this.s.director.lines[0].brokeAt &&
      offered.includes('infected.butcher') &&
      ai.active.some(e => e.archetype === 'infected.butcher' && !e.hidden && (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0))
    )
      offered = offered.filter(a => a !== 'infected.butcher');
    const archetype = balancedCrowdModel(offered, near, at, seed);
    // Street-north encounter leader: an Alpha outside the war's alphaIds (no war job), brute/armoured/thrower by the L4 mix.
    const lead = archetype === 'infected.alpha';
    const id = lead
        ? ai.spawn(archetype, at, { state: 'idle', alphaType: alphaTypeFor('L4', seed), yaw: -Math.PI / 2 })
        : ai.spawn(archetype, at),
      e = world.entities.get(id)!;
    if (lead && e.combat) e.combat.allyResist = l4.alphas.allyResist;
    // Admission can shift around another body. Validate the admitted pose too,
    // before it is drawn, and retain the caller's quota if that shift exposed it.
    if (!(ai.director.offscreen(e.transform) || ai.director.occluded(e.transform))) {
      ai.release(e);
      return 0;
    }
    if (!this.outsidePerimeter(e.transform)) {
      ai.release(e);
      return 0;
    }
    // Responder survivors otherwise reduce the late crowd to three uniform bodies.
    // Vary the firefighter body without changing its archetype or combat properties.
    const looks =
      e.archetype === 'infected.firefighter'
        ? l4FirefighterLooks
        : e.archetype === 'infected.runner' || e.archetype === 'infected.sprinter'
          ? l4InfectedLooks
          : null;
    if (looks) {
      e.infected!.model = balancedCrowdModel(
        looks,
        neighbours.map(e => ({ model: e.infected!.model ?? e.infected!.variant, x: e.transform.x, z: e.transform.z })),
        at,
        e.id,
      );
    }
    if (e.combat) e.combat.staggerUntil = world.tick;
    return id;
  }
  /**
   * The Alphas, staggered from their street mouths and doors (`l4AlphaEmergence`, the low tier skips the `high` ones), out of view;
   * cap space stays reserved for the ones still to come. Each takes `allyResist` damage from the army (the courier's is unchanged).
   */
  private alphas(): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      count = l4.alphas.count[this.low ? 'low' : 'high'];
    for (const entry of l4AlphaEmergence) {
      if (s.alphaAnchors.includes(entry.anchor) || (entry.high && this.low)) continue;
      if (s.alphaIds.length >= count) return;
      if (world.tick < s.turnAt + ticks(entry.afterTurnS)) return;
      // Its slot stays reserved; recoverable bodies retain their own slots until they rise.
      if (ai.director.count >= ai.director.cap || !ai.pool.length || !this.spawnRoom()) return;
      const anchor = this.anchor(entry.anchor),
        radius = infectedDef('infected.alpha').radius;
      // Its own street mouth, or (that one in view) the nearest street emergence point out of view and 24 m from the courier.
      const courier = world.entities.get(1)!.transform,
        ok = (p: Point) => ai.director.offscreen(p) && dist(p, courier) >= 24;
      const spot = ok(anchor)
        ? anchor
        : l4Emergence
            .filter(q => !q.door)
            .map(q => ({ x: q.at[0], z: q.at[1] }))
            .filter(ok)
            .sort((a, b) => dist(a, anchor) - dist(b, anchor))[0];
      if (!spot) continue;
      const at = this.snap(spot, radius);
      if (!ai.nav.clear(at.x, at.z, radius)) continue;
      const id = ai.spawn('infected.alpha', at, {
        state: 'idle',
        alphaType: entry.job === 'armor' ? 'armoured' : entry.job === 'line' ? 'thrower' : 'brute',
        yaw: -Math.atan2(l4.map.centre.z - at.z, l4.map.centre.x - at.x),
      });
      const e = world.entities.get(id)!;
      if (!this.outsidePerimeter(e.transform) || !ok(e.transform)) {
        ai.release(e);
        continue;
      }
      if (e.combat) e.combat.allyResist = l4.alphas.allyResist;
      s.alphaIds.push(id);
      s.alphaAnchors.push(entry.anchor);
      this.reserveSlots();
    }
  }
  /** Waves from the street edges: pending counts per edge, released out of view (never in the camera, never close to the courier). */
  private waves(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    const collapse = s.phase === 'collapse',
      every = collapse ? l4.war.collapseWaveEveryS : l4.war.waveEveryS;
    if (tick >= (collapse ? s.collapseWaveAt : s.waveAt)) {
      const w = collapse ? s.collapseWaves : s.wave,
        scale = (this.low ? 0.5 : 1) * (collapse ? 1 : l4.war.waveScale),
        base = collapse ? l4.war.collapseWaveSize : l4.war.waveSize[Math.min(w, l4.war.waveSize.length - 1)];
      const n = Math.max(1, Math.ceil(base * scale)),
        ring = collapse ? l4Edges.length : l4Edges.length - 1,
        edges: number[] = [];
      if (collapse)
        for (let k = 0; k < l4.war.edgesPerWave; k++) {
          const i = (w + k) % ring;
          edges.push(i);
          s.pend[i] = (s.pend[i] ?? 0) + n;
          s.collapsePend ??= s.pend.map(() => 0);
          s.collapsePend[i] += n;
        }
      // PO 10-13 ("from all directios, not in bulk"): a war wave adds to every street edge (the same total), released in small groups.
      else {
        const each = Math.ceil((n * l4.war.edgesPerWave) / ring);
        for (let i = 0; i < ring; i++) {
          edges.push(i);
          s.pend[i] = (s.pend[i] ?? 0) + each;
        }
      }
      world.events.emit({
        type: 'l4.wave',
        tick,
        wave: w,
        count: collapse ? n * edges.length : Math.ceil((n * l4.war.edgesPerWave) / ring) * ring,
        edges,
      });
      if (collapse) {
        s.collapseWaves++;
        s.collapseWaveAt = tick + ticks(every);
      } else {
        s.wave++;
        s.waveAt = tick + ticks(every);
      }
    }
    // The opening alarm remainder and every later arrival come from street or
    // breach sources; tent interiors are never an infected source.
    if (tick % 10 === 0) {
      if (s.phase === 'war') {
        this.spawnAlarmStreet();
        this.emergePerimeterPressure();
        this.flushGroups();
      } else {
        // The broken line keeps flooding through its open breaches while the
        // high-tier army retreats. A phase change must not switch that supply off.
        if (s.phase === 'collapse' && !this.low && this.liveSoldiers().length) this.emergePerimeterPressure();
        this.flushEdges();
      }
    }
  }
  /**
   * The war (PO 10-13): each street edge releases one small group (2-5, seeded) at a time from one of its emergence points in turn (street
   * mouths, side streets, doors; out of view, away from the courier), then waits 1.2-2.6 s (seeded): spread and staggered, never a stream
   * from one mouth. The groups head into the plaza and pick their own fights there.
   */
  private flushGroups(): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      p = world.entities.get(1)!.transform,
      centre = l4.map.centre,
      tick = world.tick,
      w = l4.war;
    let crowded = false,
      bodies = 0;
    if (this.low)
      for (const e of world.entities.iterate()) {
        if (
          e.faction === 'infected' &&
          e.health.current <= 0 &&
          !e.hidden &&
          dist(e.transform, p) <= w.perimeterPressure.bodyField.radiusM &&
          ++bodies >= w.perimeterPressure.bodyField.count
        ) {
          crowded = true;
          break;
        }
      }
    const groupReserve =
      !this.low && s.perimeterPending && Object.values(s.breaches ?? {}).some(b => b?.openAt) ? Math.min(s.perimeterPending, 10) : 0;
    for (let i = 0; i < l4Edges.length - 1; i++) {
      if (s.pend[i] <= 0 || tick < s.edgeNext[i]) continue;
      const points = l4Emergence.map((e, k) => ({ e, k })).filter(x => x.e.edge === i);
      const intended = points[s.edgeCursor[i] % points.length].e.at;
      const eligible = points
        .map(({ e, k }) => ({ e, k, at: this.snap({ x: e.at[0], z: e.at[1] }, 0.45) }))
        .filter(
          x =>
            this.outsidePerimeter(x.at) &&
            (ai.director.offscreen(x.at) || (x.e.door && ai.director.occluded(x.at))) &&
            // Keep the authored off-screen mouths and group cadence, while
            // selecting their nearest legal approach so opening cohorts reach
            // the courier inside the 20-second contact window.
            dist(x.at, p) >= Math.max(w.perimeterPressure.minM, 12) &&
            !this.inGap(x.at),
        )
        .sort((a, b) =>
          s.wave === 0
            ? dist(a.at, p) - dist(b.at, p) ||
              dist(a.at, { x: intended[0], z: intended[1] }) - dist(b.at, { x: intended[0], z: intended[1] }) ||
              a.k - b.k
            : dist(a.at, { x: intended[0], z: intended[1] }) - dist(b.at, { x: intended[0], z: intended[1] }) || a.k - b.k,
        );
      for (const { k, at } of eligible) {
        const rng = new Rng(world.seed, `l4-group:${i}:${s.edgeCursor[i]}:${s.wave}`);
        const headroom = Math.max(this.headroom(), this.streetReserve() + groupReserve);
        let size = Math.min(
          s.pend[i],
          w.group[0] + Math.floor(rng.next() * (w.group[1] - w.group[0] + 1)),
          this.emergenceRoom(false, headroom),
          ai.pool.length,
        );
        const minimum = Math.min(s.pend[i], w.group[0]);
        while (size >= minimum && !this.spawnRoom(this.low ? 0 : ai.director.reserved, size)) size--;
        // A cap vacancy cannot split a fresh cohort, but the final member of an
        // authored wave must finish its approach rather than wait forever for another wave.
        if (size < minimum) continue;
        const defenders = this.liveSoldiers(),
          soldiers = defenders.filter(x => this.insideRing(x.transform));
        const soldier = soldiers.slice().sort((a, b) => dist(a.transform, at) - dist(b.transform, at))[0];
        // Keep half the cohorts on the courier; send the other half to an
        // occupied defender flank once permanent deaths saturate her position.
        const flank =
          crowded && (s.edgeCursor[i] + s.wave + i) % 2
            ? defenders.filter(e => dist(e.transform, p) >= 20).sort((a, b) => dist(a.transform, at) - dist(b.transform, at))[0]
            : undefined;
        const courierGroup = (s.edgeCursor[i] + s.wave + i) % 2 === 0;
        const target =
          s.wave === 0 || courierGroup
            ? world.entities.get(1)!
            : this.low && Object.values(s.breaches ?? {}).some(b => b?.openAt)
              ? (flank ?? world.entities.get(1)!)
              : (soldier ?? world.entities.get(1)!);
        const to = target
          ? { x: target.transform.x, z: target.transform.z }
          : { x: centre.x + (at.x - centre.x) * 0.25, z: centre.z + (at.z - centre.z) * 0.25 };
        let admitted = 0;
        for (let g = 0; g < size; g++) {
          const id = this.emerge({ x: at.x + ((g % 3) - 1) * 0.9, z: at.z + Math.floor(g / 3) * 0.9 }, false, headroom);
          if (!id) break;
          admitted++;
          if (flank && target.id === flank.id) world.entities.get(id)!.infected!.l4FlankTarget = flank.id;
          s.pend[i]--;
          s.emergedIds.push(id);
          s.origin[id] = k;
          // A wide group must enter the hold area before spreading onto its defenders. Offsetting an edge post
          // outside the wire left a few members circling the parked convoy instead of joining the assault.
          const perimeter = l4.perimeter;
          const goal = {
            x: Math.max(perimeter.x0 + 2, Math.min(perimeter.x1 - 2, to.x + (g - size / 2) * 1.5)),
            z: Math.max(perimeter.z0 + 2, Math.min(perimeter.z1 - 2, to.z + ((id % 5) - 2) * 1.5)),
          };
          const until = tick + ticks(Math.max(w.emergeLeashM, dist(at, goal) / 1.6 + 20));
          if (target) ai.press(id, target.id, until, target.id === 1 ? 100 : 15);
          else ai.rush(id, goal, until, true);
          const body = world.entities.get(id)!,
            state = body.infected!;
          if (s.wave === 0 && target?.id === 1) {
            state.breachApproach = 'inside';
            state.scripted = this.snap(target.transform, 0.45);
          }
          // An authored wave must finish its street approach; the ordinary
          // ten-second investigation cutoff stranded the new distant sources.
          const brain = world.entities.get(id)?.infected?.l1;
          if (brain) brain.search.completeApproach = true;
          // PO 2026-11-30 (smaller living cap): the first three courier-bound bodies of the opening wave get the spearhead grace
          // (allies engage them only at contact until their first windup), so the thinner opening still reaches her (G-22 <= 20 s).
          if (!this.low && s.wave === 1 && target?.id === 1 && (s.war0Spear ?? 0) < 3) {
            s.war0Spear = (s.war0Spear ?? 0) + 1;
            state.spearheadUntil = tick + ticks(l4.war.spearhead.untilS);
          }
        }
        // If this mouth became blocked after eligibility was measured, keep
        // the remainder queued and try the next authored mouth this tick.
        if (!admitted) continue;
        s.edgeCursor[i] = (s.edgeCursor[i] + 1) % points.length;
        s.edgeNext[i] = tick + ticks(w.groupEveryS[0] + rng.next() * (w.groupEveryS[1] - w.groupEveryS[0]));
        break;
      }
    }
  }
  /** Replenish pressure from exterior approaches to the open physical breaches (Q-192). */
  private emergePerimeterPressure(): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      p = world.entities.get(1)!.transform,
      tick = world.tick,
      w = l4.war.perimeterPressure;
    // A new breach gets its first small cohort even when an older gap has
    // saturated the courier's corpse field. It uses the existing pending quota.
    const fresh = (['west', 'north', 'south'] as const).filter(side => s.breaches?.[side]?.openAt && (s.breaches[side]!.arrivals ?? 0) < 3);
    if (fresh.length && s.perimeterPending) this.retireIdleForSpearhead(fresh);
    // Supplemental pressure waits once this part of the plaza is saturated
    // with permanent bodies. Authored street waves still arrive; moving to a
    // fresh flank resumes the queued cohorts instead of building a new carpet.
    if (this.low && !fresh.length) {
      let bodies = 0,
        outer = 0;
      for (const e of world.entities.iterate())
        if (e.faction === 'infected' && e.health.current <= 0 && !e.hidden) {
          const d = dist(e.transform, p);
          if (d <= w.bodyField.radiusM) bodies++;
          if (d <= 14) outer++;
        }
      if (bodies >= w.bodyField.count) {
        if (outer >= w.bodyField.outerCount) return;
        const active = ai.active.filter(e => e.health.current > 0 && !e.hidden && !e.emerging && this.insideRing(e.transform)).length;
        if (active >= w.bodyField.activeFloor) return;
      }
    }
    if (!s.perimeterAt) s.perimeterAt = s.warAt + ticks(w.everyS);
    if (!s.perimeterPending) {
      if (tick < s.perimeterAt) return;
      const rng = new Rng(world.seed, `l4-perimeter:${s.perimeterCursor}`);
      s.perimeterPending = w.group[0] + Math.floor(rng.next() * (w.group[1] - w.group[0] + 1));
    }
    // During the hold, use only open breach approaches outside the wire.
    const retreat = s.phase === 'collapse' && !this.low,
      defenders = retreat ? this.liveSoldiers() : [];
    const battleDistance = (at: Point) => defenders.reduce((d, e) => Math.min(d, dist(at, e.transform)), Infinity);
    // Once the army leaves the camp, its reinforcements arrive at authored
    // street mouths near the remaining fights. Feeding only the old breaches
    // left distant retreat posts unopposed while runners crossed an empty plaza.
    const camp = l4BreachApproaches
      .map(({ side, at: [x, z] }, k) => ({ k, side, at: this.snap({ x, z }, 0.45), minM: w.minM }))
      .filter(({ side }) => this.breachOpen(side));
    const streets = retreat
      ? l4Emergence
          .map(({ at: [x, z], door }, k) => ({
            k: l4BreachApproaches.length + k,
            side: null,
            at: this.snap({ x, z }, 0.45),
            minM: door ? 12 : 24,
          }))
          .filter(({ at }) => this.outsidePerimeter(at))
      : [];
    const sources = [...camp, ...streets]
      .filter(({ side }) => !fresh.length || (side !== null && fresh.includes(side)))
      .filter(({ at, minM }) => dist(at, p) >= minM && (ai.director.offscreen(at) || ai.director.occluded(at)))
      .filter(({ at }) => !retreat || battleDistance(at) >= 6)
      .sort((a, b) => (retreat ? battleDistance(a.at) - battleDistance(b.at) : dist(a.at, p) - dist(b.at, p)));
    if (!sources.length) return;
    const room =
      Math.floor(ai.director.cap * this.director.aliveShare()) -
      ai.director.reserved -
      Math.max(0, this.headroom() - this.streetReserve()) -
      ai.director.pendingTurns -
      ai.director.count;
    // A fresh breach releases its existing three-person opening as soon as
    // those slots are free. Waiting for ten simultaneous vacancies could
    // leave an announced breach empty for over eighteen seconds. The rest of
    // the pending group stays queued, with the same demand and population cap.
    // The first three arrivals at a fresh breach consume their own reserved
    // slots and bypass the general headroom. Applying this batch-level room
    // guard to them too waited for extra vacancies on top of those reserves,
    // delaying the promised spearhead until well after the breach opened.
    if (!this.low && !fresh.length && room < Math.min(s.perimeterPending, 10)) return;
    // Spread each group across several exterior approach points.
    let admitted = 0;
    const pending = s.perimeterPending;
    const maxExits = Math.min(4, sources.length),
      selected: typeof sources = [];
    if (retreat) {
      for (const source of sources)
        if (selected.length < maxExits && selected.every(other => dist(source.at, other.at) >= 8)) selected.push(source);
    } else {
      for (let quadrant = 0; quadrant < 4 && selected.length < maxExits; quadrant++) {
        const candidate = sources.find(
          ({ k, at }) =>
            Math.floor((Math.atan2(at.z - p.z, at.x - p.x) + Math.PI) / (Math.PI / 2)) % 4 === quadrant && !selected.some(x => x.k === k),
        );
        if (candidate) selected.push(candidate);
      }
      for (const candidate of sources) if (selected.length < maxExits && !selected.some(x => x.k === candidate.k)) selected.push(candidate);
    }
    const exits = selected.length;
    const released = new Map<number, number>();
    for (let g = 0; g < pending; g++) {
      const source = selected[(s.perimeterCursor + g) % exits],
        lane = Math.floor(g / exits);
      // A cohort can span several mouths, but each street mouth
      // still releases the authored small group rather than one large burst.
      if ((released.get(source.k) ?? 0) >= l4.war.group[1]) continue;
      // G-22: the first three bodies through a new breach are fast runners
      // that press the courier (`l4.war.spearhead`).
      const breach = source.side ? s.breaches?.[source.side] : undefined;
      const priorBreach = Object.values(s.breaches ?? {}).some(
        other => other && other !== breach && other.openAt && other.openAt < (breach?.openAt ?? Infinity),
      );
      // The first west opening gets one runner into the moving courier's lane;
      // keep the other two arrivals and all later breach cohorts on the usual roster.
      const spearhead =
        !!breach && ((source.side === 'west' && (breach.arrivals ?? 0) === 0) || ((breach.arrivals ?? 0) < 3 && priorBreach));
      // fix69-r: the first three bodies of an open breach use the slots reserveSlots() holds for them.
      const owed = !!breach && (breach.arrivals ?? 0) < 3;
      const id = this.emerge(
        { x: source.at.x + ((lane % 3) - 1) * 0.55, z: source.at.z + Math.floor(lane / 3) * 0.55 },
        spearhead,
        this.headroom(),
        owed,
        spearhead ? l4.war.spearhead.archetypes : l4InfectedArchetypes,
      );
      if (!id) continue;
      released.set(source.k, (released.get(source.k) ?? 0) + 1);
      admitted++;
      s.perimeterPending--;
      s.emergedIds.push(id);
      s.origin[id] = l4Emergence.length + source.k;
      if (breach) {
        breach.arrivals = (breach.arrivals ?? 0) + 1;
        if (owed) this.reserveSlots();
      }
      // Breach cohorts press the courier; the street waves and Alphas engage
      // the army. A recycled entity ID must not decide a cohort's assignment.
      const target = world.entities.get(1)!;
      ai.press(id, target.id, tick + ticks(45), 30);
      const body = world.entities.get(id)!,
        state = body.infected!;
      // LOW walks its breach cohort in through the site's walkable mouth (a clear
      // straight crossing), not a per-body route across the wall that the full
      // horde can starve on the shared budget; the authored courier press is unchanged.
      const mouth = breach ? breach.mouth : undefined;
      state.breachApproach = mouth ? 'outside' : 'inside';
      state.scripted = mouth ? { x: mouth.outer.x, z: mouth.outer.z } : this.snap(target.transform, 0.45);
      if (spearhead) state.spearheadUntil = tick + ticks(l4.war.spearhead.untilS);
      const brain = world.entities.get(id)?.infected?.l1;
      if (brain) {
        brain.search.completeApproach = true;
        brain.goalX = target.transform.x;
        brain.goalZ = target.transform.z;
        brain.search.originX = target.transform.x;
        brain.search.originZ = target.transform.z;
      }
    }
    if (!admitted) return;
    s.perimeterCursor = (s.perimeterCursor + admitted) % exits;
    if (!s.perimeterPending) s.perimeterAt = tick + ticks(w.everyS);
    // No eligible hidden exit or no capacity this tick: retain the authored
    // demand and retry rather than silently consuming this perimeter wave.
  }
  private flushEdges(): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      p = world.entities.get(1)!.transform,
      centre = l4.map.centre;
    const priority = s.phase === 'collapse' && s.collapsePend?.some(n => n > 0);
    // Let a coherent breach cohort accumulate its existing slots. Consuming
    // every single opening here would starve that cohort at the shared cap.
    if (!priority && s.phase === 'collapse' && !this.low && s.perimeterPending && this.liveSoldiers().length) {
      const room =
        Math.floor(ai.director.cap * this.director.aliveShare()) -
        ai.director.reserved -
        Math.max(0, this.headroom() - this.streetReserve()) -
        ai.director.pendingTurns -
        ai.director.count;
      if (room < Math.min(s.perimeterPending, 10)) return;
    }
    const defenders = this.liveSoldiers().filter(e => ai.hearing.humans.get(e.id));
    const battleDistance = (point: Point) => defenders.reduce((d, e) => Math.min(d, dist(e.transform, point)), Infinity);
    // At a full cap only one slot may open between updates. Rotate the first
    // edge so western demand cannot consume every reinforcement slot.
    const first = s.collapseEdgeCursor ?? 0;
    for (let offset = 0; offset < s.pend.length; offset++) {
      const i = (first + offset) % s.pend.length;
      if (s.pend[i] <= 0) continue;
      if (priority && !s.collapsePend![i]) continue;
      // The courier can remain within 30 m of an edge's first mouth after Fall back.
      // Keep that edge's quota queued and use another authored mouth, rather than starving it forever.
      const at = [
        this.spectacle.edgePoint(i),
        ...l4Emergence.filter(e => e.edge === i).map(e => ({ x: e.at[0], z: e.at[1] })),
        ...l4OffscreenMouths.filter(e => e.edge === i).map(e => ({ x: e.at[0], z: e.at[1] })),
      ]
        .map(point => this.snap(point, 0.45))
        .filter(point => ai.director.offscreen(point) && dist(point, p) >= 32 && !this.inGap(point))
        .sort((a, b) => battleDistance(a) - battleDistance(b))[0];
      if (!at) continue;
      const defender = defenders.sort((a, b) => dist(a.transform, at) - dist(b.transform, at))[0];
      for (let k = 0; k < 3 && s.pend[i] > 0 && (!priority || s.collapsePend![i] > 0); k++) {
        const point = this.snap({ x: at.x + (k - 0.5) * 1.2, z: at.z + (i % 2 ? 1 : -1) * k * 0.8 }, 0.45);
        // An announced collapse group gets the next free slots before future
        // street/perimeter promises. All promises and both hard caps remain.
        const reserved = ai.director.reserved;
        let id: number;
        try {
          if (priority) ai.director.reserved = 0;
          id = this.emerge(point, false, priority ? 0 : this.headroom(), !!priority);
        } finally {
          ai.director.reserved = reserved;
        }
        if (!id) break;
        s.pend[i]--;
        s.collapseEdgeCursor = (i + 1) % s.pend.length;
        if (priority) s.collapsePend![i]--;
        (s.phase === 'collapse' ? s.collapseIds : s.emergedIds).push(id);
        // Once the army retreats, street waves join its real remaining fights
        // instead of spending their whole approach on the vacated plaza centre.
        const goal = defender?.transform ?? { x: centre.x + (k - 0.5) * 6, z: centre.z + ((id % 5) - 2) * 3 };
        const until = world.tick + ticks(Math.max(l4.war.emergeLeashM, dist(point, goal) / 1.6 + 20));
        if (defender) {
          ai.press(id, defender.id, until, 30);
          const brain = world.entities.get(id)?.infected?.l1;
          if (brain) brain.search.completeApproach = true;
        } else ai.rush(id, goal, until, true);
      }
    }
  }
  private insideRing(p: Point): boolean {
    const r = l4.map.ring;
    return p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
  }
  /** The line breaks when the collapse director has taken all three lines (`beats`), at the latest `defenseS` after the turn. */
  private checkLineBreak(): void {
    const { world } = this.mission,
      s = this.s;
    this.engageAll();
    this.director.update();
    if (s.phase === 'war' && world.tick - s.warAt >= ticks(l4.lineBreak.defenseS)) this.lineBreak('time');
  }
  private lineBreak(cause: 'time' | 'beats' | 'forced'): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    if (s.phase !== 'war') return;
    s.phase = 'collapse';
    s.lineBreakAt = tick;
    s.lineCause = cause;
    s.markerAt = tick;
    s.collapseWaveAt = tick + ticks(4);
    // The collapse director stops updating at the phase change. An Alpha still holding
    // an authored crossing leg outside the wire would keep that frozen waypoint for the
    // rest of the level and park at the mouth once it rises (a downed Alpha recovers
    // later at full health); release the leg to ordinary collapse combat — the wall
    // itself stops blocking anyone at "Fall back!".
    for (const job of s.director.alphaJobs) {
      const e = world.entities.get(job.alphaId),
        b = e?.infected;
      if (!e || !b || (e.health.current <= 0 && (b.recoverAt ?? -1) < 0) || e.hidden || !this.outsidePerimeter(e.transform)) continue;
      delete b.scripted;
      job.stage = 'done';
    }
    s.killsAtBreak =
      s.kills.player + s.kills.soldiers + s.kills.armedCivilians + s.kills.unarmedCivilians + s.kills.heli + s.kills.tank + s.kills.other;
    s.infectedAtBreak = this.infected.active.filter(e => e.health.current > 0).length;
    s.soldiersAtBreak = this.liveSoldiers().length;
    world.events.emit({ type: 'l4.lineBreaks', tick, cause });
    // The gate opens a moment later (the fuel-truck chain lands on this tick; l4-po-round perf: the break frame peaked at 54 ms).
    this.gateOpenAt = tick + ticks(0.4);
    this.escapeWindow();
    this.spectacle.withdrawHeli();
    this.spectacle.detonateFuelTruck();
    this.spectacle.fires();
    this.mission.radio('L4.fallback');
    s.director.burnAt = tick + ticks(1);
    this.populateCollapse();
    s.pockets = l4Pockets.map((_, i) => i);
    if (!this.mission.state.states['line-broken']) this.mission.setState('line-broken', true);
    const [x, z] = l4.director.escape.checkpoint;
    this.mission.requestCheckpoint('line-break', this.snap({ x, z }, 0.35));
    this.breakRadioAt = tick + ticks(3);
  }
  private breakRadioAt = 0;
  private gateOpenAt = 0;
  /** Record the nearest safe camp post behind the surviving line without moving the courier. */
  campCheckpoint(id: string, line: number): void {
    const player = this.world.entities.get(1)!.transform;
    const threats = this.infected.active.filter(e => !e.corpse && (e.health.current > 0 || e.infected!.recoverAt >= 0));
    const posts = l4.director.checkpoints[Math.min(line, l4.director.checkpoints.length - 1)].map(([x, z]) => {
      const at = this.snap({ x, z }, 0.35);
      return { at, clearance: Math.min(...threats.map(e => dist(e.transform, at))) };
    });
    // A geometrically clear post may already be overrun. Reach the nearest safe post behind the surviving line;
    // if every post is threatened, use the one with the most room instead of anchoring in the nearest crowd.
    const safe = posts.filter(p => p.clearance >= respawnRule.clearM);
    if (safe.length) safe.sort((a, b) => dist(a.at, player) - dist(b.at, player));
    else posts.sort((a, b) => b.clearance - a.clearance || dist(a.at, player) - dist(b.at, player));
    this.mission.requestCheckpoint(id, (safe[0] ?? posts[0]).at);
  }
  /** Alone after "Fall back!": the infected beyond `nearM` are busy with the army for a few seconds, so a way out opens (also after a respawn in the collapse). */
  private escapeWindow(p: Point = this.world.entities.get(1)!.transform): void {
    const { world } = this.mission,
      e = l4.director.escape;
    for (const a of this.infected.active) {
      const b = a.infected?.l1;
      if (!b || a.health.current <= 0 || dist(a.transform, p) <= e.nearM) continue;
      b.ignoreId = 1;
      b.ignoreUntil = world.tick + ticks(e.s);
      if (b.mode === 'chase' && b.targetId === 1) b.targetId = 0;
    }
    this.s.director.gapUntil = world.tick + ticks(e.gapS);
    this.clearGap(p);
  }
  /** Distance to the escape street (the polyline from the ring's east side to Kessler's door). */
  private escapeDistance(p: Point): number {
    const r = l4.director.escape.route;
    let best = Infinity;
    for (let i = 1; i < r.length; i++) {
      const [ax, az] = r[i - 1],
        [bx, bz] = r[i],
        dx = bx - ax,
        dz = bz - az,
        t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(p.x - ax - dx * t, p.z - az - dz * t));
    }
    return best;
  }
  private gapOpen(): boolean {
    const g = this.s.director.gapUntil ?? 0;
    return g > 0 && this.world.tick < g;
  }
  /** While the gap is open nothing emerges on the escape street. */
  private inGap(p: Point): boolean {
    return this.gapOpen() && this.escapeDistance(p) < l4.director.escape.gapM;
  }
  /** All authored L4 arrival sources must be beyond the military wire. */
  private outsidePerimeter(p: Point): boolean {
    const r = l4.perimeter;
    return p.x <= r.x0 || p.x >= r.x1 || p.z <= r.z0 || p.z >= r.z1;
  }
  /**
   * The gap: infected on the escape street farther than `nearM` from the courier run off toward the army (the nearest soldier or armed
   * civilian off the street, else back into the ring), so the street reads as a way out; the ones on her heels keep chasing.
   */
  private clearGap(p: Point = this.world.entities.get(1)!.transform): void {
    const { world } = this.mission,
      ai = this.infected,
      e = l4.director.escape;
    const allies = this.allyEntities().filter(a => this.escapeDistance(a.transform) >= e.gapM + 2);
    for (const a of ai.active) {
      const brain = a.infected!,
        open = this.gapOpen(),
        outside = this.escapeDistance(a.transform) >= e.gapM,
        near = dist(a.transform, p) <= e.nearM;
      if (brain.clearingStreet && (!open || outside || near || a.health.current <= 0)) {
        delete brain.clearingStreet;
        delete brain.scripted;
      }
      if (!open || a.health.current <= 0 || a.hidden || a.archetype === 'infected.alpha' || near || outside) continue;
      if (a.emerging || brain.l1?.mode === 'bite' || brain.state === 'attack') continue;
      // A scripted street arrival can land in the corridor after it has begun
      // moving. The escape window owns that body now; discard the old approach
      // so the visible gap is cleared with the same physical side step.
      if (brain.scripted) delete brain.scripted;
      // Off the street first (ally-combat-feel: allies no longer shoot the runners down off screen, so they must leave the corridor
      // themselves): the nearest clear point beside the route, then on toward the fight.
      const side = this.offStreet(a.transform);
      const to =
        side ??
        (allies.length
          ? allies.reduce((q, b) => (dist(b.transform, a.transform) < dist(q.transform, a.transform) ? b : q)).transform
          : { x: -26, z: 0 });
      // rush() deliberately refuses an ongoing chase. Own only this short physical walk, then return the
      // body to ordinary perception beyond the street; close pursuers, bites and Alpha jobs keep their combat.
      if (side) {
        brain.scripted = { ...side };
        brain.clearingStreet = true;
      } else {
        if (brain.l1?.mode === 'chase') {
          brain.l1.mode = 'wander';
          brain.l1.targetId = 0;
          brain.l1.hasGoal = false;
        }
        ai.rush(a.id, { x: to.x, z: to.z }, world.tick + ticks(10));
      }
    }
  }
  /** A clear point `gapM + 3` m from the escape route on the side `p` is on (null when the street is walled in there). */
  private offStreet(p: Point): Point | null {
    const r = l4.director.escape.route,
      nav = this.infected.nav,
      want = l4.director.escape.gapM + 3;
    let best = Infinity,
      qx = p.x,
      qz = p.z,
      nx = 0,
      nz = 0;
    for (let i = 1; i < r.length; i++) {
      const [ax, az] = r[i - 1],
        [bx, bz] = r[i],
        dx = bx - ax,
        dz = bz - az,
        t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
      const cx = ax + dx * t,
        cz = az + dz * t,
        d = Math.hypot(p.x - cx, p.z - cz);
      if (d < best) {
        best = d;
        qx = cx;
        qz = cz;
        const l = Math.hypot(dx, dz) || 1;
        nx = -dz / l;
        nz = dx / l;
      }
    }
    const away = best > 0.3 ? { x: (p.x - qx) / best, z: (p.z - qz) / best } : { x: nx, z: nz };
    // Prefer its own side, including a slide along the frontage. A blocked
    // frontage needs the other side of the clear street, not an unreachable goal.
    for (const s of [1, -1])
      for (const k of [1, 0.9, 0.8])
        for (const along of [0, 3, -3, 6, -6]) {
          const x = qx + away.x * s * want * k - away.z * along,
            z = qz + away.z * s * want * k + away.x * along;
          if (this.escapeDistance({ x, z }) > l4.director.escape.gapM + 0.5 && nav.clear(x, z, 0.5) && nav.visible(p, { x, z }, 0.45))
            return { x, z };
        }
    return null;
  }
  /** Cars along the streets catch fire from the shockwave and the burning wreckage (E09 car explosions: fires persist). */
  /** One car per call (staggered after the break, l4-collapse perf: the fuel-truck chain and three car blasts used to land in one frame). */
  private burnCars(): void {
    const s = this.s,
      v = this.world.vehicles;
    if (!v) {
      s.director.burnAt = 0;
      return;
    }
    // l4-fewer round 3: the car parked at the escape street's corner (-6, 43.3) burned 2 m from the route and its fire (radius 1.8 +
    // spread) sat on the courier's way out; the native bot died to it every ~6.6 s. Cars within 4 m of the escape route never burn.
    const route = l4.director.escape.route,
      offRoute = (p: Point) =>
        Math.min(
          ...route.slice(1).map(([bx, bz], i) => {
            const [ax, az] = route[i],
              dx = bx - ax,
              dz = bz - az,
              t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
            return Math.hypot(p.x - ax - t * dx, p.z - az - t * dz);
          }),
        ) >= 4;
    const near = s.carIds
      .filter(id => v.cars.has(id) && !s.burning.includes(id) && offRoute(v.cars.get(id)!.entity.transform))
      .sort((a, b) => dist(v.cars.get(a)!.entity.transform, l4.map.centre) - dist(v.cars.get(b)!.entity.transform, l4.map.centre));
    if (near.length && s.burning.length < l4.collapse.burningCars) {
      v.damage(near[0], 99999);
      s.burning.push(near[0]);
    }
    s.director.burnAt = near.length > 1 && s.burning.length < l4.collapse.burningCars ? this.world.tick + ticks(0.7) : 0;
  }
  private populateCollapse(): void {
    const s = this.s,
      scale = this.low ? 0.5 : 1;
    for (const [index, [x, z, size, reserved = 0, kind]] of l4CollapseGroups.entries()) {
      // Street mouths are authored emergence points too. Lakeshore's middle blocks
      // have no building door within 14 m, so the old door-only plan silently skipped them.
      for (let i = 0; i < Math.ceil(size * scale); i++)
        s.pendingDoor.push({
          id: 0,
          door: `l4-street-edge-${index}`,
          home: { x, z },
          reserved: i < Math.ceil(reserved * scale),
          ...(kind ? { roster: kind === 'alpha' && i > 0 ? ('heavy' as const) : kind } : {}),
        });
    }
  }
  /** Frees one cap slot for an authored street encounter: the idle regular farthest from the courier (never Alphas, authored arrivals or anything engaged). */
  private retireIdleFor(): boolean {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      player = world.entities.get(1)!.transform;
    const authored = new Set<number>([...s.alphaIds, ...s.pendingDoor.map(q => q.id)]);
    // r41: on the low tier (cap 80) the war fills the cap and nothing is idle; an unseen body 30 m or more away that is not in melee is as good (it cannot reach the courier before the encounter matters).
    let pick: EntitySnapshot | undefined,
      far = 40,
      farEngaged = 30,
      engaged: EntitySnapshot | undefined;
    for (const e of ai.active) {
      const b = e.infected;
      if (
        !b ||
        authored.has(e.id) ||
        e.health.current <= 0 ||
        e.corpse ||
        e.hidden ||
        e.emerging ||
        e.infectionRise ||
        b.recoverAt >= 0 ||
        b.scripted ||
        b.breachApproach ||
        b.specialAttack ||
        e.combat?.attacking ||
        e.archetype === 'infected.alpha' ||
        b.l1?.mode === 'bite' ||
        b.state === 'attack'
      )
        continue;
      const d = dist(e.transform, player),
        idle = (b.state === 'idle' || b.state === 'wander') && !['chase', 'bite'].includes(b.l1?.mode ?? '');
      if (!ai.director.offscreen(e.transform, e.transform.y - 0.7)) continue;
      if (idle && d > far) {
        far = d;
        pick = e;
      } else if (!idle && d > farEngaged) {
        farEngaged = d;
        engaged = e;
      }
    }
    pick ??= engaged;
    if (!pick) return false;
    ai.release(pick);
    this.reserveSlots();
    return true;
  }
  private emergeCollapse(): void {
    const { world } = this.mission,
      s = this.s,
      ai = this.infected,
      p = world.entities.get(1)!.transform;
    if (world.tick % 10 !== 0) return;
    const plaza = l4.map.plaza,
      onStreets = p.x < plaza.x0 || p.x > plaza.x1 || p.z < plaza.z0 || p.z > plaza.z1;
    const remaining = l4CellarDistance(p),
      claimed = new Set(s.pendingDoor.filter(q => q.id > 0).map(q => q.id));
    let spawned = 0;
    for (const q of s.pendingDoor) {
      const arrival = q.id > 0 ? world.entities.get(q.id) : undefined;
      if (arrival?.infected?.scripted) {
        // Release the approach for ordinary sight-driven combat at the street.
        if (dist(arrival.transform, q.home) < 1.5 || (dist(arrival.transform, p) < 16 && ai.nav.visible(arrival.transform, p, 0)))
          delete arrival.infected.scripted;
      }
      if (q.id !== 0 || spawned >= l4.collapse.pendingPerTick) continue;
      // The protected way out precedes the street encounters.
      const early = q.home.x === l4.collapse.egress[0] && q.home.z === l4.collapse.egress[1];
      // Passed groups must not claim the slots reserved for the streets ahead.
      const ahead = remaining - l4CellarDistance(q.home);
      // Existing camp stragglers need time to reach the next block on foot.
      // r41: authored street fights stand at their homes from the start of the collapse (out of view, 24 m away), so a courier who sprints out of the plaza cannot pass them before they exist.
      if (ahead < 0 || ahead > 72 || dist(q.home, p) > 72 || (!onStreets && !early && !q.roster)) continue;
      const a = this.anchor(q.door);
      if (this.inGap(q.home) || !ai.director.offscreen(a) || dist(a, p) < 24) continue;
      // After the war, the spare regular slots feed small street groups, still under the same cap.
      const keep = early ? 0 : q.home.z > 30 ? 4 : q.home.x > 0 ? 2 : 0;
      const roster = q.roster ? (q.roster === 'alpha' ? ['infected.alpha'] : l4EncounterRoster) : undefined;
      let id = this.emerge(a, false, keep, !!q.reserved, roster, !!q.roster),
        straggler = false;
      // Street-north encounters (r37): a war population that still fills the cap yields one far, idle, unseen regular for each heavy/Alpha body.
      if (!id && roster && this.retireIdleFor()) id = this.emerge(a, false, keep, !!q.reserved, roster, true);
      if (!id && onStreets && !q.reserved) {
        // A full war population already contains the stragglers. Send nearby unseen
        // regulars down the street on foot; retain their identity, HP and cap slots.
        let nearest = 60;
        for (const e of ai.active) {
          const b = e.infected?.l1,
            d = dist(e.transform, q.home);
          if (
            e.health.current <= 0 ||
            e.archetype !== 'infected.runner' ||
            !b ||
            b.targetId === 1 ||
            b.mode === 'bite' ||
            e.infected!.state === 'attack' ||
            claimed.has(e.id) ||
            d >= nearest ||
            dist(e.transform, p) < 24 ||
            !ai.director.offscreen(e.transform)
          )
            continue;
          nearest = d;
          id = e.id;
        }
        if (id) {
          const b = world.entities.get(id)!.infected!.l1!;
          b.mode = 'wander';
          b.targetId = 0;
          b.hasGoal = false;
          // Own the walk to the street: camp gunfire otherwise pulls every
          // arrival back into the plaza before it reaches its authored home.
          world.entities.get(id)!.infected!.scripted = { ...q.home };
          straggler = true;
        }
      }
      if (!id) continue;
      const e = world.entities.get(id)!,
        brain = e.infected!.l1;
      q.id = id;
      spawned++;
      this.reserveSlots();
      claimed.add(id);
      if (brain) {
        brain.homeX = q.home.x;
        brain.homeZ = q.home.z;
        brain.leashM = 8;
        // The small groups watch their incoming street before ordinary wandering resumes.
        // Their human targets are acquired by the same sight/LOS rules as the outbreak.
        if (!straggler) {
          const yaw = early ? Math.PI : q.home.z < -30 ? 0 : q.home.z > 50 ? Math.PI * 0.75 : q.home.z > 30 ? Math.PI : -Math.PI / 2;
          e.transform.yaw = brain.lookYaw = yaw;
          brain.looking = true;
          brain.pauseUntil = world.tick + ticks(l4.collapse.streetLookS);
        }
      }
    }
    // Soldier pockets: three soldiers hold a street corner against a few infected (spawned out of view).
    for (const i of [...s.pockets]) {
      const pocket = l4Pockets[i],
        c = { x: pocket.at[0][0], z: pocket.at[0][1] };
      if (!ai.director.offscreen(c) || dist(c, p) < 24 || this.inGap({ x: pocket.foes[0], z: pocket.foes[1] })) continue;
      const admitted = (s.pocketSpawned ??= {});
      const first = admitted[i] === undefined;
      admitted[i] ??= 0;
      const survivors = this.liveSoldiers()
        .filter(e => !s.hmgIds.includes(e.id))
        .sort((a, b) => dist(a.transform, c) - dist(b.transform, c))
        .slice(0, pocket.at.length);
      if (first)
        for (const [k, e] of survivors.entries()) {
          const [x, z] = pocket.at[k],
            ally = e.civilian!.ally;
          if (ally) {
            ally.post = { x, z };
            ally.hold = true;
            ally.engaged = true;
          }
        }
      // Keep every authored foe pending until admitted. A full live cap used
      // to discard the pocket after moving its soldiers, leaving them safe.
      for (let k = admitted[i]; k < (this.low ? 3 : 6); k++) {
        const id = this.emerge({ x: pocket.foes[0] - k * 0.9, z: pocket.foes[1] }, false, 0, true);
        if (!id) break;
        admitted[i]++;
        this.reserveSlots();
        ai.rush(id, c, world.tick + ticks(20));
      }
      if (admitted[i] === (this.low ? 3 : 6)) s.pockets = s.pockets.filter(k => k !== i);
    }
  }
  /** Section 5.9: the player (and the corgi) go down alone; nobody and nothing follows (the yard is walled off, its nav island is unreachable). */
  private descend(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick,
      player = world.entities.get(1)!;
    if (s.phase === 'cellar' || s.phase === 'done') return;
    const entry = this.anchor('l4-cellar-door');
    if (world.progression?.campaign)
      world.progression.campaign.shelterEntry = { x: entry.x, z: entry.z, yaw: entry.yaw ?? l4.cellar.outwardYaw };
    s.phase = 'cellar';
    s.descendAt = tick;
    s.soldiersAtCellar = this.liveSoldiers().length;
    const inn = this.anchor('l4-cellar-in');
    Object.assign(player.transform, { x: inn.x, z: inn.z });
    world.solids.admit(player, 'l4.cellar');
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, inn.x, inn.z);
    world.player!.locomotion.reset();
    world.player!.setCheckpoint(player.transform);
    world.clearInput();
    for (const e of world.entities.iterate())
      if (e.companion) {
        const p = { x: inn.x + 1.2, z: inn.z - 0.6 };
        Object.assign(e.transform, p, { y: 0.3 + (world.districts?.groundHeight(p.x, p.z) ?? 0) });
        e.hidden = false;
        world.solids.admit(e, 'l4.cellar');
        world.spatial.set(e.id, e.transform.x, e.transform.z);
      }
    // Anything that was chasing her loses her (she is out of reach and out of sight).
    for (const e of this.infected.active)
      if (e.infected?.l1 && dist(e.transform, inn) > 6) {
        const b = e.infected.l1;
        b.homeX = e.transform.x;
        b.homeZ = e.transform.z;
        b.leashM = 8;
      }
    if (!this.mission.state.states.descended) this.mission.setState('descended', true);
    world.events.emit({ type: 'l4.descended', tick });
  }
  private bar(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    if (s.barredAt) return;
    s.barredAt = tick;
    if (!this.mission.state.states.barred) this.mission.setState('barred', true);
    world.events.emit({ type: 'l4.doorBarred', tick });
    this.mission.radio('L4.twist');
  }
  /** Gunfire and blasts go on above for at least `battleAfterBarredS`; muffled by the cellar acoustic zone. */
  private cellarUpdate(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    if (!s.barredAt) return;
    if ((tick - s.barredAt) % 75 === 0) world.events.emit({ type: 'l4.battle', tick });
    if (!s.doneAt && tick - s.barredAt >= ticks(l4.cellar.battleAfterBarredS)) {
      s.doneAt = tick;
      s.phase = 'done';
      if (!this.mission.state.states.done) this.mission.setState('done', true);
    }
  }

  // ---------------------------------------------------------------------------------------------------------- events
  private gunshot(sourceId: number, at: Point, radius: number): void {
    const s = this.mission.state.l4,
      world = this.world;
    if (!s || !world.infected) return;
    const last = s.lastShot[sourceId] ?? -Infinity;
    if (world.tick - last < ticks(0.5)) return;
    s.lastShot[sourceId] = world.tick;
    world.events.emit({
      type: 'outbreak.distraction',
      tick: world.tick,
      id: 400_000 + world.tick * 64 + (sourceId % 64),
      kind: 'gunfire',
      position: { x: at.x, z: at.z },
      radius,
      until: world.tick + ticks(6),
    });
  }
  private hmgShot(sourceId: number): void {
    const s = this.mission.state.l4;
    if (!s) return;
    const last = s.hmgLastAt[sourceId] ?? -Infinity;
    if (this.world.tick - last > ticks(1)) {
      s.hmgBursts++;
      this.world.events.emit({ type: 'hmg.burst', tick: this.world.tick, sourceId });
    }
    s.hmgLastAt[sourceId] = this.world.tick;
  }
  private killed(sourceId: number, targetId: number): void {
    const s = this.mission.state.l4,
      world = this.world;
    if (!s || s.phase === 'convoy' || s.phase === 'plaza') return;
    if (world.entities.get(targetId)?.faction !== 'infected') return;
    const k = s.kills;
    if (sourceId === 1) k.player++;
    else if (sourceId === s.heliId) k.heli++;
    else if (sourceId === s.tankId) k.tank++;
    else if (s.soldierIds.includes(sourceId)) k.soldiers++;
    else if (s.armed.some(a => a.id === sourceId)) k.armedCivilians++;
    else k.other++;
  }

  // ---------------------------------------------------------------------------------------------------------- tick
  update(): void {
    const { world, state } = this.mission,
      s = state.l4;
    if (!s) return;
    const tick = world.tick;
    this.reserveSlots();
    if (s.phase === 'convoy') this.ride();
    this.convoySound(tick);
    if (s.phase === 'war' && tick % 10 === 0) {
      if (!this.fence.length) this.perimeter(true);
      this.perimeterBark();
    }
    // Exterior breach legs must finish after the defense falls as well.
    if (((s.phase === 'war' && this.fence.length) || s.phase === 'collapse') && tick % 15 === 7) this.funnel();
    if (s.phase === 'plaza') {
      if (tick === s.arrivedAt + ticks(l4.calm.welcomeAtS)) this.mission.radio('L4.welcome');
      if (s.gunAt && tick >= s.turnDueAt) this.turn();
    }
    if (s.phase === 'war' || s.phase === 'collapse' || s.phase === 'cellar' || s.phase === 'done') {
      if ((s.phase === 'war' || s.phase === 'collapse') && tick % 10 === 0) this.director.releaseCutOff();
      this.alphas();
      this.waves();
      if (s.phase === 'war' || s.phase === 'collapse') this.followBreachHorde();
      if (s.phase === 'war') {
        if (s.infectedAtT30 < 0 && tick >= s.warAt + ticks(30))
          s.infectedAtT30 = this.infected.active.filter(e => e.health.current > 0).length;
        if (s.tankPhase === 'off' && tick >= s.warAt + ticks(l4.tank.enterAfterS)) this.spectacle.startTank();
        if (s.heliPhase === 'off' && tick >= s.warAt + ticks(8)) {
          this.spectacle.startHeli();
          this.mission.radio('L4.war');
        }
        this.checkLineBreak();
      }
      this.spectacle.updateTank();
      this.spectacle.updateHeli();
      if (s.phase === 'collapse') {
        const player = world.entities.get(1)!,
          checkpoint = player.survivor!.checkpoint;
        // Reached street turns preserve escape progress without moving the
        // courier or discarding the live horde and persistent corpses.
        if (
          player.health.current > 0 &&
          l4CellarDistance(checkpoint) - l4CellarDistance(player.transform) > 30 &&
          [
            [-4, 43],
            [8, 43],
            [48.5, 43],
            [48.5, 20],
            [48.5, -15],
            [48.5, -37.4],
            [-12, -37.4],
            [-44, -37.4],
            [-64, -39.5],
          ].some(([x, z]) => Math.hypot(player.transform.x - x, player.transform.z - z) < 5)
        ) {
          this.mission.requestCheckpoint('line-break');
        }
        this.emergeCollapse();
        if (this.breakRadioAt && tick >= this.breakRadioAt) {
          this.breakRadioAt = 0;
          this.mission.radio('L4.break');
        }
        if (this.gateOpenAt && tick >= this.gateOpenAt) {
          this.gateOpenAt = 0;
          this.openGate();
        }
        if (s.director.burnAt && tick >= s.director.burnAt) this.burnCars();
      }
      if (s.phase === 'collapse') this.retireIdleForCollapse();
      if (tick % 20 === 0) this.clearGap();
      if (s.phase === 'cellar') this.cellarUpdate();
    }
  }

  /** Cheat/test path (`completeObjective` in a gap without an active objective): the first turn comes now. */
  advance(): boolean {
    const s = this.mission.state.l4;
    if (!s) return false;
    if (s.phase === 'plaza') {
      this.turn();
      return true;
    }
    return false;
  }
  /** War retries keep the live battlefield; escape retries reopen the reached escape window. */
  respawn(): void {
    if (this.s.phase === 'collapse') this.escapeWindow(this.world.entities.get(1)!.survivor!.checkpoint);
  }
  /** Checkpoint restore: shift the timeline. Entities (soldiers, convoy, tank, infected, pickups) come back from the snapshot. */
  restore(delta: number): void {
    const s = this.mission.state.l4;
    if (!s) return;
    // The ride's story lock is world state, not snapshot state: a resume on a fresh load runs board() first and keeps its lock (HUD hidden, no input).
    this.world.storyLock = s.seated ? { scripted: null, skip: false } : null;
    for (const key of [
      'rideAt',
      'arrivedAt',
      'gunAt',
      'turnDueAt',
      'turnAt',
      'warAt',
      'lineBreakAt',
      'descendAt',
      'barredAt',
      'doneAt',
      'markerAt',
      'waveAt',
      'collapseWaveAt',
      'tankFireAt',
      'heliAt',
      'heliBurstAt',
    ] as const)
      if (s[key]) s[key] += delta;
    const d = s.director;
    for (const l of d.lines) {
      if (l.brokeAt) l.brokeAt += delta;
      if (l.pushAt) l.pushAt += delta;
    }
    for (const j of d.alphaJobs) j.startedAt += delta;
    if (d.swarmedAt) d.swarmedAt += delta;
    if (d.fallBackAt) d.fallBackAt += delta;
    if (d.burnAt) d.burnAt += delta;
    if (d.gapUntil) d.gapUntil += delta;
    for (const r of d.refugees ?? []) r.turnAt += delta;
    for (const a of s.armed) if (a.armedAt) a.armedAt += delta;
    for (const k of Object.keys(s.lastShot)) s.lastShot[Number(k)] += delta;
    for (const k of Object.keys(s.hmgLastAt)) s.hmgLastAt[Number(k)] += delta;
    if (this.breakRadioAt) this.breakRadioAt += delta;
    // The parked convoy is a nav blocker; the live ones come from the entities restored with the snapshot.
    if (s.phase !== 'convoy') {
      this.parkNav(true);
      this.clearance.parkRoutines();
    }
    // The perimeter and the convoy gate follow the phase (the barriers themselves come back with the snapshot).
    if (s.barkAt) s.barkAt += delta;
    for (let i = 0; i < s.edgeNext.length; i++) if (s.edgeNext[i]) s.edgeNext[i] += delta;
    if (s.perimeterAt) s.perimeterAt += delta;
    const camp = s.phase === 'plaza' || s.phase === 'war';
    this.gateNav(camp);
    this.perimeter(this.s.phase === 'war');
    this.gateOpenAt = 0;
    if (!camp)
      for (const id of s.gateIds) {
        const e = this.world.entities.get(id);
        if (e) e.hidden = true;
      }
    this.reserveSlots();
    const fuel = this.world.entities.get(s.fuelId);
    this.spectacle.reserveFuelTruck(!!fuel && !fuel.hidden);
    // A collapse retry restores the escape window; shared Respawn places the courier at its checkpoint anchor.
    if (s.phase === 'collapse') this.escapeWindow(this.world.entities.get(1)!.survivor!.checkpoint);
  }
}
void l4Anchors;
