import { breachLeg, flankTarget, setBreachLeg, sirenLured } from './actorState';
import { churchArrival, walkChurch } from './war/church';
import { onBeat } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import { alphaTypeFor } from '../../data/alphaTypes';
import { level4Rules } from './rules';
import { firstStepM } from '../../sim/ai/SpawnDirector';
import type { InfectedSystem } from '../../sim/ai/infected/InfectedSystem';
import type { Combat } from '../../sim/combat/Combat';
import { infectedDef } from '../../data/infected';
import { survivor } from '../../data/survivor';
import type { L4BreachSide } from './perimeter';
import {
  l4,
  l4ArrivalRoster,
  l4InfectedArchetypes,
  l4InfectedLooks,
  l4FirefighterLooks,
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
import { L4ConvoyClearance } from './L4ConvoyClearance';
import { respawnRule } from '../../sim/missions/Respawn';
import { blockerIds, gunfireEventBase } from './ids';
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
import { issuing, updateIssue } from './war/issue';
import { spawnConvoy, spawnCars, ride, convoySound, parkNav, finishRide } from './war/convoy';
import { spawnPeople, spawnSoldiers, issueGun, turn, engageAll, configureRefuges } from './war/population';
import { perimeter, gateNav, openGate } from './war/perimeter';
import { spawnOpening, takeKey, armSiren, soundSiren, updateSiren, clearSirenRing } from './war/opening';
import { updateSquad } from './war/squad';
import { followBreachHorde, nativeJoinsRetreat, alphaJoinsRetreat } from './war/retreat';
import { streetReserve, reserveSlots, retireIdleForCollapse, spawnRoom, spawnHeadroom, emergenceRoom, alphas, waves } from './war/waves';
import { insideRing, escapeWindow, outsidePerimeter } from './war/line';
import { burnCars, populateCollapse, emergeCollapse, descend, bar, cellarUpdate } from './war/collapse';

export const NAV_CONVOY = blockerIds.navConvoy,
  NAV_GATE = blockerIds.navGate;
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
  issueAt: 0,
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
      openBreach: side => this.openBreach(side),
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
  /** The convoy ride holds the courier's input while she is seated. */
  story(): StoryShot | null {
    const s = this.mission.state.l4;
    if (s?.seated) return storyBeat('l4-convoy-ride');
    return s && issuing(s) ? storyBeat('l4-hand-over') : null;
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
    for (const id of this.s.squadIds ?? []) {
      const e = this.world.entities.get(id);
      if (this.human(e)) out.push(e!);
    }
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
      .map(id => ({ id, exit: true as const, ...this.anchor(id) }));
    // PO 10-13: at the alarm the people "panik and try to hide": the shop and house doors are refuges as well as the street edges.
    const refuges = [...edges, ...this.doors().map(d => ({ id: d.name, x: d.x, z: d.z }))];
    const outbreak = world.systems.npcs.civilians.outbreak ?? new Outbreak(world, { refuges });
    world.systems.npcs.civilians.outbreak = outbreak;
    // PO #119 camp shelters stay as refuges beside the street ones (PO 2026-12-16: no wall, every refuge is reachable).
    for (const [k, [x, z]] of l4.campShelters.entries())
      if (!outbreak.refuges.some(r => r.id === `refuge-door-camp-${k + 1}`))
        outbreak.refuges.push({ id: `refuge-door-camp-${k + 1}`, x, z });
    configureRefuges(outbreak, world);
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
    spawnOpening(this);
    this.clearance.install();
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

  // ---------------------------------------------------------------------------------------------------------- breach sites
  /** PO 2026-12-16: no wall any more. A breach site "opens" when its Alpha arrives there (it roars the horde in), which keeps the
   * authored pressure timing (`perimeterPressure` follows open sites). */
  breachOpen(side: L4BreachSide): boolean {
    return !!this.s.breaches?.[side]?.openAt;
  }
  /** The Alpha reached its breach site: the beat (radio) and the site's pressure cohorts start. */
  openBreach(side: L4BreachSide): void {
    const s = this.s;
    if (s.phase !== 'war') return;
    const breaches = (s.breaches ??= {}),
      b = (breaches[side] ??= { announcedAt: 0, openAt: 0 });
    if (b.openAt) return;
    b.openAt = this.world.tick;
    b.arrivals = 0;
    s.perimeterAt = this.world.tick;
    this.mission.radio(`L4.breach-${side}`);
  }
  /** An Alpha is on its way to a breach site: the radio line and its roar (heard off screen). */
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
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  completed(id: string): void {
    if (!this.mission.state.l4) return;
    if (id === 'ride' && this.s.phase === 'convoy') finishRide(this);
    if (id === 'quartermaster') issueGun(this);
    if (id === 'key') takeKey(this);
    if (id === 'siren') soundSiren(this, () => this.lineBreak('siren'));
    if (id === 'hide') descend(this);
    if (id === 'bar') bar(this);
  }
  /** One infected during the retreat: distant groups and Alphas finish the battle with the army. After the siren, bodies near
   * the courier pick the nearest sensed threat through the shared target choice (L4 senses and target bias) instead of the
   * old blanket courier hold. */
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
    // PO 2026-12-16: the siren owns its lured bodies until the lure ends.
    if (streetArrivals.has(e.id) || sirenLured(e)) return;
    // A broken fallback line is still the hold: its breach cohorts keep
    // pressing the courier until "Fall back!" opens the escape phase.
    if (this.s.phase === 'war' && this.s.origin[e.id] >= l4Emergence.length) return;
    const nearCourier = dist(e.transform, player.transform) <= l4.opening.threat.armyJoinM;
    if (
      e.archetype === 'infected.alpha' &&
      e.health.current > 0 &&
      !e.hidden &&
      !e.infected?.specialAttack &&
      !nearCourier &&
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
      (!nearCourier || (flankTarget(e) ?? b.heardTargetId ?? 0) > 1) &&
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
      (e.infected?.scripted && !breachLeg(e)) ||
      (nearCourier && (!brain.focusId || brain.focusId === 1)) ||
      !onBeat(keyed(e), tick, 60) ||
      brain.mode === 'bite' ||
      e.infected?.state === 'attack'
    )
      return;
    // Keep following a retreating defender after crossing the perimeter.
    // Completing an earlier approach must not freeze the target outside.
    if (breachLeg(e)) {
      if (e.infected) delete e.infected.scripted;
      setBreachLeg(e, undefined);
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
  /** Keep each wave on its street, rounding the nearest corner when its mouth is exposed. */
  arrival(at: Point, archetype: string, accepts?: (p: Point) => boolean): Point | undefined {
    const ai = this.infected,
      radius = infectedDef(archetype).radius;
    return findClear(at, { from: 0, to: 42, step: 1.5, rays: 24 }, p =>
      (!accepts || accepts(p)) && outsidePerimeter(p) && ai.nav.clear(p.x, p.z, radius) &&
      !ai.active.some(e => !e.hidden && dist(e.transform, p) < radius + (e.combat?.radius ?? 0.4)) &&
      ai.director.unseen(archetype, p, firstStepM),
    );
  }
  /** Use the ends of the shopping rows. Starting behind the long west
   * block costs a full circuit before a group can join the fight. */
  private approach(at: Point, archetype: string, breach: boolean, flank: boolean): Point | undefined {
    const ai = this.infected,
      radius = infectedDef(archetype).radius,
      player = this.world.entities.get(1)!.transform;
    const corners = flank ? [{ x: 10, z: 10 }, { x: 10, z: 26 }] : [
      { x: -42.4, z: -8.48 }, { x: -42.4, z: 3.1 }, { x: -39, z: -8.5 },
      { x: -45, z: -23 }, { x: -39, z: -27 }, { x: -21, z: -26 }, { x: -18, z: -35 },
      { x: 6, z: -5 }, { x: 6, z: 2.8 }, { x: 10, z: -7 }, { x: 10, z: 1 }, { x: 10, z: 10 },
      { x: 10, z: 26 }, { x: 10, z: 32 }, { x: 4, z: 40 }, { x: -47, z: 37 },
    ];
    // Only the southern street waves stage for the siren. The first three at
    // a breach and the west flank still need a short route to the courier.
    const target = !breach && at.x >= l4.perimeter.x0 && this.s.wave >= 2 && !this.s.sirenAt && at.z > 0 ? this.anchor('l4-siren') : player;
    const cost = (p: Point) => (flank ? dist(player, p) : dist(target, p) + 0.5 * dist(at, p));
    for (const corner of corners.sort((a, b) => cost(a) - cost(b))) {
      const spot = findClear(corner, { from: 0, to: 3, step: 1, rays: 12 }, p =>
        dist(player, p) >= 18 && ai.nav.clear(p.x, p.z, radius) &&
        !ai.active.some(e => !e.hidden && dist(e.transform, p) < radius + (e.combat?.radius ?? 0.4)) &&
        ai.director.covered(p),
      );
      if (spot) return spot;
    }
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
    if (!spawnRoom(this, characterReserve) || !emergenceRoom(this, push, headroom, reservedSlot, authored)) return 0;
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
    // Once she leaves the quartermaster, bring reinforcements around the
    // opposite row of shops instead of trailing her from the church.
    const player = world.entities.get(1)!,
      velocity = player.survivor!.velocity,
      quartermaster = this.anchor('l4-quartermaster'),
      holding = this.s.phase === 'war' && !this.mission.state.states['siren-armed'],
      flank =
        holding && !reservedSlot && !this.s.alarmPending &&
        dHypot(velocity.x, velocity.z) > 0.2 && dist(player.transform, quartermaster) > quartermaster.radius;
    // Once the siren is ready, keep the church for the west flank.
    if (!flank && this.s.phase === 'war' && archetype !== 'infected.alpha' && (holding || at.x < l4.perimeter.x0)) {
      const id = churchArrival(this, archetype);
      if (id) return id;
    }
    const corner = this.s.phase === 'war' ? this.approach(at, archetype, reservedSlot, flank) : undefined;
    const arrival = corner ?? this.arrival(at, archetype);
    if (!arrival) return 0;
    at = arrival;
    const lead = archetype === 'infected.alpha';
    const id = lead
        ? ai.spawn(archetype, at, { state: 'idle', alphaType: alphaTypeFor(level4Rules.infected.alphaMix, seed), yaw: -Math.PI / 2 })
        : ai.spawn(archetype, at),
      e = world.entities.get(id)!;
    if (lead && e.combat) e.combat.allyResist = l4.alphas.allyResist;
    // Admission can shift around another body. Validate the admitted pose too,
    // before it is drawn, and retain the caller's quota if that shift exposed it.
    if (corner ? !ai.director.covered(e.transform) : !ai.director.unseen(archetype, e.transform, firstStepM)) {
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
  private lineBreak(cause: 'time' | 'beats' | 'forced' | 'siren'): void {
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
    // PO 2026-12-16 ("when I walk to the cellar, there are zero zombies"): no escape gap any more; the siren's lure is the opening.
    this.pending.gateOpenAt = tick + ticks(0.4);
    this.spectacle.withdrawHeli();
    this.spectacle.detonateFuelTruck();
    this.spectacle.fires();
    // The siren line itself calls the fall back (PO 2026-12-17: a second line on the same tick replaced it before anyone read it).
    if (cause !== 'siren') this.mission.radio('L4.fallback');
    s.director.burnAt = tick + ticks(1);
    populateCollapse(this);
    s.pockets = l4Pockets.map((_, i) => i);
    if (!this.mission.state.states['line-broken']) this.mission.setState('line-broken', true);
    // The siren calls the fall back: the run to the cellar starts at the town hall. A fall back before the siren keeps the courier's
    // waypoint runs; she respawns at the nearest safe post behind the convoy.
    if (cause === 'siren') this.mission.requestCheckpoint('line-break', this.snap(this.anchor('l4-siren'), 0.35));
    else this.campCheckpoint('line-break', 3);
    this.pending.breakRadio = cause === 'siren' ? 'L4.break' : 'L4.break-early';
    this.pending.breakRadioAt = tick + ticks(3);
  }
  /** Line-break follow-ups outside the mission snapshot (the break radio, the delayed gate opening): fresh at
   * construction and on every retry (a pending one belongs to the discarded timeline). */
  private pending = freshPending();
  /** Record the nearest safe camp post behind the surviving line without moving the courier. */
  campCheckpoint(id: string, line: number): void {
    const player = this.world.entities.get(1)!.transform;
    const threats = this.infected.active.filter(e => !e.corpse && (e.health.current > 0 || e.infected!.recoverAt >= 0));
    // While the siren is armed and unrung a death respawns on the camp side of the control (a short run), not at the camp 30 m away.
    const toSiren = this.mission.state.states['siren-armed'] && !this.s.sirenAt && this.s.phase === 'war',
      spots = toSiren ? l4.opening.runPosts : l4.director.checkpoints[Math.min(line, l4.director.checkpoints.length - 1)];
    const posts = spots.map(([x, z]) => {
      const at = this.snap({ x, z }, 0.35);
      return { at, clearance: Math.min(...threats.map(e => dist(e.transform, at))) };
    });
    // A geometrically clear post may already be overrun. Reach the nearest safe post behind the surviving line;
    // if every post is threatened, use the one with the most room instead of anchoring in the nearest crowd.
    const safe = posts.filter(p => p.clearance >= respawnRule.clearM);
    if (safe.length) safe.sort((a, b) => dist(a.at, player) - dist(b.at, player));
    else posts.sort((a, b) => b.clearance - a.clearance || dist(a.at, player) - dist(b.at, player));
    // The clearest siren-run post when several are safe (the nearest-to-courier order would pick the one the horde stands on).
    if (toSiren && safe.length) safe.sort((a, b) => b.clearance - a.clearance);
    this.mission.requestCheckpoint(id, (safe[0] ?? posts[0]).at);
  }

  // ---------------------------------------------------------------------------------------------------------- events
  private gunshot(sourceId: number, at: Point, radius: number): void {
    const s = this.mission.state.l4,
      world = this.world;
    if (!s || !world.systems.infected) return;
    emitGunfire(world, s.lastShot, sourceId, at, { idBase: gunfireEventBase, radius, minGapS: 0.5, holdS: 6 });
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
    else if (s.soldierIds.includes(sourceId) || s.squadIds?.includes(sourceId)) k.soldiers++;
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
    if (s.phase === 'convoy') {
      if (tick === s.rideAt + ticks(l4.calm.welcomeAtS)) this.mission.radio('L4.welcome');
      ride(this);
    }
    convoySound(this, tick);
    if (s.phase === 'plaza') {
      if (s.gunAt && tick >= s.turnDueAt) turn(this);
      else updateIssue(this);
    }
    if (s.phase === 'war' || s.phase === 'collapse' || s.phase === 'cellar' || s.phase === 'done') {
      if ((s.phase === 'war' || s.phase === 'collapse') && tick % 10 === 0) this.director.releaseCutOff();
      walkChurch(this);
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
          this.mission.radio(this.pending.breakRadio);
        }
        if (this.pending.gateOpenAt && tick >= this.pending.gateOpenAt) {
          this.pending.gateOpenAt = 0;
          openGate(this);
        }
        if (s.director.burnAt && tick >= s.director.burnAt) burnCars(this);
      }
      if (s.phase === 'collapse') retireIdleForCollapse(this);
      if (tick % 10 === 0) armSiren(this);
      updateSiren(this);
      clearSirenRing(this);
      updateSquad(this);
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
    this.clearance.publish();
    // The parked convoy is a nav blocker; the live ones come from the entities restored with the snapshot.
    if (s.phase !== 'convoy') {
      parkNav(this, true);
      this.clearance.parkRoutines();
    }
    // The perimeter and the convoy gate follow the phase (the barriers themselves come back with the snapshot).
    const camp = s.phase === 'plaza' || s.phase === 'war';
    gateNav(this, camp);
    // Checkpoints saved before the wall was removed may still hold wall segments: clear them.
    perimeter(this);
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
function freshPending() {
  return { breakRadioAt: 0, breakRadio: 'L4.break', gateOpenAt: 0 };
}

/** Test-only seam: the same LevelFourWar typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelFourWar) =>
  target as unknown as {
    director: LevelFourWar['director'];
    checkLineBreak: LevelFourWar['checkLineBreak'];
    lineBreak: LevelFourWar['lineBreak'];
  };
