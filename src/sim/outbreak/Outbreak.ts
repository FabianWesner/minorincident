import { InfectionLifecycle } from './InfectionLifecycle';
import { PedestrianPopulation } from './PedestrianPopulation';
import { infectedTraits } from '../../data/infected';
import { dAtan2, dHypot, dCos, dSin } from '../../core/deterministicMath';
import { angleDelta } from '../../core/MotionResponse';
import { storyProtected } from '../targeting/storyProtection';
import { EventBus, SimPhase } from '../../core/EventBus';
import { keyed } from '../world/AgentKeys';
import { onBeat, phaseOf } from '../../core/agent';
import { campaignTuning } from '../../data/campaignTuning';
import { pedestrianLooks } from '../../data/npcs';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { CivilianActivity, CivilianProp, CivilianState, Point } from '../npc/types';
import { HumanTargets } from './humans';
import { defendHuman } from '../npc/defence';
import { combatHeightReachable } from '../targeting/height';
import { followSeat, leaveSeat } from '../npc/MorningRoutines';
import type { LosBlockerRegistry, SpeedTier } from './types';
import { ticks, type Vec2 } from '../../core/maths';
import { isLiveInfected } from '../../core/liveInfected';
import { walkNpc, npcStep } from '../locomotion/walk';

const civ = campaignTuning.civilians;
/** A sheltering or hiding person cowers only while a live infected is this close (metres). */
const cowerThreatM = 15;
const mobile = new Set<CivilianState>(['calm', 'alarmed', 'flee']);

