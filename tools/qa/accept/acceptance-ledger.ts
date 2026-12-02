/** Installs browser-side acceptance observations and records their ledger. */
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { GameEvent } from '../../../src/sim/world/types';
import { markerAnchor } from '../../../src/presentation/markerAnchor';
import { acceptanceFields, captureFields, type LevelProbes } from '../acceptance/levels/registry';
import type { LevelProbe } from '../acceptance/levels/probe';

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Records the shared acceptance ledger for one native simulation run. */
type PickupReceipt = {
  tick: number;
  id: number;
  item: string | null;
  collector: number | null;
  distance: number | null;
  shelf: boolean;
  interact: boolean;
  speed: number;
};

/** Acceptance accounting shared by every level. */
export class AcceptanceLedger {
  initial: ReturnType<AcceptanceLedger['capture']> | null = null;
  eventCounts: Record<string, number> = {};
  ledger: GameEvent[] = [];
  pickups: PickupReceipt[] = [];
  pickupPositions = new Map<number, { x: number; z: number; shelf: boolean; item: string | null }>();
  collected = new Set<number>();
  duplicatePickups: number[] = [];
  peakAlive = 0;
  peakCharacters = 0;
  markers = new Map<string, { x: number; z: number; samples: number; maxDisplacement: number }>();
  markerChanges: { tick: number; step: string; marker: string | null; shown?: string; x?: number; z?: number }[] = [];
  markerSignature = '';
  corgi = { ids: new Set<number>(), targeted: 0, hit: 0, minimumHealthFraction: 1, samples: 0 };
  phaseStarts: { phase: string; tick: number; live: number; civilians: number }[] = [];
  phasePeaks: Record<string, { alive: number; characters: number }> = {};
  storyPhase = '';
  births: Record<string, number> = {};
  birthLedger: { tick: number; id: number; archetype: string; pack: number; alphaType?: string; x: number; z: number }[] = [];
  speed = { regularMax: 0, fasterThanPlayer: 0, regularSamples: 0, sprinters: 0 };
  runOut: { tick: number; until: number; minimumInvulnerableUntil: number } | null = null;
  calm = { ticks: 0, maxAlive: 0, combatEvents: 0, markerTicks: 0 };
  maxDetailedChunks = 0;

  constructor(
    private readonly world: SimWorld,
    private readonly probe: LevelProbe,
    private readonly probes: LevelProbes,
  ) {}

  capture() {
    const w = this.world,
      mission = w.systems.missions!,
      entities = [...w.entities.iterate()],
      weapons = w.entities.get(1)!.weapons;
    return {
      tick: w.tick,
      mission: structuredClone(mission.state),
      arsenal: [...(w.systems.progression?.campaign?.ownedActions ?? [])],
      racks: weapons ? { LEFT: weapons.LEFT.rack.map(slot => slot.id), RIGHT: weapons.RIGHT.rack.map(slot => slot.id) } : null,
      player: structuredClone(w.entities.get(1)!),
      census: entities
        .filter(e => e.civilian || e.companion || e.vehicle || e.pickup || e.infected)
        .map(e => ({
          id: e.id,
          archetype: e.archetype,
          x: e.transform.x,
          z: e.transform.z,
          hp: e.health.current,
          maxHp: e.health.max,
          civilian: !!e.civilian,
          role: e.civilian?.ally?.role ?? null,
          animal: e.civilian?.enclosureAnimal ?? null,
          companion: !!e.companion,
          infected: !!e.infected,
          pickup: e.pickup ? structuredClone(e.pickup) : null,
        })),
      ...captureFields(this.probes, w),
      checkpoints: mission.checkpointPositions(),
    };
  }

  rememberPickups(): void {
    for (const e of this.world.entities.iterate()) {
      if (!e.pickup) continue;
      const p = e.pickup;
      this.pickupPositions.set(e.id, {
        x: e.transform.x,
        z: e.transform.z,
        shelf: 'surfaceY' in p && p.surfaceY !== undefined,
        item: 'actionId' in p ? p.actionId : p.item,
      });
    }
  }

