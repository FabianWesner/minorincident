import { deterministicAtan2 } from '../../core/deterministicMath';
import { angleDelta } from '../locomotion/MotionResponse';
import { leastCrowdedModel, crowdAppearance, shirtTones, regularInfectedModels } from '../../data/crowdAppearance';
import { isCorgi, storyProtected } from '../npc/storyProtection';
import { SimPhase } from '../../core/EventBus';
import { Rng } from '../../core/Rng';
import { l9Course } from '../../data/l9';
import { l1v2 } from '../../data/l1v2';
import { civilianRoles, l1Pedestrians } from '../../data/npcs';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { CivilianActivity, CivilianProp, CivilianState, Point } from '../npc/types';
import { keepsLook, type Appearance } from './appearance';
import { HumanTargets } from './humans';
import { defendHuman } from '../npc/defence';
import { combatHeightReachable } from '../combat/height';
import { updateAlly } from './Allies';
import { followSeat, leaveSeat } from '../npc/MorningRoutines';
import { updateSurvivor } from './Survivors';
import type { BiteEvent, InfectionPhase, LosBlockerRegistry, SpeedTier, Vec2 } from './types';

const ticks = (seconds: number) => Math.round(seconds * 60);
const civ = l1v2.civilians;
/** PO Q-159: a sheltering or hiding person cowers only while a live infected is this close (metres). */
export const cowerThreatM = 15;
/** Seconds of each transformation phase except collapse, which takes the rest of the 3.0 +/- 0.5 s (section 5.7). */
const phaseS = { stagger: 0.5, eyes: 0.7, rise: 0.6 } as const;
/** PO 11-29: longest wait (s) of a turned body for a free infected slot before it stays dead. */
export const holdS = 30;
/** A transformation that still owns its future director slot. A body waiting at the cap (holdUntil) does not:
 * announced/authored arrivals outrank it, and it rises only into a slot nobody else is owed. */
export const ownsTurnSlot = (e: EntitySnapshot): boolean => !!e.infection && !e.infected && e.infection.holdUntil === undefined;
/** Skin blend toward ash-green at the end of the collapse (section 5.7: 0 to 40 %). */
const skinBlend = 0.4;
const mobile = new Set<CivilianState>(['calm', 'alarmed', 'flee']);

/** A refuge doorstep (people shelter outside its closed door) or an off-map exit. */
export interface Refuge {
  id: string;
  x: number;
  z: number;
}
export interface OutbreakOptions {
  /** Refuge doors and map edges a fleeing pedestrian runs to (anchors `refuge-door-*`, `edge-in-*`). */
  refuges: Refuge[];
  /** Named positions for anchor-only accident events (`l1.blast` at `lab-door`, ...). */
  anchors?: Record<string, Vec2>;
  tier?: 'high' | 'low';
  /** A refuge a person cannot get to (L4: the solid military perimeter between them) is skipped when choosing where to flee. */
  reachable?: (from: Vec2, refuge: Refuge) => boolean;
}
export interface PedestrianOptions {
  child?: boolean;
  role?: string;
  model?: string;
  tint?: string;
  accessories?: string[];
  handProp?: string | null;
  tier?: SpeedTier;
  waypoints?: Point[];
  faces?: (Point | null)[];
  yaw?: number;
  /** m1-civlife schedule (sit/chat/water/look/walk/door/inside). Derived from waypoints/faces when omitted. */
  schedule?: CivilianActivity[];
  /** Walk speed override (joggers). */
  walkSpeed?: number;
}

/** HP multiplier of the infected archetype a turned armed ally becomes, by ally role.
 * PO 2026-10-13: "When a solidier becomes a Zombie, then this Zombie has 50% more health";
 * "When a police officer becomes a Zombie, then this Zombie has 25% more health". Other roles are unchanged. */
export const TURNED_ALLY_HP: Readonly<Record<string, number>> = { soldier: 1.5, officer: 1.25 };

/**
 * L1 v2 pedestrians and systemic outbreak (specs/epic-19 sections 5.1, 5.7, 5.9). Replaces the E08 civilian lifecycle
 * when installed (`world.npcs.civilians.outbreak`): routines, notice (sight cone + hearing), startle, flight to
 * refuges, 1.0 s grab with rescue window, bite, and the 3 s transformation that turns the SAME entity into an
 * infected with the same asset, tint and accessories. Lane C's infected AI chases and reaches humans; this class
 * detects the contact, owns the grab/bite, and emits `outbreak.bite` / `outbreak.infection` / `outbreak.civilian-escaped`.
 */
export class Outbreak {
  readonly rng: Rng;
  readonly humans: HumanTargets;
  readonly stats = { bites: 0, turned: 0, killed: 0, escaped: 0, rescued: 0 };
  /** Tick of the first living infected in the level; -1 before the accident. */
  started = -1;
  /** Optional dynamic line-of-sight blockers (gates, car-wash curtain) registered by lane C/F. */
  blockers: LosBlockerRegistry | null = null;
  readonly refuges: Refuge[];
  private readonly heard: { x: number; z: number; tick: number }[] = [];
  /** ally-combat-feel: allied gunshots of the last second (shooter and target); calm unarmed people within `gunfireM` stop what they do. */
  private readonly gunfire: { x: number; z: number; tx: number; tz: number; tick: number }[] = [];
  private readonly rescue = new Set<number>();
  /** People convulsing on the ground this tick: witnesses notice them like an infected. */
  private readonly turning: EntitySnapshot[] = [];
  private emitting = false;
  private readonly offs: (() => void)[] = [];
  constructor(
    readonly world: SimWorld,
    readonly options: OutbreakOptions,
  ) {
    this.rng = new Rng(world.seed, 'outbreak');
    this.humans = new HumanTargets(world);
    const ai = world.infected!;
    ai.director.levelCap = l1v2.director.capHigh;
    ai.director.tier = options.tier ?? 'high';
    this.refuges = options.refuges.map(r => ({ id: r.id, ...this.snap(r) }));
    const hear = (event: { type: string; position?: Vec2; anchor?: string }) => {
      const p = event.position ?? (event.anchor ? options.anchors?.[event.anchor] : undefined);
      if (p) this.hear(p);
    };
    this.offs.push(world.events.on('l1.blast', hear), world.events.on('l1.screams', hear));
    this.offs.push(
      world.events.on('ally.attack', event => {
        if (event.type !== 'ally.attack' || !event.from || !event.to || event.role === 'firefighter') return;
        const last = this.gunfire[this.gunfire.length - 1];
        if (last && last.tick === event.tick && Math.hypot(last.x - event.from.x, last.z - event.from.z) < 3) return;
        this.gunfire.push({ x: event.from.x, z: event.from.z, tx: event.to.x, tz: event.to.z, tick: event.tick });
      }),
    );
    this.offs.push(
      world.events.on(
        'sim.tick',
        () => {
          this.dressInfected();
          // Combat later in the tick may remove the last nearby threat. Clear its
          // cower pose before rendering, rather than leaving a stale reaction.
          if (world.scenario === 'L4')
            for (const e of world.entities.iterate())
              if (e.civilian?.story?.clip === 'npc-cower' && !e.infection && !this.threatNear(e)) e.civilian.story = null;
        },
        SimPhase.cleanup,
      ),
    );
    this.offs.push(
      world.events.on('outbreak.bite', event => {
        if (event.type === 'outbreak.bite' && !this.emitting) this.externalBite(event);
      }),
    );
    // Lane C's L1 brain grabs on contact and owns the 1.0 s hold and the rescue; the victim only mirrors it here.
    this.offs.push(
      world.events.on('civilian.grabbed', event => {
        if (event.type === 'civilian.grabbed' && !this.emitting && this.aiBites()) this.grabbedBy(event.targetId, event.sourceId);
      }),
    );
    this.offs.push(
      world.events.on('combat.hit', event => {
        if (event.type !== 'combat.hit') return;
        if (world.npcs?.civilians.holds(event.targetId)) this.rescue.add(event.targetId);
      }),
    );
  }
  /** True when lane C's L1 infected brain is active (D-GROVE): it grabs, holds, rescues and emits `outbreak.bite`. */
  aiBites(): boolean {
    return !!this.world.infected?.l1;
  }
  private grabbedBy(targetId: number, sourceId: number): void {
    const e = this.world.entities.get(targetId),
      c = e?.civilian,
      attacker = this.world.entities.get(sourceId);
    if (!e || storyProtected(this.world, e) || !c?.l1 || e.infection || !attacker || !mobile.has(c.state)) return;
    delete c.l1.doorAt;
    c.attacker = sourceId;
    c.threat.x = attacker.transform.x;
    c.threat.z = attacker.transform.z;
    if (!c.ally?.gun && c.ally?.role !== 'officer' && c.ally?.role !== 'soldier') this.dropProp(e);
    if (c.ally && (c.ally.gun || c.ally.role === 'officer' || c.ally.role === 'soldier')) {
      c.ally.nextAttack = this.world.tick;
      c.ally.strikeAt = 0;
      c.ally.step = undefined;
      c.story = null;
    }
    this.state(e, 'grabbed', ticks(civ.grabS));
    this.face(e, attacker.transform, Math.PI);
    this.hear(e.transform);
  }
  dispose(): void {
    this.offs.forEach(off => off());
    this.offs.length = 0;
  }
  private snap(p: Vec2): Vec2 {
    const nav = this.world.infected!.nav;
    if (nav.clear(p.x, p.z, 0.35)) return { x: p.x, z: p.z };
    const cell = nav.nearestCell(p.x, p.z);
    return cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : { x: p.x, z: p.z };
  }
  private range([min, max]: readonly [number, number]): number {
    return min + this.rng.next() * (max - min);
  }
  /** A scream or blast; pedestrians within 12 m notice it (infected never hear in L1). */
  hear(position: Vec2): void {
    this.heard.push({ x: position.x, z: position.z, tick: this.world.tick });
  }

