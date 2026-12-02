import { onBeat } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import { alphaTypeFor } from '../../data/alphaTypes';
import { level4Rules } from './rules';
import type { InfectedSystem } from '../../sim/ai/infected/InfectedSystem';
import type { Combat } from '../../sim/combat/Combat';
import { survivor } from '../../data/survivor';
import { l4Breaches, l4BreachSite, type L4BreachSide } from './perimeter';
import {
  l4,
  l4ArrivalRoster,
  l4InfectedArchetypes,
  l4InfectedLooks,
  l4FirefighterLooks,
  l4Anchors,
  l4CellarDistance,
  l4EncounterRoster,
  l4EncounterDraw,
  l4Emergence,
  l4Pockets,
  l4Route,
  l4ConvoyStations,
  type L4Weapon,
} from './data';
import { balancedCrowdModel } from '../../data/crowdAppearance';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { L4Spectacle } from './L4Spectacle';
import { convoyFootprint, L4ConvoyClearance } from './L4ConvoyClearance';
import { respawnRule } from '../../sim/missions/Respawn';
import { L4Collapse, freshDirector } from './L4Collapse';
import type { Mission } from '../../sim/missions/Mission';
import type { L4State } from './state';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import { dist, ticks } from '../../core/maths';
import { emitGunfire, spawnMedkits } from '../../sim/missions/kit/props';
import { derivePopulationPolicy, type LevelWorldFlags } from '../../sim/level/worldFlags';
import { storyBeat, type StoryShot } from '../../sim/missions/story';
import { dHypot } from '../../core/deterministicMath';
import { steerRoute } from '../../sim/steering/steer';
import { findClear } from '../../core/findClear';
import { spawnConvoy, playerBus, spawnCars, ride, convoySound, parkNav, finishRide } from './war/convoy';
import { spawnPeople, spawnSoldiers, issueGun, turn, engageAll } from './war/population';
import { perimeter, wallSegment, wallBroken, funnel, gateNav, openGate, perimeterBark } from './war/perimeter';
import { followBreachHorde, nativeJoinsRetreat, alphaJoinsRetreat } from './war/retreat';
import { streetReserve, reserveSlots, retireIdleForCollapse, spawnRoom, spawnHeadroom, emergenceRoom, alphas, waves } from './war/waves';
import { insideRing, escapeWindow, inGap, outsidePerimeter, clearGap } from './war/line';
import { burnCars, populateCollapse, emergeCollapse, descend, bar, cellarUpdate } from './war/collapse';

export const NAV_CONVOY = 900_500,
  NAV_GATE = 900_520;
