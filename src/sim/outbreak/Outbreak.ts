import { vulnerable } from '../targeting/vulnerable';
import { meleeProp, residentStep } from './residentIntent';
import { CivilianSteps } from './CivilianSteps';
import { ThreatScan } from './ThreatScan';
export type { Refuge, RefugeApproach } from './types';
import { activeCivilianStates } from '../../core/civilianStates';
import { dropPath } from '../steering/route';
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
import { worldRoutineLabel } from '../district/populationRoutines';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { CivilianActivity, CivilianProp, CivilianState, Point } from '../npc/types';
import { countActivePedestrians, HumanTargets } from './humans';
import { defendHuman } from '../npc/defence';
import { stepWalkOut } from '../npc/walkOut';
import { combatHeightReachable } from '../targeting/height';
import { followSeat, leaveSeat } from '../npc/MorningRoutines';
import type { SpeedTier, Refuge, RefugeApproach } from './types';
import { ticks, type Vec2 } from '../../core/maths';
import { isLiveInfected } from '../../core/liveInfected';
import { walkNpc, npcStep } from '../locomotion/walk';
import { grabGraceActive, strandedByGrab } from '../npc/grabGrace';
import { corner, flightStalled, resetFlight, runAway, stalledFlight } from './flight';

const civ = campaignTuning.civilians;
/** A sheltering or hiding person cowers only while a live infected is this close (metres). */
const cowerThreatM = 15;
/** A person crouched at a gunfire hide spot (`fight/hide`) runs on (refuge or map edge) when a live infected comes this
 * close: the hide spot was picked against gunfire, not against the horde (PO 2026-12-17 "Yoga group ... just watching"). */
const hideFleeM = cowerThreatM;
/** A doorstep wait this long past its entry time has stalled (queue, no entry cell): no cover, run on. */
const stalledEntryTicks = ticks(1.5);
/** The cower clip's start is spread by id over this many ticks, so a group never crouches in lockstep. */
const cowerSpreadTicks = 45;
/** A cower pose starting now, phase-shifted per person. */
const cowerStory = (e: EntitySnapshot, tick: number) => ({ clip: 'npc-cower', start: tick - phaseOf(keyed(e), cowerSpreadTicks) });