/** A refuge doorstep (people shelter outside its closed door) or an off-map exit. */
export interface Refuge {
  id: string;
  x: number;
  z: number;
}
/** Numeric approach and optional entry cadence for an authored refuge. */
export interface RefugeApproach {
  stopM: number;
  reachM: number;
  entryWaitTicks?: number;
}
interface OutbreakOptions {
  /** Refuge doors and map edges a fleeing pedestrian runs to (anchors `refuge-door-*`, `edge-in-*`). */
  refuges: Refuge[];
  /** Named positions for anchor-only noise events (a blast at `lab-door`, ...). */
  anchors?: Record<string, Vec2>;
  /** A refuge a person cannot get to (the solid military perimeter between them) is skipped when choosing where to flee. */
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

/**
 * Pedestrians and systemic outbreak (specs/epic-19 sections 5.1, 5.7, 5.9). Replaces the E08 civilian lifecycle
 * when installed (`world.npcs.civilians.outbreak`): routines, notice (sight cone + hearing), startle, flight to
 * refuges, 1.0 s grab with rescue window, bite, and the 3 s transformation that turns the SAME entity into an
 * infected with the same asset, tint and accessories. Lane C's infected AI chases and reaches humans; this class
 * detects the contact, owns the grab/bite, and emits `outbreak.bite` / `outbreak.infection` / `outbreak.civilian-escaped`.
 */
export class Outbreak {
  /** Infection lifecycle observations after ordinary world-event observers have run. */
  readonly events = new EventBus<{ type: 'infection.started'; tick: number; entityId: number }>(event => ({ ...event }));
  /** Height of enclosure climbing activity (m); zero brings animals back to the ground. */
  climbHeightM = 1.15;
  readonly humans: HumanTargets;
  readonly stats = { bites: 0, turned: 0, killed: 0, escaped: 0, rescued: 0 };
  /** Tick of the first living infected in the level; -1 before the accident. */
  started = -1;
  /** Optional dynamic line-of-sight blockers (gates, car-wash curtain) registered by lane C/F. */
  blockers: LosBlockerRegistry | null = null;
  readonly refuges: Refuge[];
  readonly refugeApproaches = new Map<string, RefugeApproach>();
  readonly exitRefuges = new Set<string>();
  /** Delay before a sheltered person may enter a door; Infinity leaves no pending entry timer. */
  shelterWaitTicks = Infinity;
  private readonly heard: { x: number; z: number; tick: number }[] = [];
  /** ally-combat-feel: allied gunshots of the last second (shooter and target); calm unarmed people within `gunfireM` stop what they do. */
  private readonly gunfire: { x: number; z: number; tx: number; tz: number; tick: number }[] = [];
  private readonly rescue = new Set<number>();
  /** People convulsing on the ground this tick: witnesses notice them like an infected. */
  private readonly turning: EntitySnapshot[] = [];
  private readonly pedestrians: PedestrianPopulation;
  private readonly infections: InfectionLifecycle;
  private readonly offs: (() => void)[] = [];
  constructor(
    readonly world: SimWorld,
    readonly options: OutbreakOptions,
  ) {
    this.humans = new HumanTargets(world);
    this.pedestrians = new PedestrianPopulation(world);
    this.infections = new InfectionLifecycle(this, {
      state: (e, state, duration) => this.state(e, state, duration),
      dropProp: e => this.dropProp(e),
      rescued: e => this.rescued(e),
    });
    const ai = world.systems.infected!;
    ai.population.levelCap = campaignTuning.director.capHigh;
    this.refuges = options.refuges.map(r => ({ id: r.id, ...this.snap(r) }));
    for (const refuge of this.refuges) if (refuge.id.startsWith('edge')) this.exitRefuges.add(refuge.id);
    const hear = (event: { type: string; position?: Vec2; anchor?: string }) => {
      const p = event.position ?? (event.anchor ? options.anchors?.[event.anchor] : undefined);
      if (p) this.hear(p);
    };
    // Read at construction: a world whose scenario (world.level) is set later hears none of its level's noise events.
    this.offs.push(...world.rules.civilians.noiseEvents.map(type => world.events.on(type, hear)));
    this.offs.push(
      world.events.on('ally.attack', event => {
        if (event.type !== 'ally.attack' || !event.from || !event.to || event.role === 'firefighter') return;
        const last = this.gunfire[this.gunfire.length - 1];
        if (last && last.tick === event.tick && dHypot(last.x - event.from.x, last.z - event.from.z) < 3) return;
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
          if (world.rules.civilians.clearsStaleCower)
            for (const e of world.entities.iterate())
              if (e.civilian?.story?.clip === 'npc-cower' && !e.infection && !this.threatNear(e)) e.civilian.story = null;
        },
        SimPhase.cleanup,
      ),
    );
    this.offs.push(
      world.events.on('outbreak.bite', event => {
        if (event.type === 'outbreak.bite' && !this.infections.emitting) this.infections.externalBite(event);
      }),
    );
    // Lane C's brain grabs on contact and owns the 1.0 s hold and the rescue; the victim only mirrors it here.
    this.offs.push(
      world.events.on('civilian.grabbed', event => {
        if (event.type === 'civilian.grabbed' && !this.infections.emitting && this.aiBites())
          this.grabbedBy(event.targetId, event.sourceId);
      }),
    );
    this.offs.push(
      world.events.on('combat.hit', event => {
        if (event.type !== 'combat.hit') return;
        if (world.systems.npcs?.civilians.holds(event.targetId)) this.rescue.add(event.targetId);
      }),
    );
  }
  /** True when lane C's infected brain is active (D-GROVE): it grabs, holds, rescues and emits `outbreak.bite`. */
  aiBites(): boolean {
    return !!this.world.systems.infected?.humanPerception;
  }
  private grabbedBy(targetId: number, sourceId: number): void {
    const e = this.world.entities.get(targetId),
      c = e?.civilian,
      attacker = this.world.entities.get(sourceId);
    if (!e || storyProtected(this.world, e) || !c?.panic || e.infection || !attacker || !mobile.has(c.state)) return;
    delete c.panic.doorAt;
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
    this.events.dispose();
    this.offs.forEach(off => off());
    this.offs.length = 0;
  }
  private snap(p: Vec2): Vec2 {
    const nav = this.world.systems.infected!.nav;
    if (nav.clear(p.x, p.z, 0.35)) return { x: p.x, z: p.z };
    const cell = nav.nearestCell(p.x, p.z);
    return cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : { x: p.x, z: p.z };
  }
  /** A scream or blast; pedestrians within 12 m notice it (infected never hear). */
  hear(position: Vec2): void {
    this.heard.push({ x: position.x, z: position.z, tick: this.world.tick });
  }