export const WEAPONS: readonly L4Weapon[] = [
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
  readonly route = l4Route();
  readonly stations = l4ConvoyStations(this.route.length);
  readonly clearance: L4ConvoyClearance;
  readonly spectacle: L4Spectacle;
  readonly director: L4Collapse;
  readonly infected: InfectedSystem;
  readonly combat: Combat;
  constructor(readonly mission: Mission) {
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
      snap: (p, r) => this.snap(p, r),
      emerge: (p, push) => this.emerge(p, push),
      human: e => this.human(e),
      insideRing: p => insideRing(p),
      doors: () => this.doors(),
      fallBack: () => this.lineBreak('beats'),
      breachOpen: side => this.breachOpen(side),
      breachSegments: side =>
        l4Breaches[side].segments.map(i => wallSegment(this, i)).filter((e): e is EntitySnapshot => !!e?.barricade?.intact),
      announceBreach: (side, id) => this.announceBreach(side, id),
    });
  }
  get s(): L4State {
    return this.mission.state.l4!;
  }
  get world() {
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
      steerRoute(nav, p, next, this.cellarGuide, survivor.radius, next, 3000);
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
  anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  outbreak(): Outbreak {
    return this.world.systems.npcs!.civilians.outbreak!;
  }
  /** PO 2026-11-30 (binding): "Low and high should not make any difference to the gameplay." L4 plays the one (former high-tier) war
   * on both quality tiers; the tier only changes rendering. Kept as a getter so the old tier branches read as one path. */
  /** The convoy ride holds the courier's input while she is seated. */
  story(): StoryShot | null {
    return this.mission.state.l4?.seated ? storyBeat('l4-convoy-ride') : null;
  }
  /** The war caps (L4-04 amendment: a tier may exclude recovering bodies from its living cap, get-ups stay bounded by
   * admission). */
  worldFlags(): LevelWorldFlags {
    return {
      population: {
        levelCap: l4.war.caps.infected,
        strict: true,
        downedExcluded: l4.war.caps.downedExcluded,
      },
    };
  }
  /** Legacy convoy riders have an explicit owner in the existing seated/roster state. */
  passengerHull(e: EntitySnapshot): number | undefined {
    const s = this.mission.state.l4;
    if (!s?.seated || !e.hidden || e.pendingAdmission || !(e.id === 1 || e.companion || s.evacueeIds.includes(e.id))) return undefined;
    return s.convoyIds[playerBus()];
  }
  /** The shared admission/contact owner preserves the convoy's existing posed clearance. */
  clearOfMovingVehicles(at: Point, e: EntitySnapshot, radius: number): boolean {
    if (e.passengerOf !== undefined || e.attachedTo !== undefined || this.passengerHull(e) !== undefined) return true;
    return !this.clearance.overlaps(at, Math.max(radius, convoyFootprint(e)));
  }
  snap(p: Point, r = 0.4): Point {
    const nav = this.infected.nav;
    return findClear(p, { from: 0, to: 6, step: 0.5 }, q => nav.clear(q.x, q.z, Math.max(r, 0.36))) ?? { x: p.x, z: p.z };
  }
  private doors(): { name: string; x: number; z: number }[] {
    return Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('refuge-door-'))
      .map(name => ({ name, ...this.anchor(name) }));
  }
  human(e: EntitySnapshot | undefined): boolean {
    return !!e && e.health.current > 0 && !!e.civilian && !e.infection && e.civilian.state !== 'finished' && !e.hidden;
  }
  liveSoldiers(): EntitySnapshot[] {
    return this.s.soldierIds.map(id => this.world.entities.get(id)).filter((e): e is EntitySnapshot => this.human(e));
  }
  allyEntities(): EntitySnapshot[] {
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
    if (!world.systems.infected || !world.systems.npcs) return;
    const edges = Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('edge-in-'))
      .map(id => ({ id, ...this.anchor(id) }));
    // PO 10-13: at the alarm the people "panik and try to hide": the shop and house doors are refuges as well as the street edges.
    const refuges = [...edges, ...this.doors().map(d => ({ id: d.name, x: d.x, z: d.z }))];
    const outbreak = world.systems.npcs.civilians.outbreak ?? new Outbreak(world, { refuges });
    world.systems.npcs.civilians.outbreak = outbreak;
    // PO #119 ("Why are all peds here?"): the solid perimeter cuts the camp off from every street refuge, so panicking civilians inside it
    // ran at the wall and piled up with the soldiers. During the war they only flee to shelter spots inside the camp (spread by refugeSpot).
    const per = l4.perimeter,
      within = (p: Point) => p.x > per.x0 && p.x < per.x1 && p.z > per.z0 && p.z < per.z1;
    for (const [k, [x, z]] of l4.campShelters.entries())
      if (!outbreak.refuges.some(r => r.id === `refuge-door-camp-${k + 1}`))
        outbreak.refuges.push({ id: `refuge-door-camp-${k + 1}`, x, z });
    outbreak.options.reachable = (from, r) => this.s.phase !== 'war' || within(from) === within(r);
    derivePopulationPolicy(world);
    reserveSlots(this);
    world.systems.npcs.setAmbient(0);
    // L4-default progression (bat, axe, handgun) unless a campaign load already applied its racks.
    if (!world.systems.progression || !world.entities.get(1)!.weapons)
      world.systems.combat?.setLoadout(['weapon.fire-axe', 'weapon.bat'], ['weapon.handgun', 'weapon.kick']);
    world.systems.combat?.withholdPickups(l4.machineGun.id);
    spawnConvoy(this);
    spawnPeople(this);
    spawnSoldiers(this);
    spawnCars(this);
    spawnMedkits(this.world, l4.medkits, (p, r) => this.snap(p, r), this.s.medkitIds);
    this.spectacle.spawnFuelTruck();
    this.clearance.install();
    // PO 10-23: the wall is the front. A segment breaks only by logged E26 damage; its body/nav blockers go and the horde floods in.
    world.events.on('barricade.broken', e => {
      if (e.type === 'barricade.broken' && e.groupId === 'l4-wall') wallBroken(this, e.slotId);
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
    world.systems.infected.nav.forPlayer(survivor.radius + 0.02, 0.25);
  }
  alarmInfected(): number {
    return l4.calm.alarmInfected;
  }

  // ---------------------------------------------------------------------------------------------------------- the perimeter (PO 10-13)
  fence: number[] = [];
  fenceWorld: object | null = null;
  readonly wallIds: number[] = [];
  /** Some segment of this breach site is down (infected can path through it). */
  breachOpen(side: L4BreachSide): boolean {
    return l4Breaches[side].segments.some(i => {
      const e = wallSegment(this, i);
      return !!e && !e.barricade?.intact;
    });
  }
  /**
   * The wall's walkable layout gap can sit off a breach site's centre (the west site's clear band lies between
   * the fallen rail and the church frontage). Scan the site span for the nearest outside/inside shoulder pair
   * on clear ground whose straight line crosses it, so the low tier's inside leg steers straight through the
   * actual gap instead of queueing every body on the shared per-tick route budget behind the full horde
   * (a starved leg stands at the rail; see the l4-contact routing oracle).
   */
  breachMouth(side: L4BreachSide): { outer: { x: number; z: number }; inner: { x: number; z: number } } {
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
            if (outsidePerimeter(inner) || !outsidePerimeter(outer) || !nav.visible(outer, inner, 0.45)) continue;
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
  /** Walk along the rail to an actual landing between parked hulls (a stuck vault approach picks another one, else drops it). */
  vaultApproach(
    e: EntitySnapshot,
    wall: NonNullable<ReturnType<typeof wallSegment>>,
    intactWalls: ReturnType<typeof wallSegment>[],
    stuck: boolean,
  ): void {
    const b = e.infected!;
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
    if (!Object.values(breaches).some(x => x && x.openAt)) this.mission.setMarker(`l4-breach-${side}`);
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  completed(id: string): void {
    if (!this.mission.state.l4) return;
    if (id === 'ride' && this.s.phase === 'convoy') finishRide(this);
    if (id === 'quartermaster') issueGun(this);
    if (id === 'hold' && this.s.phase === 'war') this.lineBreak('forced');
    if (id === 'hide') descend(this);
    if (id === 'bar') bar(this);
  }
  /** One infected during the retreat: Alphas finish the battle with the army; distant groups pursue it, close ones stay with the courier. */
  retreatPursuer(
    e: EntitySnapshot,
    soldiers: EntitySnapshot[],
    assigned: Map<number, number>,
    streetArrivals: Set<number>,
    player: EntitySnapshot,
  ): void {
    const { world } = this.mission,
      tick = world.tick,
      ai = this.infected;
    if (streetArrivals.has(e.id)) return;
    // A broken fallback line is still the hold: its breach cohorts keep
    // pressing the courier until "Fall back!" opens the escape phase.
    if (this.s.phase === 'war' && this.s.origin[e.id] >= l4Emergence.length) return;
    if (
      e.archetype === 'infected.alpha' &&
      e.health.current > 0 &&
      !e.hidden &&
      !e.infected?.specialAttack &&
      dist(e.transform, player.transform) > l4.director.escape.nearM &&
      onBeat(keyed(e), tick, 60)
    ) {
      alphaJoinsRetreat(this, e, soldiers);
      return;
    }
    const b = e.infected!,
      brain = b.human;
    if (
      !brain &&
      e.archetype !== 'infected.alpha' &&
      e.health.current > 0 &&
      !e.hidden &&
      !e.emerging &&
      !b.specialAttack &&
      b.grabUntil <= tick &&
      b.state !== 'attack' &&
      (dist(e.transform, player.transform) > l4.director.escape.nearM || (b.flankTarget ?? b.heardTargetId ?? 0) > 1) &&
      onBeat(keyed(e), tick, 60)
    ) {
      nativeJoinsRetreat(this, e, soldiers, assigned);
      return;
    }
    if (
      !brain ||
      e.health.current <= 0 ||
      e.hidden ||
      e.emerging ||
      (e.infected?.scripted && !e.infected.breachApproach) ||
      (dist(e.transform, player.transform) <= l4.director.escape.nearM && (!brain.focusId || brain.focusId === 1)) ||
      !onBeat(keyed(e), tick, 60) ||
      brain.mode === 'bite' ||
      e.infected?.state === 'attack'
    )
      return;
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
      !current || (assigned.get(current.id) ?? 0) > 12 ? targets.find(soldier => (assigned.get(soldier.id) ?? 0) < 8) : undefined;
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
      return;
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
  sharedRoom(): number {
    const ai = this.infected;
    const keep = Math.max(0, spawnHeadroom() - streetReserve(this));
    return ai.population.room('ordinary', { cap: Math.floor(ai.population.cap * this.director.aliveShare()) - keep });
  }
  emerge(
    at: Point,
    push = false,
    headroom: number = spawnHeadroom(),
    reservedSlot = false,
    roster: readonly string[] = l4InfectedArchetypes,
    authored = false,
  ): number {
    const { world } = this.mission,
      ai = this.infected;
    // Every authored pressure path shares this guard, including collapse-director flanks.
    if (!outsidePerimeter(at)) return 0;
    // Scripted mouths must respect the same view rule as ordinary requests.
    // Callers keep their pending count when no source is safe, so the group is
    // retried at a later eligible mouth instead of being dropped.
    if (!(ai.director.offscreen(at) || ai.director.occluded(at))) return 0;
    // A reserved breach arrival consumes one character-cap reservation too;
    // otherwise the director slot is available but the parallel character
    // guard still holds it back.
    const characterReserve = Math.max(0, ai.population.reserved - (reservedSlot ? 1 : 0));
    if (!spawnRoom(this, characterReserve) || !emergenceRoom(this, push, headroom, reservedSlot, authored) || inGap(this, at)) return 0;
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
        ? ai.spawn(archetype, at, { state: 'idle', alphaType: alphaTypeFor(level4Rules.infected.alphaMix, seed), yaw: -Math.PI / 2 })
        : ai.spawn(archetype, at),
      e = world.entities.get(id)!;
    if (lead && e.combat) e.combat.allyResist = l4.alphas.allyResist;
    // Admission can shift around another body. Validate the admitted pose too,
    // before it is drawn, and retain the caller's quota if that shift exposed it.
    if (!(ai.director.offscreen(e.transform) || ai.director.occluded(e.transform))) {
      ai.release(e);
      return 0;
    }
    if (!outsidePerimeter(e.transform)) {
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
  /** The line breaks when the collapse director has taken all three lines (`beats`), at the latest `defenseS` after the turn. */
  private checkLineBreak(): void {
    const { world } = this.mission,
      s = this.s;
    engageAll(this);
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
      if (!e || !b || (e.health.current <= 0 && (b.recoverAt ?? -1) < 0) || e.hidden || !outsidePerimeter(e.transform)) continue;
      delete b.scripted;
      job.stage = 'done';
    }
    s.killsAtBreak =
      s.kills.player + s.kills.soldiers + s.kills.armedCivilians + s.kills.unarmedCivilians + s.kills.heli + s.kills.tank + s.kills.other;
    s.infectedAtBreak = this.infected.active.filter(e => e.health.current > 0).length;
    s.soldiersAtBreak = this.liveSoldiers().length;
    world.events.emit({ type: 'l4.lineBreaks', tick, cause });
    // The gate opens a moment later (the fuel-truck chain lands on this tick; l4-po-round perf: the break frame peaked at 54 ms).
    this.pending.gateOpenAt = tick + ticks(0.4);
    escapeWindow(this);
    this.spectacle.withdrawHeli();
    this.spectacle.detonateFuelTruck();
    this.spectacle.fires();
    this.mission.radio('L4.fallback');
    s.director.burnAt = tick + ticks(1);
    populateCollapse(this);
    s.pockets = l4Pockets.map((_, i) => i);
    if (!this.mission.state.states['line-broken']) this.mission.setState('line-broken', true);
    const [x, z] = l4.director.escape.checkpoint;
    this.mission.requestCheckpoint('line-break', this.snap({ x, z }, 0.35));
    this.pending.breakRadioAt = tick + ticks(3);
  }
  /** Line-break follow-ups outside the mission snapshot (the break radio, the delayed gate opening): fresh at
   * construction and on every retry (a pending one belongs to the discarded timeline). */
  private pending = freshPending();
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

  // ---------------------------------------------------------------------------------------------------------- events
  private gunshot(sourceId: number, at: Point, radius: number): void {
    const s = this.mission.state.l4,
      world = this.world;
    if (!s || !world.systems.infected) return;
    emitGunfire(world, s.lastShot, sourceId, at, { idBase: 400_000, radius, minGapS: 0.5, holdS: 6 });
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
    reserveSlots(this);
    if (s.phase === 'convoy') ride(this);
    convoySound(this, tick);
    if (s.phase === 'war' && tick % 10 === 0) {
      if (!this.fence.length) perimeter(this, true);
      perimeterBark(this);
    }
    // Exterior breach legs must finish after the defense falls as well.
    if (((s.phase === 'war' && this.fence.length) || s.phase === 'collapse') && tick % 15 === 7) funnel(this);
    if (s.phase === 'plaza') {
      if (tick === s.arrivedAt + ticks(l4.calm.welcomeAtS)) this.mission.radio('L4.welcome');
      if (s.gunAt && tick >= s.turnDueAt) turn(this);
    }
    if (s.phase === 'war' || s.phase === 'collapse' || s.phase === 'cellar' || s.phase === 'done') {
      if ((s.phase === 'war' || s.phase === 'collapse') && tick % 10 === 0) this.director.releaseCutOff();
      alphas(this);
      waves(this);
      if (s.phase === 'war' || s.phase === 'collapse') followBreachHorde(this);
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
          ].some(([x, z]) => dHypot(player.transform.x - x, player.transform.z - z) < 5)
        ) {
          this.mission.requestCheckpoint('line-break');
        }
        emergeCollapse(this);
        if (this.pending.breakRadioAt && tick >= this.pending.breakRadioAt) {
          this.pending.breakRadioAt = 0;
          this.mission.radio('L4.break');
        }
        if (this.pending.gateOpenAt && tick >= this.pending.gateOpenAt) {
          this.pending.gateOpenAt = 0;
          openGate(this);
        }
        if (s.director.burnAt && tick >= s.director.burnAt) burnCars(this);
      }
      if (s.phase === 'collapse') retireIdleForCollapse(this);
      if (tick % 20 === 0) clearGap(this);
      if (s.phase === 'cellar') cellarUpdate(this);
    }
  }

  /** Cheat/test path (`completeObjective` in a gap without an active objective): the first turn comes now. */
  advance(): boolean {
    const s = this.mission.state.l4;
    if (!s) return false;
    if (s.phase === 'plaza') {
      turn(this);
      return true;
    }
    return false;
  }
  /** War retries keep the live battlefield; escape retries reopen the reached escape window. */
  respawn(): void {
    if (this.s.phase === 'collapse') escapeWindow(this, this.world.entities.get(1)!.survivor!.checkpoint);
  }
  /** Checkpoint restore: shift the timeline. Entities (soldiers, convoy, tank, infected, pickups) come back from the snapshot. */
  restore(): void {
    const s = this.mission.state.l4;
    if (!s) return;
    this.pending = freshPending();
    // The parked convoy is a nav blocker; the live ones come from the entities restored with the snapshot.
    if (s.phase !== 'convoy') {
      parkNav(this, true);
      this.clearance.parkRoutines();
    }
    // The perimeter and the convoy gate follow the phase (the barriers themselves come back with the snapshot).
    const camp = s.phase === 'plaza' || s.phase === 'war';
    gateNav(this, camp);
    perimeter(this, this.s.phase === 'war');
    if (!camp)
      for (const id of s.gateIds) {
        const e = this.world.entities.get(id);
        if (e) e.hidden = true;
      }
    reserveSlots(this);
    const fuel = this.world.entities.get(s.fuelId);
    this.spectacle.reserveFuelTruck(!!fuel && !fuel.hidden);
    // A collapse retry restores the escape window; shared Respawn places the courier at its checkpoint anchor.
    if (s.phase === 'collapse') escapeWindow(this, this.world.entities.get(1)!.survivor!.checkpoint);
  }
}
void l4Anchors;

function freshPending() {
  return { breakRadioAt: 0, gateOpenAt: 0 };
}

/** Test-only seam: the same LevelFourWar typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelFourWar) =>
  target as unknown as {
    director: LevelFourWar['director'];
    fence: LevelFourWar['fence'];
    checkLineBreak: LevelFourWar['checkLineBreak'];
    lineBreak: LevelFourWar['lineBreak'];
  };