  private shirtOf(id: number): string {
    this.rng.next(); // Preserve the former random-shirt sample's place in the gameplay stream.
    return shirtTones[crowdAppearance(id).shirt];
  }
  private crowdModel(at: Point, infected = false): string {
    const models = infected && this.world.scenario === 'L1' ? [...l1Pedestrians.models, 'inf.common-worker'] : l1Pedestrians.models;
    const counts = new Map<string, number>(models.map(model => [model, 0]));
    for (const e of this.world.entities.iterate())
      if (
        !e.hidden &&
        e.health.current > 0 &&
        Boolean(e.infected) === infected &&
        keepsLook(e) &&
        Math.hypot(e.transform.x - at.x, e.transform.z - at.z) < 30 &&
        counts.has(e.appearance!.asset)
      )
        counts.set(e.appearance!.asset, counts.get(e.appearance!.asset)! + 1);
    return leastCrowdedModel(models, counts, Math.floor(this.rng.next() * 0x100000000));
  }

  /** One L1 pedestrian with a seeded look, speeds and a calm routine. Returns the entity id.
   * `admit = false` hands placement to the alarm caller in this same synchronous transaction. */
  spawnPedestrian(position: Point, options: PedestrianOptions = {}, admit = true): number {
    const civilians = this.world.npcs!.civilians;
    const role = options.role ?? civilianRoles[Math.floor(this.rng.next() * civilianRoles.length)].role;
    const model = options.child ? 'npc.civilian-kid' : (options.model ?? this.crowdModel(position));
    const waypoints = options.waypoints ?? [position];
    // Plain loops become civlife walks; a point with something to face becomes a short look (window, flowers, partner).
    const schedule: CivilianActivity[] =
      options.schedule ??
      waypoints.map((target, i) =>
        options.faces?.[i]
          ? {
              activity: 'look',
              anchor: 'l1/look',
              target,
              facing: options.faces[i]!,
              ticks: ticks(2 + this.rng.next() * 6),
              prop: (options.handProp as CivilianProp) ?? undefined,
            }
          : { activity: 'walk', anchor: 'l1/walk', target, ticks: 1, prop: (options.handProp as CivilianProp) ?? undefined },
      );
    const id = civilians.spawn(role, position, { waypoints: schedule.map(s => s.target), model, schedule, child: options.child }, admit);
    const e = this.world.entities.get(id)!,
      c = e.civilian!;
    e.transform.yaw = options.yaw ?? this.rng.next() * Math.PI * 2;
    const tier: SpeedTier =
      options.tier ??
      (model === 'npc.civilian-elderly' || role === 'bathrobe-neighbor'
        ? 'frail'
        : role === 'jogger' || this.rng.next() < l1Pedestrians.athleticShare
          ? 'athletic'
          : 'average');
    e.appearance = {
      entityId: id,
      asset: model,
      tint: this.freeTint(position, model, options.tint ?? this.shirtOf(id), id),
      accessories: [...(options.accessories ?? [])],
      handProp: options.handProp ?? schedule.find(s => s.prop)?.prop ?? null,
      tier,
    } satisfies Appearance;
    c.l1 = {
      walkSpeed: options.walkSpeed ?? this.range(civ.walkSpeed) * (model === 'npc.civilian-elderly' ? 0.7 : 1),
      fleeSpeed: this.range(civ.fleeSpeed) * (tier === 'frail' ? 0.9 : 1),
      startleTicks: ticks(this.range(civ.startleS)),
      refuge: null,
      target: null,
      repickAt: 0,
      noticed: -1,
    };
    c.pauseUntil = this.world.tick + Math.floor(this.rng.next() * 90);
    return id;
  }

