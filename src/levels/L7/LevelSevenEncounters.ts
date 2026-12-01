import { allyState, readyCarriedAlly } from '../../sim/outbreak/Allies';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import { l7Encounters, l7Rocket } from './data';
import { policeAllies } from '../../data/allyRoster';
import { level7Rules } from './rules';
import { infectedHumanBite } from '../../data/infected';
import { requireClearPoint, snapToClear } from '../../sim/missions/missionHelpers';
import { corpseDetour } from '../../sim/steering/corpseDetour';
import { formationSlot, leaderHeading } from '../../sim/followers/formations';
import { NavGrid } from '../../sim/ai/NavGrid';
import { actorRadius, solidLargeCorpse } from '../../sim/world/SolidRegistry';
import { dist as distance } from '../../core/maths';
import { l7DepartureOf } from './services';
import { applyPopulationPolicy, type PopulationPolicy } from '../../sim/missions/worldFlags';
import { dAtan2, dHypot } from '../../core/deterministicMath';
import { steerRoute } from '../../sim/steering/steer';
import { gameplayTier } from '../../sim/ai/SpawnDirector';

export interface L7EncounterState {
  started: boolean;
  roster: { id: number; key: string; injured: boolean; status: 'following' | 'dead' | 'turned'; passed: boolean }[];
  arrivals: { id: number; group: number; alpha: boolean; tick: number; x: number; z: number; offscreen: boolean; safe: boolean }[];
  finalReady: boolean;
  passageReady: boolean;
  waitAt: number;
  requestedGroups?: number[];
  alarm?: { key: string; id: number; x: number; z: number; text: string; until: number; kind: 'wait' | 'attack' | 'lost' };
}
/** Eighteen metres covers the three-column formation (corridor group check and straggler warnings). */
/** The concurrent cap (the budget halves levelCap for LOW, yielding the authored 100); get-ups hold their slot. */
export const l7Population: PopulationPolicy = { levelCap: l7Encounters.concurrentCap.high, strict: true };
const l7FollowerRangeM = 18;
/** L7-E1 owns population and physical group passage. Boarding/departure is owned by L7-E2. */
export class LevelSevenEncounters {
  state: L7EncounterState = { started: false, roster: [], arrivals: [], finalReady: false, passageReady: false, waitAt: 0 };
  private launcherId = 0;
  private prepared = false;
  private readonly seen = new Set<string>();
  private readonly waypoint = { x: 0, z: 0 };
  private readonly approaches = new Map<number, { x: number; z: number; at: number; around?: Point[] }>();
  private readonly pocketRoutes = new Map<number, { revision: number; points: Point[] }>();
  private readonly spawnRoute: number[] = [];
  private corpseRoutes?: { source: NavGrid; revision: number; bodies: string; nav: NavGrid };
  private routeTick = -1;
  private routeNav?: NavGrid;
  private readonly trail: Point[] = [];
  constructor(
    private readonly world: SimWorld,
    private readonly carried?: readonly EntitySnapshot[],
  ) {
    world.events.on('infected.attack', event => {
      if (event.type !== 'infected.attack') return;
      const follower = world.entities.get(event.targetId);
      if (follower && this.state.roster.some(r => r.id === follower.id && r.status === 'following') && this.behind(follower))
        this.warn(follower, 'attack');
    });
  }
  private followerSpeedMs(): number {
    return 6.5;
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
    return distance(e.transform, p) > l7FollowerRangeM && !this.world.infected!.director.inFrame(e.transform);
  }
  private warn(e: EntitySnapshot, kind: 'wait' | 'attack' | 'lost'): void {
    const w = this.world,
      current = this.state.alarm;
    // A repeated windup keeps its warning visible without producing a bark
    // every tick. Loss always replaces an earlier wait/attack warning.
    if (current && w.tick < current.until && (current.kind === 'lost' || current.kind === kind)) return;
    if (kind === 'wait' && current && w.tick < current.until) return;
    this.state.alarm = {
      key: `l7-${e.id}-${w.tick}`,
      id: e.id,
      x: e.transform.x,
      z: e.transform.z,
      kind,
      text:
        kind === 'lost'
          ? 'Survivor lost behind you!'
          : kind === 'attack'
            ? 'Survivor under attack! Turn back!'
            : 'Wait for us! Stay with the group.',
      until: w.tick + 300,
    };
    w.events.emit({ type: 'l7.follower-alarm', tick: w.tick, id: e.id, kind, position: { x: e.transform.x, z: e.transform.z } });
  }
  /** Called after campaign application; an explicit empty roster remains empty. */
  prepare(carried?: readonly EntitySnapshot[]): void {
    if (this.prepared) return;
    this.prepared = true;
    const w = this.world,
      ai = w.infected!,
      director = ai.director,
      population = ai.population;
    applyPopulationPolicy(population, l7Population);
    population.release('L7.downed');
    population.syncTurning([]);
    w.npcs!.setAmbient(0);
    const outbreak = w.npcs!.civilians.outbreak ?? new Outbreak(w, { refuges: [], tier: director.tier });
    w.npcs!.civilians.outbreak = outbreak;
    // Outbreak initialization can configure the shared director; the level owns its cap.
    applyPopulationPolicy(population, l7Population);
    const roster = carried ?? this.carried ?? w.progression?.campaign?.results?.L6?.escapedSurvivors;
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
      Object.assign(e.transform, { ...at, y: w.districts!.groundHeight(at.x, at.z) + 0.7 });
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
    // Eight ordinary rifle soldiers screen the moving column; four hold the
    // boarding approach, with four more covering HIGH's heavier corridor.
    // These remain normal, mortal
    // allies using the shared L3 rifle stats and can be grabbed or killed.
    for (let slot = 0; slot < (gameplayTier(w) === 'high' ? 16 : 12); slot++) {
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
    // Roadside aid at the bend gives the courier a physical resupply stop
    // between the long street fight and the final Alpha corridor.
    for (const at of [
      { x: 0, z: 47 },
      { x: 65, z: 46 },
      { x: -36, z: 41.7 },
      { x: -70.5, z: 47.5 },
    ])
      w.pickups!.spawn('medkit', this.clearPoint(at, 0.3));
    // Asset loading must see the residents' final pedestrian models. Waiting
    // for the first AI tick discovers new living/corpse graphs during pickup.
    outbreak.dressInfected();
  }
  clearPoint(at: Point, radius: number): Point {
    return requireClearPoint(this.world, at, radius, 4, 'L7 encounter');
  }
  /** An authored street pack must stand on a cell connected to its own road. A
   * clear cell inside an enclosed frontage strip (the service alleys behind the
   * Lakeshore promenade) is a trapped stand-in that never engages and tanks the
   * L7-05 reachable share; pull such spawns toward the road until connected. */
  private roadConnected(at: Point, centre: Point, radius: number): Point {
    const nav = this.world.infected!.nav,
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
  group(group: number, centre: Point, count: number, alphas: number, resident = false): void {
    const ai = this.world.infected!;
    const admit = resident ? ai.spawn.bind(ai) : ai.director.request.bind(ai.director);
    // These authored groups occupy the street, including Northgate's raised
    // terraces. Supply their layer explicitly; the generic spawn defaults to
    // ground level so actors beneath an overhead deck remain beneath it.
    const streetPoint = (at: Point, radius: number) => {
      const p = this.roadConnected(this.clearPoint(at, radius), centre, radius);
      return { ...p, y: 0.7 + this.world.districts!.pavingHeight(p.x, p.z) };
    };
    const finalAlphaSpots = [
      { x: -64, z: 50 },
      { x: -43, z: 41.7 },
      { x: -59, z: 41.7 },
      { x: -49, z: 50 },
      { x: -54, z: 45 },
      { x: -47, z: 46 },
    ];
    const priorAlphas = this.state.arrivals.filter(arrival => arrival.group === group && arrival.alpha).length;
    if (priorAlphas < alphas) {
      for (let i = priorAlphas; i < alphas; i++) {
        const at =
          group === l7Encounters.finalGroup
            ? finalAlphaSpots[i % finalAlphaSpots.length]!
            : {
                x: centre.x + (group === l7Encounters.firstStreetGroup ? 8.5 : 0) + Math.floor(i / 2) * 2.5,
                z: centre.z + (i % 2 ? 1 : -1) * (3 + Math.floor(i / 2) * 2),
              };
        admit('infected.alpha', streetPoint(at, 0.55), { pack: group, state: 'idle', yaw: Math.PI, alphaType: this.alphaType(group, i) });
      }
    }
    // Only the final horde spans the wide corridor. Street packs stay on the
    // road; the wide rows put Lakeshore residents behind frontage obstacles.
    const perRow = group === l7Encounters.finalGroup ? 10 : 14;
    const rows = Math.ceil(count / perRow),
      rowGap = group === l7Encounters.finalGroup ? Math.min(4, 20 / Math.max(1, rows - 1)) : 1.3;
    for (let i = 0; i < count; i++) {
      // Spread along the road so one rocket cannot erase a whole compact row
      // before its unhit neighbours have time to approach from the flanks.
      let p = {
        x: centre.x + ((i % perRow) - (perRow - 1) / 2) * (group === l7Encounters.finalGroup ? 2.8 : 2),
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
      } else if (group > l7Encounters.firstStreetGroup && group < l7Encounters.firstStreetGroup + 4) {
        // Stage separate approaches around the junction before the column
        // arrives. The director still admits each point only out of view.
        const lane = i % 4,
          rank = Math.floor(i / 4);
        const spread = (rank - 6) * 1.4;
        if (lane === 0) p = { x: centre.x - 15, z: centre.z + spread };
        else if (lane === 1) p = { x: centre.x + 15, z: centre.z + spread };
        else
          p = {
            x: centre.x + spread,
            z:
              centre.z +
              (lane === 2 ? -1 : 1) * (group === l7Encounters.firstStreetGroup + 3 && gameplayTier(this.world) === 'low' ? 8 : 15),
          };
      } else {
        const row = Math.floor(i / 10);
        // High and low tiers both enter through the road and its two verges.
        // Separate rows laterally and stagger their fronts so one rocket hit
        // cannot clear a single packed arrival stream.
        const flank = [-1, 0, 1, 0][row % 4];
        const spacing = group === l7Encounters.finalGroup ? 10 : 6.5;
        p.z = centre.z + flank * spacing;
        // Each street block is released as a road-connected four-way wave:
        // ahead, behind, and both sides enter together inside one 5 s window.
        p.x += group === l7Encounters.finalGroup ? (row % 2 ? 3.5 : -3.5) : [-3, 3, -1.5, 1.5][row % 4]!;
        // Reinforcements trail in separated road ranks, rather than reaching
        // the escort as a single simultaneous surround after one rocket clear.
        if (group >= l7Encounters.firstStreetGroup + 4) p.x += row * 6;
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
    // Engage a readable advance party; the remaining ranks acquire humans
    // naturally as the courier clears westward through their road positions.
    const player = this.world.entities.get(1)!;
    const opening = this.world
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
    for (const e of selected) this.world.infected!.press(e.id, 1, this.world.tick + 20 * 60);
    for (const e of opening.filter(e => e.archetype === 'infected.alpha')) this.world.infected!.press(e.id, 1, this.world.tick + 20 * 60);
  }
  /** Admit each offscreen block ahead of the column, preserving the total authored population. */
  private advanceEncounters(): void {
    if (!this.state.started) return;
    const p = this.world.entities.get(1)!.transform,
      low = gameplayTier(this.world) === 'low';
    const requested = (this.state.requestedGroups ??= [l7Encounters.firstStreetGroup]);
    // LOW has fewer concurrent slots: queue the middle street early enough
    // for its approach ranks to enter before the column reaches it.
    for (const [i, threshold] of [225, low ? 195 : 165, 140].entries()) {
      const group = l7Encounters.firstStreetGroup + i + 1;
      if (p.x > threshold || requested.includes(group)) continue;
      requested.push(group);
      this.group(group, l7Encounters.streets[i + 1], low ? 57 : 65, [2, 1, 2][i]!);
    }
    // The opening's remaining ranks follow from the east once the column
    // clears pickup; high-tier blocks also release a second approach behind it.
    const rearGroup = l7Encounters.firstStreetGroup + 4;
    if (p.x <= 185 && !requested.includes(rearGroup)) {
      requested.push(rearGroup);
      this.group(rearGroup, { x: 225, z: 15 }, low ? 21 : 70, 0);
    }
    if (!low)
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
    if (p.x <= (low ? 95 : 140) && !requested.includes(l7Encounters.finalGroup)) {
      requested.push(l7Encounters.finalGroup);
      this.group(l7Encounters.finalGroup, l7Encounters.horde, low ? 60 : 120, low ? 6 : 3);
    }
  }
  /** Run before AI so external explosion fixtures and combat ticks share the same active-pool cap. */
  reserveSlots(): void {
    const ai = this.world.infected!;
    ai.population.reserve('L7.downed', Math.max(0, ai.active.length - ai.population.living));
    ai.population.syncTurning(this.state.roster.map(r => r.id));
  }
  update(): void {
    this.prepare();
    const w = this.world,
      s = this.state,
      ai = w.infected!;
    const speaker = s.alarm && w.entities.get(s.alarm.id);
    if (speaker && s.alarm && s.alarm.kind !== 'lost') {
      s.alarm.x = speaker.transform.x;
      s.alarm.z = speaker.transform.z;
    }
    this.reserveSlots();
    if (!s.started && w.combat!.runner.loadout.activeEntries().some(e => e.id === 'weapon.rocket-launcher')) this.start();
    this.advanceEncounters();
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
        if (e.infected!.pack >= l7Encounters.firstStreetGroup + 4) ai.press(e.id, 1, w.tick + 20 * 60);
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
    const finals = s.finalReady ? [] : s.arrivals.filter(a => a.group === l7Encounters.finalGroup);
    s.finalReady ||=
      finals.filter(a => !a.alpha).length >= (gameplayTier(ai.world) === 'low' ? 60 : 120) && finals.filter(a => a.alpha).length >= 2;
    const p = w.entities.get(1)!.transform;
    // Opening residents can otherwise occupy director slots after the column
    // has left them far behind, delaying the later authored approaches.
    if (p.x < (gameplayTier(ai.world) === 'low' ? 125 : 80) && w.tick % 10 === 0 && ai.director.queue.length) {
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
          ai.director.offscreen(e.transform, e.transform.y - 0.7)
        )
          ai.release(e);
    }
    // Give the armed escort wider lanes while the civilian column turns
    // toward the bus, reducing competition for the same narrow route.
    if (w.missions?.state.steps.departure?.status === 'active') {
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
          e.infected!.pack <= l7Encounters.firstStreetGroup + 13 &&
          e.health.current > 0 &&
          !e.corpse &&
          !e.hidden &&
          !e.pendingAdmission &&
          (e.infected!.recoverAt ?? -1) < 0 &&
          e.infected!.human?.mode !== 'bite' &&
          distance(e.transform, p) > 80 &&
          ai.director.offscreen(e.transform, e.transform.y - 0.7)
        )
          ai.release(e);
    }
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
    const m = w.missions;
    if (m?.state.steps.corridor?.status === 'active') {
      const entrances = ['l7-corridor-east', 'l7-corridor-west'];
      m.state.marker = 'l7-corridor-east';
      const arrived = entrances.some(name => {
        const a = m.def.anchors[name];
        return distance(p, a) <= a.radius;
      });
      m.setState('corridor-group', arrived && this.corridorGroup().missing.length === 0);
    }
  }
  /** A completed bite on a following evacuee costs the shared bite damage of its health and staggers the biter while
   * the evacuee tears free. True when it survives; the bite that would empty its health kills/turns as usual. */
  woundFollower(target: EntitySnapshot, biter: EntitySnapshot): boolean {
    if (!this.state.roster.some(r => r.id === target.id && r.status === 'following')) return false;
    const { damage, shoveTicks } = infectedHumanBite,
      w = this.world;
    if (target.health.current <= damage) return false;
    target.health.current -= damage;
    if (biter.combat) biter.combat.staggerUntil = Math.max(biter.combat.staggerUntil, w.tick + shoveTicks);
    w.events.emit({
      type: 'infected.attack',
      tick: w.tick,
      sourceId: biter.id,
      attackId: 0,
      targetId: target.id,
      special: 'bite',
      amount: damage,
    });
    return true;
  }
  /** Eighteen metres covers the three-column formation while requiring every living member to accompany the courier. */
  corridorGroup() {
    const p = this.world.entities.get(1)!.transform,
      live = this.state.roster.filter(r => r.status === 'following');
    const missing = live.filter(r => distance(this.world.entities.get(r.id)!.transform, p) > l7FollowerRangeM);
    return { total: live.length, near: live.length - missing.length, missing };
  }
  follower(e: EntitySnapshot): boolean {
    const r = this.state.roster.find(r => r.id === e.id);
    if (!r || r.status !== 'following') return false;
    if (l7DepartureOf(this.world)?.claims(e)) return true;
    if (e.passengerOf === undefined && this.yieldToCourier(e)) return true;
    const w = this.world,
      p = w.entities.get(1)!,
      c = e.civilian!,
      s = c.survivor!;
    s.briskAt = w.tick;
    c.state = 'calm';
    c.story = null;
    s.cover = false;
    if (this.stepAwayFromBiter(e)) return true;
    const launcher = this.launcher();
    if (launcher && distance(p.transform, launcher.transform) < 8) {
      // Before arming, a facing change must not swing the column through the
      // pickup. Keep each survivor in the same separate slot used at arrival.
      const exit = { x: launcher.transform.x - l7Rocket.exitOffset[0], z: launcher.transform.z - l7Rocket.exitOffset[1] };
      const road = l7Encounters.streets[0],
        heading = leaderHeading(-dAtan2(road.z - exit.z, road.x - exit.x));
      const origin = { x: exit.x - heading.x * 3.5, z: exit.z - heading.z * 3.5 };
      w.npcs!.move(e, formationSlot(origin, heading, s.slot, false), this.followerSpeedMs(), c, 0.3);
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
    if (this.walkPocketRoute(e)) return true;
    const d = distance(e.transform, p.transform),
      slot = s.slot,
      v = p.survivor!.velocity;
    // Departure slots follow the walked corridor around the parked bus.
    const goal = this.formationGoal(p.transform, v, slot);
    const nav = this.followerNavigation();
    // Keep followers on their individual slots when the leader turns. Falling
    // back to the leader position sends the whole formation to one crowded point.
    const target = nav.clear(goal.x, goal.z, 0.35) ? goal : snapToClear(w, goal, 0.35);
    if (distance(e.transform, target) > 0.6) {
      // Reuse the crowd's connected route across the city. Until that field
      // reaches a follower, short searches fit the shared A* scratch budget.
      let destination = target;
      // Straight-line proximity can hide a long street detour. Start the
      // connected route at the same range that makes the group wait; nearby
      // followers otherwise keep replacing an unfinished shared A* search.
      if (d > l7FollowerRangeM) {
        const cell = nav.nearestCell(e.transform.x, e.transform.z, 0.35);
        let next = nav.flowNext(cell);
        if (next >= 0 && next !== cell) {
          // A straight eight-metre goal can land inside a building and snap
          // back to this same wall forever. Follow the connected crowd route.
          for (let i = 0; i < 7; i++) next = nav.flowNext(next);
          this.waypoint.x = nav.x(next);
          this.waypoint.z = nav.z(next);
          c.panic!.target = null;
          destination = this.waypoint;
        } else {
          if (!c.panic!.target || distance(e.transform, c.panic!.target) <= 0.6) {
            if ((w.tick + e.id) % 30 !== 0) return true;
            const length = distance(e.transform, target);
            const local = {
              x: e.transform.x + ((target.x - e.transform.x) * 8) / length,
              z: e.transform.z + ((target.z - e.transform.z) * 8) / length,
            };
            const budget = gameplayTier(w) === 'low' ? 200 : 400;
            if (!steerRoute(nav, e.transform, local, c, 0.35, this.waypoint, budget)) {
              this.escapePocket(e);
              return true;
            }
            const cell = nav.nearestCell(local.x, local.z, 0.35);
            c.panic!.target = { x: nav.x(cell), z: nav.z(cell) };
          }
          destination = c.panic!.target;
        }
      } else c.panic!.target = null;
      let approach = this.approaches.get(e.id);
      if (!approach) {
        approach = { x: e.transform.x, z: e.transform.z, at: w.tick };
        this.approaches.set(e.id, approach);
      }
      if (distance(e.transform, approach) > 0.05) {
        approach.x = e.transform.x;
        approach.z = e.transform.z;
        approach.at = w.tick;
      }
      if (approach.around && distance(e.transform, approach.around[0]) < 0.15) approach.around.shift();
      if (!approach.around?.length) delete approach.around;
      // The pre-boarding corridor wait has no recovery timer. Use the bus
      // approach's swept corpse detour here too, so a dead Alpha cannot hold
      // the whole group at the corridor objective indefinitely.
      if (!approach.around && w.tick - approach.at >= 30 && (w.tick + e.id) % 15 === 0) approach.around = corpseDetour(w, e, destination);
      if (approach.around) destination = approach.around[0];
      // Injury remains visible in the carried story state; it must not turn
      // one evacuee into a straggler the player has to babysit.
      // Every slot has the same catch-up speed through street corners.
      const budget = d > l7FollowerRangeM ? (gameplayTier(w) === 'low' ? 200 : 400) : 1600;
      w.npcs!.move(e, destination, this.followerSpeedMs(), c, 0, budget, nav);
    }
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  /** c5 D6 (P1): between bites an evacuee used to stand calm in its slot with the biter at arm's length (the L7 column
   * owns travel, so the generic flee never runs). A living infected within two metres makes it run to the far side of
   * the courier, away from the biter, with the flee animation; the formation resumes once nothing is that close. */
  private stepAwayFromBiter(e: EntitySnapshot): boolean {
    const w = this.world,
      p = w.entities.get(1)!.transform,
      c = e.civilian!;
    let biter: EntitySnapshot | undefined,
      best = 2.2 * 2.2;
    for (const o of w.infected!.active) {
      if (
        o.health.current <= 0 ||
        o.hidden ||
        o.corpse ||
        o.infected?.hidden ||
        o.infectionRise ||
        Math.abs(o.transform.y - e.transform.y) > 1.2
      )
        continue;
      const d = (o.transform.x - e.transform.x) ** 2 + (o.transform.z - e.transform.z) ** 2;
      if (d < best) {
        best = d;
        biter = o;
      }
    }
    if (!biter) return false;
    // Safe point: beyond the courier on the line biter -> courier, so the courier stands between them.
    let ux = p.x - biter.transform.x,
      uz = p.z - biter.transform.z;
    const ul = dHypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const safe = { x: p.x + ux * 2, z: p.z + uz * 2 };
    const dx = safe.x - e.transform.x,
      dz = safe.z - e.transform.z,
      dl = dHypot(dx, dz);
    if (dl < 0.4) return false;
    const step = Math.min(4, dl),
      nav = this.followerNavigation();
    const goal = { x: e.transform.x + (dx / dl) * step, z: e.transform.z + (dz / dl) * step };
    const target = nav.clear(goal.x, goal.z, 0.35) ? goal : snapToClear(w, goal, 0.35);
    c.state = 'flee';
    c.panic!.target = null;
    w.npcs!.move(e, target, this.followerSpeedMs(), c, 0.2);
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  /** A dead Alpha can close an entire alley. Route the human column around
   * that closure before it packs against the corpse; infected routing stays
   * independent. Physical movement still checks every full-size body. */
  private followerNavigation(): NavGrid {
    const w = this.world,
      source = w.infected!.nav;
    if (this.routeTick === w.tick && this.routeNav) return this.routeNav;
    this.routeTick = w.tick;
    const bodies = [...w.entities.iterate()].filter(body => !body.hidden && solidLargeCorpse(body));
    if (!bodies.length) return (this.routeNav = source);
    const key = bodies.map(body => `${body.id}:${body.transform.x}:${body.transform.z}:${actorRadius(body)}`).join('|');
    if (
      !this.corpseRoutes ||
      this.corpseRoutes.source !== source ||
      this.corpseRoutes.revision !== source.revision ||
      this.corpseRoutes.bodies !== key
    ) {
      const nav = source.withClearance(source.clearance);
      for (const body of bodies) {
        const radius = actorRadius(body);
        nav.setBlocker(
          body.id,
          { x: body.transform.x, z: body.transform.z, y: body.transform.y, halfX: radius, halfZ: radius, halfY: radius, navBlocker: true },
          true,
        );
      }
      this.corpseRoutes = { source, revision: source.revision, bodies: key, nav };
    }
    const nav = this.corpseRoutes.nav,
      p = w.entities.get(1)!.transform;
    nav.flow(p.x, p.z, 1500);
    return (this.routeNav = nav);
  }
  /** The courier can reverse through her column before boarding owns it. A
   * formation target behind her otherwise asks the front rank to walk into her.
   * Step sideways using ordinary swept walking; stationary players stay put. */
  private yieldToCourier(e: EntitySnapshot): boolean {
    const w = this.world,
      move = w.inputFrame.move,
      speed = dHypot(move.x, move.z);
    if (speed < 0.1 || !w.solids.blockingBody(1)?.civilian?.survivor) return false;
    const p = w.entities.get(1)!.transform,
      dx = e.transform.x - p.x,
      dz = e.transform.z - p.z;
    if (Math.abs(e.transform.y - p.y) >= 1.2) return false;
    const hx = move.x / speed,
      hz = move.z / speed,
      along = dx * hx + dz * hz,
      lateral = dz * hx - dx * hz;
    if (along < -0.3 || along > 2.2 || Math.abs(lateral) > 1) return false;
    const side = lateral ? Math.sign(lateral) : e.civilian!.survivor!.slot % 2 ? 1 : -1;
    const nav = w.infected!.nav,
      radius = actorRadius(e);
    for (const sign of [side, -side]) {
      const shift = sign * 1.3 - lateral;
      const target = { x: e.transform.x - hz * shift, z: e.transform.z + hx * shift };
      if (!nav.clear(target.x, target.z, radius) || !nav.visible(e.transform, target, radius)) continue;
      const c = e.civilian!;
      c.vehicleYield = { target, until: w.tick + 15 };
      c.state = 'calm';
      c.story = null;
      c.survivor!.cover = false;
      c.survivor!.briskAt = w.tick;
      w.npcs!.move(e, target, this.followerSpeedMs(), c, 0.1);
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
    return false;
  }
  /** At either quality, follow the courier's walked boarding corner two abreast
   * instead of swinging the tail across the parked vehicles. */
  private formationGoal(player: EntitySnapshot['transform'], velocity: Point, slot: number): Point {
    const last = this.trail.at(-1);
    if (last && distance(last, player) > 6) this.trail.length = 0;
    if (!last || distance(last, player) >= 0.4) {
      this.trail.push({ x: player.x, z: player.z });
      if (this.trail.length > 128) this.trail.shift();
    }
    if (this.state.started || this.world.missions?.state.steps.departure?.status === 'active') {
      let remaining = 1.4 + Math.floor(slot / 3) * 0.8,
        newer: Point = player;
      for (let i = this.trail.length - 1; i >= 0; i--) {
        const older = this.trail[i],
          length = distance(older, newer);
        if (length >= remaining && length > 0) {
          const hx = (newer.x - older.x) / length,
            hz = (newer.z - older.z) / length;
          const side = ((slot % 3) - 1) * 0.8;
          const centre = { x: newer.x - hx * remaining, z: newer.z - hz * remaining };
          const goal = { x: centre.x - hz * side, z: centre.z + hx * side };
          const nav = this.followerNavigation();
          // A lateral slot beside the walked trail can cross a wreck's edge.
          // Use the walked centreline instead of snapping across that blocker.
          return nav.clear(goal.x, goal.z, 0.35) && nav.visible(centre, goal, 0.35) ? goal : centre;
        }
        remaining -= length;
        newer = older;
      }
    }
    const previous = this.trail.at(-2),
      newest = this.trail.at(-1);
    const walked = previous && newest ? { x: newest.x - previous.x, z: newest.z - previous.z } : velocity;
    const heading =
      dHypot(velocity.x, velocity.z) > 0.8
        ? leaderHeading(player.yaw, velocity)
        : dHypot(walked.x, walked.z) > 0.01
          ? { x: walked.x / dHypot(walked.x, walked.z), z: walked.z / dHypot(walked.x, walked.z) }
          : leaderHeading(player.yaw);
    return formationSlot(player, heading, slot, false);
  }
  /** Rounded physical bodies can be separated into a gap the conservative
   * crowd bake closes. Find a short real walk back to the connected flow,
   * retaining every collider and the follower's complete capsule footprint. */
  private escapePocket(e: EntitySnapshot): void {
    const w = this.world,
      nav = w.infected!.nav,
      radius = actorRadius(e) + 0.01,
      origin = e.transform;
    const grid = new NavGrid({ width: 12, depth: 12 }, [], 0, { x: origin.x, z: origin.z }, null, 0.1);
    const bodies = [...w.entities.iterate()].filter(
      body => !body.hidden && solidLargeCorpse(body) && Math.abs(body.transform.y - origin.y) < 1.2,
    );
    for (let cell = 0; cell < grid.blocked.length; cell++) {
      const x = grid.x(cell),
        z = grid.z(cell),
        y = w.districts!.groundHeight(x, z) + 0.7;
      grid.blocked[cell] = Number(
        !nav.contains(x, z, radius) ||
          Math.abs(y - origin.y) > 0.45 ||
          !w.solids.clear({ x, y, z }, radius, e.id, false) ||
          bodies.some(body => dHypot(x - body.transform.x, z - body.transform.z) < radius + actorRadius(body)),
      );
    }
    const from = grid.nearestCell(origin.x, origin.z),
      reached = grid.reachableFrom(from);
    let best = -1,
      score = Infinity;
    for (let cell = 0; cell < reached.length; cell++) {
      if (!reached[cell]) continue;
      const x = grid.x(cell),
        z = grid.z(cell),
        global = nav.cell(x, z);
      if (global < 0 || nav.blocked[global] || nav.distance[global] < 0) continue;
      const rank = dHypot(x - origin.x, z - origin.z) + nav.distance[global] * 0.001;
      if (rank < score) {
        score = rank;
        best = cell;
      }
    }
    const path: number[] = [];
    if (best < 0 || !grid.path(from, best, path, Infinity)) return;
    path.unshift(from);
    this.pocketRoutes.set(e.id, { revision: nav.revision, points: path.map(cell => ({ x: grid.x(cell), z: grid.z(cell) })) });
    e.civilian!.path.length = 0;
    e.civilian!.goal = -1;
    e.civilian!.panic!.target = null;
    this.walkPocketRoute(e);
  }
  private walkPocketRoute(e: EntitySnapshot): boolean {
    const route = this.pocketRoutes.get(e.id);
    if (!route) return false;
    const w = this.world;
    if (route.revision !== w.infected!.nav.revision) {
      this.pocketRoutes.delete(e.id);
      return false;
    }
    while (route.points.length && distance(e.transform, route.points[0]) < 0.00001) route.points.shift();
    if (!route.points.length) {
      this.pocketRoutes.delete(e.id);
      this.approaches.delete(e.id);
      return false;
    }
    const target = route.points[0],
      dx = target.x - e.transform.x,
      dz = target.z - e.transform.z,
      length = dHypot(dx, dz);
    const direction = { x: dx / length, z: dz / length };
    const wanted = Math.min(length, this.followerSpeedMs() / 60),
      radius = actorRadius(e);
    // Static sweeps use square-expanded boxes. Sample the rounded physical
    // footprint with 1 cm extra clearance at <=1 cm intervals: every point
    // between samples is therefore clear for the complete original radius.
    let step = 0;
    const samples = Math.ceil(wanted / 0.01);
    for (let i = 1; i <= samples; i++) {
      const next = (wanted * i) / samples;
      const point = { x: e.transform.x + direction.x * next, z: e.transform.z + direction.z * next, y: e.transform.y };
      if (!w.solids.clear(point, radius + 0.01, e.id)) {
        // An actor already touching a flat face can first leave that face
        // through the ordinary conservative sweep before gaining the margin.
        step = Math.max(step, w.solids.sweep(e, direction, wanted));
        break;
      }
      step = next;
    }
    // Contact can invalidate a fine-grid escape leg after it was planned.
    // Release a blocked route so ordinary navigation can replan.
    if (step <= 1e-6) {
      this.pocketRoutes.delete(e.id);
      return false;
    }
    // This is continuous, swept locomotion, including the tight rounded
    // corners that the square-margin route grid cannot represent.
    w.solids.wrote(e, 'l7.pocket-walk');
    delete e.locomotion;
    e.transform.x += direction.x * step;
    e.transform.z += direction.z * step;
    e.transform.yaw = -dAtan2(dz, dx);
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  snapshot() {
    return {
      state: structuredClone(this.state),
      prepared: this.prepared,
      queue: structuredClone(this.world.infected!.director.queue),
      seen: [...this.seen],
      trail: structuredClone(this.trail),
      tick: this.world.tick,
    };
  }
  restore(saved: unknown): void {
    const record = saved as ReturnType<LevelSevenEncounters['snapshot']>;
    this.state = structuredClone(record.state);
    this.prepared = record.prepared;
    this.approaches.clear();
    this.pocketRoutes.clear();
    this.corpseRoutes = undefined;
    this.routeNav = undefined;
    this.routeTick = -1;
    this.trail.splice(0, this.trail.length, ...(record.trail ?? []));
    this.state.waitAt += this.world.tick - record.tick;
    if (this.state.alarm) this.state.alarm.until += this.world.tick - record.tick;
    this.seen.clear();
    for (const arrival of this.state.arrivals) this.seen.add(`${arrival.group}:${arrival.id}`);
    const director = this.world.infected!.director;
    director.queue.splice(0, director.queue.length, ...structuredClone(record.queue));
    this.reserveSlots();
  }
  /** Keep authored Alpha slots and their actors through a checkpoint retry; the PO total is per full run. */
  restoreRetry(saved: ReturnType<LevelSevenEncounters['snapshot']>, actors: EntitySnapshot[]): void {
    const arrivals = new Map([...this.state.arrivals, ...saved.state.arrivals].map(a => [`${a.group}:${a.id}`, a]));
    this.state.arrivals = [...arrivals.values()].sort((a, b) => a.tick - b.tick || a.id - b.id);
    this.state.finalReady ||= saved.state.finalReady;
    for (const arrival of this.state.arrivals) this.seen.add(`${arrival.group}:${arrival.id}`);
    for (const actor of actors) {
      const current = this.world.entities.get(actor.id);
      if (!current || current.archetype !== actor.archetype || current.infected?.pack !== actor.infected?.pack) {
        const restored = structuredClone(actor);
        this.world.entities.replace(restored);
        const activeIndex = this.world.infected!.active.findIndex(e => e.id === restored.id);
        if (activeIndex >= 0) this.world.infected!.active.splice(activeIndex, 1);
        if (!restored.corpse) this.world.infected!.active.push(restored);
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