  birth(id: number): void {
    const w = this.world,
      entity = w.entities.get(id);
    if (!entity?.infected) return;
    this.births[entity.archetype] = (this.births[entity.archetype] ?? 0) + 1;
    if (entity.archetype === 'infected.alpha')
      this.birthLedger.push({
        tick: w.tick,
        id,
        archetype: entity.archetype,
        pack: entity.infected.pack,
        ...(entity.infected.alphaType ? { alphaType: entity.infected.alphaType } : {}),
        x: entity.transform.x,
        z: entity.transform.z,
      });
  }

  event(event: GameEvent): void {
    const w = this.world;
    this.eventCounts[event.type] = (this.eventCounts[event.type] ?? 0) + 1;
    this.probe.onEvent?.(w, event);
    if (event.type === 'checkpoint.restored') this.collected.clear();
    if (
      /^(?:l[2-6]\.|checkpoint\.|objective\.|mission.signal|dialogue.line|player\.(?:died|respawned)|vehicle\.(?:durability-hit|attack-windup)|level.completed)/.test(
        event.type,
      )
    )
      this.ledger.push(structuredClone(event));
    if (event.type.startsWith('combat.') && this.probe.calm?.(w)) this.calm.combatEvents++;
    if (event.type === 'infected.attack' && w.entities.get(event.targetId)?.companion) this.corgi.targeted++;
    if (event.type === 'combat.hit' && w.entities.get(event.targetId)?.companion && event.amount > 0) this.corgi.hit++;
    if (event.type === 'pickup.collected') this.pickup(event);
  }

  private pickup(event: Extract<GameEvent, { type: 'pickup.collected' }>): void {
    const w = this.world;
    const id = 'pickupId' in event ? event.pickupId : event.id;
    const live = w.entities.get(id),
      known = this.pickupPositions.get(id);
    const at = live?.transform ?? known,
      player = w.entities.get(1)!;
    const collector = 'sourceId' in event ? event.sourceId : null;
    if (this.collected.has(id)) this.duplicatePickups.push(id);
    this.collected.add(id);
    this.pickups.push({
      tick: event.tick,
      id,
      item: 'actionId' in event ? event.actionId : event.item,
      collector,
      distance: at ? distance(at, w.entities.get(collector ?? 1)?.transform ?? player.transform) : null,
      shelf: known?.shelf ?? false,
      interact: w.inputFrame.interact,
      speed: player.motion?.speed ?? 0,
    });
  }

