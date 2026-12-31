import { vulnerable } from '../targeting/vulnerable';
import { visibleCivilianStates, activeCivilianStates, incapacitatedCivilianStates } from '../../core/civilianStates';
import { alarmVictim, defendHuman } from './defence';
import { combatHeightReachable } from '../targeting/height';
import { dogModel } from '../../data/dogAppearance';
import { storyProtected } from '../targeting/storyProtection';
import { draw } from '../../core/Rng';
import { agentOf, keyed, lookOf } from '../world/AgentKeys';
import { onBeat, sideOf } from '../../core/agent';
import { infectedDef } from '../../data/infected';
import { civilianRoles, npcs, npcTable, type NpcTable } from '../../data/npcs';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { followSeat, leaveSeat, updateRoutine } from './MorningRoutines';
import type { Civilian, CivilianActivity, CivilianState, Point, EnclosureSpecies } from './types';
import { dHypot, dAtan2, dSin, dCos } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';
import { walkNpc } from '../locomotion/walk';
import { LyingBlockers } from './lyingBlockers';
import { transferBody } from '../body/bodyState';
/** Adult/pet outbreak lifecycle. Children never enter the targeting or infection loop. */
export class Civilians {
  table: NpcTable = npcTable(1);
  turns = 0;
  /** Residents whom armed members cover when grabbed; empty keeps ordinary civilian guard coverage. */
  residentCoverage: readonly number[] = [];
  /** Authored firing exclusions by fighter ID; an empty roster leaves ordinary shot visibility unchanged. */
  readonly heldFightTicks: Partial<Record<'officer' | 'soldier', number>> = {};
  readonly fireExclusions = new Map<number, readonly { x0: number; x1: number; z0: number; z1: number }[]>();
  /** Covered run windows in world X: a leader past the first bound draws an ally before the second along its run order. */
  coveredRuns: readonly { leaderAfterX: number; actorBeforeX: number; stopM: number }[] = [];
  private readonly held = new Set<number>();
  /** Nav blockers of downed humans who cannot rise. */
  readonly lying: LyingBlockers;
  /** Panic/infection layer; when set it owns every pedestrian it spawned (see src/sim/outbreak/Outbreak.ts). */
  outbreak: import('../outbreak/Outbreak').Outbreak | null = null;
  private readonly nearby: number[] = [];
  private readonly query = { x: 0, z: 0, r: npcs.panicRadius };
  constructor(readonly world: SimWorld) {
    this.lying = new LyingBlockers(world);
    world.events.on('infected.attack', event => {
      if (event.type !== 'infected.attack') return;
      const source = world.entities.get(event.sourceId);
      if (source) {
        this.alarm(source.transform);
        const victim = world.entities.get(event.targetId);
        if (victim) alarmVictim(world, victim, source);
      }
    });
    world.events.on('combat.hit', event => {
      if (event.type !== 'combat.hit') return;
      const source = world.entities.get(event.sourceId),
        victim = world.entities.get(event.targetId);
      if (source?.infected && victim) alarmVictim(world, victim, source);
    });
    world.events.on('noise', event => {
      if (event.type === 'noise' && event.radius >= 6) this.alarm(event.position);
    });
  }
  private duration(e: EntitySnapshot, range: readonly [number, number]): number {
    return range[0] + Math.floor(draw(agentOf(e)) * (range[1] - range[0] + 1));
  }
  /** Scripted alarm initialization can hand admission to its synchronous final-placement owner. */
  spawn(role: string, position: Point, options: CivilianSpawnOptions = {}, admit = true): number {
    const def = civilianRoles.find(d => d.role === role) ?? civilianRoles[0];
    const nav = this.world.systems.infected!.nav;
    const animal = options.enclosureAnimal ? infectedDef(`infected.${options.enclosureAnimal}`) : undefined;
    if (animal && !this.outbreak) throw new Error('Zoo animals require the same-id outbreak lifecycle');
    if (![position.x, position.z].every(Number.isFinite) || nav.cell(position.x, position.z) < 0)
      throw new RangeError('Civilian spawn outside navigation');
    const waypoints = options.waypoints ?? [
      position,
      { x: position.x + 3, z: position.z },
      { x: position.x + 3, z: position.z + 3 },
      { x: position.x, z: position.z + 3 },
    ];
    if (!waypoints.length || !waypoints.every(p => Number.isFinite(p.x) && Number.isFinite(p.z) && nav.cell(p.x, p.z) >= 0))
      throw new RangeError('Invalid civilian routine');
    const civilian = this.civilianRecord(def, position, options, waypoints, animal);
    const e = this.world.entities.create({
      kind: animal || options.pet ? 'pet' : 'civilian',
      archetype: animal ? `animal.${options.enclosureAnimal}` : options.child ? 'npc.child' : `npc.${role}`,
      faction: 'civilian',
      transform: { ...position, y: 0.7, yaw: 0 },
      health: { current: 100, max: 100 },
      civilian,
      combat: {
        radius: animal?.radius ?? 0.35,
        armor: 0,
        shield: false,
        staggerUntil: 0,
        attacking: false,
        damageMultiplier: 1,
        statuses: [],
      },
    });
    this.world.entities.agentKeys.assign(e, animal || options.pet ? 'animal' : 'civilian', this.world.seed);
    if (animal) civilian.panic = { walkSpeed: 1, fleeSpeed: 2, startleTicks: 30, refuge: null, target: null, repickAt: 0, noticed: -1 };
    if (options.pet === 'dog') {
      civilian.model = dogModel(this.world.seed, lookOf(e), false);
      civilian.variant = civilian.model.replace(/^amb\./, 'inf.');
    }
    this.world.spatial.set(e.id, position.x, position.z);
    if (admit) this.world.solids.admit(e, 'civilian.spawn');
    // A morning sitter is already at its clear approach when the level opens.
    // Begin in the settled seat pose instead of standing through the initial
    // routine pause (including the mission's paused introductory frame).
    const first = civilian.schedule?.[0];
    if (first?.activity === 'sit' && first.seat && dHypot(e.transform.x - first.target.x, e.transform.z - first.target.z) < 0.75) {
      civilian.activityStarted = this.world.tick - 36;
      civilian.activityUntil = this.world.tick + Math.max(1, first.ticks);
    }
    return e.id;
  }
  /** The fresh civilian component of `spawn`: model and variant by role, pet or zoo animal, routine and schedule. */
  private civilianRecord(
    def: (typeof civilianRoles)[number],
    position: Point,
    options: CivilianSpawnOptions,
    waypoints: Point[],
    animal: ReturnType<typeof infectedDef> | undefined,
  ): Civilian {
    return {
      enclosureAnimal: options.enclosureAnimal,
      state: 'calm',
      ambient: options.ambient ?? false,
      adult: !options.child,
      pet: options.pet ?? null,
      owner: options.owner ?? null,
      model: animal
        ? `amb.${options.enclosureAnimal}`
        : options.child
          ? 'npc.civilian-kid'
          : (options.model ??
            ['npc.civilian-man-a', 'npc.civilian-man-b', 'npc.civilian-woman-a', 'npc.civilian-woman-b', 'npc.civilian-elderly'][
              this.world.entities.size % 5
            ]),
      variant: animal ? animal.asset : options.pet ? `inf.${options.pet === 'dog' ? 'dog-retriever' : 'cat-tabby'}` : def.variant,
      panicReaction: options.panicReaction,
      schedule: options.schedule ? structuredClone(options.schedule) : undefined,
      scheduleStep: 0,
      activityUntil: 0,
      activityStarted: 0,
      lastTravelProgress: this.world.tick,
      routine: animal ? 'enclosure' : options.pet ? 'pet' : options.child ? 'protected' : def.routine,
      waypoints: structuredClone(waypoints),
      waypoint: 1 % waypoints.length,
      pauseUntil: 0,
      entered: this.world.tick,
      until: 0,
      downTicks: 0,
      eyesGlow: false,
      veins: 0,
      attacker: 0,
      threat: { ...position },
      path: [],
      goal: -1,
      pathIndex: 0,
      gore: false,
      knockedUntil: 0,
    };
  }
  state(e: EntitySnapshot, state: CivilianState, duration = 0): void {
    const c = e.civilian!;
    if (c.state === 'grabbed' && state !== 'grabbed') this.held.delete(c.attacker);
    if (state !== 'calm' && state !== 'alarmed') leaveSeat(e);
    if (state === 'finished') e.health.current = 0;
    c.state = state;
    c.entered = this.world.tick;
    c.until = this.world.tick + duration;
    this.world.events.emit({ type: 'civilian.state', tick: this.world.tick, id: e.id, state, until: c.until });
  }
  alarm(position: Point): void {
    if (this.outbreak) {
      this.outbreak.hear(position);
      return;
    }
    this.query.x = position.x;
    this.query.z = position.z;
    for (const id of this.world.spatial.query(this.query, this.nearby)) {
      const e = this.world.entities.get(id),
        c = e?.civilian;
      if (!e || e.hidden || !c?.adult || !visibleCivilianStates.has(c.state)) continue;
      Object.assign(c.threat, position);
      if (c.state === 'calm' || c.state === 'hide') {
        this.state(e, 'alarmed', c.schedule ? 30 : 12);
      }
    }
  }
  /** Story beats use the same deterministic cycle as systemic grabs, bypassing only the chance roll. */
  grab(id: number, attackerId: number, scripted = false): boolean {
    const e = this.world.entities.get(id),
      source = this.world.entities.get(attackerId),
      c = e?.civilian;
    if (
      worldFlag(this.world, 'hostilesCalmed') ||
      !e ||
      storyProtected(this.world, e) ||
      !c?.adult ||
      vulnerable(e) ||
      !source?.infected ||
      !combatHeightReachable(source, e) ||
      source.health.current <= 0 ||
      source.infectionRise ||
      !visibleCivilianStates.has(c.state) ||
      this.turns >= this.table.turnChainLimit
    )
      return false;
    if (this.holds(attackerId)) return false;
    // Infected bites come from the infected brain (BiteEvent); only scripted grabs start here.
    if (!scripted) return false;
    if (scripted)
      this.world.events.emit({
        type: 'civilian.grabbed',
        tick: this.world.tick,
        sourceId: attackerId,
        targetId: id,
        variant: c.variant,
        rescueUntil: this.world.tick + npcs.grabTicks,
      });
    c.attacker = attackerId;
    this.held.add(attackerId);
    Object.assign(c.threat, source.transform);
    this.state(e, 'grabbed', npcs.grabTicks);
    this.alarm(e.transform);
    if (c.pet) {
      this.down(e);
      this.held.delete(attackerId);
      return true;
    }
    for (const pet of this.world.entities.iterate())
      if (pet.civilian?.owner === id && activeCivilianStates.has(pet.civilian.state) && draw(agentOf(pet)) < npcs.petInfectionChance)
        this.down(pet);
    return true;
  }
  holds(id: number): boolean {
    return this.held.has(id);
  }
  hold(id: number): void {
    this.held.add(id);
  }
  release(id: number): void {
    this.held.delete(id);
  }
  restore(): void {
    this.held.clear();
    this.turns = 0;
    for (const e of this.world.entities.iterate()) {
      if (e.civilian?.state === 'grabbed') this.held.add(e.civilian.attacker);
      if (e.civilian?.state === 'infected') this.turns++;
    }
  }
  private down(e: EntitySnapshot): void {
    const c = e.civilian!;
    c.downTicks = this.duration(e, c.outbreak ? [54, 66] : c.pet ? npcs.petDownTicks : npcs.downTicks);
    this.state(e, 'down', c.downTicks);
  }
  /** Called before generic damage. Living civilians have no health damage or hit events. */
  hit(e: EntitySnapshot, type: string): void {
    if (storyProtected(this.world, e)) return;
    const c = e.civilian!;
    if (c.adult && c.eyesGlow && (c.state === 'down' || c.state === 'rising') && (type === 'melee' || type === 'bullet')) {
      if (c.risingInfectedId) {
        const newborn = this.world.entities.get(c.risingInfectedId);
        if (newborn) this.world.systems.infected!.release(newborn);
        delete c.risingInfectedId;
        e.hidden = false;
      }
      this.state(e, 'finished');
      c.eyesGlow = false;
      this.world.events.emit({ type: 'civilian.finished', tick: this.world.tick, id: e.id });
    } else if (type === 'explosive' && visibleCivilianStates.has(c.state) && this.world.tick >= c.knockedUntil) {
      // A zero-damage splash can topple a standing civilian. It cannot restart a fall
      // on every shot or cut short a longer knockdown already in progress.
      c.knockedUntil = this.world.tick + 90;
    }
  }
  /** A living adult protests and steps back. This never calls the damage/turn lifecycle. */
  annoy(e: EntitySnapshot, direction: Point): void {
    const c = e.civilian!;
    if (!c.adult || c.pet || c.enclosureAnimal || !visibleCivilianStates.has(c.state)) return;
    c.annoyedFrom = c.state as 'calm' | 'alarmed' | 'flee' | 'hide';
    const distance = this.world.systems.combat!.query.clearDistance(e.transform, direction, 0.4, e.id);
    const nav = this.world.systems.infected!.nav,
      p = e.transform;
    const x = p.x + direction.x * distance,
      z = p.z + direction.z * distance;
    const from = { x: p.x, z: p.z };
    if (nav.clear(x, z, 0.35)) {
      p.x = x;
      p.z = z;
      this.world.spatial.set(e.id, x, z);
    }
    e.combat!.reaction = {
      index: 0,
      started: this.world.tick,
      until: this.world.tick + 24,
      direction: { ...direction },
      from,
      to: { x: p.x, z: p.z },
      heavy: false,
    };
    this.state(e, 'annoyed', 72);
    this.world.events.emit({ type: 'civilian.bark', tick: this.world.tick, id: e.id, text: 'Hey!', position: { x: p.x, z: p.z } });
  }
  update(): void {
    if (this.outbreak) this.outbreak.update();
    const ai = this.world.systems.infected!,
      tick = this.world.tick;
    for (const e of this.world.entities.iterate()) {
      const c = e.civilian;
      // A downed human held down past his down time (cap, turn chain, outbreak rise hold) is a route blocker.
      if (c?.state === 'down') this.lying.hold(e);
      if (e.pendingAdmission || !c || c.panic || c.state === 'infected' || c.state === 'finished') continue;
      if (!c.adult) continue;
      if (e.combat && e.combat.staggerUntil > tick && c.knockedUntil <= tick) continue;
      if (c.vehicleYield && c.vehicleYield.until > tick && ['calm', 'hide', 'alarmed', 'flee'].includes(c.state)) {
        this.world.followers.move(e, c.vehicleYield.target, 2.8, c, 0.15);
        continue;
      }
      if (c.vehicleYield && c.vehicleYield.until <= tick) delete c.vehicleYield;
      if (c.risingInfectedId && (this.world.entities.get(c.risingInfectedId)?.health.current ?? 0) <= 0) {
        const newborn = this.world.entities.get(c.risingInfectedId);
        if (newborn) delete newborn.infectionRise;
        delete c.risingInfectedId;
        c.eyesGlow = false;
        this.state(e, 'finished');
        this.world.events.emit({ type: 'civilian.finished', tick, id: e.id });
        continue;
      }
      if (c.state === 'annoyed') {
        if (tick < c.until) continue;
        this.state(e, c.annoyedFrom ?? 'calm');
        delete c.annoyedFrom;
      }
      this.advanceInfection(e, c, tick);
      if (defendHuman(this.world, e)) continue;
      if (c.state === 'alarmed') {
        const yaw = -dAtan2(c.threat.z - e.transform.z, c.threat.x - e.transform.x);
        const delta = dAtan2(dSin(yaw - e.transform.yaw), dCos(yaw - e.transform.yaw));
        e.transform.yaw += Math.max(-0.08, Math.min(0.08, delta));
      }
      if (c.state === 'alarmed' && tick >= c.until) {
        if (c.panicReaction === 'freeze') {
          if (
            ai.active.some(
              a => a.health.current > 0 && dHypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) < npcs.panicRadius,
            )
          )
            c.until = tick + 30;
          else this.state(e, 'calm');
        } else this.state(e, 'flee');
      }
      if (tick < c.knockedUntil || incapacitatedCivilianStates.has(c.state)) continue;
      this.moveCivilian(e, c, tick);
      if (!e.hidden) this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      // Systemic grabs share E07's archetype chance; retry at 2 Hz, not every tick.
      if (!e.hidden && (!c.pet || !c.owner) && onBeat(keyed(e), tick, 30) && activeCivilianStates.has(c.state)) {
        for (const infected of ai.active)
          if (
            infected.health.current > 0 &&
            !infected.infectionRise &&
            combatHeightReachable(infected, e) &&
            dHypot(infected.transform.x - e.transform.x, infected.transform.z - e.transform.z) <= 1.2 &&
            this.grab(e.id, infected.id)
          )
            break;
      }
    }
    // After both state writers (the outbreak above, this loop): a human who rose this tick frees his ground this tick.
    this.lying.sweep();
  }
  /** The infection chain of a held or bitten civilian: saved or bitten, down (eyes glow), rising, turned. */
  private advanceInfection(e: EntitySnapshot, c: Civilian, tick: number): void {
    const ai = this.world.systems.infected!;
    if (c.state === 'grabbed') {
      const attacker = this.world.entities.get(c.attacker);
      if (
        worldFlag(this.world, 'hostilesCalmed') ||
        !attacker ||
        attacker.health.current <= 0 ||
        !combatHeightReachable(attacker, e) ||
        attacker.combat!.staggerUntil > tick ||
        dHypot(attacker.transform.x - e.transform.x, attacker.transform.z - e.transform.z) > 1.8
      ) {
        const holder = c.attacker;
        this.state(e, 'flee');
        c.dangerUntil = tick + 120;
        this.world.events.emit({ type: 'civilian.saved', tick, id: e.id });
        this.world.systems.missions?.civilianSaved(e.id, holder);
      } else if (tick >= c.until) this.state(e, 'bitten', this.duration(e, c.outbreak ? [30, 42] : npcs.staggerTicks));
    } else if (c.state === 'bitten') {
      if (tick >= c.until) this.down(e);
    } else if (c.state === 'down') {
      const glowing = tick >= c.until - Math.min(npcs.eyesTicks, c.downTicks);
      if (glowing && !c.eyesGlow) this.world.events.emit({ type: 'civilian.eyes', tick, id: e.id });
      c.eyesGlow = glowing;
      c.veins = Math.min(1, (tick - c.entered) / c.downTicks);
      if (tick >= c.until && ai.population.riseRoom(e, true) && this.turns + this.risingCount() < this.table.turnChainLimit) {
        this.state(e, 'rising', npcs.risingTicks);
        if (c.outbreak) {
          // Handoff while both authored silhouettes lie low; the newborn owns the rise.
          c.risingInfectedId = ai.spawn('infected.runner', e.transform, {
            variant: c.variant,
            yaw: e.transform.yaw,
            state: 'migration',
            perched: false,
          });
          const newborn = this.world.entities.get(c.risingInfectedId)!;
          if (c.schedule && c.pet !== 'dog') newborn.infected!.model = c.model;
          // The newborn keeps the person's wounds and missing parts (PO 12-19 "still in the same state").
          transferBody(e, newborn);
          newborn.infectionRise = { started: tick, until: c.until };
          newborn.combat!.damageMultiplier = 0.2;
          e.hidden = true;
          this.world.spatial.delete(e.id);
        }
      }
    } else if (c.state === 'rising' && tick >= c.until) {
      if (c.risingInfectedId || ai.population.admits(1, 'ceiling')) {
        const infectedId =
          c.risingInfectedId ??
          ai.spawn(c.pet ? `infected.${c.pet}` : 'infected.runner', e.transform, { variant: c.variant, state: 'chase', perched: false });
        const newborn = this.world.entities.get(infectedId)!;
        if (c.schedule && c.pet !== 'dog') newborn.infected!.model = c.model;
        transferBody(e, newborn);
        delete newborn.infectionRise;
        newborn.infected!.state = 'chase';
        delete c.risingInfectedId;
        this.turns++;
        this.state(e, 'infected');
        e.hidden = true;
        this.world.spatial.delete(e.id);
        this.world.events.emit({
          type: 'civilian.turned',
          tick,
          id: e.id,
          infectedId,
          variant: c.variant,
          position: { x: e.transform.x, z: e.transform.z },
        });
      } else {
        this.state(e, 'down', 1);
      }
    }
  }
  /** Fleeing away from the threat (hiding when cornered), the morning routine, or the calm waypoint/dog-walk routine. */
  private moveCivilian(e: EntitySnapshot, c: Civilian, tick: number): void {
    const ai = this.world.systems.infected!;
    if (c.state === 'flee' || c.state === 'bitten') {
      let dx = e.transform.x - c.threat.x,
        dz = e.transform.z - c.threat.z,
        distance = dHypot(dx, dz);
      if (!distance) {
        dx = sideOf(keyed(e));
        dz = 0.3;
        distance = dHypot(dx, dz);
      }
      const speed = c.state === 'bitten' ? 0.6 : c.outbreak ? 2.8 : npcs.fleeSpeed;
      const targetCell = ai.nav.nearestCell(e.transform.x + (dx / distance) * 5, e.transform.z + (dz / distance) * 5);
      const moved =
        targetCell >= 0 && walkNpc(this.world, e, { x: ai.nav.x(targetCell), z: ai.nav.z(targetCell) }, speed, c, 0.2) !== 'no-route';
      // Ambient people cornered against a fence (flee cell beyond it, no route) hide instead of re-planning every tick.
      if (c.state === 'flee' && (distance > 25 || (!moved && !c.outbreak))) this.state(e, 'hide');
    } else if (c.state === 'calm' && c.schedule) {
      followSeat(this.world, e);
      updateRoutine(this.world, e);
    } else if (c.state === 'calm' && tick >= c.pauseUntil) {
      const owner = c.owner ? this.world.entities.get(c.owner) : undefined;
      let target: Point | undefined = c.owner ? owner?.transform : c.waypoints[c.waypoint];
      const dogWalker = c.pet && owner?.civilian?.panic;
      if (dogWalker) {
        // Following the owner's centre can leave a dog stopped ahead, body-blocking the walker forever.
        // Stay beside and behind the owner; the lateral gap clears their existing body circles.
        const p = owner!.transform,
          cell = ai.nav.nearestCell(p.x - dCos(p.yaw) * 1.4 + dSin(p.yaw) * 0.95, p.z + dSin(p.yaw) * 1.4 + dCos(p.yaw) * 0.95, 0.35);
        if (cell >= 0) target = { x: ai.nav.x(cell), z: ai.nav.z(cell) };
      }
      const speed = dogWalker ? Math.max(npcs.routineSpeed, dogWalker.walkSpeed + 0.4) : c.routine === 'jog' ? 2.5 : npcs.routineSpeed;
      if (target) walkNpc(this.world, e, target, speed, c, dogWalker ? 0.25 : c.owner ? 1 : 0.15);
      if (!c.owner && target && dHypot(e.transform.x - target.x, e.transform.z - target.z) < 0.2) {
        c.waypoint = (c.waypoint + 1) % c.waypoints.length;
        c.pauseUntil = tick + this.duration(e, c.routine === 'chat' || c.routine === 'bus-stop' ? [120, 240] : [45, 120]);
      }
    }
  }
  private risingCount(): number {
    let count = 0;
    for (const e of this.world.entities.iterate()) if (e.civilian?.state === 'rising') count++;
    return count;
  }
}

/** Options of `Civilians.spawn`. */
type CivilianSpawnOptions = {
  ambient?: boolean;
  child?: boolean;
  pet?: 'dog' | 'cat';
  enclosureAnimal?: EnclosureSpecies;
  owner?: number;
  waypoints?: Point[];
  model?: string;
  schedule?: CivilianActivity[];
  panicReaction?: 'flee' | 'freeze';
};