  /**
   * QA1-07: never two people with the same silhouette and shirt within 25 m (pedestrians and infected alike, e.g. lab
   * staff spawned with one requested tint). Keeps the requested tint when it is free, else the next free palette tint.
   */
  private freeTint(at: Vec2, asset: string, tint: string, self: number): string {
    const taken = new Set<string>();
    for (const o of this.world.entities.iterate())
      if (o.id !== self && o.appearance?.asset === asset && keepsLook(o) && Math.hypot(o.transform.x - at.x, o.transform.z - at.z) < 25)
        taken.add(o.appearance.tint.toLowerCase());
    if (!taken.has(tint.toLowerCase())) return tint;
    const shirts = l1Pedestrians.shirts,
      start = Math.max(0, shirts.indexOf(tint as (typeof shirts)[number]));
    for (let k = 1; k <= shirts.length; k++) {
      const t = shirts[(start + k) % shirts.length];
      if (!taken.has(t)) return t;
    }
    return tint;
  }
  /**
   * Every L1 infected is somebody: lab exits, house residents (and a pooled record reused under a new id) get a
   * pedestrian look (random civilian model, free tint) so they render with the turned treatment, never the old runner.
   * Runs in the AI phase and again at cleanup, so spawns from later phases are dressed before the frame renders.
   */
  dressInfected(): void {
    for (const e of this.world.infected!.active) {
      if (e.appearance?.entityId === e.id || e.health.current <= 0 || e.archetype !== 'infected.runner') continue;
      // L4's arriving horde shares the seven existing infected model batches.
      // Original people already own an appearance and keep it through a turn.
      const variant = e.infected?.variant;
      if (this.world.scenario === 'L4' && regularInfectedModels.some(model => model === variant)) {
        // The native infected renderer owns these seven batches. Giving them
        // an appearance would route them to the NPC renderer, which loads only
        // npc.* models, and make the arriving horde invisible.
        delete e.appearance;
        continue;
      }
      const asset = this.crowdModel(e.transform, true);
      const tier: SpeedTier = e.infected?.l1?.tier ?? (asset === 'npc.civilian-elderly' ? 'frail' : 'average');
      e.appearance = {
        entityId: e.id,
        asset,
        tint: this.freeTint(e.transform, asset, this.shirtOf(e.id), e.id),
        accessories: [],
        handProp: null,
        tier,
        bornInfected: true,
      };
    }
  }
  update(): void {
    const world = this.world,
      ai = world.infected!,
      tick = world.tick;
    if (this.started < 0 && ai.active.some(a => a.health.current > 0)) this.started = tick;
    this.dressInfected();
    while (this.heard.length && this.heard[0].tick < tick - 1) this.heard.shift();
    while (this.gunfire.length && this.gunfire[0].tick < tick - 60) this.gunfire.shift();
    this.turning.length = 0;
    for (const e of world.entities.iterate()) if (e.infection && e.infection.phase !== 'stagger') this.turning.push(e);
    for (const e of world.entities.iterate()) {
      const c = e.civilian;
      if (!c || (c.pet && !c.zooAnimal) || !c.l1) continue;
      // Hidden passengers are owned by their vehicle. Running a civilian's
      // ambient schedule here can finish an activity and clear `hidden`,
      // leaving the passenger visible at the vehicle's last world position.
      // Other hidden civilians keep their routine clock running inside shops/houses.
      // Vehicle exit animation may temporarily hide a grabbed passenger;
      // its evacuation struggle clock must keep running during that handoff.
      if (e.hidden && c.state === 'grabbed' && world.missions?.l9?.driving.state.roster.includes(e.id)) {
        this.held(e);
        continue;
      }
      if (e.hidden) {
        if (e.passengerOf === undefined && c.state === 'calm' && !e.infection) this.routine(e);
        continue;
      }
      if (e.infection) {
        this.transform(e);
        continue;
      }
      if (c.state === 'grabbed') {
        this.held(e);
        continue;
      }
      if (c.state === 'finished' || c.state === 'infected') continue;
      if (e.combat?.statuses.some(status => status.kind === 'stunned' && status.expires > tick)) continue;
      // L7 travel and kerb-yield orders must not walk a knocked-down evacuee
      // across the street while its displayed body is still on the ground.
      if (world.scenario === 'L7' && c.survivor?.mode === 'follow' && tick < c.knockedUntil) continue;
      if (c.state === 'calm') this.shelterCower(e);
      if (world.missions?.state.l3?.waitingIds?.includes(e.id)) {
        this.routine(e);
        continue;
      }
      if (c.zooAnimal) {
        this.animalRoutine(e);
        continue;
      }
      if (c.vehicleYield && c.vehicleYield.until > tick && ['calm', 'hide', 'alarmed', 'flee'].includes(c.state)) {
        this.world.npcs!.move(e, c.vehicleYield.target, c.l1.walkSpeed * 1.5, c, 0.15);
        continue;
      }
      if (c.vehicleYield && c.vehicleYield.until <= tick) delete c.vehicleYield;
      if (world.missions?.l9?.driving.claims(e)) continue;
      if (world.scenario === 'L5') world.combat?.pickups.armSurvivor(e);
      // Metro ingress, L6 evacuation and L8 boarding own the following column. Self-defence
      // otherwise holds armed walkers back or scatters unarmed evacuees before
      // updateSurvivor can give them the group's route.
      const subwayPhase = world.missions?.state.l6?.phase;
      if (
        c.survivor &&
        c.ally &&
        c.ally.run &&
        (subwayPhase === 'retreat' || subwayPhase === 'exit') &&
        world.missions?.state.l6?.survivors.some(r => r.id === e.id && r.status === 'following')
      ) {
        updateAlly(world, e, (a, b, id) => this.sees(a, b, id));
        continue;
      }
      if (
        c.survivor &&
        (world.missions?.state.l5?.metroAt || subwayPhase === 'retreat' || subwayPhase === 'exit' || world.missions?.l8?.breached) &&
        updateSurvivor(world, e)
      )
        continue;
      if ((!c.ally || c.survivor) && defendHuman(world, e)) continue;
      // E20 §5.2: allied fighters engage visible infected instead of fleeing (still biteable humans).
      if (c.survivor && updateSurvivor(world, e)) continue;
      if (c.ally && updateAlly(world, e, (a, b, id) => this.sees(a, b, id))) continue;
      // L5's sheltered station residents keep their indoor routines until L6's breach.
      // They are already protected story actors; outside panic must not send them out of the station.
      if (world.missions?.state.l5?.stationIds.includes(e.id)) {
        this.routine(e);
        continue;
      }
      if (c.schedule && (c.state === 'calm' || c.state === 'alarmed')) followSeat(this.world, e);
      if ((tick + e.id) % 6 === 0 || this.heard.length) this.perceive(e);
      if (c.state === 'calm' && this.gunfire.length && (tick + e.id) % 6 === 3) this.hearGunfire(e);
      if (c.state === 'calm') this.routine(e);
      else if (c.state === 'alarmed') {
        this.face(e, c.threat, 0.2);
        if (tick >= c.until) {
          this.state(e, 'flee');
          c.l1.repickAt = tick;
        }
      } else if (c.state === 'flee' || c.state === 'hide') this.flee(e);
      if (!e.hidden && e.civilian && mobile.has(c.state) && (tick + e.id) % 2 === 0 && !this.aiBites()) this.contact(e);
    }
  }