  spawnPedestrian(position: Point, options: PedestrianOptions = {}, admit = true): number {
    return this.pedestrians.spawnPedestrian(position, options, admit);
  }
  dressInfected(): void {
    this.pedestrians.dressInfected();
  }
  update(): void {
    const world = this.world,
      ai = world.systems.infected!,
      tick = world.tick,
      civilians = world.hooks.civilians;
    if (this.started < 0 && ai.active.some(a => a.health.current > 0)) this.started = tick;
    this.dressInfected();
    while (this.heard.length && this.heard[0].tick < tick - 1) this.heard.shift();
    while (this.gunfire.length && this.gunfire[0].tick < tick - 60) this.gunfire.shift();
    this.turning.length = 0;
    for (const e of world.entities.iterate()) if (e.infection && e.infection.phase !== 'stagger') this.turning.push(e);
    for (const e of world.entities.iterate()) {
      const c = e.civilian;
      if (!c || (c.pet && !c.enclosureAnimal) || !c.panic) continue;
      // Hidden passengers are owned by their vehicle. Running a civilian's
      // ambient schedule here can finish an activity and clear `hidden`,
      // leaving the passenger visible at the vehicle's last world position.
      // Other hidden civilians keep their routine clock running inside shops/houses.
      // Vehicle exit animation may temporarily hide a grabbed passenger;
      // its evacuation struggle clock must keep running during that handoff.
      if (e.hidden && civilians?.step?.(world, e, 'hidden') === 'held') {
        this.held(e);
        continue;
      }
      if (e.hidden) {
        if (e.passengerOf === undefined && c.state === 'calm' && !e.infection) this.routine(e);
        continue;
      }
      if (e.infection) {
        this.infections.transform(e);
        continue;
      }
      if (c.state === 'grabbed') {
        this.held(e);
        continue;
      }
      if (c.state === 'finished' || c.state === 'infected') continue;
      if (e.combat?.statuses.some(status => status.kind === 'stunned' && status.expires > tick)) continue;
      // Travel and kerb-yield orders must not walk a knocked-down evacuee
      // across the street while its displayed body is still on the ground.
      if (world.rules.civilians.knockedFollowersWait && c.survivor?.mode === 'follow' && tick < c.knockedUntil) continue;
      if (c.state === 'calm') this.shelterCower(e);
      if (civilians?.step?.(world, e, 'calm') === 'routine') {
        this.routine(e);
        continue;
      }
      if (c.enclosureAnimal) {
        this.animalRoutine(e);
        continue;
      }
      if (c.vehicleYield && c.vehicleYield.until > tick && ['calm', 'hide', 'alarmed', 'flee'].includes(c.state)) {
        this.world.followers.move(e, c.vehicleYield.target, c.panic.walkSpeed * 1.5, c, 0.15);
        continue;
      }
      if (c.vehicleYield && c.vehicleYield.until <= tick) delete c.vehicleYield;
      if (civilians?.step?.(world, e, 'free') === 'skip') continue;
      world.systems.combat?.pickups.armSurvivor(e);
      // A mission's column (metro ingress, evacuation, boarding) owns the following group. Self-defence
      // otherwise holds armed walkers back or scatters unarmed evacuees before
      // updateSurvivor can give them the group's route.
      const column = civilians?.step?.(world, e, 'column');
      if (column === 'ally') {
        world.followers.step('ally', e, { sees: (a, b, id) => this.sees(a, b, id) });
        continue;
      }
      if (c.survivor && column === 'survivor' && world.followers.step('survivor', e)) continue;
      if ((!c.ally || c.survivor) && defendHuman(world, e)) continue;
      // E20 §5.2: allied fighters engage visible infected instead of fleeing (still biteable humans).
      if (c.survivor && world.followers.step('survivor', e)) continue;
      if (c.ally && world.followers.step('ally', e, { sees: (a, b, id) => this.sees(a, b, id) })) continue;
      // Sheltered residents keep their indoor routines (protected story actors; outside panic must not send them out).
      if (civilians?.step?.(world, e, 'sheltered') === 'routine') {
        this.routine(e);
        continue;
      }
      if (c.schedule && (c.state === 'calm' || c.state === 'alarmed')) followSeat(this.world, e);
      if (onBeat(keyed(e), tick, 6) || this.heard.length) this.perceive(e);
      if (c.state === 'calm' && this.gunfire.length && onBeat(keyed(e), tick, 6, 3)) this.hearGunfire(e);
      if (c.state === 'calm') this.routine(e);
      else if (c.state === 'alarmed') {
        this.face(e, c.threat, 0.2);
        if (tick >= c.until) {
          this.state(e, 'flee');
          c.panic.repickAt = tick;
        }
      } else if (c.state === 'flee' || c.state === 'hide') this.flee(e);
      if (!e.hidden && e.civilian && mobile.has(c.state) && onBeat(keyed(e), tick, 2) && !this.aiBites()) this.contact(e);
    }
  }

