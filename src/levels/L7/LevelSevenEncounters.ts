import { readyCarriedAlly } from '../../sim/outbreak/Allies';
import { allyState } from '../../sim/npc/types';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import { l7Encounters, l7Rocket } from './data';
import { l7Corridor } from './corridor';
import { spawnMedkits } from '../../sim/missions/kit/props';
import { policeAllies } from '../../data/allyRoster';
import { infectedTraits } from '../../data/infected';
import { level7Rules } from './rules';
import { requireClearPoint } from '../../sim/missions/kit/placement';
import { formationSlot, leaderHeading } from '../../sim/followers/formations';
import type { FollowPlan } from '../../sim/followers/types';
import { missionControls } from '../../sim/missions/controls';
import { dist as distance } from '../../core/maths';
import { l7DepartureOf } from './services';
import { hiddenNear } from '../../sim/ai/hiddenWays';
import { applyPopulationPolicy, type PopulationPolicy } from '../../sim/level/worldFlags';
import { dAtan2 } from '../../core/deterministicMath';
import { tickFields } from '../../core/ticks';
import { raiseEscortAlarm, type EscortAlarmState } from '../../sim/npc/escortAlarm';
import {
  installStreetResidents,
  l7ScatterPoint,
  l7TrickleGapTicks,
  l7TrickleSize,
  peopleStreet,
  scatterOnNav,
  shuffleAbout,
  takeTurns,
  type StreetResidents,
} from './streetResidents';
import { arrivingSurvivors } from '../../sim/progression/Campaign';

export interface L7EncounterState {
  started: boolean;
  roster: { id: number; key: string; injured: boolean; status: 'following' | 'dead' | 'turned'; passed: boolean }[];
  arrivals: { id: number; group: number; alpha: boolean; tick: number; x: number; z: number; offscreen: boolean; safe: boolean }[];
  finalReady: boolean;
  passageReady: boolean;
  /** She has reached the edge of the town with her group: a death after it does not cost the whole run. */
  townEdge?: boolean;
  /** So many of the street packs have come through the rear yards to the bus, and when the next row does. */
  yards?: { came: number; next: number };
  waitAt: number;
  requestedGroups?: number[];
  /** Street packs still arriving in small groups round their junction (see l7ScatterPoint). */
  trickles?: { group: number; remaining: number; cluster: number; next: number; x: number; z: number }[];
  /** Who stands about in the first streets from the start and has not had his turn. */
  residents?: StreetResidents[];
  alarm?: EscortAlarmState;
}
/** Eighteen metres covers the three-column formation (corridor group check and straggler warnings). */
/** The concurrent cap (the budget halves levelCap for LOW, yielding the authored 100); get-ups hold their slot. */
export const l7Population: PopulationPolicy = { levelCap: l7Encounters.concurrentCap, strict: true };
const l7FollowerRangeM = 18;
/** L7-E1 owns population and physical group passage. Boarding/departure is owned by L7-E2. */
export class LevelSevenEncounters {
  state: L7EncounterState = { started: false, roster: [], arrivals: [], finalReady: false, passageReady: false, waitAt: 0 };
  private launcherId = 0;
  private prepared = false;
  private seen = new Set<string>();
  private readonly spawnRoute: number[] = [];
  constructor(
    private readonly world: SimWorld,
    private readonly carried?: readonly EntitySnapshot[],
  ) {
    installStreetResidents(world, () => this.state.residents);
    world.events.on('infected.attack', event => {
      if (event.type !== 'infected.attack') return;
      const follower = world.entities.get(event.targetId);
      if (follower && this.state.roster.some(r => r.id === follower.id && r.status === 'following') && this.behind(follower))
        this.warn(follower, 'attack');
    });
  }
  private launcher(): EntitySnapshot | undefined {
    if (!this.launcherId) {
      const pickup = [...this.world.entities.iterate()].find(
        item => item.pickup && 'actionId' in item.pickup && item.pickup.actionId === l7Rocket.action,
      );
      this.launcherId = pickup?.id ?? 0;
    }
    return this.launcherId ? this.world.entities.get(this.launcherId) : undefined;
  }
  /** r5-l7 (vqa58): "behind you" only for an evacuee who really is away from the courier's group (the 18 m corridor
   * group range) and off screen. A loss inside the column next to her is not a straggler, even off a close-zoom frame. */
  private behind(e: EntitySnapshot): boolean {
    const p = this.world.entities.get(1)!.transform;
    return distance(e.transform, p) > l7FollowerRangeM && !this.world.systems.infected!.director.inFrame(e.transform);
  }
  private warn(e: EntitySnapshot, kind: 'wait' | 'attack' | 'lost'): void {
    const text =
      kind === 'lost'
        ? 'Survivor lost behind you!'
        : kind === 'attack'
          ? 'Survivor under attack! Turn back!'
          : 'Wait for us! Stay with the group.';
    const result = raiseEscortAlarm(this.state.alarm, e, this.world.tick, 'l7', kind, text);
    if (!result) return;
    this.state.alarm = result.state;
    this.world.events.emit(result.event);
  }