  /** PO Q-159 ("people behave strange"): sheltering/hiding people cower only while a live infected is within `cowerThreatM`; otherwise they stand alert. */
  threatNear(e: EntitySnapshot): boolean {
    for (const a of this.world.infected?.active ?? [])
      if (
        a.health.current > 0 &&
        !a.hidden &&
        !a.infected?.hidden &&
        Math.hypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) < cowerThreatM
      )
        return true;
    for (const a of this.turning)
      if (
        a !== e &&
        a.infection &&
        a.health.current > 0 &&
        !a.hidden &&
        Math.hypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) < cowerThreatM
      )
        return true;
    return false;
  }
  private shelterCower(e: EntitySnapshot): void {
    const c = e.civilian!,
      anchor = c.schedule?.[c.scheduleStep ?? 0]?.anchor;
    if ((anchor !== 'refuge/shelter' && anchor !== 'fight/hide') || (c.story && c.story.clip !== 'npc-cower')) return;
    if (c.ally) {
      if (c.story?.clip === 'npc-cower') c.story = null;
      return;
    }
    if (
      this.world.scenario === 'L4' &&
      anchor === 'refuge/shelter' &&
      c.l1?.refuge?.startsWith('refuge-door-') &&
      !c.l1.refuge.startsWith('refuge-door-camp-')
    ) {
      const refuge = this.refuges.find(r => r.id === c.l1!.refuge)!;
      const peers = [...this.world.entities.iterate()].filter(
        other => other !== e && !other.hidden && other.health.current > 0 && other.civilian?.l1?.refuge === refuge.id,
      );
      // Old checkpoint huddles also return to a free reservation before entering.
      if (peers.some(other => other.id < e.id && Math.hypot(other.transform.x - e.transform.x, other.transform.z - e.transform.z) < 0.7)) {
        const spot = this.refugeSpot(e, refuge);
        if (spot) {
          c.l1.target = spot;
          delete c.l1.doorAt;
          this.state(e, 'flee');
          c.path.length = 0;
          c.goal = -1;
          return;
        }
      }
      const distance = Math.hypot(e.transform.x - refuge.x, e.transform.z - refuge.z);
      const entering = peers.some(other => other.civilian!.schedule?.[other.civilian!.scheduleStep ?? 0]?.anchor === 'refuge/enter');
      const ahead = peers.some(
        other =>
          other.civilian!.state === 'calm' &&
          other.civilian!.schedule?.[other.civilian!.scheduleStep ?? 0]?.anchor === 'refuge/shelter' &&
          Math.hypot(other.transform.x - refuge.x, other.transform.z - refuge.z) < distance - 0.05,
      );
      if (!entering && !ahead && this.world.tick >= (c.l1.doorAt ?? 0)) {
        const nav = this.world.infected!.nav,
          cell = nav.nearestCell(refuge.x, refuge.z, 0.35);
        const entry = { x: nav.x(cell), z: nav.z(cell) };
        if (cell >= 0 && Math.hypot(entry.x - refuge.x, entry.z - refuge.z) <= 1.6) {
          c.story = null;
          c.schedule = [
            { activity: 'walk', anchor: 'refuge/enter', target: entry, facing: refuge, ticks: 1 },
            { activity: 'inside', anchor: 'refuge/inside', target: entry, ticks: ticks(600) },
          ];
          c.scheduleStep = 0;
          c.activityUntil = 0;
          c.path.length = 0;
          c.goal = -1;
          return;
        }
      }
    }
    const near = this.threatNear(e);
    if (!near && c.story) c.story = null;
    else if (near && !c.story) c.story = { clip: 'npc-cower', start: this.world.tick };
  }
  private state(e: EntitySnapshot, state: CivilianState, duration = 0): void {
    const c = e.civilian!;
    if (c.state === 'grabbed' && state !== 'grabbed') this.world.npcs!.civilians.release(c.attacker);
    if (state !== 'calm' && state !== 'alarmed') leaveSeat(e);
    // PO Q-159: a sheltering cower ends when the person runs again.
    if (state !== 'calm' && c.story?.clip === 'npc-cower' && !c.survivor) c.story = null;
    if (state === 'finished') e.health.current = 0;
    c.state = state;
    c.entered = this.world.tick;
    c.until = this.world.tick + duration;
    this.world.events.emit({ type: 'civilian.state', tick: this.world.tick, id: e.id, state, until: c.until });
  }
  private face(e: EntitySnapshot, p: Vec2, rate: number): void {
    const yaw = -deterministicAtan2(p.z - e.transform.z, p.x - e.transform.x),
      delta = angleDelta(e.transform.yaw, yaw);
    e.transform.yaw += Math.max(-rate, Math.min(rate, delta));
  }
  private dropProp(e: EntitySnapshot): void {
    const prop = e.appearance?.handProp;
    if (!prop) return;
    this.world.entities.create({
      kind: 'dropped-prop',
      archetype: `prop.${prop}`,
      faction: 'environment',
      health: { current: 1, max: 1 },
      transform: { ...e.transform, y: e.transform.y - 0.7 },
      droppedProp: prop as CivilianProp,
    });
    e.appearance!.handProp = null;
  }

  /**
   * Calm life on the m1-civlife schedule (walk, sit, chat, water, look, door, inside): walk to each step at the
   * pedestrian's own 1.2-1.5 m/s, then perform it facing its target. A walker that makes no 0.3 m progress for 1 s
   * (oncoming walker, blocked route) moves on to the next step instead of standing in the way.
   */
  private routine(e: EntitySnapshot): void {
    const c = e.civilian!,
      l1 = c.l1!,
      tick = this.world.tick,
      schedule = c.schedule!,
      step = c.scheduleStep ?? 0,
      activity = schedule[step];
    if (tick < c.pauseUntil) return;
    l1.progressFrom ??= { x: e.transform.x, z: e.transform.z };
    l1.progressAt ??= tick;
    let next = false;
    if (!c.activityUntil) {
      this.world.npcs!.move(e, activity.target, l1.walkSpeed, c, 0.08);
      if (Math.hypot(e.transform.x - l1.progressFrom.x, e.transform.z - l1.progressFrom.z) > 0.3) {
        l1.progressAt = tick;
        l1.progressFrom.x = e.transform.x;
        l1.progressFrom.z = e.transform.z;
      }
      const reach = activity.activity === 'walk' ? 0.3 : schedule.length === 1 || activity.seat ? 0.25 : 0.5;
      if (
        Math.hypot(e.transform.x - activity.target.x, e.transform.z - activity.target.z) < reach ||
        (activity.activity !== 'walk' && tick - l1.progressAt > 60)
      ) {
        c.activityStarted = tick;
        c.activityUntil = tick + Math.max(1, activity.ticks);
        if (activity.activity === 'inside') {
          e.hidden = true;
          this.world.spatial.delete(e.id);
        }
      } else if (tick - l1.progressAt > 60) next = true;
    } else if (activity.facing) this.face(e, activity.facing, 0.08);
    if (next || (c.activityUntil && tick >= c.activityUntil)) {
      if (e.hidden) {
        e.hidden = false;
        this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      }
      c.scheduleStep = (step + 1) % schedule.length;
      c.activityUntil = 0;
      c.activityStarted = 0;
      c.path.length = 0;
      c.goal = -1;
      l1.progressAt = tick;
      l1.progressFrom.x = e.transform.x;
      l1.progressFrom.z = e.transform.z;
    }
  }

  /** Sight: 140 degree cone, 16 m, clear line of sight. Hearing: screams and blasts within 12 m. */
  private perceive(e: EntitySnapshot): void {
    const c = e.civilian!,
      ai = this.world.infected!,
      range = civ.noticeRangeM,
      half = Math.cos(((civ.noticeConeDeg / 2) * Math.PI) / 180);
    const fx = Math.cos(e.transform.yaw),
      fz = -Math.sin(e.transform.yaw);
    let threat: Vec2 | null = null,
      best = Infinity;
    for (let i = 0, n = ai.active.length + this.turning.length; i < n; i++) {
      const a = i < ai.active.length ? ai.active[i] : this.turning[i - ai.active.length];
      if (a.health.current <= 0 || a.infectionRise || a.infected?.hidden || a.hidden || a === e) continue;
      const dx = a.transform.x - e.transform.x,
        dz = a.transform.z - e.transform.z,
        d = Math.hypot(dx, dz);
      if (d > range || d >= best) continue;
      if (d > 0.8 && (dx * fx + dz * fz) / d < half) continue;
      if (!this.sees(e.transform, a.transform, a.id)) continue;
      threat = a.transform;
      best = d;
    }
    // E20: panic is contagious among people who can see a runner. Other
    // levels keep their existing infected/hearing-only startle rules.
    if (this.world.scenario === 'L2')
      for (const a of this.world.entities.iterate()) {
        if (a === e || a.health.current <= 0 || a.hidden || a.civilian?.state !== 'flee' || (a.motion?.speed ?? 0) < 2) continue;
        const dx = a.transform.x - e.transform.x,
          dz = a.transform.z - e.transform.z,
          d = Math.hypot(dx, dz);
        if (d > range || d >= best) continue;
        if (d > 0.8 && (dx * fx + dz * fz) / d < half) continue;
        if (!this.sees(e.transform, a.transform, a.id)) continue;
        threat = a.transform;
        best = d;
      }
    if (!threat)
      for (const h of this.heard) {
        const d = Math.hypot(h.x - e.transform.x, h.z - e.transform.z);
        if (d <= civ.hearRadiusM && d < best) {
          threat = h;
          best = d;
        }
      }
    if (!threat) return;
    c.threat.x = threat.x;
    c.threat.z = threat.z;
    if (c.state === 'calm') {
      c.l1!.noticed = this.world.tick;
      this.dropProp(e);
      this.state(e, 'alarmed', c.l1!.startleTicks);
    }
  }
  /**
   * PO 2026-10-13 ("queued civilians standing frozen in a line during the fight"): a gunfight within `gunfireM` startles a calm,
   * unarmed person like a seen infected (they drop what they carry and flee from what is being shot at). Scripted people (story
   * beats, the L2 haven waiters, survivors) keep their beats.
   */
  private hearGunfire(e: EntitySnapshot): void {
    const c = e.civilian!;
    if (c.ally || c.story || c.survivor || c.l1?.haven || storyProtected(this.world, e)) return;
    let best: number = civ.gunfireM,
      shot: (typeof this.gunfire)[number] | null = null;
    for (const g of this.gunfire) {
      const d = Math.hypot(g.x - e.transform.x, g.z - e.transform.z);
      if (d < best) {
        best = d;
        shot = g;
      }
    }
    if (!shot) return;
    c.threat.x = shot.tx;
    c.threat.z = shot.tz;
    c.l1!.noticed = this.world.tick;
    this.dropProp(e);
    // Hide nearby rather than run for the map edge: a few metres away from what is being shot at, then crouch there. They stay in
    // the fight's world (still biteable), which keeps the war's victims around the player (L4 balance).
    const dx = e.transform.x - shot.tx,
      dz = e.transform.z - shot.tz,
      d = Math.hypot(dx, dz) || 1,
      nav = this.world.infected!.nav;
    for (const r of [civ.hideM, civ.hideM * 0.6, civ.hideM * 0.3]) {
      const x = e.transform.x + (dx / d) * r,
        z = e.transform.z + (dz / d) * r;
      if (nav.clear(x, z, 0.35) && nav.visible(e.transform, { x, z }, 0.3)) {
        c.l1!.haven = { route: [], leg: 0, x, z, cower: { x: shot.tx, z: shot.tz } };
        break;
      }
    }
    this.state(e, 'alarmed', c.l1!.startleTicks);
  }
  private sees(a: Vec2, b: Vec2, ignoreId: number): boolean {
    // Gates, fences and the car-wash curtain (lane C/F registry) block pedestrian sight too.
    const los = this.blockers ?? this.world.infected?.l1?.los;
    if (los && !los.clear(a, b)) return false;
    return this.world.combat?.query.visible(a, b, ignoreId) ?? true;
  }

  /** Public for scripted beats: a calm pedestrian panics now and flees from `threat` (L2 rescued people after the burst out). */
  panic(e: EntitySnapshot, threat: Vec2): void {
    const c = e.civilian;
    if (!c?.l1 || c.state !== 'calm' || e.infection) return;
    c.threat.x = threat.x;
    c.threat.z = threat.z;
    c.story = null;
    this.dropProp(e);
    this.state(e, 'flee');
    c.l1.repickAt = this.world.tick;
  }
  /**
   * Flight to a haven along a street route (E20 rescued people heading for the checkpoint): no refuge choice and no
   * removal; on arrival the person turns calm and waits there, looking back down the street (still a live, biteable human).
   */
  private fleeHaven(e: EntitySnapshot): void {
    const c = e.civilian!,
      h = c.l1!.haven!,
      at = h.leg < h.route.length ? h.route[h.leg] : h;
    // Arrived, or wedged within a few metres of the spot (cones, a parked car, other people waiting): wait there.
    const left = h.leg >= h.route.length ? Math.hypot(e.transform.x - h.x, e.transform.z - h.z) : Infinity;
    const tick = this.world.tick;
    if (h.sx === undefined || Math.hypot(e.transform.x - h.sx, e.transform.z - (h.sz ?? 0)) > 0.4) {
      h.sx = e.transform.x;
      h.sz = e.transform.z;
      h.since = tick;
    }
    if (left <= 1.2 || (left <= 6 && tick - (h.since ?? tick) > 60)) {
      this.state(e, 'calm');
      c.path.length = 0;
      c.goal = -1;
      c.schedule = [
        {
          activity: 'look',
          anchor: h.cower ? 'fight/hide' : 'l2/haven',
          target: { x: h.x, z: h.z },
          facing: h.cower ? { x: h.x * 2 - h.cower.x, z: h.z * 2 - h.cower.z } : { x: h.x - 12, z: h.z },
          ticks: ticks(600),
        },
      ];
      c.scheduleStep = 0;
      c.activityUntil = 0;
      c.pauseUntil = 0;
      // A person hiding from a gunfight crouches there, back to the fight (PO Q-159), while infected are close.
      if (h.cower && !c.ally && this.threatNear(e)) c.story = { clip: 'npc-cower', start: tick };
      return;
    }
    const before = { x: e.transform.x, z: e.transform.z };
    this.world.npcs!.move(e, at, c.l1!.fleeSpeed, c, 0.2);
    if (h.leg < h.route.length && Math.hypot(e.transform.x - at.x, e.transform.z - at.z) < 2.5) {
      h.leg++;
      c.path.length = 0;
      c.goal = -1;
    }
    if (Math.hypot(e.transform.x - before.x, e.transform.z - before.z) < 1e-4) {
      // No route this tick (crowded corner, closed gate): head straight for the next street point.
      const dx = at.x - e.transform.x,
        dz = at.z - e.transform.z,
        d = Math.hypot(dx, dz) || 1;
      this.world.npcs!.moveStep(e, ((dx / d) * c.l1!.fleeSpeed) / 60, ((dz / d) * c.l1!.fleeSpeed) / 60);
    }
  }
  /** Flee to a clear gathering spot outside the nearest refuge, away from the threat. */
  private flee(e: EntitySnapshot): void {
    const c = e.civilian!,
      l1 = c.l1!,
      tick = this.world.tick;
    if (l1.haven) {
      this.fleeHaven(e);
      return;
    }
    if (tick >= l1.repickAt || !l1.target) {
      let best: Refuge | null = null,
        target: Vec2 | null = null,
        score = Infinity;
      for (const r of this.refuges) {
        if (this.options.reachable && !this.options.reachable(e.transform, r)) continue;
        const mine = Math.hypot(r.x - e.transform.x, r.z - e.transform.z),
          theirs = Math.hypot(r.x - c.threat.x, r.z - c.threat.z);
        const s = mine + (theirs < mine ? 60 + (mine - theirs) * 2 : 0);
        if (s >= score) continue;
        const spot = r.id.startsWith('refuge-door-') ? this.refugeSpot(e, r) : { x: r.x, z: r.z };
        if (!spot) continue;
        score = s;
        best = r;
        target = spot;
      }
      if (best && target && best.id !== l1.refuge) {
        l1.refuge = best.id;
        l1.target = target;
        c.path.length = 0;
        c.goal = -1;
      }
      l1.repickAt = tick + 60;
    }
    if (!l1.target) {
      // No refuge on this map (Scene Lab, a district without refuge anchors): run straight away from the threat, never freeze.
      const dx = e.transform.x - c.threat.x,
        dz = e.transform.z - c.threat.z,
        d = Math.hypot(dx, dz) || 1;
      this.world.npcs!.moveStep(e, ((dx / d) * l1.fleeSpeed) / 60, ((dz / d) * l1.fleeSpeed) / 60);
      return;
    }
    if (l1.doorAt !== undefined) {
      this.shelter(e); // No entry into a closed door, even for old checkpoint state.
      return;
    }
    const before = { x: e.transform.x, z: e.transform.z };
    const doorSlot = this.world.scenario === 'L4' && l1.refuge?.startsWith('refuge-door-');
    this.world.npcs!.move(e, l1.target, l1.fleeSpeed, c, doorSlot ? 0.02 : 0.2);
    if (Math.hypot(e.transform.x - before.x, e.transform.z - before.z) < 1e-4) {
      // No route: run straight away from the threat instead of freezing.
      const dx = e.transform.x - c.threat.x,
        dz = e.transform.z - c.threat.z,
        d = Math.hypot(dx, dz) || 1;
      this.world.npcs!.moveStep(e, ((dx / d) * l1.fleeSpeed) / 60, ((dz / d) * l1.fleeSpeed) / 60);
    }
    if (Math.hypot(e.transform.x - l1.target.x, e.transform.z - l1.target.z) <= (doorSlot ? 0.06 : l1Pedestrians.refugeReachM)) {
      if (l1.refuge?.startsWith('edge') && !this.world.missions?.state.l4) this.escape(e);
      else this.shelter(e);
    }
  }
  private readonly refugeOccupied: Vec2[] = [];
  /** Spread a group over clear exterior pavement; never target the door leaf or a spot beyond it. */
  private refugeSpot(e: EntitySnapshot, refuge: Refuge): Vec2 | null {
    const nav = this.world.infected!.nav,
      angle = deterministicAtan2(e.transform.z - refuge.z, e.transform.x - refuge.x);
    // This synchronous search changes no actor. Borrow the same targets once,
    // rather than rescanning every district entity for each clear candidate.
    const neighbours = this.refugeOccupied;
    neighbours.length = 0;
    let gathered = false;
    for (let radius = 1.4; radius <= 4; radius += 0.65)
      for (let k = 0; k < 9; k++) {
        const a = angle + ((((k + (e.id % 9)) % 9) - 4) * Math.PI) / 12;
        const p = { x: refuge.x + Math.cos(a) * radius, z: refuge.z + Math.sin(a) * radius };
        if (!nav.clear(p.x, p.z, 0.5)) continue;
        if (!gathered) {
          for (const other of this.world.entities.iterate())
            if (other.id !== e.id && other.civilian && !other.hidden && other.health.current > 0)
              neighbours.push(other.civilian.l1?.target ?? other.transform);
          gathered = true;
        }
        // perf-w6: all three tests are pure; the cheap occupancy test now runs before the sight ray (same first spot).
        let occupied = false;
        for (const at of neighbours) {
          if (Math.hypot(at.x - p.x, at.z - p.z) < 0.85) {
            occupied = true;
            break;
          }
        }
        if (!nav.visible(refuge, p, 0.35)) continue;
        if (!occupied) {
          neighbours.length = 0;
          return p;
        }
      }
    neighbours.length = 0;
    // A full doorstep is not a valid destination: retry another refuge instead
    // of sending another civilian into an occupied idle spot.
    return null;
  }
  private shelter(e: EntitySnapshot): void {
    const c = e.civilian!,
      at = { x: e.transform.x, z: e.transform.z };
    this.state(e, 'calm');
    c.path.length = 0;
    c.goal = -1;
    delete c.l1!.doorAt;
    // PO Q-159: huddle facing the shelter (the doorway, the tent), back to the threat; the cower lasts only while infected are close (`shelterCower`).
    const refuge = this.refuges.find(r => r.id === c.l1!.refuge),
      facing =
        refuge && Math.hypot(refuge.x - at.x, refuge.z - at.z) > 0.3
          ? { x: refuge.x, z: refuge.z }
          : { x: at.x * 2 - c.threat.x, z: at.z * 2 - c.threat.z };
    c.schedule = [{ activity: 'look', anchor: 'refuge/shelter', target: at, facing, ticks: ticks(600) }];
    c.scheduleStep = 0;
    c.activityUntil = 0;
    c.pauseUntil = 0;
    if (this.world.scenario === 'L4') c.l1!.doorAt = this.world.tick + 120;
    c.story = !c.ally && this.threatNear(e) ? { clip: 'npc-cower', start: this.world.tick } : null;
    e.hidden = false;
    this.world.spatial.set(e.id, at.x, at.z);
  }
  private escape(e: EntitySnapshot): void {
    const refuge = e.civilian!.l1!.refuge ?? 'edge';
    this.stats.escaped++;
    this.world.events.emit({ type: 'outbreak.civilian-escaped', tick: this.world.tick, id: e.id, refuge });
    this.world.spatial.delete(e.id);
    this.world.entities.delete(e.id);
    for (const pet of this.world.entities.iterate())
      if (pet.civilian?.owner === e.id) {
        this.world.spatial.delete(pet.id);
        this.world.entities.delete(pet.id);
      }
  }

  /** An infected that reaches a pedestrian grabs it for 1.0 s; any hit on the grabber in that window rescues. */
  private contact(e: EntitySnapshot): void {
    const ai = this.world.infected!,
      civilians = this.world.npcs!.civilians;
    if (this.world.tick < (e.civilian!.l1!.graceUntil ?? 0)) return;
    for (const a of ai.active) {
      if (
        a.health.current <= 0 ||
        a.infectionRise ||
        a.infected?.hidden ||
        a.attachedTo !== undefined ||
        civilians.holds(a.id) ||
        !combatHeightReachable(a, e)
      )
        continue;
      // Alpha hits a soldier's health/knockdown path rather than starting the civilian bite hold.
      if (a.archetype === 'infected.alpha' && e.civilian!.ally?.role === 'soldier') continue;
      if (a.combat && a.combat.staggerUntil > this.world.tick) continue;
      if (
        Math.hypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) >
          l1Pedestrians.grabReachM + (a.combat?.radius ?? 0.35) + (e.civilian?.zooAnimal ? (e.combat?.radius ?? 0.35) : 0) ||
        !this.sees(a.transform, e.transform, a.id)
      )
        continue;
      this.grab(e, a);
      return;
    }
  }
  /** Public for scripted beats and tests: start the 1.0 s grab of `targetId` by infected `sourceId`. */
  grab(e: EntitySnapshot, attacker: EntitySnapshot): void {
    if (storyProtected(this.world, e) || !combatHeightReachable(attacker, e)) return;
    const c = e.civilian!,
      tick = this.world.tick;
    delete c.l1!.doorAt;
    c.attacker = attacker.id;
    c.threat.x = attacker.transform.x;
    c.threat.z = attacker.transform.z;
    if (!c.ally?.gun && c.ally?.role !== 'officer' && c.ally?.role !== 'soldier') this.dropProp(e);
    this.world.npcs!.civilians.hold(attacker.id);
    this.rescue.delete(attacker.id);
    if (c.ally && (c.ally.gun || c.ally.role === 'officer' || c.ally.role === 'soldier')) {
      c.ally.nextAttack = tick;
      c.ally.strikeAt = 0;
      c.ally.step = undefined;
      c.story = null;
    }
    this.state(e, 'grabbed', ticks(civ.grabS));
    this.face(e, attacker.transform, Math.PI);
    this.world.events.emit({
      type: 'civilian.grabbed',
      tick,
      sourceId: attacker.id,
      targetId: e.id,
      variant: c.variant,
      rescueUntil: tick + ticks(civ.rescueWindowS),
    });
    this.hear(e.transform);
  }
  private held(e: EntitySnapshot): void {
    const c = e.civilian!,
      tick = this.world.tick,
      attacker = this.world.entities.get(c.attacker);
    // PO 2026-10-12 (L3: "Ideally the Zombies will win against police"): a grabbed L3 officer no longer frees himself; only a
    // teammate's or the courier's hit on the grabber rescues him. Elsewhere officers keep fighting from the hold.
    // A retreating L4 soldier also needs a teammate or courier to rescue him.
    // Otherwise a point-blank self-shot resets every native hold indefinitely.
    const needsRescue =
      (c.ally?.role === 'officer' && this.world.missions?.def.l3) ||
      (c.ally?.role === 'soldier' && this.world.missions?.state.l4?.phase === 'collapse');
    if (
      c.ally &&
      (c.ally.gun || c.ally.role === 'officer' || c.ally.role === 'soldier') &&
      !needsRescue &&
      attacker?.infected &&
      attacker.health.current > 0
    )
      updateAlly(this.world, e, (a, b, id) => this.sees(a, b, id));
    const evacuation = this.world.missions?.l9?.driving.state;
    // At the trucks, a survivor struggles free after three seconds of holding.
    // Ordinary rescue releases the hold and keeps both actors vulnerable.
    if (
      evacuation &&
      evacuation.evacuationAt !== null &&
      evacuation.roster.includes(e.id) &&
      !evacuation.evacuated.includes(e.id) &&
      tick >= evacuation.evacuationAt + l9Course.evacuation.doorWaitTicks &&
      tick - c.entered >= 180
    ) {
      // A shove interrupts the infected's native hold as well as the civilian pose.
      if (attacker?.infected) attacker.infected.grabHits++;
      this.rescued(e);
      return;
    }
    if (this.aiBites() && !this.world.npcs!.civilians.holds(c.attacker)) {
      // The bite arrives as `outbreak.bite` (externalBite); a released hold without it is a rescue.
      if (this.world.infected!.holding(e.id) === 0) this.rescued(e);
      return;
    }
    const broken =
      !attacker?.infected ||
      attacker.health.current <= 0 ||
      !combatHeightReachable(attacker, e) ||
      this.rescue.has(c.attacker) ||
      (attacker.combat?.staggerUntil ?? 0) > tick ||
      Math.hypot(attacker.transform.x - e.transform.x, attacker.transform.z - e.transform.z) >
        Math.max(l1Pedestrians.grabBreakM, (attacker.combat?.radius ?? 0.35) + (e.combat?.radius ?? 0.35) + 1.1);
    if (broken) {
      this.rescue.delete(c.attacker);
      this.rescued(e);
    } else if (tick >= c.until) this.bite(e, attacker!);
  }
  private rescued(e: EntitySnapshot): void {
    const c = e.civilian!,
      tick = this.world.tick;
    this.stats.rescued++;
    this.state(e, 'flee');
    c.dangerUntil = tick + 120;
    c.l1!.target = null;
    c.path.length = 0;
    c.goal = -1;
    c.story = null;
    c.l1!.repickAt = tick;
    c.l1!.graceUntil = tick + ticks(1);
    this.world.events.emit({ type: 'civilian.saved', tick, id: e.id });
    this.world.missions?.civilianSaved(e.id);
  }
  /** Healthy animals stay in their authored enclosure loop; no hostile brain or human refuge removal. */
  private animalRoutine(e: EntitySnapshot): void {
    const c = e.civilian!,
      tick = this.world.tick,
      monkey = c.zooAnimal === 'monkey' && !!this.world.missions?.l8;
    if (monkey) {
      const activity = c.animalActivity;
      if (activity?.kind === 'climb') {
        const ground = this.world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0;
        const height = this.world.missions?.l8?.breached
          ? 0
          : Math.max(0, Math.min(1, (tick - activity.started) / 80, (activity.until - tick) / 80)) * 1.15;
        const support = c.floorY ?? ground;
        c.floorY = support + Math.max(-0.025, Math.min(0.025, ground + height - support));
        if ((tick < activity.until && !this.world.missions?.l8?.breached) || c.floorY > ground + 0.01) {
          this.face(e, { x: -16, z: 27 }, 0.1);
          c.story = { clip: 'windup', start: activity.started };
          return;
        }
        delete c.floorY;
        delete c.animalActivity;
        c.story = null;
      } else if (activity && tick >= activity.until) {
        delete c.animalActivity;
        c.story = null;
      }
      if (!c.animalActivity && this.heard.some(noise => Math.hypot(noise.x - e.transform.x, noise.z - e.transform.z) < 12)) {
        c.animalActivity = { kind: 'scatter', started: tick, until: tick + 100 + (e.id % 60) };
        c.pauseUntil = tick;
        c.waypoint = (c.waypoint + 1) % c.waypoints.length;
      }
    }
    const target = c.waypoints[c.waypoint];
    if (this.world.tick >= c.pauseUntil && target) {
      const arrived = Math.hypot(target.x - e.transform.x, target.z - e.transform.z) <= 0.2;
      const speed = c.l1!.walkSpeed * (c.animalActivity?.kind === 'scatter' ? 2.3 : 1);
      if (arrived || !this.world.npcs!.move(e, target, speed, c, 0.08)) {
        if (monkey && c.animalActivity?.kind !== 'scatter') {
          const climbing = arrived && c.waypoint === 2 && !this.world.missions?.l8?.breached;
          const grooming = !climbing && (e.id + c.waypoint) % 3 !== 0;
          const duration = 120 + ((e.id * 29 + c.waypoint * 53) % 240);
          if (climbing || grooming) {
            c.animalActivity = { kind: climbing ? 'climb' : 'groom', started: tick, until: tick + duration };
            c.story = { clip: climbing ? 'windup' : 'swing', start: tick };
          }
          c.pauseUntil = tick + duration;
        } else c.pauseUntil = tick + 90;
        c.waypoint = (c.waypoint + 1) % c.waypoints.length;
        this.face(e, c.waypoints[c.waypoint], 0.2);
      }
    } else if (target) this.face(e, target, 0.2);
    if (!this.aiBites() && this.world.tick % 2 === e.id % 2) this.contact(e);
  }
  /** PO 2026-11-29 ("attacked -> they become zombies themselves"): a body may rise when the director has a free slot.
   * Announced/authored arrivals keep their `reserved` slots (L2 route crowd, L4 cohorts, L6 breaches, L1 garage house);
   * a turn waits behind them (transform). L1's house reservation only binds once the house is picked, and L2's two
   * firefighters may use every slot during the rescue window, as before. */
  private riseSlot(victim: EntitySnapshot, check = false): boolean {
    const ai = this.world.infected!;
    const l2 = this.world.missions?.state.l2;
    const rescueTurns = !!l2?.doorsOpenAt && this.world.tick - l2.doorsOpenAt <= 90 * 60;
    const crewTurns = rescueTurns
      ? l2!.crewIds.filter(id => {
          const e = this.world.entities.get(id);
          return !!e?.infected;
        }).length
      : 2;
    // L2 reserves two of the already-authored rescue arrivals for firefighter
    // conversions. Other pedestrians cannot consume that headroom first.
    const crewSlots = rescueTurns ? Math.max(0, 2 - crewTurns) : 0;
    const authored = this.world.scenario === 'L1' && !this.world.missions?.state.l1?.house?.house ? 0 : ai.director.reserved;
    const reserved = rescueTurns && l2!.crewIds.includes(victim.id) ? 0 : authored + crewSlots;
    if (!ai.pool.length) return false;
    // Other transformations already own their future slot (living + reserved + pending turns stay within the cap, L4-04).
    let count = ai.director.count;
    for (const e of this.world.entities.iterate()) if (e !== victim && ownsTurnSlot(e)) count++;
    const limit = ai.director.cap - reserved;
    if (count < limit) return true;
    if (check) return false;
    if (count - 1 < limit && this.yieldDownedSlot()) return true;
    // L1 streets: swap with an idle street infected far off-screen (the count stays where it is).
    return count <= limit && this.retireForTurn();
  }
  /** Strict levels keep a slot for every downed infected until it gets up, so a full cap rarely frees one. A turned
   * human outranks that get-up: the ordinary downed body that would get up last stays down for good (corpses persist),
   * and its slot goes to the rising human. The living count and the cap are unchanged. */
  private yieldDownedSlot(): boolean {
    // L4 keeps its recovering war horde (L4-06 plaza population); its turns wait for genuinely free slots.
    const ai = this.world.infected!;
    if (!ai.director.strict || ai.director.downedExcluded || this.world.scenario === 'L4') return false;
    let pick: EntitySnapshot | undefined;
    for (const a of ai.active) {
      const b = a.infected;
      if (
        !b ||
        a.health.current > 0 ||
        b.recoverAt < 0 ||
        b.arenaBoss ||
        b.pursuit ||
        b.scripted ||
        a.emerging ||
        a.archetype === 'infected.alpha'
      )
        continue;
      if (!pick || b.recoverAt > pick.infected!.recoverAt) pick = a;
    }
    if (!pick) return false;
    pick.infected!.recoverAt = -1;
    return true;
  }
  /** A free slot for an authored arrival at a full cap: a downed body stays down, else (L1) an idle off-screen street infected retires. */
  makeRoom(): boolean {
    return this.yieldDownedSlot() || this.retireForTurn();
  }
  private retireForTurn(): boolean {
    const ai = this.world.infected!;
    let pick: EntitySnapshot | undefined;
    // L1 streets: a street infected far off-screen and not hunting anyone gives way to the human turning in view (L4/L6 retire their
    // distant fillers for authored cohorts the same way). The living count and the cap stay unchanged.
    if (this.world.scenario !== 'L1') return false;
    const player = this.world.entities.get(1)?.transform;
    if (!player) return false;
    let far = 0;
    for (const a of ai.active) {
      const b = a.infected,
        d = player ? Math.hypot(a.transform.x - player.x, a.transform.z - player.z) : 0;
      if (
        !b ||
        a.health.current <= 0 ||
        a.hidden ||
        a.emerging ||
        a.corpse ||
        a.pendingAdmission ||
        b.scripted ||
        b.arenaBoss ||
        b.pursuit ||
        b.specialAttack ||
        a.combat?.attacking ||
        a.archetype === 'infected.alpha' ||
        ['chase', 'attack', 'bite', 'grab'].includes(b.state) ||
        ['chase', 'bite'].includes(b.l1?.mode ?? '') ||
        d <= 30 ||
        d <= far ||
        !ai.director.offscreen(a.transform, a.transform.y - 0.7)
      )
        continue;
      far = d;
      pick = a;
    }
    if (!pick) return false;
    ai.release(pick);
    return true;
  }
  private bite(e: EntitySnapshot, attacker: EntitySnapshot): void {
    if (!combatHeightReachable(attacker, e)) {
      this.rescued(e);
      return;
    }
    this.state(e, 'bitten');
    this.world.npcs!.civilians.release(attacker.id);
    // Every bite turns; at the cap the body waits for a slot (transform), it is no longer killed on the spot.
    const event: BiteEvent = {
      tick: this.world.tick,
      type: 'outbreak.bite',
      sourceId: attacker.id,
      targetId: e.id,
      position: { x: e.transform.x, z: e.transform.z },
      turns: true,
    };
    this.stats.bites++;
    this.emitting = true;
    this.world.events.emit(event);
    this.emitting = false;
    this.infect(e, attacker.id);
  }
  /** Lane C may report a completed bite itself; the victim is handled exactly once. */
  private externalBite(event: BiteEvent): void {
    const e = this.world.entities.get(event.targetId),
      c = e?.civilian;
    if (!e || isCorgi(e) || storyProtected(this.world, e) || !c?.l1 || e.infection || !(mobile.has(c.state) || c.state === 'grabbed'))
      return;
    this.stats.bites++;
    if (c.state === 'grabbed') this.world.npcs!.civilians.release(c.attacker);
    if (event.turns) this.infect(e, event.sourceId);
    else this.kill(e);
  }
  /**
   * PO 2026-11-29: a fatal hit by an infected (Alpha melee, special knockdowns, the L3 officer's last hit) turns the
   * human like a bite instead of leaving a dead body. Returns true when the victim is (now) turning; the caller then
   * must not finish it. Health stays at 1 during the 3 s so damage and rescue code do not treat it as dead.
   */
  fatalByInfected(e: EntitySnapshot, sourceId: number): boolean {
    const c = e.civilian;
    if (
      !c?.l1 ||
      (c.pet && !c.zooAnimal) ||
      e.infected ||
      isCorgi(e) ||
      storyProtected(this.world, e) ||
      c.state === 'finished' ||
      c.state === 'infected'
    )
      return false;
    if (!e.infection) {
      if (c.state === 'grabbed') this.world.npcs!.civilians.release(c.attacker);
      e.health.current = Math.max(1, e.health.current);
      this.infect(e, sourceId);
      if (e.infection) this.stats.bites++;
    }
    if (!e.infection) return false;
    e.health.current = Math.max(1, e.health.current);
    return true;
  }
  private kill(e: EntitySnapshot): void {
    this.stats.killed++;
    this.dropProp(e);
    e.civilian!.eyesGlow = false;
    // Allied fighters use health for rescue membership and friendly-fire clearance. A fatal bite at the director cap
    // must leave a dead fighter, not a 100-HP "finished" body that still blocks the line and counts as a survivor.
    e.health.current = 0;
    this.state(e, 'finished');
    this.world.events.emit({ type: 'civilian.finished', tick: this.world.tick, id: e.id });
  }

  /** Start the 3.0 +/- 0.5 s transformation of the same entity (stagger, collapse, eyes, rise). */
  infect(e: EntitySnapshot, sourceId: number): void {
    if (isCorgi(e) || storyProtected(this.world, e) || e.infection || e.infected || e.civilian?.state === 'finished') return;
    this.humans.invalidate();
    const tick = this.world.tick,
      total = ticks(civ.transformS + (this.rng.next() * 2 - 1) * civ.transformJitterS);
    this.dropProp(e);
    e.infection = {
      entityId: e.id,
      progress: 0,
      phase: 'stagger',
      tier: e.appearance?.tier ?? 'average',
      startedTick: tick,
      endsTick: tick + total,
      biteSourceId: sourceId,
    };
    const c = e.civilian!;
    c.veins = 0;
    c.eyesGlow = false;
    c.attacker = sourceId;
    if (c.state !== 'bitten') this.state(e, 'bitten', ticks(phaseS.stagger));
    else c.until = tick + ticks(phaseS.stagger);
    // No room at the bite: the body turns but waits for a slot without owning one (authored arrivals stay ahead).
    if (!this.riseSlot(e, true)) e.infection.holdUntil = e.infection.endsTick + ticks(holdS);
    this.world.events.emit({ type: 'outbreak.infection', tick, entityId: e.id, phase: 'stagger', progress: 0 });
    // Once the flamingo fight is active, a remaining authored bird turns in
    // place without a collapse/rise that reads like a killed bird returning.
    if (
      c.zooAnimal === 'flamingo' &&
      this.world.missions?.l8?.bosses.state.some(arena => arena.id === 'flamingo' && arena.phase > 0 && arena.phase < 3)
    )
      this.rise(e);
  }
  private transform(e: EntitySnapshot): void {
    const inf = e.infection!,
      c = e.civilian!,
      tick = this.world.tick;
    if (c.state === 'finished') {
      delete e.infection;
      this.stats.killed++;
      return;
    }
    // PO 11-29: ready to rise at a full infected cap -> stay down with open eyes and retry once a second for a free
    // director slot; only after holdS without one does the body stay dead (corpses persist).
    let held = false;
    if (tick >= inf.endsTick - ticks(phaseS.rise) && inf.phase !== 'rise' && inf.phase !== 'infected') {
      const waiting = inf.holdUntil !== undefined;
      if (waiting && (tick + e.id) % 60 !== 0) held = true;
      else if (!this.riseSlot(e)) {
        held = true;
        inf.holdUntil ??= tick + ticks(holdS);
      } else if (waiting) inf.endsTick = tick + ticks(phaseS.rise);
      if (held && tick >= inf.holdUntil!) {
        delete e.infection;
        this.kill(e);
        return;
      }
    }
    const total = inf.endsTick - inf.startedTick,
      elapsed = tick - inf.startedTick;
    inf.progress = Math.min(1, elapsed / total);
    const phase: InfectionPhase = held
      ? 'eyes'
      : elapsed < ticks(phaseS.stagger)
        ? 'stagger'
        : tick < inf.endsTick - ticks(phaseS.rise + phaseS.eyes)
          ? 'collapse'
          : tick < inf.endsTick - ticks(phaseS.rise)
            ? 'eyes'
            : tick < inf.endsTick
              ? 'rise'
              : 'infected';
    const ground = total - ticks(phaseS.stagger) - ticks(phaseS.rise);
    c.veins = skinBlend * Math.max(0, Math.min(1, (elapsed - ticks(phaseS.stagger)) / ground));
    c.eyesGlow = phase === 'eyes' || phase === 'rise';
    if (phase !== inf.phase) {
      inf.phase = phase;
      if (phase === 'collapse') this.state(e, 'down', inf.endsTick - ticks(phaseS.rise) - tick);
      else if (phase === 'eyes') this.world.events.emit({ type: 'civilian.eyes', tick, id: e.id });
      else if (phase === 'rise') this.state(e, 'rising', ticks(phaseS.rise));
      if (phase !== 'infected') this.world.events.emit({ type: 'outbreak.infection', tick, entityId: e.id, phase, progress: inf.progress });
    }
    if (phase === 'stagger' && !c.zooAnimal) {
      // Bite reaction: a short stumble away from the biter, clutching the wound.
      const source = this.world.entities.get(inf.biteSourceId)?.transform ?? c.threat;
      const dx = e.transform.x - source.x,
        dz = e.transform.z - source.z,
        d = Math.hypot(dx, dz) || 1;
      this.world.npcs!.moveStep(e, ((dx / d) * 0.6) / 60, ((dz / d) * 0.6) / 60);
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
    if (phase === 'infected') this.rise(e);
  }
  /** The same entity becomes an infected: same id, asset, tint, accessories; speed from its tier (section 5.4). */
  private rise(e: EntitySnapshot, bitten = true, admit = true): void {
    const ai = this.world.infected!,
      tick = this.world.tick,
      c = e.civilian!,
      inf = e.infection!;
    // A conversion keeps the admitted actor's pose. The coarse route margin is
    // not another spawn owner; the shared admission query checks the new body below.
    const at = { x: e.transform.x, z: e.transform.z };
    let id: number;
    // This pooled record supplies the brain/combat data only. Admit the real
    // actor below, after its original ID and pose have been retained.
    try {
      id = ai.spawn(
        c.zooAnimal ? `infected.${c.zooAnimal}` : 'infected.runner',
        at,
        { variant: c.variant, yaw: e.transform.yaw, state: 'idle', perched: false, tier: inf.tier },
        true,
      );
    } catch {
      // A real conversion that cannot be admitted right now waits for a slot like a held body (transform).
      const until = inf.holdUntil ?? tick + ticks(holdS);
      if (bitten && tick < until) {
        inf.holdUntil = until;
        inf.phase = 'eyes';
        inf.endsTick = tick + ticks(phaseS.rise);
        this.state(e, 'down');
        return;
      }
      delete e.infection;
      this.kill(e);
      return;
    }
    const pooled = this.world.entities.get(id)!;
    this.world.entities.delete(id);
    this.world.spatial.delete(id);
    ai.active[ai.active.indexOf(pooled)] = e;
    e.kind = 'infected';
    e.faction = 'infected';
    e.archetype = pooled.archetype;
    e.infected = pooled.infected;
    e.combat = pooled.combat;
    e.health = pooled.health;
    const hp = TURNED_ALLY_HP[c.ally?.role ?? ''];
    if (hp) {
      e.health.max *= hp;
      e.health.current = e.health.max;
    }
    Object.assign(e.transform, at);
    // Lane C's L1 brain already gave it the tier run speed; without it (tests, old levels) use the tier base +/- jitter.
    if (!c.zooAnimal && !e.infected!.l1)
      e.infected!.speed = l1v2.speedTiers[inf.tier].baseMs * (1 + (this.rng.next() * 2 - 1) * l1v2.speedTiers.jitter);
    delete e.civilian;
    delete e.infection;
    delete e.motion;
    if (c.zooAnimal) delete e.locomotion;
    if (admit) this.world.solids.admit(e, 'outbreak.rise');
    this.humans.invalidate();
    for (const pet of this.world.entities.iterate()) if (pet.civilian?.owner === e.id) pet.civilian.owner = null;
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    if (!bitten) return;
    this.stats.turned++;
    this.world.events.emit({ type: 'outbreak.infection', tick, entityId: e.id, phase: 'infected', progress: 1 });
    this.world.events.emit({
      type: 'civilian.turned',
      tick,
      id: e.id,
      infectedId: e.id,
      variant: c.variant,
      position: { x: e.transform.x, z: e.transform.z },
    });
  }

  /**
   * Turn a pedestrian immediately (no on-screen transformation), keeping id and look. For scripted beats that happen out
   * of sight, e.g. the lab technician inside the facility or the off-screen horde. Not counted as a bite.
   * The alarm caller can own final placement by passing `admit = false`; ordinary conversions admit here.
   */
  turnNow(e: EntitySnapshot, tier?: SpeedTier, admit = true): void {
    if (isCorgi(e) || storyProtected(this.world, e)) return;
    if (tier && e.appearance) e.appearance.tier = tier;
    e.infection = {
      entityId: e.id,
      progress: 1,
      phase: 'infected',
      tier: e.appearance?.tier ?? 'average',
      startedTick: this.world.tick,
      endsTick: this.world.tick,
      biteSourceId: 0,
    };
    e.hidden = false;
    this.rise(e, false, admit);
  }
  /** Live pedestrians (not escaped, not turning, not dead). */
  liveCivilians(): number {
    let count = 0;
    for (const e of this.world.entities.iterate())
      if (e.civilian?.l1 && !e.civilian.zooAnimal && !e.hidden && !e.infection && mobile.has(e.civilian.state)) count++;
    return count;
  }
  /** Checkpoint restore (after `Npcs.restore` shifted entity timers by `delta`): layer-level clocks only. */
  restore(delta: number): void {
    this.started = this.started < 0 ? -1 : this.started + delta;
    this.heard.length = 0;
    this.rescue.clear();
    this.humans.invalidate();
  }
  /** Plain state for a checkpoint snapshot (entities carry everything else). */
  snapshot() {
    return { started: this.started, stats: { ...this.stats } };
  }
  load(state: ReturnType<Outbreak['snapshot']>): void {
    this.started = state.started;
    Object.assign(this.stats, state.stats);
    this.heard.length = 0;
    this.rescue.clear();
    this.humans.invalidate();
  }
}