interface OutbreakOptions {
  /** Refuge doors and map edges a fleeing pedestrian runs to (anchors `refuge-door-*`, `edge-in-*`). */
  refuges: Refuge[];
  /** Named positions for anchor-only noise events (a blast at `lab-door`, ...). */
  anchors?: Record<string, Vec2>;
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
  private threatScan?: { actorId: number; query: ThreatScan };
  /** Offer an additional visible source during civilian.noticing; the ordinary sight query admits and ranks it. */
  offerThreat(observerId: number, sourceId: number): void {
    const source = this.world.entities.get(sourceId);
    if (source && this.threatScan?.actorId === observerId) this.threatScan.query.consider(source);
  }
  readonly steps: CivilianSteps;
  /** Infection lifecycle observations after ordinary world-event observers have run. */
  readonly events = new EventBus<{ type: 'infection.started'; tick: number; entityId: number }>(event => ({ ...event }));
  readonly humans: HumanTargets;
  readonly stats = { bites: 0, turned: 0, killed: 0, escaped: 0, rescued: 0 };
  /** Tick of the first living infected in the level; -1 before the accident. */
  started = -1;
  readonly refuges: Refuge[];
  readonly refugeApproaches = new Map<string, RefugeApproach>();
  readonly exitRefuges = new Set<string>();
  /** Earliest world tick and minimum held duration for an actor's unassisted recovery; an empty roster grants none. */
  readonly selfRescueWindows = new Map<number, { opensAtTick: number; heldTicks: number }>();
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
    this.steps = new CivilianSteps(
      world,
      actor => this.routine(actor),
      actor => this.held(actor),
    );
    this.humans = new HumanTargets(world);
    this.pedestrians = new PedestrianPopulation(world);
    this.infections = new InfectionLifecycle(this, {
      state: (e, state, duration) => this.state(e, state, duration),
      dropProp: e => this.dropProp(e),
      rescued: e => this.rescued(e),
    });
    const ai = world.systems.infected!;
    ai.population.levelCap = campaignTuning.director.capHigh;
    this.refuges = options.refuges.map(r => ({ ...r, ...this.snap(r) }));
    for (const refuge of this.refuges) if (refuge.exit) this.exitRefuges.add(refuge.id);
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
  /** Whether a recent noise is within the listener's hearing radius. */
  heardNear(position: Vec2, radius: number): boolean {
    return this.heard.some(noise => dHypot(noise.x - position.x, noise.z - position.z) < radius);
  }
  /** Whether the shared infected brain owns grabbing, holding and rescue. */
  aiBites(): boolean {
    return !!this.world.systems.infected?.humanPerception;
  }
  private grabbedBy(targetId: number, sourceId: number): void {
    const e = this.world.entities.get(targetId),
      c = e?.civilian,
      attacker = this.world.entities.get(sourceId);
    if (!e || vulnerable(e) || storyProtected(this.world, e) || !c?.panic || e.infection || !attacker || !activeCivilianStates.has(c.state))
      return;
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
      // Whoever is about to get off sits hidden in the vehicle until his turn.
      if (e.hidden && c.walkOut && stepWalkOut(world, e)) continue;
      if (e.hidden && this.steps.observe('civilian.hidden', e.id)) continue;
      if (e.hidden) {
        if (e.passengerOf === undefined && c.state === 'calm' && !e.infection) this.routine(e);
        continue;
      }
      if (c.walkOut && stepWalkOut(world, e)) continue;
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
      if (c.survivor?.mode === 'follow' && tick < c.knockedUntil) continue;
      if (c.state === 'calm') this.shelterCower(e);
      if (this.steps.observe('civilian.ready', e.id)) continue;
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
      if (this.steps.observe('civilian.sheltered', e.id)) continue;
      if (c.schedule && (c.state === 'calm' || c.state === 'alarmed')) followSeat(this.world, e);
      if (onBeat(keyed(e), tick, 6) || this.heard.length) this.perceive(e);
      if (c.state === 'calm' && this.gunfire.length && onBeat(keyed(e), tick, 6, 3)) this.hearGunfire(e);
      const acting = (c.state === 'alarmed' || c.state === 'flee') && residentStep(world, e);
      if (e.mind?.intent === 'hide' && e.mind.since === tick && !c.panic.haven) this.hideAway(e);
      if (!acting && c.state === 'calm') this.routine(e);
      else if (!acting && c.state === 'alarmed') {
        this.face(e, c.threat, 0.2);
        if (tick >= c.until) {
          this.state(e, 'flee');
          c.panic.repickAt = tick;
        }
      } else if (!acting && (c.state === 'flee' || c.state === 'hide')) this.flee(e);
      if (!e.hidden && e.civilian && activeCivilianStates.has(c.state) && onBeat(keyed(e), tick, 2) && !this.aiBites()) this.contact(e);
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
  /**
   * A gunfire hide spot is no cover from the horde: with a live infected within `hideFleeM` the person drops the spot and
   * flees through the ordinary refuge choice (a refuge door or map edge away from it; straight away when none is free).
   * Returns true when it ran.
   */
  private runFromHide(e: EntitySnapshot): boolean {
    const c = e.civilian!;
    if (c.ally || c.survivor) return false;
    // A personal hiding spot buys a short crouch. Then the normal evacuation radius applies.
    const hiding = e.mind?.intent === 'hide' && (c.state === 'flee' || this.world.tick - c.entered < 60);
    let nearest: EntitySnapshot | undefined,
      best: number = hiding ? 4 : hideFleeM;
    for (const a of this.world.systems.infected?.active ?? []) {
      if (!isLiveInfected(a) || a.hidden || a.infected?.hidden) continue;
      const d = dHypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z);
      if (d < best) {
        best = d;
        nearest = a;
      }
    }
    if (!nearest) return false;
    delete c.panic!.haven;
    c.threat.x = nearest.transform.x;
    c.threat.z = nearest.transform.z;
    c.panic!.target = null;
    c.panic!.repickAt = this.world.tick;
    delete c.panic!.doorAt;
    dropPath(c, 'path');
    c.goal = -1;
    this.state(e, 'flee');
    return true;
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
          dropPath(c, 'path');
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
          dropPath(c, 'path');
          c.goal = -1;
          return;
        }
      }
    }
    // A gunfire hide spot, or a doorstep whose entry has stalled, is no cover from the horde: run on (PO 2026-12-17 "Yoga group").
    const stalled = anchor === 'refuge/shelter' && c.panic?.doorAt !== undefined && this.world.tick - c.panic.doorAt > stalledEntryTicks;
    if (c.panic && ((anchor === 'fight/hide' && c.panic.haven?.cower) || stalled) && this.runFromHide(e)) return;
    const near = this.threatNear(e);
    if (!near && c.story) c.story = null;
    else if (near && !c.story) c.story = cowerStory(e, this.world.tick);
  }
  private state(e: EntitySnapshot, state: CivilianState, duration = 0): void {
    const c = e.civilian!;
    if (c.state === 'grabbed' && state !== 'grabbed') this.world.systems.npcs!.civilians.release(c.attacker);
    if (state !== 'calm' && state !== 'alarmed') leaveSeat(e);
    // A sheltering cower ends when the person runs again; so does any held story pose (sitting, talking, lying) of an
    // unarmed bystander: a startled person stands up (shared threat rule, npc/threatReaction.ts).
    if (state !== 'calm' && !c.survivor && (c.story?.clip === 'npc-cower' || (c.story && !c.ally))) c.story = null;
    if (state === 'grabbed' || state === 'finished' || (state === 'calm' && e.mind?.intent !== 'hide')) {
      // A new alarm cannot reset an unfinished swing's recovery.
      const next = e.mind?.nextAttack;
      if (next && next > this.world.tick) e.mind = { intent: 'flee', target: 0, since: this.world.tick, nextAttack: next };
      else delete e.mind;
    }
    if (state === 'finished') e.health.current = 0;
    if (state !== 'flee' && c.panic) resetFlight(c.panic, true);
    c.state = state;
    c.entered = this.world.tick;
    c.until = this.world.tick + duration;
    this.world.events.emit({ type: 'civilian.state', tick: this.world.tick, id: e.id, state, until: c.until });
  }
  face(e: EntitySnapshot, p: Vec2, rate: number): void {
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
      dropPath(c, 'path');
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
    const query = new ThreatScan(e, range, half, source => this.sees(e.transform, source.transform, source.id));
    for (let i = 0, n = ai.active.length + this.turning.length; i < n; i++) {
      const a = i < ai.active.length ? ai.active[i] : this.turning[i - ai.active.length];
      if (!isLiveInfected(a) || a === e) continue;
      query.consider(a);
    }
    this.threatScan = { actorId: e.id, query };
    this.world.systems.npcs!.events.emit({ type: 'civilian.noticing', tick: this.world.tick, actorId: e.id });
    this.threatScan = undefined;
    let { threat, best } = query;
    if (!threat)
      for (const h of this.heard) {
        const d = dHypot(h.x - e.transform.x, h.z - e.transform.z);
        if (d <= civ.hearRadiusM && d < best) {
          threat = h;
          best = d;
        }
      }
    if (!threat || (e.mind?.intent === 'hide' && c.panic?.haven?.cower && best > 4)) return;
    c.threat.x = threat.x;
    c.threat.z = threat.z;
    // A cornered person keeps cowering: it has just found no way out (flight.ts).
    if (c.state === 'calm' && this.world.tick >= (c.panic!.corneredUntil ?? 0)) {
      c.panic!.noticed = this.world.tick;
      if (vulnerable(e) || !meleeProp(e.appearance?.handProp)) this.dropProp(e);
      this.state(e, 'alarmed', vulnerable(e) ? 0 : c.panic!.startleTicks);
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
    this.hideAway(e);
    this.state(e, 'alarmed', c.panic!.startleTicks);
  }
  private hideAway(e: EntitySnapshot): void {
    const c = e.civilian!;
    const dx = e.transform.x - c.threat.x,
      dz = e.transform.z - c.threat.z,
      d = dHypot(dx, dz) || 1,
      nav = this.world.systems.infected!.nav;
    for (const r of [civ.hideM, civ.hideM * 0.6, civ.hideM * 0.3]) {
      const x = e.transform.x + (dx / d) * r,
        z = e.transform.z + (dz / d) * r;
      if (nav.clear(x, z, 0.35) && nav.visible(e.transform, { x, z }, 0.3)) {
        c.panic!.haven = { route: [], leg: 0, x, z, cower: { x: c.threat.x, z: c.threat.z } };
        break;
      }
    }
  }
  private sees(a: Vec2, b: Vec2, ignoreId: number): boolean {
    // Gates and the car-wash curtain block pedestrian sight too.
    const los = this.world.systems.infected?.hearing.los;
    if (los && !los.clear(a, b)) return false;
    return this.world.systems.combat?.query.visible(a, b, ignoreId) ?? true;
  }

  /** Public for scripted beats: a calm pedestrian panics now and flees from `threat` (rescued people after the burst out). */
  panic(e: EntitySnapshot, threat: Vec2): void {
    const c = e.civilian;
    if (!c?.panic || c.state !== 'calm' || e.infection) return;
    c.threat.x = threat.x;
    c.threat.z = threat.z;
    // Explicit escape orders stay in charge until a new natural alarm.
    c.panic.noticed = -1;
    delete e.mind;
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
    // A hide spot picked against gunfire is no cover from the horde: with an infected close she runs on instead of crouching there.
    if (e.civilian!.panic!.haven!.cower && this.runFromHide(e)) return;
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
      dropPath(c, 'path');
      c.goal = -1;
      c.schedule = [
        {
          activity: 'look',
          anchor: h.cower ? 'fight/hide' : worldRoutineLabel(this.world, 'haven'),
          target: { x: h.x, z: h.z },
          facing: h.cower ? { x: h.x * 2 - h.cower.x, z: h.z * 2 - h.cower.z } : { x: h.x - 12, z: h.z },
          ticks: ticks(600),
        },
      ];
      c.scheduleStep = 0;
      c.activityUntil = 0;
      c.pauseUntil = 0;
      // A person hiding from a gunfight crouches there, back to the fight, while infected are close.
      if (h.cower && !c.ally && this.threatNear(e)) c.story = cowerStory(e, tick);
      return;
    }
    const before = { x: e.transform.x, z: e.transform.z };
    walkNpc(this.world, e, at, c.panic!.fleeSpeed, c, 0.2);
    if (h.leg < h.route.length && dHypot(e.transform.x - at.x, e.transform.z - at.z) < 2.5) {
      h.leg++;
      dropPath(c, 'path');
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
      const together =
        e.mind?.intent === 'flee' && e.mind.partner ? this.world.entities.get(e.mind.partner)?.civilian?.panic?.refuge : undefined;
      for (const r of this.refuges) {
        if (panic.avoid?.includes(r.id)) continue;
        const mine = dHypot(r.x - e.transform.x, r.z - e.transform.z),
          theirs = dHypot(r.x - c.threat.x, r.z - c.threat.z);
        const s = mine - (together === r.id ? 6 : 0) + (theirs < mine ? 60 + (mine - theirs) * 2 : 0);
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
        dropPath(c, 'path');
        c.goal = -1;
      }
      panic.repickAt = tick + 60;
    }
    const nav = this.world.systems.infected!.nav,
      away = () => runAway(this.world, e, nav);
    if (!panic.target) {
      // No refuge on this map or none reachable: run away from the threat on clear ground, never freeze (flight.ts).
      away();
      if (flightStalled(panic, e.transform, tick)) this.shelter(corner(e, tick));
      return;
    }
    if (panic.doorAt !== undefined) {
      this.shelter(e); // No entry into a closed door, even for old checkpoint state.
      return;
    }
    const before = { x: e.transform.x, z: e.transform.z };
    const approach = this.refugeApproaches.get(panic.refuge ?? '');
    walkNpc(this.world, e, panic.target, panic.fleeSpeed, c, approach?.stopM ?? 0.2);
    // No route: run away from the threat instead of freezing.
    if (dHypot(e.transform.x - before.x, e.transform.z - before.z) < 1e-4) away();
    const exit = this.exitRefuges.has(panic.refuge ?? ''),
      left = dHypot(e.transform.x - panic.target.x, e.transform.z - panic.target.z);
    if (left <= (approach?.reachM ?? pedestrianLooks.refugeReachM)) {
      if (exit) this.escape(e);
      else this.shelter(e);
    } else if (flightStalled(panic, e.transform, tick) && stalledFlight(e, tick, exit, left) !== 'repick') this.shelter(e);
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
    dropPath(c, 'path');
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
    c.story = !c.ally && this.threatNear(e) ? cowerStory(e, this.world.tick) : null;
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
  contact(e: EntitySnapshot): void {
    const ai = this.world.systems.infected!,
      civilians = this.world.systems.npcs!.civilians;
    if (grabGraceActive(this.world, e)) return;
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
    if (vulnerable(e) || storyProtected(this.world, e) || !combatHeightReachable(attacker, e)) return;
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
    const heldFightTicks =
      c.ally && (c.ally.role === 'officer' || c.ally.role === 'soldier')
        ? (this.world.systems.npcs!.civilians.heldFightTicks[c.ally.role] ?? Infinity)
        : Infinity;
    if (
      c.ally &&
      (c.ally.gun || c.ally.role === 'officer' || c.ally.role === 'soldier') &&
      tick - c.entered < heldFightTicks &&
      attacker?.infected &&
      attacker.health.current > 0
    )
      this.world.followers.step('ally', e, { sees: (a, b, id) => this.sees(a, b, id) });
    const recovery = this.selfRescueWindows.get(e.id);
    if (recovery && tick >= recovery.opensAtTick && tick - c.entered >= recovery.heldTicks) {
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
      tick = this.world.tick,
      holder = c.attacker;
    this.stats.rescued++;
    this.state(e, 'flee');
    c.dangerUntil = tick + 120;
    c.panic!.target = null;
    dropPath(c, 'path');
    c.goal = -1;
    c.story = null;
    c.panic!.repickAt = tick;
    c.panic!.graceUntil = tick + ticks(strandedByGrab(this.world, e) ? c.ally!.follow!.breakFree!.graceS : 1);
    this.world.events.emit({ type: 'civilian.saved', tick, id: e.id });
    this.world.systems.missions?.civilianSaved(e.id, holder);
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
    return countActivePedestrians(this.world);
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
