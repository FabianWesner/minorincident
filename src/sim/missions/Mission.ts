import { dropPath } from '../steering/route';
import { ticksCeil } from '../../core/maths';
import { actorRadius } from '../world/SolidRegistry';
import { captureRouteSearches } from '../steering/steer';
import { cloneData } from '../../core/clone';
import { activeInteractions } from './interaction';
// Zones enter/leave latching and named respawns adapted from Bruno Simon folio-2025
// Zones.js / Respawns.js (MIT, 41046b5). State belongs to the fixed-step sim.
import { captureSeams, guaranteeWeapons, keepPickupInCheckpoint, restoreSeams } from './checkpointSeams';
import { respawnAtCheckpoint, runOutRule } from './Respawn';
import { dialogue } from '../../data/dialogue';
import { actionTraits } from '../../data/actions/catalog';
import type { LevelController } from '../level/level';
import { SimPhase } from '../../core/EventBus';
import { WorldHumans } from '../ai/Perception';
import type { InputFrame } from '../../core/InputFrame';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../world/types';
import { rebaseTick, rebaseTicks } from '../../core/ticks';
import { continueClock, rebaseEntity } from '../world/rebase';
import { validateMission } from './schema';
import { deriveWorldFlags } from '../level/worldFlags';
import { missionStateTicks } from './types';
import { ResultCredit } from './playerCredit';
import type {
  Anchor,
  FailReason,
  MissionCheckpoint,
  AnyMissionDef,
  MissionState,
  ObjectiveDef,
  ScriptAction,
  StepState,
  Trigger,
} from './types';
import { dHypot } from '../../core/deterministicMath';