  /** Called after campaign application; an explicit empty roster remains empty. */
  prepare(carried?: readonly EntitySnapshot[]): void {
    if (this.prepared) return;
    this.prepared = true;
    const w = this.world,
      ai = w.systems.infected!,
      population = ai.population;
    applyPopulationPolicy(population, l7Population);
    population.release('L7.downed');
    w.systems.npcs!.setAmbient(0);
    const outbreak = w.systems.npcs!.civilians.outbreak ?? new Outbreak(w, { refuges: [] });
    w.systems.npcs!.civilians.outbreak = outbreak;
    // Outbreak initialization can configure the shared director; the level owns its cap.
    applyPopulationPolicy(population, l7Population);
    const roster = carried ?? this.carried ?? arrivingSurvivors(w.systems.progression?.campaign);
    // Quality thins infected, never the community that escaped L6. Standalone
    // entries have the same 24-person shelter group on every quality/path.
    const count = roster?.length ?? 24;
    const leader = w.entities.get(1)!.transform;
    // Form behind the escape direction, not the courier's briefing pose
    // facing the launcher. Otherwise the whole party crosses itself on departure.
    const road = l7Encounters.streets[0],
      heading = leaderHeading(-dAtan2(road.z - leader.z, road.x - leader.x));
    // The launcher is three metres behind the courier along this heading.
    // Stage the column beyond its two-metre objective ring, with room for a body.
    const formation = { x: leader.x - heading.x * 3.5, z: leader.z - heading.z * 3.5 };
    for (let slot = 0; slot < count; slot++) {
      const source = roster?.[slot];
      if (source && (source.health.current <= 0 || source.infected || source.infection)) continue;
      // Preserve the authored entry clearance; loosen slots only after following starts.
      const at = this.clearPoint(formationSlot(formation, heading, slot, false), 0.4);
      const e = source
        ? structuredClone(source)
        : w.entities.get(
            outbreak.spawnPedestrian(at, {
              model: slot % 2 ? 'npc.civilian-man-b.aftermath' : 'npc.civilian-woman-b.aftermath',
              role: 'cashier',
            }),
          )!;
      if (source) {
        if (w.entities.get(e.id)) throw new Error(`L7 incoming survivor id collision: ${e.id}`);
        w.entities.replace(e);
      }
      Object.assign(e.transform, { ...at, y: w.systems.districts!.groundHeight(at.x, at.z) + 0.7 });
      e.hidden = false;
      e.health.current = e.health.max;
      const c = e.civilian!;
      readyCarriedAlly(e, w.tick);
      delete c.floorY;
      c.story = null;
      c.path.length = 0;
      c.goal = -1;
      c.pauseUntil = 0;
      c.state = 'calm';
      c.entered = w.tick;
      c.until = 0;
      c.knockedUntil = 0;
      // Recovery also expires effects whose timestamps belong to L6's clock.
      if (e.combat) {
        e.combat.staggerUntil = 0;
        e.combat.attacking = false;
        e.combat.statuses.length = 0;
        delete e.combat.reaction;
      }
      if (c.panic) c.panic.target = null;
      // Armed shelter residents travel with the group rather than holding their old underground post.
      const key = c.survivor?.key ?? `shelter-${slot}`;
      // Ordinary pedestrians also stroll below 1.4 m/s. Their routine pace is
      // not an injury; preserve L6's story flag through the campaign handover.
      // Older L6 saves predate that flag but retain the authored shelter slot.
      const shelter = source?.civilian?.survivor;
      const injured =
        shelter?.injured ??
        (shelter?.leader === 0 ? shelter.slot > 0 && shelter.slot % 5 === 0 && key !== 'rosa' : source?.civilian?.panic?.walkSpeed === 1.4);
      c.survivor = { key, mode: 'follow', slot, leader: 1, cover: false, ...(source ? { injured } : {}), waitAt: 0, foundAt: w.tick };
      this.state.roster.push({ id: e.id, key, injured, status: 'following', passed: false });
      w.solids.admit(e, 'l7.roster.arrival');
    }
    // Residents are already standing in the city when the level becomes
    // playable. Deferring the nearest group through the offscreen spawn gate
    // admitted it one victim at a time at rocket range and removed all contact.
    this.state.requestedGroups = [l7Encounters.firstStreetGroup];
    this.group(l7Encounters.firstStreetGroup, l7Encounters.streets[0], 28, 3, true);
    for (const [i, count] of l7Encounters.residents.entries())
      this.populate(l7Encounters.firstStreetGroup + i + 1, l7Encounters.streets[i + 1]!, count, l7Encounters.advanceAlphaCounts[i]!);
    const { count: verge, asideM } = l7Encounters.rear;
    this.populate(l7Encounters.firstStreetGroup + 4, l7Encounters.rear, verge, 0, asideM);
    // Eight ordinary rifle soldiers screen the moving column; eight hold the
    // boarding approach and the heavier corridor.
    // These remain normal, mortal
    // allies using the shared L3 rifle stats and can be grabbed or killed.
    for (let slot = 0; slot < 16; slot++) {
      const at = this.clearPoint(
        slot < 8
          ? { x: leader.x + 3 + (slot % 4 >> 1) * 2, z: leader.z + (slot % 2 ? 4 : -4) + (slot >= 4 ? 3.5 : 0) }
          : { x: slot < 10 ? -63 : slot < 12 ? -57 : slot < 14 ? -38 : -25, z: slot % 2 ? 51 : 42 },
        0.4,
      );
      const guard = w.entities.get(outbreak.spawnPedestrian(at, { model: 'npc.national-guard', role: 'cashier' }))!;
      guard.health.current = guard.health.max = policeAllies.hp;
      guard.civilian!.ally = {
        ...allyState('soldier', at, true),
        gun: { ...policeAllies.gun },
        weapon: 'rifle',
        engaged: true,
        ...(slot < 8 ? { follow: { targetId: 1, slot, minM: 3, maxM: 6, engageM: 18, leashM: 9, moveMs: 6.5 } } : {}),
      };
      w.solids.admit(guard, 'l7.column.guard');
    }
    spawnMedkits(w, l7Encounters.medkits, (at, r) => this.clearPoint(at, r), undefined, false);
    // Asset loading must see the residents' final pedestrian models. Waiting
    // for the first AI tick discovers new living/corpse graphs during pickup.
    outbreak.dressInfected();
  }
  private clearPoint(at: Point, radius: number): Point {
    return requireClearPoint(this.world, at, radius, 4, 'L7 encounter');
  }
  /** Admit due small groups round their junction; each is pressed on arrival (recordArrivals), so they come one after another. */
  private trickle(): void {
    const w = this.world,
      p = w.entities.get(1)!.transform,
      due = this.state.trickles?.filter(t => t.remaining > 0 && t.next <= w.tick) ?? [];
    for (const t of due) {
      const size = Math.min(t.remaining, l7TrickleSize(t.cluster)),
        street = this.state.residents?.find(r => r.group === t.group);
      const came = street ? takeTurns(w, street, size, false, this.comeForHer) : 0;
      if (came < size)
        for (const at of this.clusterPlaces(t, t.group, t.cluster, size - came, p))
          w.systems.infected!.director.requestUnseen('infected.runner', at, { pack: t.group, state: 'idle', yaw: Math.PI });
      t.remaining -= size;
      t.cluster++;
      t.next = w.tick + l7TrickleGapTicks;
    }
  }
  /** Where the small group `cluster` of a street comes in, round the pack's own junction. */
  private clusterPlaces({ x, z }: Point, group: number, cluster: number, size: number, courier: Point) {
    const anchor = { x, z };
    return Array.from({ length: size }, (_, m) => {
      const at = scatterOnNav(this.world, l7ScatterPoint(anchor, group, cluster, m, size), anchor, courier),
        q = this.roadConnected(this.clearPoint(at, 0.35), anchor, 0.35);
      return { ...q, y: 0.7 + this.world.systems.districts!.pavingHeight(q.x, q.z) };
    });
  }
  private readonly comeForHer = (id: number): void => void this.world.systems.infected!.press(id, 1, this.world.tick + 20 * 60);
  /** The pack of a street, or `count` of it, on the places its small groups would come in at, `asideM` from the middle of the road. */
  private populate(group: number, centre: Point, count: number, alphas: number, asideM = 0): void {
    this.group(group, centre, 0, alphas, true);
    const places = (cluster: number, size: number) =>
      this.clusterPlaces(centre, group, cluster, size, centre).filter(at => Math.abs(at.z - centre.z) >= asideM);
    (this.state.residents ??= []).push(peopleStreet(this.world, group, count, places));
  }
  /** An authored street pack must stand on a cell connected to its own road. A
   * clear cell inside an enclosed frontage strip (the service alleys behind the
   * Lakeshore promenade) is a trapped stand-in that never engages and tanks the
   * L7-05 reachable share; pull such spawns toward the road until connected. */
  private roadConnected(at: Point, centre: Point, radius: number): Point {
    const nav = this.world.systems.infected!.nav,
      road = nav.nearestCell(centre.x, centre.z, radius);
    let p = at;
    for (let step = 0; step < 8 && road >= 0; step++) {
      const from = nav.nearestCell(p.x, p.z, radius);
      if (nav.clear(p.x, p.z, radius) && from >= 0 && nav.path(from, road, this.spawnRoute, 900)) return p;
      p = { x: p.x + (centre.x - p.x) / 4, z: p.z + (centre.z - p.z) / 4 };
    }
    return this.clearPoint(centre, radius);
  }
  /** Alpha slots in encounter order (opening street = Brute, 2nd street = Screamer, 4th street = Thrower, then the two final-corridor Alphas Brute + Thrower) take the shared L7 mix (Brute, Thrower, Screamer). */
  private alphaType(group: number, i: number) {
    const first = l7Encounters.firstStreetGroup,
      mix = level7Rules.infected.alphaMix!;
    const slot = group === l7Encounters.finalGroup ? 3 + i : group === first ? 0 : group === first + 1 ? 2 : 1;
    return mix[slot % mix.length]!;
  }
  private group(group: number, centre: Point, count: number, alphas: number, resident = false): void {
    const ai = this.world.systems.infected!;
    const admit = resident ? ai.spawn.bind(ai) : ai.director.requestUnseen.bind(ai.director);
    // These authored groups occupy the street, including Northgate's raised
    // terraces. Supply their layer explicitly; the generic spawn defaults to
    // ground level so actors beneath an overhead deck remain beneath it.
    const streetPoint = (at: Point, radius: number) => {
      const p = this.roadConnected(this.clearPoint(at, radius), centre, radius);
      return { ...p, y: 0.7 + this.world.systems.districts!.pavingHeight(p.x, p.z) };
    };
    const priorAlphas = this.state.arrivals.filter(arrival => arrival.group === group && arrival.alpha).length;
    const street = this.state.residents?.find(r => r.group === group);
    if (street && !resident) takeTurns(this.world, street, alphas, true, this.comeForHer);
    else if (priorAlphas < alphas) {
      for (let i = priorAlphas; i < alphas; i++) {
        const at =
          group === l7Encounters.finalGroup
            ? l7Encounters.finalAlphaSpots[i % l7Encounters.finalAlphaSpots.length]!
            : {
                x: centre.x + (group === l7Encounters.firstStreetGroup ? 8.5 : 0) + Math.floor(i / 2) * 2.5,
                z: centre.z + (i % 2 ? 1 : -1) * (3 + Math.floor(i / 2) * 2),
              };
        admit('infected.alpha', streetPoint(at, 0.55), { pack: group, state: 'idle', yaw: Math.PI, alphaType: this.alphaType(group, i) });
      }
    }
    if (!resident && group !== l7Encounters.finalGroup) {
      (this.state.trickles ??= []).push({ group, remaining: count, cluster: 0, next: this.world.tick, x: centre.x, z: centre.z });
      return;
    }
    // Left here: the opening residents (four road approaches round the launch point) and the final horde, which
    // spans the wide corridor in separated ranks.
    const perRow = 10;
    const rows = Math.ceil(count / perRow),
      rowGap = Math.min(4, 20 / Math.max(1, rows - 1));
    for (let i = 0; i < count; i++) {
      let p = {
        x: centre.x + ((i % perRow) - (perRow - 1) / 2) * 2.8,
        z: centre.z + (Math.floor(i / perRow) - (rows - 1) / 2) * rowGap,
      };
      if (group === l7Encounters.firstStreetGroup) {
        // The opening fight surrounds the launch point with four road
        // approaches. Keep the closest ranks outside the player/escort lane;
        // ranks behind and in both side streets can attack without one rocket
        // removing every direction at once.
        const rank = Math.floor(i / 4),
          direction = i % 4;
        if (direction === 0) p = { x: centre.x + 5 - rank * 2, z: centre.z + (rank - 3) * 1.1 };
        else if (direction === 1) p = { x: centre.x + 19, z: centre.z + (rank - 3) * 1.3 };
        else if (direction === 2) p = { x: centre.x + 14 + (rank - 3) * 1.2, z: centre.z - 6.5 };
        else p = { x: centre.x + 14 + (rank - 3) * 1.2, z: centre.z + 6.5 };
      } else {
        // Final horde: rows alternate between the road and its two verges with staggered fronts, so one rocket
        // hit cannot clear a single packed arrival stream.
        const row = Math.floor(i / 10);
        p.z = centre.z + [-1, 0, 1, 0][row % 4]! * 10;
        p.x += row % 2 ? 3.5 : -3.5;
      }
      // A ruined frontage may hide a cell; search locally rather than putting a figure in its mesh.
      admit('infected.runner', streetPoint(p, 0.35), { pack: group, state: 'idle', yaw: Math.PI });
    }
  }
  start(): void {
    this.prepare();
    if (this.state.started) return;
    this.state.started = true;
    this.world.events.emit({ type: 'mission.signal', tick: this.world.tick, name: 'l7.armed' });
    this.world.systems.missions?.radio('L7.armed');
    // Engage a readable advance party; the remaining ranks acquire humans
    // naturally as the courier clears westward through their road positions.
    const player = this.world.entities.get(1)!;
    const opening = this.world.systems
      .infected!.active.filter(e => e.infected!.pack === l7Encounters.firstStreetGroup && e.health.current > 0)
      .sort((a, b) => distance(a.transform, player.transform) - distance(b.transform, player.transform));
    // Start runners across all four approaches together, then fill the advance
    // party to keep the first 20 seconds dangerous without exhausting the
    // skilled route before its rocket pickup.
    const runners = opening.filter(e => e.archetype === 'infected.runner');
    const sectors = new Map<number, EntitySnapshot>();
    for (const e of runners) {
      const dx = e.transform.x - player.transform.x,
        dz = e.transform.z - player.transform.z;
      const sector = Math.floor((dAtan2(dz, dx) + Math.PI) / (Math.PI / 2)) % 4;
      if (!sectors.has(sector)) sectors.set(sector, e);
    }
    const selected = [...sectors.values()];
    for (const e of runners) {
      if (selected.length >= 16) break;
      if (!selected.includes(e)) selected.push(e);
    }
    for (const e of selected) this.world.systems.infected!.press(e.id, 1, this.world.tick + 20 * 60);
    for (const e of opening.filter(e => e.archetype === 'infected.alpha'))
      this.world.systems.infected!.press(e.id, 1, this.world.tick + 20 * 60);
  }
  /** Admit each offscreen block ahead of the column, preserving the total authored population. */
  private advanceEncounters(): void {
    if (!this.state.started) return;
    const p = this.world.entities.get(1)!.transform;
    const requested = (this.state.requestedGroups ??= [l7Encounters.firstStreetGroup]);
    for (const [i, threshold] of l7Encounters.advanceThresholds.entries()) {
      const group = l7Encounters.firstStreetGroup + i + 1;
      if (p.x > threshold || requested.includes(group)) continue;
      requested.push(group);
      this.group(group, l7Encounters.streets[i + 1], l7Encounters.advanceRegularCount, l7Encounters.advanceAlphaCounts[i]!);
    }
    // The opening's remaining ranks follow from the east once the column
    // clears pickup; the blocks also release a second approach behind it.
    const rearGroup = l7Encounters.firstStreetGroup + 4;
    if (p.x <= 185 && !requested.includes(rearGroup)) {
      requested.push(rearGroup);
      this.group(rearGroup, l7Encounters.rear, 70, 0);
    }
    for (const [i, centre] of l7Encounters.streets.slice(1).entries()) {
      const group = l7Encounters.firstStreetGroup + i + 11;
      // The Lakeshore junction turns west into the corridor only ~40 m past its
      // street; a trailing rank requested 35 m beyond it is cap-queued behind
      // the corridor window and never arrives (L7-04 delivery). Request it on
      // arrival so it presses the junction fight from behind like the others.
      const threshold = i === 2 ? centre.x : centre.x - 35;
      if (p.x > threshold || requested.includes(group)) continue;
      requested.push(group);
      this.group(group, { x: centre.x + 10, z: centre.z }, 49, 1);
    }
    // Stage the long corridor horde while the courier is still on the final
    // junction so its complete authored cohort clears the offscreen admission
    // gate before the group reaches the boarding lane.
    if (p.x <= 140 && !requested.includes(l7Encounters.finalGroup)) {
      requested.push(l7Encounters.finalGroup);
      this.group(l7Encounters.finalGroup, l7Encounters.horde, 120, 3);
    }
  }
  /** Run before AI so external explosion fixtures and combat ticks share the same active-pool cap. */
  reserveSlots(): void {
    const ai = this.world.systems.infected!;
    ai.population.reserve('L7.downed', ai.population.downedRecords);
  }
  update(): void {
    this.prepare();
    const w = this.world,
      s = this.state,
      ai = w.systems.infected!;
    const speaker = s.alarm && w.entities.get(s.alarm.id);
    if (speaker && s.alarm && s.alarm.kind !== 'lost') {
      s.alarm.x = speaker.transform.x;
      s.alarm.z = speaker.transform.z;
    }
    this.reserveSlots();
    if (!s.started && w.systems.combat!.runner.loadout.activeEntries().some(e => e.id === 'weapon.rocket-launcher')) this.start();
    this.advanceEncounters();
    this.trickle();
    shuffleAbout(w, s.residents, this.comeForHer);
    this.recordArrivals();
    const finals = s.finalReady ? [] : s.arrivals.filter(a => a.group === l7Encounters.finalGroup);
    s.finalReady ||=
      finals.filter(a => !a.alpha).length >= l7Encounters.finalReadyRegulars &&
      finals.filter(a => a.alpha).length >= l7Encounters.finalReadyAlphas;
    const p = w.entities.get(1)!.transform;
    this.pressAndRecycle(p);
    this.takeTownEdge(p);
    for (const r of s.roster) {
      const e = w.entities.get(r.id);
      if (r.status !== 'following') continue;
      if (!e || e.health.current <= 0 || e.civilian?.state === 'finished') r.status = 'dead';
      else if (e.infected || e.infection) r.status = 'turned';
      else if (e.transform.x <= l7Encounters.passage.x && Math.abs(e.transform.z - l7Encounters.passage.z) < 7) r.passed = true;
      if (r.status !== 'following') {
        if (e && this.behind(e)) this.warn(e, 'lost');
        w.events.emit({ type: 'mission.signal', tick: w.tick, name: `l7.survivor-${r.status}`, actorId: r.id });
      }
    }
    // The crowd already builds this field above twenty infected. Keep it
    // available for out-of-range followers after the fighting has thinned out too.
    if (
      ai.active.length <= 20 &&
      s.roster.some(r => r.status === 'following' && distance(w.entities.get(r.id)!.transform, p) > l7FollowerRangeM)
    )
      ai.nav.flow(p.x, p.z, 1500);
    s.passageReady =
      s.finalReady &&
      p.x <= l7Encounters.passage.x &&
      Math.abs(p.z - l7Encounters.passage.z) < 7 &&
      s.roster.every(r => r.status !== 'following' || r.passed);
    const m = w.systems.missions;
    if (m?.state.steps.corridor?.status === 'active') {
      m.setMarker('l7-corridor-east');
      m.setState('corridor-group', this.corridorArrived() && this.corridorGroup().missing.length === 0);
    }
  }
  /** Half way, where the strip from Northgate ends at the first houses. Not before most of the group is with her. */
  private takeTownEdge(p: Point): void {
    const s = this.state,
      { x, lastX } = l7Encounters.townEdge;
    if (s.townEdge || !s.started || p.x > x || p.x < lastX) return;
    const { near, total } = this.corridorGroup();
    if (near * 2 < total) return;
    s.townEdge = true;
    this.world.systems.missions?.requestCheckpoint('town-edge');
  }
  /** Puts her and the group there, as if they had walked. */
  stageTownEdge(): boolean {
    const { x, z } = l7Encounters.townEdge,
      move = missionControls(this.world).teleport;
    move('player', { x, z });
    this.state.roster
      .filter(r => r.status === 'following')
      .forEach((r, i) => move(r.id, { x: x + 1.5 + (i >> 2) * 0.9, z: z + ((i % 4) - 1.5) * 1.1 }));
    this.state.started = this.state.townEdge = true;
    this.world.systems.missions!.checkpoint('town-edge');
    return true;
  }
  /** Authored arrivals: each newly active encounter infected is recorded once (residents leashed to their block). */
  private recordArrivals(): void {
    const w = this.world,
      s = this.state,
      ai = w.systems.infected!;
    for (const e of ai.active)
      if (
        e.infected!.pack >= l7Encounters.finalGroup &&
        e.infected!.pack <= l7Encounters.firstStreetGroup + 13 &&
        !this.seen.has(`${e.infected!.pack}:${e.id}`)
      ) {
        this.seen.add(`${e.infected!.pack}:${e.id}`);
        // Idle residents stay on their authored block until a human or noise
        // starts a pursuit. The shared unrestricted wander can cross half the
        // district during the approach and leave the final corridor empty.
        // Street packs (trickled small groups) and the rear ranks come for the courier on arrival.
        if (e.infected!.pack > l7Encounters.firstStreetGroup && !e.infected!.scripted) this.comeForHer(e.id);
        const brain = e.infected!.human;
        if (brain) brain.leashM = 5;
        s.arrivals.push({
          id: e.id,
          group: e.infected!.pack,
          alpha: e.archetype === 'infected.alpha',
          tick: w.tick,
          x: e.transform.x,
          z: e.transform.z,
          offscreen: ai.director.offscreen(e.transform),
          safe: ai.director.safe(e.archetype, e.transform),
        });
      }
  }
  /** Director slots: far residents behind the column and passed street ranks free their slots; the final pack presses. */
  private pressAndRecycle(p: Point): void {
    const w = this.world,
      s = this.state,
      ai = w.systems.infected!;
    // Opening residents can otherwise occupy director slots after the column
    // has left them far behind, delaying the later authored approaches.
    if (p.x < 80 && w.tick % 10 === 0 && ai.director.queue.length) {
      for (const e of ai.active)
        if (
          e.infected!.pack === l7Encounters.firstStreetGroup &&
          e.health.current > 0 &&
          !e.corpse &&
          !e.hidden &&
          !e.pendingAdmission &&
          (e.infected!.recoverAt ?? -1) < 0 &&
          e.infected!.human?.mode !== 'bite' &&
          e.transform.x > p.x + 80 &&
          ai.director.unwatched(e.transform, e.transform.y - 0.7)
        )
          ai.release(e);
    }
    // Give the armed escort wider lanes while the civilian column turns
    // toward the bus, reducing competition for the same narrow route.
    if (w.systems.missions?.state.steps.departure?.status === 'active') {
      for (const e of w.entities.values()) {
        const follow = e.civilian?.ally?.follow;
        if (follow && follow.slot < 8) follow.slot += 12;
      }
    }
    // PO 2026-11-08: the corridor horde attacks in separated ranks over the
    // whole fight ("arrivals separated so one rocket cannot clear all
    // approaches"), not one pressed wave that leaves the rear ranks standing.
    // While the courier is on the junction/corridor lane, distant final-pack
    // members re-acquire her, so the authored population funnels in, engages
    // and is delivered instead of holding its slots offscreen forever.
    if (s.started && p.x <= l7Encounters.streets[3].x && w.tick % 300 === 0) {
      for (const e of ai.active)
        if (
          e.infected!.pack === l7Encounters.finalGroup &&
          e.health.current > 0 &&
          !e.corpse &&
          !e.hidden &&
          !e.pendingAdmission &&
          distance(e.transform, p) > 25
        )
          ai.press(e.id, 1, w.tick + 20 * 60);
    }
    this.besiege(p);
    // L7-04 delivery, second half: the 450 HP street population mostly survives
    // allied fire, so once the column is on the junction/corridor lane the street
    // ranks it has left behind (offscreen, beyond any approach they could still
    // press) free their slots for the queued tail of the authored population —
    // the same offscreen-recycling rule L2/L3 street encounters already use
    // ("offscreen actors free slots for the next encounter"). The recycling runs
    // only while authored requests are still queued, so the encounter's own
    // late-corridor flow is untouched once the authored 400/200 have all arrived.
    // Corpses, downed bodies, biters and the final corridor horde's boarding
    // stream are never recycled; every authored request admits exactly once.
    if (s.started && p.x <= l7Encounters.streets[3].x && w.tick % 10 === 0 && ai.director.queue.length) {
      for (const e of ai.active)
        if (
          e.infected!.pack > l7Encounters.firstStreetGroup &&
          // Not the second half of the last street: it is still on its way in.
          e.infected!.pack < l7Encounters.firstStreetGroup + 13 &&
          e.health.current > 0 &&
          !e.corpse &&
          !e.hidden &&
          !e.pendingAdmission &&
          (e.infected!.recoverAt ?? -1) < 0 &&
          e.infected!.human?.mode !== 'bite' &&
          distance(e.transform, p) > 80 &&
          ai.director.unwatched(e.transform, e.transform.y - 0.7)
        )
          ai.release(e);
    }
  }
  /** At the bus, while the group climbs in: the street packs within reach come for her, past the noise of the escort's
   * rifles; the escort keeps its own fight with those of the corridor. Without it seventy stood about and watched them leave. */
  private besiege(p: Point): void {
    const w = this.world,
      ai = w.systems.infected!,
      { fromX, everyTicks, reachM, nearM } = l7Encounters.siege;
    if (!this.state.started || p.x > fromX || l7DepartureOf(w)?.cinematic) return;
    this.throughYards(p);
    if (w.tick % everyTicks) return;
    for (const e of ai.active) {
      const pack = e.infected!.pack,
        away = distance(e.transform, p);
      if (pack <= l7Encounters.firstStreetGroup || pack > l7Encounters.firstStreetGroup + 13 || away > reachM || away < nearM) continue;
      if (e.health.current <= 0 || e.corpse || e.hidden || e.pendingAdmission) continue;
      ai.press(e.id, 1, w.tick + 20 * 60);
      ai.rush(e.id, p, w.tick + 20 * 60, true);
    }
  }
  /** Some of those she has left behind come round by the rear yards, a row at a time and the farthest first: only from so far
   * back in the burning street that nobody misses them there, and never one she sees go or a place she sees them come to. */
  private throughYards(p: Point): void {
    const s = this.state,
      w = this.world,
      ai = w.systems.infected!,
      { nearM, yards } = l7Encounters.siege,
      { x, z, abreast, gapM, everyTicks, count, lostM, roundM } = yards,
      unseen = (at: Point, floor: number) => ai.director.unwatched(at, floor),
      way = (s.yards ??= { came: 0, next: w.tick }),
      { firstStreetGroup } = l7Encounters;
    // Half of them are left for the time in which the group climbs in.
    const most = l7DepartureOf(w)?.state.phase === 'boarding' ? count : count / 2;
    if (way.came >= most || w.tick < way.next) return;
    way.next = w.tick + everyTicks;
    // From the door of the bus she looks into the yards: then they come round the corner behind them.
    const places: (Point & { y: number })[] = [];
    for (let i = 0; i < abreast; i++) {
      const aside = (q: Point) => places.every(o => distance(o, q) >= gapM);
      const at = hiddenNear(w, { x: x + (i - (abreast - 1) / 2) * gapM, z }, nearM, aside, undefined, roundM);
      if (at) places.push({ ...at, y: w.systems.districts!.groundHeight(at.x, at.z) + 0.7 });
    }
    if (!places.length) return;
    const lost = ai.active
      .filter(e => {
        const { pack, recoverAt, human } = e.infected!;
        if (pack <= firstStreetGroup || pack > firstStreetGroup + 13 || infectedTraits(e.archetype)?.alpha) return false;
        if (e.health.current <= 0 || e.corpse || e.hidden || e.pendingAdmission || (recoverAt ?? -1) >= 0) return false;
        return human?.mode !== 'bite' && e.transform.x >= p.x + lostM;
      })
      .sort((a, b) => b.transform.x - a.transform.x || a.id - b.id);
    for (const e of lost) {
      if (!places.length || way.came >= most) break;
      if (!unseen(e.transform, e.transform.y - 0.7)) continue;
      if (w.solids.relocate(e, places.shift()!, 'l7.yards', 3)) way.came++;
    }
  }
  /** The courier stands in one of the corridor's two entrances (the east mouth, or the west end round the bus). */
  corridorArrived(): boolean {
    const m = this.world.systems.missions!,
      p = this.world.entities.get(1)!.transform;
    return ['l7-corridor-east', 'l7-corridor-west'].some(name => {
      const a = m.def.anchors[name];
      return distance(p, a) <= a.radius;
    });
  }
  /** PO 12-17 ("the yellow circle appeared after some moment ... I was thinking I couldn't end the level"): the sim marker
   * names the east mouth, but a courier already inside the corridor (or arriving through the west alley) is on her way
   * to the bus, so the ring stands at the bus, which lies inside the west entrance and completes the step there too. */
  corridorMarkerAtBus(): boolean {
    const p = this.world.entities.get(1)!.transform,
      east = this.world.systems.missions!.def.anchors['l7-corridor-east'];
    return this.corridorArrived() ? distance(p, east) > east.radius : p.x < east.x && p.z >= l7Corridor.z[0] - 3 && p.z <= l7Corridor.z[1];
  }
  /** Eighteen metres covers the three-column formation while requiring every living member to accompany the courier. */
  corridorGroup() {
    const p = this.world.entities.get(1)!.transform,
      live = this.state.roster.filter(r => r.status === 'following');
    const missing = live.filter(r => distance(this.world.entities.get(r.id)!.transform, p) > l7FollowerRangeM);
    return { total: live.length, near: live.length - missing.length, missing };
  }
  /** An evacuee's follow plan (LevelFollowerHooks.plan): the walked-trail formation two abreast once the escape runs
   * (rows on the courier's heading before), one 6.5 m/s pace through every street corner, routes round corpse-closed
   * alleys, the connected flow route beyond the 18 m group range, yielding to the courier and fleeing a biter. */
  plan(e: EntitySnapshot): FollowPlan | undefined {
    const r = this.state.roster.find(r => r.id === e.id);
    if (!r || r.status !== 'following') return undefined;
    if (l7DepartureOf(this.world)?.claims(e)) return { mode: 'boarding' };
    const w = this.world,
      p = w.entities.get(1)!,
      // Injury stays visible in the carried story state; it must not turn one evacuee into a straggler.
      pace = { baseMs: 6.5 },
      reactions = { calm: true, brisk: true, yieldsToCourier: true, fleesBiterM: 2.2 };
    const launcher = this.launcher();
    if (launcher && distance(p.transform, launcher.transform) < 8) {
      // Before arming, a facing change must not swing the column through the
      // pickup. Keep each survivor in the same separate slot used at arrival.
      const exit = { x: launcher.transform.x - l7Rocket.exitOffset[0], z: launcher.transform.z - l7Rocket.exitOffset[1] };
      const road = l7Encounters.streets[0],
        heading = leaderHeading(-dAtan2(road.z - exit.z, road.x - exit.x));
      const origin = { x: exit.x - heading.x * 3.5, z: exit.z - heading.z * 3.5 };
      return {
        mode: 'hold',
        ...reactions,
        slot: { ...formationSlot(origin, heading, e.civilian!.survivor!.slot, false), reachM: 0.3 },
        pace,
      };
    }
    return {
      mode: 'formation',
      ...reactions,
      // Departure slots follow the walked corridor around the parked bus; a lateral slot beside the walked trail that
      // crosses a wreck's edge takes the centre line. Followers keep their own slots when the leader turns.
      formation: {
        trail: {
          firstM: 1.4,
          rowM: 0.8,
          sideM: 0.8,
          natural: false,
          centreFallback: true,
          active: this.state.started || w.systems.missions?.state.steps.departure?.status === 'active',
        },
        natural: false,
        walkedHeading: true,
        blocked: 'snap',
        reachM: 0,
        startM: 0.6,
      },
      pace,
      nav: 'corpses',
      budget: 1600,
      farRouteM: l7FollowerRangeM,
    };
  }
  snapshot() {
    return {
      state: structuredClone(this.state),
      prepared: this.prepared,
      queue: structuredClone(this.world.systems.infected!.director.queue),
      seen: [...this.seen],
      trail: structuredClone(this.world.followers.trail.points),
    };
  }
  /** Tick fields of the snapshot (the checkpoint seam rebases them before `restore`). */
  readonly ticks = tickFields<ReturnType<LevelSevenEncounters['snapshot']>>({
    state: {
      obj: {
        waitAt: 'tick',
        alarm: { obj: { until: 'tick' } },
        arrivals: { each: { obj: { tick: 'tick' } } },
        trickles: { each: { obj: { next: 'tick' } } },
        yards: { obj: { next: 'tick' } },
      },
    },
    queue: { each: { obj: { since: 'tick' } } },
  });
  restore(saved: unknown): void {
    const record = saved as ReturnType<LevelSevenEncounters['snapshot']>;
    this.state = structuredClone(record.state);
    this.prepared = record.prepared;
    this.world.followers.reset();
    this.world.followers.trail.points.push(...(record.trail ?? []));
    this.seen = new Set(this.state.arrivals.map(arrival => `${arrival.group}:${arrival.id}`));
    const director = this.world.systems.infected!.director;
    director.queue.splice(0, director.queue.length, ...structuredClone(record.queue));
    this.reserveSlots();
  }
  /** Keep authored Alpha slots and their actors through a checkpoint retry; the PO total is per full run. */
  restoreRetry(saved: ReturnType<LevelSevenEncounters['snapshot']>, actors: EntitySnapshot[]): void {
    // An arrival the checkpoint already holds keeps its restored (rebased) record; later ones come from the failed attempt.
    const arrivals = new Map([...saved.state.arrivals, ...this.state.arrivals].map(a => [`${a.group}:${a.id}`, a]));
    this.state.arrivals = [...arrivals.values()].sort((a, b) => a.tick - b.tick || a.id - b.id);
    this.state.finalReady ||= saved.state.finalReady;
    for (const arrival of this.state.arrivals) this.seen.add(`${arrival.group}:${arrival.id}`);
    for (const actor of actors) {
      const current = this.world.entities.get(actor.id);
      if (!current || current.archetype !== actor.archetype || current.infected?.pack !== actor.infected?.pack) {
        const restored = structuredClone(actor);
        this.world.entities.replace(restored);
        const activeIndex = this.world.systems.infected!.active.findIndex(e => e.id === restored.id);
        if (activeIndex >= 0) this.world.systems.infected!.active.splice(activeIndex, 1);
        if (!restored.corpse) this.world.systems.infected!.active.push(restored);
        this.world.spatial.set(restored.id, restored.transform.x, restored.transform.z);
      }
    }
  }
}

declare module '../../sim/world/types' {
  interface LevelStateSnapshots {
    l7?: L7EncounterState;
  }
}

/** Test-only seam: the same LevelSevenEncounters typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelSevenEncounters) =>
  target as unknown as { clearPoint: LevelSevenEncounters['clearPoint']; group: LevelSevenEncounters['group'] };