  /** PO Q-159 ("people behave strange"): sheltering/hiding people cower only while a live infected is within `cowerThreatM`; otherwise they stand alert. */
  threatNear(e: EntitySnapshot): boolean {
    for (const a of this.world.systems.infected?.active ?? [])
      if (
        a.health.current > 0 &&
        !a.hidden &&
        !a.infected?.hidden &&
        dHypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) < cowerThreatM
      )
        return true;
    for (const a of this.turning)
      if (
        a !== e &&
        a.infection &&
        a.health.current > 0 &&
        !a.hidden &&
        dHypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) < cowerThreatM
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
    const approach = this.refugeApproaches.get(c.panic?.refuge ?? '');
    if (anchor === 'refuge/shelter' && c.panic && approach?.entryWaitTicks !== undefined) {
      const refuge = this.refuges.find(r => r.id === c.panic!.refuge)!;
      const peers = [...this.world.entities.iterate()].filter(
        other => other !== e && !other.hidden && other.health.current > 0 && other.civilian?.panic?.refuge === refuge.id,
      );
      // Old checkpoint huddles also return to a free reservation before entering.
      if (peers.some(other => other.id < e.id && dHypot(other.transform.x - e.transform.x, other.transform.z - e.transform.z) < 0.7)) {
        const spot = this.refugeSpot(e, refuge);
        if (spot) {
          c.panic.target = spot;
          delete c.panic.doorAt;
          this.state(e, 'flee');
          c.path.length = 0;
          c.goal = -1;
          return;
        }
      }
      const distance = dHypot(e.transform.x - refuge.x, e.transform.z - refuge.z);
      const entering = peers.some(other => other.civilian!.schedule?.[other.civilian!.scheduleStep ?? 0]?.anchor === 'refuge/enter');
      const ahead = peers.some(
        other =>
          other.civilian!.state === 'calm' &&
          other.civilian!.schedule?.[other.civilian!.scheduleStep ?? 0]?.anchor === 'refuge/shelter' &&
          dHypot(other.transform.x - refuge.x, other.transform.z - refuge.z) < distance - 0.05,
      );
      if (!entering && !ahead && this.world.tick >= (c.panic.doorAt ?? 0)) {
        const nav = this.world.systems.infected!.nav,
          cell = nav.nearestCell(refuge.x, refuge.z, 0.35);
        const entry = { x: nav.x(cell), z: nav.z(cell) };
        if (cell >= 0 && dHypot(entry.x - refuge.x, entry.z - refuge.z) <= 1.6) {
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
    if (c.state === 'grabbed' && state !== 'grabbed') this.world.systems.npcs!.civilians.release(c.attacker);
    if (state !== 'calm' && state !== 'alarmed') leaveSeat(e);
    // A sheltering cower ends when the person runs again.
    if (state !== 'calm' && c.story?.clip === 'npc-cower' && !c.survivor) c.story = null;
    if (state === 'finished') e.health.current = 0;
    c.state = state;
    c.entered = this.world.tick;
    c.until = this.world.tick + duration;
    this.world.events.emit({ type: 'civilian.state', tick: this.world.tick, id: e.id, state, until: c.until });
  }
  private face(e: EntitySnapshot, p: Vec2, rate: number): void {
    const yaw = -dAtan2(p.z - e.transform.z, p.x - e.transform.x),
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
      panic = c.panic!,
      tick = this.world.tick,
      schedule = c.schedule!,
      step = c.scheduleStep ?? 0,
      activity = schedule[step];
    if (tick < c.pauseUntil) return;
    panic.progressFrom ??= { x: e.transform.x, z: e.transform.z };
    panic.progressAt ??= tick;
    let next = false;
    if (!c.activityUntil) {
      walkNpc(this.world, e, activity.target, panic.walkSpeed, c, 0.08);
      if (dHypot(e.transform.x - panic.progressFrom.x, e.transform.z - panic.progressFrom.z) > 0.3) {
        panic.progressAt = tick;
        panic.progressFrom.x = e.transform.x;
        panic.progressFrom.z = e.transform.z;
      }
      const reach = activity.activity === 'walk' ? 0.3 : schedule.length === 1 || activity.seat ? 0.25 : 0.5;
      if (
        dHypot(e.transform.x - activity.target.x, e.transform.z - activity.target.z) < reach ||
        (activity.activity !== 'walk' && tick - panic.progressAt > 60)
      ) {
        c.activityStarted = tick;
        c.activityUntil = tick + Math.max(1, activity.ticks);
        if (activity.activity === 'inside') {
          e.hidden = true;
          this.world.spatial.delete(e.id);
        }
      } else if (tick - panic.progressAt > 60) next = true;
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
      panic.progressAt = tick;
      panic.progressFrom.x = e.transform.x;
      panic.progressFrom.z = e.transform.z;
    }
  }

  /** Sight: 140 degree cone, 16 m, clear line of sight. Hearing: screams and blasts within 12 m. */
  private perceive(e: EntitySnapshot): void {
    const c = e.civilian!,
      ai = this.world.systems.infected!,
      range = civ.noticeRangeM,
      half = dCos(((civ.noticeConeDeg / 2) * Math.PI) / 180);
    const fx = dCos(e.transform.yaw),
      fz = -dSin(e.transform.yaw);
    let threat: Vec2 | null = null,
      best = Infinity;
    for (let i = 0, n = ai.active.length + this.turning.length; i < n; i++) {
      const a = i < ai.active.length ? ai.active[i] : this.turning[i - ai.active.length];
      if (!isLiveInfected(a) || a === e) continue;
      const dx = a.transform.x - e.transform.x,
        dz = a.transform.z - e.transform.z,
        d = dHypot(dx, dz);
      if (d > range || d >= best) continue;
      if (d > 0.8 && (dx * fx + dz * fz) / d < half) continue;
      if (!this.sees(e.transform, a.transform, a.id)) continue;
      threat = a.transform;
      best = d;
    }
    const panicSpreadM = this.world.rules.civilians.panicSpreadM;
    if (panicSpreadM > 0)
      for (const a of this.world.entities.iterate()) {
        if (a === e || a.health.current <= 0 || a.hidden || a.civilian?.state !== 'flee' || (a.motion?.speed ?? 0) < 2) continue;
        const dx = a.transform.x - e.transform.x,
          dz = a.transform.z - e.transform.z,
          d = dHypot(dx, dz);
        if (d > Math.min(range, panicSpreadM) || d >= best) continue;
        if (d > 0.8 && (dx * fx + dz * fz) / d < half) continue;
        if (!this.sees(e.transform, a.transform, a.id)) continue;
        threat = a.transform;
        best = d;
      }
    if (!threat)
      for (const h of this.heard) {
        const d = dHypot(h.x - e.transform.x, h.z - e.transform.z);
        if (d <= civ.hearRadiusM && d < best) {
          threat = h;
          best = d;
        }
      }
    if (!threat) return;
    c.threat.x = threat.x;
    c.threat.z = threat.z;
    if (c.state === 'calm') {
      c.panic!.noticed = this.world.tick;
      this.dropProp(e);
      this.state(e, 'alarmed', c.panic!.startleTicks);
    }
  }
  /**
   * PO 2026-10-13 ("queued civilians standing frozen in a line during the fight"): a gunfight within `gunfireM` startles a calm,
   * unarmed person like a seen infected (they drop what they carry and flee from what is being shot at). Scripted people (story
   * beats, the haven waiters, survivors) keep their beats.
   */
  private hearGunfire(e: EntitySnapshot): void {
    const c = e.civilian!;
    if (c.ally || c.story || c.survivor || c.panic?.haven || storyProtected(this.world, e)) return;
    let best: number = civ.gunfireM,
      shot: (typeof this.gunfire)[number] | null = null;
    for (const g of this.gunfire) {
      const d = dHypot(g.x - e.transform.x, g.z - e.transform.z);
      if (d < best) {
        best = d;
        shot = g;
      }
    }
    if (!shot) return;
    c.threat.x = shot.tx;
    c.threat.z = shot.tz;
    c.panic!.noticed = this.world.tick;
    this.dropProp(e);
    // Hide nearby rather than run for the map edge: a few metres away from what is being shot at, then crouch there. They stay in
    // the fight's world (still biteable), which keeps the war's victims around the player (balance).
    const dx = e.transform.x - shot.tx,
      dz = e.transform.z - shot.tz,
      d = dHypot(dx, dz) || 1,
      nav = this.world.systems.infected!.nav;
    for (const r of [civ.hideM, civ.hideM * 0.6, civ.hideM * 0.3]) {
      const x = e.transform.x + (dx / d) * r,
        z = e.transform.z + (dz / d) * r;
      if (nav.clear(x, z, 0.35) && nav.visible(e.transform, { x, z }, 0.3)) {
        c.panic!.haven = { route: [], leg: 0, x, z, cower: { x: shot.tx, z: shot.tz } };
        break;
      }
    }
    this.state(e, 'alarmed', c.panic!.startleTicks);
  }
  private sees(a: Vec2, b: Vec2, ignoreId: number): boolean {
    // Gates, fences and the car-wash curtain (lane C/F registry) block pedestrian sight too.
    const los = this.blockers ?? this.world.systems.infected?.humanPerception?.los;
    if (los && !los.clear(a, b)) return false;
    return this.world.systems.combat?.query.visible(a, b, ignoreId) ?? true;
  }

  /** Public for scripted beats: a calm pedestrian panics now and flees from `threat` (rescued people after the burst out). */
  panic(e: EntitySnapshot, threat: Vec2): void {
    const c = e.civilian;
    if (!c?.panic || c.state !== 'calm' || e.infection) return;
    c.threat.x = threat.x;
    c.threat.z = threat.z;
    c.story = null;
    this.dropProp(e);
    this.state(e, 'flee');
    c.panic.repickAt = this.world.tick;
  }
  /**
   * Flight to a haven along a street route (E20 rescued people heading for the checkpoint): no refuge choice and no
   * removal; on arrival the person turns calm and waits there, looking back down the street (still a live, biteable human).
   */
  private fleeHaven(e: EntitySnapshot): void {
    const c = e.civilian!,
      h = c.panic!.haven!,
      at = h.leg < h.route.length ? h.route[h.leg] : h;
    // Arrived, or wedged within a few metres of the spot (cones, a parked car, other people waiting): wait there.
    const left = h.leg >= h.route.length ? dHypot(e.transform.x - h.x, e.transform.z - h.z) : Infinity;
    const tick = this.world.tick;
    if (h.sx === undefined || dHypot(e.transform.x - h.sx, e.transform.z - (h.sz ?? 0)) > 0.4) {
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
      // A person hiding from a gunfight crouches there, back to the fight, while infected are close.
      if (h.cower && !c.ally && this.threatNear(e)) c.story = { clip: 'npc-cower', start: tick };
      return;
    }
    const before = { x: e.transform.x, z: e.transform.z };
    walkNpc(this.world, e, at, c.panic!.fleeSpeed, c, 0.2);
    if (h.leg < h.route.length && dHypot(e.transform.x - at.x, e.transform.z - at.z) < 2.5) {
      h.leg++;
      c.path.length = 0;
      c.goal = -1;
    }
    if (dHypot(e.transform.x - before.x, e.transform.z - before.z) < 1e-4) {
      // No route this tick (crowded corner, closed gate): head straight for the next street point.
      const dx = at.x - e.transform.x,
        dz = at.z - e.transform.z,
        d = dHypot(dx, dz) || 1;
      npcStep(this.world, e, ((dx / d) * c.panic!.fleeSpeed) / 60, ((dz / d) * c.panic!.fleeSpeed) / 60);
    }
  }
  /** Flee to a clear gathering spot outside the nearest refuge, away from the threat. */
  private flee(e: EntitySnapshot): void {
    const c = e.civilian!,
      panic = c.panic!,
      tick = this.world.tick;
    if (panic.haven) {
      this.fleeHaven(e);
      return;
    }
    if (tick >= panic.repickAt || !panic.target) {
      let best: Refuge | null = null,
        target: Vec2 | null = null,
        score = Infinity;
      for (const r of this.refuges) {
        if (this.options.reachable && !this.options.reachable(e.transform, r)) continue;
        const mine = dHypot(r.x - e.transform.x, r.z - e.transform.z),
          theirs = dHypot(r.x - c.threat.x, r.z - c.threat.z);
        const s = mine + (theirs < mine ? 60 + (mine - theirs) * 2 : 0);
        if (s >= score) continue;
        const spot = r.id.startsWith('refuge-door-') ? this.refugeSpot(e, r) : { x: r.x, z: r.z };
        if (!spot) continue;
        score = s;
        best = r;
        target = spot;
      }
      if (best && target && best.id !== panic.refuge) {
        panic.refuge = best.id;
        panic.target = target;
        c.path.length = 0;
        c.goal = -1;
      }
      panic.repickAt = tick + 60;
    }
    if (!panic.target) {
      // No refuge on this map (Scene Lab, a district without refuge anchors): run straight away from the threat, never freeze.
      const dx = e.transform.x - c.threat.x,
        dz = e.transform.z - c.threat.z,
        d = dHypot(dx, dz) || 1;
      npcStep(this.world, e, ((dx / d) * panic.fleeSpeed) / 60, ((dz / d) * panic.fleeSpeed) / 60);
      return;
    }
    if (panic.doorAt !== undefined) {
      this.shelter(e); // No entry into a closed door, even for old checkpoint state.
      return;
    }
    const before = { x: e.transform.x, z: e.transform.z };
    const approach = this.refugeApproaches.get(panic.refuge ?? '');
    walkNpc(this.world, e, panic.target, panic.fleeSpeed, c, approach?.stopM ?? 0.2);
    if (dHypot(e.transform.x - before.x, e.transform.z - before.z) < 1e-4) {
      // No route: run straight away from the threat instead of freezing.
      const dx = e.transform.x - c.threat.x,
        dz = e.transform.z - c.threat.z,
        d = dHypot(dx, dz) || 1;
      npcStep(this.world, e, ((dx / d) * panic.fleeSpeed) / 60, ((dz / d) * panic.fleeSpeed) / 60);
    }
    if (dHypot(e.transform.x - panic.target.x, e.transform.z - panic.target.z) <= (approach?.reachM ?? pedestrianLooks.refugeReachM)) {
      if (this.exitRefuges.has(panic.refuge ?? '')) this.escape(e);
      else this.shelter(e);
    }
  }
  private readonly refugeOccupied: Vec2[] = [];
  /** Spread a group over clear exterior pavement; never target the door leaf or a spot beyond it. */
  private refugeSpot(e: EntitySnapshot, refuge: Refuge): Vec2 | null {
    const nav = this.world.systems.infected!.nav,
      angle = dAtan2(e.transform.z - refuge.z, e.transform.x - refuge.x);
    // This synchronous search changes no actor. Borrow the same targets once,
    // rather than rescanning every district entity for each clear candidate.
    const neighbours = this.refugeOccupied;
    neighbours.length = 0;
    let gathered = false;
    for (let radius = 1.4; radius <= 4; radius += 0.65)
      for (let k = 0; k < 9; k++) {
        const a = angle + ((((k + phaseOf(keyed(e), 9)) % 9) - 4) * Math.PI) / 12;
        const p = { x: refuge.x + dCos(a) * radius, z: refuge.z + dSin(a) * radius };
        if (!nav.clear(p.x, p.z, 0.5)) continue;
        if (!gathered) {
          for (const other of this.world.entities.iterate())
            if (other.id !== e.id && other.civilian && !other.hidden && other.health.current > 0)
              neighbours.push(other.civilian.panic?.target ?? other.transform);
          gathered = true;
        }
        // perf-w6: all three tests are pure; the cheap occupancy test now runs before the sight ray (same first spot).
        let occupied = false;
        for (const at of neighbours) {
          if (dHypot(at.x - p.x, at.z - p.z) < 0.85) {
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
    delete c.panic!.doorAt;
    // Huddle facing the shelter (the doorway, the tent), back to the threat; the cower lasts only while infected are close (`shelterCower`).
    const refuge = this.refuges.find(r => r.id === c.panic!.refuge),
      facing =
        refuge && dHypot(refuge.x - at.x, refuge.z - at.z) > 0.3
          ? { x: refuge.x, z: refuge.z }
          : { x: at.x * 2 - c.threat.x, z: at.z * 2 - c.threat.z };
    c.schedule = [{ activity: 'look', anchor: 'refuge/shelter', target: at, facing, ticks: ticks(600) }];
    c.scheduleStep = 0;
    c.activityUntil = 0;
    c.pauseUntil = 0;
    const wait = this.refugeApproaches.get(c.panic!.refuge ?? '')?.entryWaitTicks ?? this.shelterWaitTicks;
    if (Number.isFinite(wait)) c.panic!.doorAt = this.world.tick + wait;
    c.story = !c.ally && this.threatNear(e) ? { clip: 'npc-cower', start: this.world.tick } : null;
    e.hidden = false;
    this.world.spatial.set(e.id, at.x, at.z);
  }
  private escape(e: EntitySnapshot): void {
    const refuge = e.civilian!.panic!.refuge ?? 'edge';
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
    const ai = this.world.systems.infected!,
      civilians = this.world.systems.npcs!.civilians;
    if (this.world.tick < (e.civilian!.panic!.graceUntil ?? 0)) return;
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
      if (infectedTraits(a.archetype)?.alpha && e.civilian!.ally?.role === 'soldier') continue;
      if (a.combat && a.combat.staggerUntil > this.world.tick) continue;
      if (
        dHypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) >
          pedestrianLooks.grabReachM + (a.combat?.radius ?? 0.35) + (e.civilian?.enclosureAnimal ? (e.combat?.radius ?? 0.35) : 0) ||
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
    delete c.panic!.doorAt;
    c.attacker = attacker.id;
    c.threat.x = attacker.transform.x;
    c.threat.z = attacker.transform.z;
    if (!c.ally?.gun && c.ally?.role !== 'officer' && c.ally?.role !== 'soldier') this.dropProp(e);
    this.world.systems.npcs!.civilians.hold(attacker.id);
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
    // PO 2026-10-12 ("Ideally the Zombies will win against police"): a grabbed escort-squad officer no longer frees himself;
    // only a teammate's or the courier's hit on the grabber rescues him. Elsewhere officers keep fighting from the hold.
    // A soldier of a retreating army also needs a teammate or courier to rescue him.
    // Otherwise a point-blank self-shot resets every native hold indefinitely.
    const needsRescue =
      (c.ally?.role === 'officer' && this.world.rules.allies.escortSquad) ||
      (c.ally?.role === 'soldier' && !!this.world.hooks.infected?.approach?.armyRetreating?.(this.world));
    if (
      c.ally &&
      (c.ally.gun || c.ally.role === 'officer' || c.ally.role === 'soldier') &&
      !needsRescue &&
      attacker?.infected &&
      attacker.health.current > 0
    )
      this.world.followers.step('ally', e, { sees: (a, b, id) => this.sees(a, b, id) });
    // An evacuee may struggle free on its own (the mission decides). Ordinary rescue releases the hold and keeps both actors vulnerable.
    if (this.world.hooks.civilians?.strugglesFree?.(this.world, e)) {
      // A shove interrupts the infected's native hold as well as the civilian pose.
      if (attacker?.infected) attacker.infected.grabHits++;
      this.rescued(e);
      return;
    }
    if (this.aiBites() && !this.world.systems.npcs!.civilians.holds(c.attacker)) {
      // The bite arrives as `outbreak.bite` (externalBite); a released hold without it is a rescue.
      if (this.world.systems.infected!.holding(e.id) === 0) this.rescued(e);
      return;
    }
    const broken =
      !attacker?.infected ||
      attacker.health.current <= 0 ||
      !combatHeightReachable(attacker, e) ||
      this.rescue.has(c.attacker) ||
      (attacker.combat?.staggerUntil ?? 0) > tick ||
      dHypot(attacker.transform.x - e.transform.x, attacker.transform.z - e.transform.z) >
        Math.max(pedestrianLooks.grabBreakM, (attacker.combat?.radius ?? 0.35) + (e.combat?.radius ?? 0.35) + 1.1);
    if (broken) {
      this.rescue.delete(c.attacker);
      this.rescued(e);
    } else if (tick >= c.until) this.infections.bite(e, attacker!);
  }
  private rescued(e: EntitySnapshot): void {
    const c = e.civilian!,
      tick = this.world.tick;
    this.stats.rescued++;
    this.state(e, 'flee');
    c.dangerUntil = tick + 120;
    c.panic!.target = null;
    c.path.length = 0;
    c.goal = -1;
    c.story = null;
    c.panic!.repickAt = tick;
    c.panic!.graceUntil = tick + ticks(1);
    this.world.events.emit({ type: 'civilian.saved', tick, id: e.id });
    this.world.systems.missions?.civilianSaved(e.id);
  }
  /** Healthy animals stay in their authored enclosure loop; no hostile brain or human refuge removal. */
  private animalRoutine(e: EntitySnapshot): void {
    const c = e.civilian!,
      tick = this.world.tick,
      activities = c.enclosureAnimal === 'monkey' ? this.world.rules.civilians.enclosureActivity : null,
      monkey = !!activities;
    if (monkey) {
      const activity = c.animalActivity;
      if (activity?.kind === 'climb') {
        const ground = this.world.systems.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0;
        const height = Math.max(0, Math.min(1, (tick - activity.started) / 80, (activity.until - tick) / 80)) * this.climbHeightM;
        const support = c.floorY ?? ground;
        c.floorY = support + Math.max(-0.025, Math.min(0.025, ground + height - support));
        if ((tick < activity.until && this.climbHeightM > 0) || c.floorY > ground + 0.01) {
          this.face(e, activities!.climbFacing, 0.1);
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
      if (!c.animalActivity && this.heard.some(noise => dHypot(noise.x - e.transform.x, noise.z - e.transform.z) < 12)) {
        c.animalActivity = { kind: 'scatter', started: tick, until: tick + 100 + phaseOf(keyed(e), 60) };
        c.pauseUntil = tick;
        c.waypoint = (c.waypoint + 1) % c.waypoints.length;
      }
    }
    const target = c.waypoints[c.waypoint];
    if (this.world.tick >= c.pauseUntil && target) {
      const arrived = dHypot(target.x - e.transform.x, target.z - e.transform.z) <= 0.2;
      const speed = c.panic!.walkSpeed * (c.animalActivity?.kind === 'scatter' ? 2.3 : 1);
      if (arrived || walkNpc(this.world, e, target, speed, c, 0.08) === 'no-route') {
        if (monkey && c.animalActivity?.kind !== 'scatter') {
          const climbing = arrived && c.waypoint === activities!.climbWaypoint && this.climbHeightM > 0;
          const grooming = !climbing && (phaseOf(keyed(e), 3) + c.waypoint) % 3 !== 0;
          const duration = 120 + ((phaseOf(keyed(e), 240) * 29 + c.waypoint * 53) % 240);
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
    if (!this.aiBites() && onBeat(keyed(e), this.world.tick, 2)) this.contact(e);
  }
  fatalByInfected(e: EntitySnapshot, sourceId: number): boolean {
    return this.infections.fatalByInfected(e, sourceId);
  }
  infect(e: EntitySnapshot, sourceId: number): void {
    this.infections.infect(e, sourceId);
  }
  /** Complete an existing infection without its collapse/rise delay, subject to ordinary population admission. */
  completeInfection(e: EntitySnapshot): void {
    if (e.infection) this.infections.rise(e);
  }
  turnNow(e: EntitySnapshot, tier?: SpeedTier, admit = true): void {
    this.infections.turnNow(e, tier, admit);
  }
  /** Live pedestrians (not escaped, not turning, not dead). */
  liveCivilians(): number {
    let count = 0;
    for (const e of this.world.entities.iterate())
      if (e.civilian?.panic && !e.civilian.enclosureAnimal && !e.hidden && !e.infection && mobile.has(e.civilian.state)) count++;
    return count;
  }
  /** Checkpoint restore: transient hearing and rescue bookkeeping of the discarded timeline (`started` comes back with the seam). */
  restore(): void {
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

/** Test-only seam: the same Outbreak typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: Outbreak) =>
  target as unknown as { flee: Outbreak['flee']; refugeSpot: Outbreak['refugeSpot']; held: Outbreak['held'] };