type Unticked<E> = E extends { tick: number } ? Omit<E, 'tick'> : never;
/** Hold timers survive stepping this far outside an interact ring. */
const INTERACT_SLACK_M = 0.5;
/** Level-owned objective graph, script actions, checkpoints and result counters. */
export class Mission {
  readonly state: MissionState;
  private readonly stops: (() => void)[] = [];
  private readonly checkpoints = new Map<string, MissionCheckpoint>();
  private readonly anchorsBeforeState: Record<string, Anchor> = {};
  private readonly rescued = new Set<number>();
  private readonly credit: ResultCredit;
  private readonly zones = new Map<Trigger, { anchor: string; index: number; inside: boolean; entered: boolean; exited: boolean }>();
  private readonly gateHandles = new Map<string, number>();
  private markerObjective: string | null = null;
  private pendingMarker: string | null = null;
  private readonly pendingCheckpoints: { id: string; anchor?: { x: number; z: number } }[] = [];
  private finishApplied = false;
  /** Last tick with a swing, shot or explosion (run-out rule). */
  private lastActionTick = -Infinity;
  private prepared = false;
  /** The level's controller (src/levels/LN); null for sandboxes and fixtures without a level. */
  readonly controller: LevelController | null;
  private startTick: number;
  /** The `type:actor` keys the graph's event triggers count (`step.events` holds only these). */
  private readonly eventKeys: ReadonlySet<string>;
  constructor(
    readonly world: SimWorld,
    readonly def: AnyMissionDef,
  ) {
    const errors = validateMission(def);
    if (errors.length) throw new Error(errors.join('\n'));
    this.eventKeys = eventTriggerKeys(def);
    // Before MissionState exists: level controllers may only keep references here.
    this.controller = world.level?.createController(this) ?? null;
    this.startTick = world.tick;
    this.state = {
      id: def.id,
      phase: 'briefing',
      completedObjectives: [],
      volumes: [],
      steps: Object.fromEntries(def.steps.map(s => [s.id, { status: 'pending', started: 0, events: {}, interaction: 0 }])),
      actors: {},
      items: [],
      states: Object.fromEntries(def.states.map(id => [id, false])),
      counters: Object.fromEntries(def.counters.map(id => [id, 0])),
      gates: Object.fromEntries(Object.entries(def.gates).map(([id, gate]) => [id, gate.open])),
      marker: null,
      checkpoint: null,
      tier: world.systems.districts?.composition.tier ?? null,
      timeOfDay: null,
      subtitle: null,
      cinematic: null,
      failure: null,
      stats: { time: 0, kills: 0, knockdowns: 0, damage: 0, deaths: 0, rescued: 0, optionalObjectives: [] },
      result: null,
    };
    if (Object.keys(this.anchorsBeforeState).length) this.state.runtimeAnchors = { ...this.anchorsBeforeState };
    this.controller?.init?.();
    this.rebuildGates();
    for (const step of def.steps) {
      this.registerZones(step.complete);
      for (const fail of step.fail) this.registerZones(fail.trigger);
    }
    this.stops.push(world.events.on('sim.tick', () => this.update(), SimPhase.missions));
    this.credit = new ResultCredit(world, this.stops);
    // Result counters: every pedestrian turned or escaped, whichever lane's event reports it (ids dedupe).
    for (const type of ['civilian.turned', 'outbreak.infection', 'outbreak.bite', 'outbreak.civilian-escaped'] as const)
      this.stops.push(
        world.events.on(
          type,
          event => {
            if (event.type === 'civilian.turned') this.controller?.noteCivilian?.('turned', event.id);
            else if (event.type === 'outbreak.infection' && event.phase === 'infected')
              this.controller?.noteCivilian?.('turned', event.entityId);
            else if (event.type === 'outbreak.bite' && event.turns) this.controller?.noteCivilian?.('turned', event.targetId);
            else if (event.type === 'outbreak.civilian-escaped') this.controller?.noteCivilian?.('escaped', event.id);
          },
          SimPhase.missions,
        ),
      );
    for (const type of ['combat.attack', 'combat.exploded', 'explosion'] as const)
      this.stops.push(
        world.events.on(
          type,
          () => {
            this.lastActionTick = world.tick;
          },
          SimPhase.missions,
        ),
      );
    for (const type of [
      'combat.kill',
      'player.damaged',
      'player.died',
      'player.respawned',
      'mission.signal',
      'mission.failed',
      'pickup.collected',
      'vehicle.entered',
      'vehicle.exited',
      'interact.completed',
      'prop.broken',
      'barricade.built',
      'barricade.broken',
      'barricade.repaired',
    ] as const)
      this.stops.push(world.events.on(type, event => this.event(event), SimPhase.missions));
    this.emit({ type: 'mission.briefing', id: def.id, text: def.briefing });
  }
  private emit(event: Unticked<import('./events').MissionEvent>): void {
    this.world.events.emit({ ...event, tick: this.world.tick } as GameEvent);
  }
  /** Install the initial cast while loading so its assets and shaders are ready at Begin. */
  prepare(): void {
    if (this.prepared || this.state.phase !== 'briefing') return;
    this.controller?.prepare?.();
    this.prepared = true;
  }
  /** A briefing is explicit; callers may accept it immediately for deterministic fixtures. */
  begin(): void {
    if (this.state.phase !== 'briefing') return;
    this.prepare();
    if (this.state.phase !== 'briefing') return;
    this.state.phase = 'playing';
    this.run(this.def.onStart);
    this.activate();
    this.flushCheckpoint();
    this.controller?.begin?.();
    deriveWorldFlags(this.world);
    this.world.solids.reservePlayerStart();
    this.checkpoints.set('start', this.capture());
    this.world.events.emit({ type: 'level.started', tick: this.world.tick, id: this.def.id });
  }
  private registerZones(t: Trigger): void {
    if (t.kind === 'volume' && !this.zones.has(t)) {
      this.zones.set(t, {
        anchor: t.anchor,
        index: this.state.volumes.length,
        inside: false,
        entered: false,
        exited: false,
      });
      this.state.volumes.push(false);
    }
    if (t.kind === 'all') t.triggers.forEach(child => this.registerZones(child));
  }
  private inside(anchor: string, entity: EntitySnapshot | null | undefined = this.world.entities.get(1), slack = 0): boolean {
    const a = this.anchor(anchor);
    return !!entity && (entity.transform.x - a.x) ** 2 + (entity.transform.z - a.z) ** 2 <= (a.radius + slack) ** 2;
  }
  /** The active interact step whose ring the player stands in (an `E` press belongs to the objective: E19 QA1-01), or null. */
  interactStepInRange(): ObjectiveDef | null {
    if (this.state.phase !== 'playing') return null;
    return activeInteractions(this).find(i => this.inside(i.trigger.anchor))?.step ?? null;
  }
  interactionAvailable(): boolean {
    return this.interactStepInRange() !== null;
  }
  private satisfied(t: Trigger, step?: StepState): boolean {
    switch (t.kind) {
      case 'start':
        return true;
      case 'objectives':
        return t.mode === 'all'
          ? t.ids.every(id => this.state.steps[id].status === 'completed')
          : t.ids.some(id => this.state.steps[id].status === 'completed');
      case 'volume': {
        const zone = this.zones.get(t);
        return t.edge === 'inside' ? this.inside(t.anchor) : !!zone?.[t.edge === 'enter' ? 'entered' : 'exited'];
      }
      case 'interact':
        return !!step && this.inside(t.anchor) && (this.world.inputFrame.interact || step.interaction >= ticksCeil(t.seconds));
      case 'state':
        return this.state.states[t.key] === t.equals;
      case 'count':
        return this.state.counters[t.key] >= t.atLeast;
      case 'event':
        return (step?.events[`${t.type}:${t.actor ?? '*'}`] ?? 0) >= t.count;
      case 'all':
        return t.triggers.every(child => this.satisfied(child, step));
    }
  }
  private readonly closingGates = new Set<string>();
  private update(): void {
    for (const id of this.closingGates) this.setGate(id, false);
    if (this.state.phase !== 'playing') return;
    this.controller?.update?.();
    const alive = this.world.entities.get(1)!.health.current > 0;
    this.state.stats.time = (this.world.tick - this.startTick) / 60;
    if (this.state.subtitle && this.world.tick >= this.state.subtitle.until) this.state.subtitle = null;
    for (const zone of this.zones.values()) {
      const inside = this.inside(zone.anchor);
      zone.entered = inside && !zone.inside;
      zone.exited = !inside && zone.inside;
      zone.inside = inside;
      this.state.volumes[zone.index] = inside;
    }
    // Only steps active at tick start can complete: no accidental cascading through a graph.
    for (const def of this.def.steps) {
      const step = this.state.steps[def.id];
      if (step.status !== 'active') continue;
      // Stand-to-interact tolerates a small drift past the ring edge (a shove, the corgi, a turn): the hold only resets when she really leaves.
      step.interaction = !alive
        ? 0
        : this.inside(def.anchor)
          ? step.interaction + 1
          : def.complete.kind === 'interact' && this.inside(def.anchor, undefined, INTERACT_SLACK_M)
            ? step.interaction
            : 0;
      const failure = def.fail.find(f => this.satisfied(f.trigger, step));
      if (failure) {
        this.fail(failure.reason, def);
        break;
      }
      if (alive && this.satisfied(def.complete, step)) this.complete(def);
      if (this.state.phase !== 'playing') break;
    }
    if (this.state.phase === 'playing') guaranteeWeapons(this.world, this.def, this.state, line => this.radio(line));
    this.activate();
    this.finish();
    this.flushCheckpoint();
  }
  private activate(): void {
    if (this.state.phase !== 'playing') return;
    for (const def of this.def.steps) {
      const step = this.state.steps[def.id];
      if (step.status !== 'pending' || !this.satisfied(def.start)) continue;
      step.status = 'active';
      step.started = this.world.tick;
      this.emit({ type: 'objective.started', id: def.id });
      this.run(def.onStart ?? []);
    }
    const current = this.def.steps.find(s => this.state.steps[s.id].status === 'active');
    if (this.markerObjective !== (current?.id ?? null)) {
      this.markerObjective = current?.id ?? null;
      this.setMarker(current?.waypoint === false ? null : (current?.anchor ?? null));
    }
    if (this.pendingMarker) {
      this.setMarker(this.pendingMarker);
      this.pendingMarker = null;
    }
  }
  private complete(def: ObjectiveDef, cheat = false): void {
    this.controller?.beforeComplete?.(def.id, cheat);
    this.state.steps[def.id].status = 'completed';
    this.state.completedObjectives.push(def.id);
    this.controller?.completed?.(def.id, cheat);
    if (def.optional && !this.state.stats.optionalObjectives.includes(def.id)) this.state.stats.optionalObjectives.push(def.id);
    this.emit({ type: 'objective.completed', id: def.id });
    this.run(def.onComplete ?? []);
  }
  /** A cheat completes precisely one active objective, including in a parallel graph. */
  completeObjective(id?: string): void {
    if (this.state.phase !== 'playing') throw new Error('Mission is not playing');
    let def = this.def.steps.find(s => this.state.steps[s.id].status === 'active' && (id === undefined || s.id === id));
    if (!def && this.controller?.advance?.()) {
      this.activate();
      def = this.def.steps.find(s => this.state.steps[s.id].status === 'active' && (id === undefined || s.id === id));
    }
    if (!def) throw new Error(`No active objective: ${id ?? ''}`);
    this.complete(def, true);
    this.activate();
    this.finish();
    this.flushCheckpoint();
  }
  private finish(): void {
    if (this.finishApplied || this.state.phase !== 'playing' || !this.def.finish.every(id => this.state.steps[id].status === 'completed'))
      return;
    if (this.runOut()) return;
    this.finishApplied = true;
    this.run(this.def.onComplete);
    if (!this.state.cinematic) this.result();
  }
  /**
   * PO 2026-10-13: "After I reached the final checkpoint, if there is still action, then let it go for another 5s, so it doesn't feel cutted."
   * One path for every level: after the last objective, engaged infected within 25 m or a swing, shot or explosion in the last 2 s keep the world
   * running for 5 s (player invulnerable, input live) before the result, cinematic or level transition. No action: no delay.
   */
  private runOut(): boolean {
    const { world, state } = this,
      tick = world.tick;
    if (state.runOutUntil === undefined) {
      const p = world.entities.get(1)!.transform,
        ai = world.systems.infected;
      const engaged =
        !!ai &&
        ai.active.some(
          e =>
            e.health.current > 0 &&
            !e.corpse &&
            !e.hidden &&
            e.infected &&
            (['chase', 'attack', 'bite'] as string[]).includes(e.infected.human?.mode === 'chase' ? 'chase' : e.infected.state) &&
            dHypot(e.transform.x - p.x, e.transform.z - p.z) <= runOutRule.engagedM,
        );
      if (!engaged && tick - this.lastActionTick > runOutRule.actionS * 60) return false;
      state.runOutUntil = tick + runOutRule.seconds * 60;
    }
    if (tick >= state.runOutUntil) return false;
    const survivor = world.entities.get(1)?.survivor;
    if (survivor) survivor.invulnerableUntil = Math.max(survivor.invulnerableUntil, state.runOutUntil);
    return true;
  }
  private result(): void {
    this.state.phase = 'result';
    this.state.stats.time = (this.world.tick - this.startTick) / 60;
    // Story the level runs after its route (an ending with its own presentation clock) does not count as route time.
    const storyTicks = this.controller?.storyTicksAfterRoute?.();
    if (storyTicks !== undefined) this.state.stats.time -= storyTicks / 60;
    // Before the stats are cloned: a level result may write them (sets stats.rescued).
    const extra = this.controller?.result?.();
    this.state.result = { ...structuredClone(this.state.stats), ...extra };
    this.controller?.end?.();
    this.emit({ type: 'level.completed', id: this.def.id, result: this.state.result });
    // E20/E21: no caption card or reward screen; the campaign continues straight into the next level.
    if (this.controller?.autoContinue || this.controller?.continuesAfterResult?.()) this.continue();
  }
  continue(): void {
    if (this.state.phase === 'result') {
      this.state.phase = 'progression';
      this.emit({ type: 'progression.requested', id: this.def.id });
    }
  }
  private fail(reason: FailReason, def?: ObjectiveDef): void {
    const checkpoint = this.controller?.failCheckpoint?.(reason, id => this.checkpoints.has(id));
    if (checkpoint !== undefined) this.state.checkpoint = checkpoint;
    this.state.failure = reason;
    this.state.phase = 'retry';
    this.emit({ type: 'mission.failed', reason });
    this.run(def?.onFail ?? []);
  }
  private event(event: GameEvent): void {
    if (event.type === 'player.respawned') {
      // Some levels keep the live world on a death (war/collapse levels); the others restore their last checkpoint snapshot.
      // Shared Respawn then places the courier at that checkpoint and clears its immediate threats.
      if (this.state.phase === 'playing') {
        const cp = this.world.entities.get(1)!.survivor!.checkpoint,
          anchor = { x: cp.x, z: cp.z };
        const kept = this.controller?.keepsWorldOnDeath?.() ?? false;
        if (kept) {
          this.world.controls.reset();
          this.world.systems.player!.restoreVitals(this.world.tick);
          this.controller!.onKeptWorldRespawn?.();
        } else this.restore(this.state.checkpoint ?? 'start');
        respawnAtCheckpoint(this.world, anchor, kept);
      }
      return;
    }
    if (this.state.phase !== 'playing') return;
    if (event.type === 'mission.failed') {
      this.state.failure = event.reason;
      this.state.phase = 'retry';
      return;
    }
    if (event.type === 'pickup.collected')
      if ('pickupId' in event) keepPickupInCheckpoint(this.checkpoints.get(this.state.checkpoint ?? 'start'), event);
      else if (event.kind === 'item' && event.item && this.def.items.includes(event.item)) this.collect(event.item);
    if (event.type === 'player.damaged') this.state.stats.damage += event.amount;
    if (event.type === 'player.died') this.state.stats.deaths++;
    if (event.type === 'combat.kill') {
      // PO "Infected recover": a knockdown is not a kill; only explosives and fire kill for good.
      if (this.credit.takedown(event)) {
        if (event.downed !== undefined) this.state.stats.knockdowns++;
        else this.state.stats.kills++;
      }
    }
    if (!this.eventKeys.size) return;
    const type = event.type === 'mission.signal' ? event.name : event.type;
    const actor =
      event.type === 'combat.kill'
        ? event.targetId
        : event.type === 'mission.signal'
          ? event.actorId
          : event.type === 'vehicle.entered' || event.type === 'vehicle.exited'
            ? event.sourceId
            : event.type === 'interact.completed' ||
                event.type === 'prop.broken' ||
                event.type === 'barricade.built' ||
                event.type === 'barricade.broken' ||
                event.type === 'barricade.repaired'
              ? event.id
              : undefined;
    const keys = [`${type}:*`];
    if (actor) for (const [id, entity] of Object.entries(this.state.actors)) if (entity === actor) keys.push(`${type}:${id}`);
    for (const step of Object.values(this.state.steps))
      if (step.status === 'active') for (const key of keys) if (this.eventKeys.has(key)) step.events[key] = (step.events[key] ?? 0) + 1;
  }
  /** A released hold can drive an optional event objective; the result counts only the people the courier freed (playerCredit.ts). */
  civilianSaved(id: number, holderId?: number): void {
    if (!this.rescued.has(id)) this.signal('civilian.saved');
    this.rescued.add(id);
    if (this.credit.freed(id, holderId)) this.state.stats.rescued++;
  }
  /** Integration signal from vehicles/interactables; event triggers retain actor filtering. */
  signal(name: string, actor?: string): void {
    this.emit({ type: 'mission.signal', name, actorId: actor ? this.state.actors[actor] : undefined });
  }
  setState(key: string, value: boolean): void {
    if (!this.def.states.includes(key)) throw new Error(`Unknown state: ${key}`);
    this.state.states[key] = value;
  }
  count(key: string, amount = 1): void {
    if (!this.def.counters.includes(key) || !Number.isFinite(amount)) throw new Error(`Invalid counter: ${key}`);
    this.state.counters[key] += amount;
  }
  collect(item: string): void {
    if (!this.def.items.includes(item)) throw new Error(`Unknown item: ${item}`);
    if (!this.state.items.includes(item)) {
      this.state.items.push(item);
      this.emit({ type: 'item.granted', id: item });
    }
  }
  /** Gate collision changes immediately; visual consumers react to gate.changed. */
  private gateWall(id: string) {
    const a = this.anchor(this.def.gates[id].anchor),
      insideAnchor = this.def.gates[id].insideAnchor,
      inside = insideAnchor ? this.anchor(insideAnchor) : undefined;
    const alongX = !inside || Math.abs(inside.z - a.z) > Math.abs(inside.x - a.x);
    return { x: a.x, z: a.z, y: 1.2, halfX: alongX ? a.radius : 0.2, halfY: 1.2, halfZ: alongX ? 0.2 : a.radius };
  }
  private syncGate(id: string): void {
    const open = this.state.gates[id];
    this.world.physics.world!.getCollider(this.gateHandles.get(id)!).setEnabled(!open);
    const blockerId = this.def.gates[id].blockerId;
    if (blockerId !== undefined)
      this.world.events.emit({
        type: 'world.blocker.changed',
        tick: this.world.tick,
        id: blockerId,
        blocked: !open,
        wall: this.gateWall(id),
      });
  }
  rebuildGates(): void {
    this.gateHandles.clear();
    for (const id of Object.keys(this.def.gates)) {
      this.gateHandles.set(id, this.world.physics.addBlocker(this.gateWall(id)));
      this.syncGate(id);
    }
  }
  /** Keep gate state, collision and checkpoint restoration on the existing mission gate path. */
  setGate(id: string, open: boolean): void {
    const door = this.anchor(this.def.gates[id].anchor);
    const wall = this.gateWall(id),
      courier = this.world.entities.get(1)!,
      player = courier.transform;
    // A closing leaf must never be created around the capsule: Rapier can otherwise lift it up the leaf.
    if (!open && this.def.gates[id].closeClearance) {
      const axis = wall.halfX >= wall.halfZ ? 'z' : 'x',
        other = axis === 'x' ? 'z' : 'x';
      const half = axis === 'x' ? wall.halfX : wall.halfZ,
        width = axis === 'x' ? wall.halfZ : wall.halfX,
        radius = actorRadius(courier);
      if (Math.abs(player[axis] - wall[axis]) < half + radius + 0.02 && Math.abs(player[other] - wall[other]) < width + radius) {
        const insideAnchor = this.def.gates[id].insideAnchor;
        const trigger = insideAnchor ? this.anchor(insideAnchor) : undefined;
        const side = Math.sign(player[axis] - wall[axis]) || Math.sign((trigger?.[axis] ?? wall[axis]) - wall[axis]);
        const at = { ...player, [axis]: wall[axis] + side * (half + radius + 0.02) };
        at.y = 0.7 + (this.world.systems.districts?.groundHeight(at.x, at.z) ?? 0);
        if (!this.world.solids.relocate(courier, at, 'shutter.close-clearance', 0, false)) {
          this.closingGates.add(id);
          return;
        }
        this.world.systems.player!.locomotion.reset();
      }
    }
    const inside = wall.halfX >= wall.halfZ ? { x: door.x, z: player.z } : { x: player.x, z: door.z };
    if (
      !open &&
      this.world.systems.npcs &&
      !this.world.systems.npcs.companion.insideBeforeClosing(door, inside, Math.min(wall.halfX, wall.halfZ))
    ) {
      this.closingGates.add(id);
      return;
    }
    this.closingGates.delete(id);
    this.state.gates[id] = open;
    this.syncGate(id);
    this.emit({ type: 'gate.changed', id, open });
  }
  private run(actions: ScriptAction[]): void {
    for (const action of actions)
      switch (action.kind) {
        case 'gate':
          this.setGate(action.id, action.open);
          break;
        case 'radio':
          this.state.subtitle = {
            id: action.id,
            text: dialogue[action.id],
            until: this.world.tick + (this.controller?.radioTicks?.(action.id) ?? 300),
          };
          this.emit({ type: 'dialogue.line', id: action.id, text: dialogue[action.id] });
          break;
        case 'cinematic':
          if (this.state.cinematic) throw new Error('Overlapping cinematics');
          this.state.cinematic = { id: action.id, elapsed: 0, resume: this.state.phase === 'retry' ? 'retry' : 'playing' };
          this.state.phase = 'cinematic';
          this.emit({ type: 'cinematic.started', id: action.id });
          break;
        case 'arsenal':
          if (!this.world.systems.progression) throw new Error('Arsenal transaction needs campaign progression');
          this.world.systems.progression.arsenal.apply(action.add, action.remove);
          break;
        case 'grant':
          this.collect(action.item);
          break;
        case 'checkpoint':
          this.requestCheckpoint(action.id);
          break;
        case 'marker':
          this.pendingMarker = action.anchor;
          break;
        case 'state':
          this.setState(action.key, action.value);
          break;
      }
  }
  /** Gameplay is suspended during cinematics, so skip/watch produce identical sim state. */
  advanceCinematic(input: InputFrame): void {
    const current = this.state.cinematic;
    if (!current) return;
    current.elapsed++;
    const action =
      input.left.down ||
      input.left.held ||
      input.left.up ||
      input.right.down ||
      input.right.held ||
      input.right.up ||
      input.interact ||
      input.selector !== 0 ||
      input.pause ||
      input.move.x !== 0 ||
      input.move.z !== 0;
    if (current.elapsed < ticksCeil(current.seconds ?? this.def.cinematics![current.id].seconds) && !(current.elapsed >= 30 && action)) return;
    this.state.cinematic = null;
    this.state.phase = current.resume;
    this.run(this.def.cinematics![current.id].actions);
    this.emit({ type: 'cinematic.completed', id: current.id });
    this.activate();
    this.flushCheckpoint();
    if (this.finishApplied && !this.state.cinematic) this.result();
  }
  /**
   * The objective marker: `anchor` names a mission anchor, null hides the marker. The graph sets it when an objective
   * starts (and from a `marker` action); a level overrides it here, never by writing `state.marker`.
   */
  setMarker(anchor: string | null): void {
    this.state.marker = anchor;
  }
  /** Current location for an authored or runtime mission anchor. */
  anchor(name: string): Anchor {
    return (this.state ? this.state.runtimeAnchors : this.anchorsBeforeState)?.[name] ?? this.def.anchors[name];
  }
  /** Places (or replaces) a named runtime anchor that a marker, ring or checkpoint reads by name. */
  placeAnchor(name: string, at: Anchor): void {
    if (this.state) (this.state.runtimeAnchors ??= {})[name] = at;
    else this.anchorsBeforeState[name] = at;
  }
  /** Story-triggered checkpoint: captured at tick end after spawns; an explicit anchor sets the respawn position without teleporting. */
  requestCheckpoint(id: string, anchor?: { x: number; z: number }): void {
    this.pendingCheckpoints.push({ id, anchor });
  }
  /** Story-controller camera beat (a defined cinematic): only while playing and when no other cinematic runs; returns whether it started. */
  cinematic(id: string): boolean {
    if (this.state.phase !== 'playing' || this.state.cinematic || !this.def.cinematics?.[id]) return false;
    this.run([{ kind: 'cinematic', id }]);
    return true;
  }
  /** Dispatcher/toast line through the same path as scripted radio actions. */
  radio(id: string): void {
    this.run([{ kind: 'radio', id }]);
  }
  /** Read-only locations of captured checkpoints, including checkpoints created by story controllers. */
  checkpointPositions(): { id: string; position: [number, number, number] }[] {
    return [...this.checkpoints].flatMap(([id, checkpoint]) => {
      const player = checkpoint.entities.find(entity => entity.id === 1);
      return player
        ? [{ id, position: [player.survivor!.checkpoint.x, player.transform.y, player.survivor!.checkpoint.z] as [number, number, number] }]
        : [];
    });
  }
  checkpoint(id: string, anchor: { x: number; z: number } = this.world.entities.get(1)!.transform): void {
    if (!this.def.checkpoints.includes(id)) throw new Error(`Unknown checkpoint: ${id}`);
    this.state.checkpoint = id;
    this.world.systems.player!.setCheckpoint({ ...this.world.entities.get(1)!.transform, ...anchor });
    this.checkpoints.set(id, this.capture());
    this.emit({ type: 'checkpoint.set', id });
  }
  private capture(): MissionCheckpoint {
    const campaign = this.world.systems.progression?.campaign,
      weapons = this.world.entities.get(1)?.weapons;
    const arsenal = campaign && weapons ? structuredClone({ ownedActions: campaign.ownedActions, racks: campaign.racks }) : undefined;
    // The live rack is authoritative at a checkpoint: retained pickups and scripted grants/losses
    // must survive retry without importing weapons carried from an earlier level.
    if (arsenal && weapons) {
      arsenal.racks = { LEFT: weapons.LEFT.rack.map(s => s.id), RIGHT: weapons.RIGHT.rack.map(s => s.id) };
      arsenal.ownedActions = [...new Set([...arsenal.ownedActions, ...arsenal.racks.LEFT, ...arsenal.racks.RIGHT])];
    }
    const entities = this.world.entities.values();
    const checkpointEntities = this.controller?.filterCaptured?.(entities, this.state.checkpoint) ?? entities;
    const savedEntities = cloneData(checkpointEntities);
    captureRouteSearches(checkpointEntities, savedEntities);
    // perf-w5d: the same snapshot as query({}) (structuredClone of every entity), copied about 3x faster.
    return {
      tick: this.world.tick,
      state: cloneData(this.state),
      entities: savedEntities,
      agentKeys: this.world.entities.agentKeys.snapshot(),
      ...(arsenal ? { combatSequence: this.world.systems.combat?.runner.lastAttackId ?? 0, arsenal } : {}),
      seams: captureSeams(this.world),
      ...(this.world.systems.hazards?.fieldFire ? { fieldFire: this.world.systems.hazards.fieldFire.snapshot() } : {}),
      ...(this.world.systems.hazards?.vegetationFire ? { vegetationFire: this.world.systems.hazards.vegetationFire.snapshot() } : {}),
    };
  }
  /** Serializable live progress plus the last reached retry checkpoint, for the existing SaveStore. */
  saveResume(atCheckpoint = false): { level: import('../level/level').LevelId; current: MissionCheckpoint; checkpoint: MissionCheckpoint } {
    const level = this.world.level?.id;
    if (!level) throw new Error('Cannot save a mission resume without its level package');
    const checkpoint = this.checkpoints.get(this.state.checkpoint ?? 'start');
    if (!checkpoint) throw new Error('Mission has no reached checkpoint');
    // Reuse the synchronous checkpoint event's snapshot instead of recapturing the same tick.
    if (atCheckpoint && checkpoint.tick === this.world.tick) {
      const snapshot = cloneData(checkpoint);
      return { level, current: snapshot, checkpoint: snapshot };
    }
    return { level, current: this.capture(), checkpoint: structuredClone(checkpoint) };
  }
  /** Called after region/AI services are installed; restores their normal snapshot seams. */
  loadResume(saved: { current: MissionCheckpoint; checkpoint: MissionCheckpoint }): void {
    this.checkpoints.set(saved.checkpoint.state.checkpoint ?? 'start', structuredClone(saved.checkpoint));
    this.checkpoints.set('resume', structuredClone(saved.current));
    continueClock(this.world, saved.current.tick);
    this.state.stats = structuredClone(saved.current.state.stats);
    this.startTick = this.world.tick - Math.round(saved.current.state.stats.time * 60);
    this.restore('resume', true);
    if (saved.current.entities.find(e => e.id === 1)!.health.current <= 0) {
      this.restore(saved.checkpoint.state.checkpoint ?? 'start');
      respawnAtCheckpoint(this.world, this.world.entities.get(1)!.survivor!.checkpoint);
    } else {
      this.state.phase = saved.current.state.phase;
      this.state.result = structuredClone(saved.current.state.result);
    }
    this.finishApplied = this.state.phase === 'result' || this.state.phase === 'progression';
    this.checkpoints.delete('resume');
  }
  private flushCheckpoint(): void {
    for (const { id, anchor } of this.pendingCheckpoints) this.checkpoint(id, anchor);
    this.pendingCheckpoints.length = 0;
  }
  /** Test loading can reconstruct an authored checkpoint by walking its graph prefix.
   * Existing reached snapshots are always preferred; this is not a gameplay playthrough. */
  loadCheckpoint(id: string): void {
    if (this.checkpoints.has(id)) {
      this.restore(id);
      return;
    }
    if (id === 'start') {
      this.begin();
      this.restore(id);
      return;
    }
    if (!this.def.checkpoints.includes(id)) throw new Error(`Unknown checkpoint: ${id}`);
    this.begin();
    for (let i = 0; i <= this.def.steps.length && !this.checkpoints.has(id); i++) {
      if (this.state.phase === 'cinematic')
        for (let frame = 0; frame < 30; frame++) this.advanceCinematic({ ...this.world.inputFrame, interact: true });
      if (this.state.phase !== 'playing' || this.controller?.seekCheckpoint?.(id) || i === this.def.steps.length) break;
      // A scripted gap without an objective (before the infected exit) is fast-forwarded to reach the checkpoint.
      if (
        this.controller?.fastForwardGap &&
        !this.def.steps.some(s => this.state.steps[s.id].status === 'active') &&
        this.controller.fastForwardGap()
      ) {
        this.activate();
        this.flushCheckpoint();
        continue;
      }
      this.completeObjective();
    }
    this.restore(id);
  }
  /** Restore mission/actors/racks and retain run totals. */
  restore(id = this.state.checkpoint ?? 'start', resume = false): void {
    this.closingGates.clear();
    // What the level keeps from the failed attempt (read-only, before anything is restored).
    const retained = resume ? undefined : this.controller?.retainOnRetry?.(id);
    if (!resume && this.controller?.interceptRetry?.()) return;
    this.world.controls.reset();
    const checkpoint = this.checkpoints.get(id);
    if (!checkpoint) throw new Error(`Unknown checkpoint: ${id}`);
    const stats = this.state.stats,
      delta = this.world.tick - checkpoint.tick;
    // Optional fields absent from the snapshot belong to the discarded timeline
    // too (notably run-out, which otherwise prevents a fresh graph walk).
    const previous = this.state as unknown as Record<string, unknown>;
    for (const key of Object.keys(previous)) if (!(key in checkpoint.state)) delete previous[key];
    Object.assign(this.state, structuredClone(checkpoint.state));
    rebaseTicks(this.state, missionStateTicks, delta);
    if (this.controller?.stateTicks) rebaseTicks(this.state, this.controller.stateTicks, delta);
    this.state.stats = stats;
    this.state.failure = null;
    this.state.phase = 'playing';
    this.state.cinematic = null;
    this.state.result = null;
    // What the level opens with has been said: a retry does not tell it again.
    const line = resume ? null : this.state.subtitle;
    if (line && this.def.onStart.some(a => a.kind === 'radio' && a.id === line.id)) this.state.subtitle = null;
    this.controller?.patchRestoredState?.(retained);
    this.finishApplied = false;
    this.pendingCheckpoints.length = 0;
    this.markerObjective = this.def.steps.find(s => this.state.steps[s.id].status === 'active')?.id ?? null;
    this.pendingMarker = null;
    if (checkpoint.arsenal && this.world.systems.progression?.campaign)
      Object.assign(this.world.systems.progression.campaign, structuredClone(checkpoint.arsenal));
    const entities = structuredClone(checkpoint.entities);
    this.controller?.patchRestoredEntities?.(entities, retained);
    // Every tick field keeps its age or remaining time (a live-save resume continues the saved clock: delta 0).
    for (const e of entities) rebaseEntity(this.world, e, delta);
    // Consumed health pickups stay consumed (00 §6.2: a respawn keeps the level's pickups; PO 2026-10-07 med packs never respawn).
    const consumed = new Set<number>(this.world.systems.chunks?.consumedPickups());
    for (const e of this.world.entities.iterate())
      if (e.pickup && 'kind' in e.pickup && e.pickup.collected && e.pickup.kind !== 'item' && e.pickup.kind !== 'throwable')
        consumed.add(e.id);
    for (const e of entities) if (e.pickup && 'kind' in e.pickup && consumed.has(e.id)) e.pickup.collected = true;
    // Keep Player's live object because its controller holds that reference.
    const player = this.world.entities.get(1)!;
    const pendingCollider = player.pendingAdmission?.colliderEnabled;
    delete player.pendingAdmission;
    delete player.hidden;
    delete player.passengerOf;
    delete player.attachedTo;
    delete player.weapons;
    delete player.inventory;
    Object.assign(player, entities[0]);
    player.health.current = player.health.max;
    player.survivor!.diedAt = null;
    if (player.pendingAdmission) this.world.physics.playerCollider!.setEnabled(false);
    else if (pendingCollider !== undefined) this.world.physics.playerCollider!.setEnabled(pendingCollider);
    if (!this.world.systems.npcs && this.world.systems.infected) {
      this.world.systems.infected.pool.push(...this.world.systems.infected.active);
      this.world.systems.infected.active.length = 0;
    }
    for (const entity of entities) if (entity.interactable) entity.interactable.interruptedAt = -1;
    this.world.entities.restore(entities, player);
    if (checkpoint.agentKeys) this.world.entities.agentKeys.restore(checkpoint.agentKeys);
    // Healthy checkpoint victims can be bitten again; the old bite exclusion belongs to the discarded timeline.
    if (this.world.systems.infected?.hearing.humans instanceof WorldHumans) this.world.systems.infected.hearing.humans.bitten.clear();
    if (!this.world.systems.npcs && this.world.systems.infected) this.restoreInfected();
    this.world.spatial.reset();
    for (const entity of this.world.entities.iterate()) this.world.spatial.set(entity.id, entity.transform.x, entity.transform.z);
    this.world.physics.playerBody!.setTranslation(player.transform, true);
    this.world.systems.player!.restoreVitals(this.world.tick, !resume);
    this.world.previousPlayer = { ...player.transform };
    const live: EntitySnapshot = player;
    if (live.weapons && this.world.systems.combat) this.restoreLoadout(live.weapons, entities, checkpoint);
    if (!live.weapons) this.world.systems.combat?.clearLoadout();
    this.world.systems.npcs?.restore();
    this.controller?.onEntitiesRestored?.();
    this.restoreFires(checkpoint, delta, resume);
    restoreSeams(this.world, checkpoint.seams, delta, !resume);
    this.controller?.afterSeams?.(retained, resume);
    if (this.state.tier !== null) this.world.setTier(this.state.tier);
    this.world.systems.vehicles?.rebuild(false);
    this.world.systems.hazards?.debris.reset();
    this.world.systems.interactables?.rebuildBlockers();
    this.world.systems.barricades?.rebuild();
    this.world.systems.destruction?.rebuild();
    for (const gate of this.gateHandles.keys()) this.syncGate(gate);
    this.zones.forEach(zone => {
      zone.inside = this.state.volumes[zone.index];
      zone.entered = zone.exited = false;
    });
    this.controller?.onRestored?.();
    deriveWorldFlags(this.world);
    if (resume) {
      player.health.current = checkpoint.entities.find(e => e.id === 1)!.health.current;
      this.state.failure = checkpoint.state.failure;
    }
    this.world.solids.restore();
    this.world.systems.infected?.clearLures();
    this.world.systems.npcs?.companion.respawnNear();
    this.world.solids.reservePlayerStart();
    if (!resume) this.emit({ type: 'checkpoint.restored', id });
  }
  /** Fixture worlds without NPCs: the restored infected rejoin the active list with no path. */
  private restoreInfected(): void {
    const ai = this.world.systems.infected!;
    ai.active.length = 0;
    ai.director.queue.length = 0;
    for (const entity of this.world.entities.iterate())
      if (entity.infected) {
        dropPath(entity.infected, 'path');
        if (!entity.corpse) ai.active.push(entity);
      }
    this.world.systems.player!.locomotion.crowd = [];
  }
  /** Re-applies the checkpoint's weapon racks (combat sequence, rack capacity, no companion slot selected; timers already rebased). */
  private restoreLoadout(saved: NonNullable<EntitySnapshot['weapons']>, entities: EntitySnapshot[], checkpoint: MissionCheckpoint): void {
    const combat = this.world.systems.combat!;
    const sequence = combat.loadoutRestoreSequence(entities, checkpoint.combatSequence ?? 0);
    // A rack grown past the campaign size (rocket: five right-hand weapons) must fit when the retry record is applied to a fresh load (Continue).
    combat.rackCapacity = Math.max(combat.rackCapacity, saved.LEFT.rack.length, saved.RIGHT.rack.length);
    combat.setLoadout(
      saved.LEFT.rack.map(s => s.id),
      saved.RIGHT.rack.map(s => s.id),
      sequence,
    );
    Object.assign(combat.runner.loadout.state, saved);
    for (const side of [saved.LEFT, saved.RIGHT])
      if (actionTraits(side.rack[side.index]?.id ?? '')?.companion)
        side.index = side.rack.findIndex(slot => !actionTraits(slot.id)?.companion);
    combat.projectiles.length = 0;
    combat.effects.zones.length = 0;
  }
  /** Field and vegetation fires return to the checkpoint (burn timers rebased); a retry keeps what already burned out. */
  private restoreFires(checkpoint: MissionCheckpoint, delta: number, resume: boolean): void {
    const field = this.world.systems.hazards?.fieldFire;
    if (field) {
      const scorched = resume ? [] : field.snapshot().filter(cell => cell.state === 'scorched');
      field.restore(
        (checkpoint.fieldFire ?? field.cells.map(cell => ({ ...cell, state: 'intact' as const, ignitedAt: 0 }))).map(cell => ({
          ...cell,
          ignitedAt: rebaseTick(cell.ignitedAt, delta),
        })),
      );
      field.restore(scorched);
    }
    const vegetation = this.world.systems.hazards?.vegetationFire;
    if (vegetation) {
      const charred = resume ? [] : vegetation.snapshot().filter(o => o.state === 'charred');
      vegetation.restore(
        (checkpoint.vegetationFire ?? vegetation.objects.map(o => ({ ...o, state: 'intact' as const, at: 0 }))).map(o => ({
          ...o,
          at: rebaseTick(o.at, delta),
        })),
      );
      vegetation.restore(charred);
    }
  }
  dispose(): void {
    this.controller?.dispose?.();
    this.stops.forEach(stop => stop());
    for (const handle of this.gateHandles.values()) {
      const collider = this.world.physics.world?.getCollider(handle);
      if (collider) this.world.physics.world!.removeCollider(collider, true);
    }
    this.gateHandles.clear();
  }
}

/** Every `type:actor` key an event trigger of the graph counts (`actor` absent = `*`). */
function eventTriggerKeys(def: AnyMissionDef): Set<string> {
  const keys = new Set<string>();
  const visit = (t: Trigger): void => {
    if (t.kind === 'event') keys.add(`${t.type}:${t.actor ?? '*'}`);
    else if (t.kind === 'all') t.triggers.forEach(visit);
  };
  for (const step of def.steps) {
    visit(step.complete);
    for (const fail of step.fail) visit(fail.trigger);
  }
  return keys;
}

/** Test-only seam: the same Mission typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: Mission) =>
  target as unknown as {
    markerObjective: Mission['markerObjective'];
    pendingMarker: Mission['pendingMarker'];
    satisfied: Mission['satisfied'];
    activate: Mission['activate'];
    capture: Mission['capture'];
    checkpoints: Mission['checkpoints'];
  };