  observe(): void {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state,
      player = w.entities.get(1)!;
    const alive = w.systems.infected!.active.filter(e => e.health.current > 0 && !e.corpse);
    this.peakAlive = Math.max(this.peakAlive, alive.length);
    let civilians = 0;
    for (const e of w.entities.iterate()) {
      if (e.civilian && e.health.current > 0 && !e.infected && !e.corpse) civilians++;
      if (e.companion) {
        this.corgi.ids.add(e.id);
        this.corgi.samples++;
        this.corgi.minimumHealthFraction = Math.min(this.corgi.minimumHealthFraction, e.health.current / e.health.max);
      }
    }
    this.peakCharacters = Math.max(this.peakCharacters, alive.length + civilians + 1);
    if (this.probe.calm?.(w)) {
      this.calm.ticks++;
      this.calm.maxAlive = Math.max(this.calm.maxAlive, alive.length);
      if (s.marker) this.calm.markerTicks++;
    }
    const phase = this.probe.storyPhase?.(w) ?? s.phase;
    if (phase !== this.storyPhase) {
      this.phaseStarts.push({ phase, tick: w.tick, live: alive.length, civilians });
      this.storyPhase = phase;
    }
    const peak = (this.phasePeaks[phase] ??= { alive: 0, characters: 0 });
    peak.alive = Math.max(peak.alive, alive.length);
    peak.characters = Math.max(peak.characters, alive.length + civilians + 1);
    this.observeMarker();
    if (s.runOutUntil !== undefined) {
      this.runOut ??= { tick: w.tick, until: s.runOutUntil, minimumInvulnerableUntil: player.survivor!.invulnerableUntil };
      if (w.tick < s.runOutUntil)
        this.runOut.minimumInvulnerableUntil = Math.min(this.runOut.minimumInvulnerableUntil, player.survivor!.invulnerableUntil);
    }
    this.probe.observe?.(w, alive);
    if (w.tick % 30 === 0) {
      this.rememberPickups();
      for (const e of alive) {
        if (e.archetype !== 'infected.runner') continue;
        this.speed.regularMax = Math.max(this.speed.regularMax, e.infected!.speed);
        this.speed.regularSamples++;
        if (e.infected!.speed > 4.5) this.speed.fasterThanPlayer++;
        if (e.infected!.speed > 4) this.speed.sprinters++;
      }
    }
    this.maxDetailedChunks = Math.max(this.maxDetailedChunks, w.systems.chunks?.stats().resident ?? 0);
  }

  private observeMarker(): void {
    const m = this.world.systems.missions!,
      s = m.state;
    const active = m.def.steps
      .filter(def => s.steps[def.id].status === 'active')
      .map(def => def.id)
      .join(',');
    const anchor = markerAnchor(m);
    // markerAnchor may display a different authored anchor object than the state marker names (L10's
    // farmstead/restricted-zone markers point at the next uncollected story weapon). Key such a
    // displayed destination by that authored anchor (object identity, never a position match), so
    // each displayed destination is checked for being fixed while it is shown. Mutated or freshly
    // computed anchors (L8 l8-route, L9 crash-approach) keep the state-marker key.
    const own = s.marker ? m.def.anchors[s.marker] : undefined;
    const shownAnchor =
      anchor && s.marker && anchor !== own ? Object.entries(m.def.anchors).find(([, value]) => value === anchor)?.[0] : undefined;
    const key = shownAnchor ? `${s.marker}@${shownAnchor}` : s.marker,
      signature = `${active}|${key}`;
    if (signature !== this.markerSignature) {
      this.markerChanges.push({
        tick: this.world.tick,
        step: active,
        marker: s.marker,
        ...(shownAnchor ? { shown: shownAnchor } : {}),
        ...(anchor ? { x: anchor.x, z: anchor.z } : {}),
      });
      this.markerSignature = signature;
    }
    if (anchor && key) {
      const record = this.markers.get(key) ?? { x: anchor.x, z: anchor.z, samples: 0, maxDisplacement: 0 };
      record.samples++;
      record.maxDisplacement = Math.max(record.maxDisplacement, distance(record, anchor));
      this.markers.set(key, record);
    }
  }

  finish() {
    return {
      initial: this.initial,
      final: this.capture(),
      eventCounts: this.eventCounts,
      ledger: this.ledger,
      pickups: this.pickups,
      duplicatePickups: this.duplicatePickups,
      peakAlive: this.peakAlive,
      peakCharacters: this.peakCharacters,
      markers: [...this.markers].map(([id, record]) => ({ id, ...record })),
      markerChanges: this.markerChanges,
      corgi: { ...this.corgi, ids: [...this.corgi.ids] },
      phaseStarts: this.phaseStarts,
      phasePeaks: this.phasePeaks,
      births: this.births,
      birthLedger: this.birthLedger,
      speed: this.speed,
      runOut: this.runOut,
      calm: this.calm,
      maxDetailedChunks: this.maxDetailedChunks,
      ...acceptanceFields(this.probes),
    };
  }
}

export type AcceptanceObservation = ReturnType<AcceptanceLedger['finish']>;
