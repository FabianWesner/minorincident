import { l10PursuitOf } from '../../../../../src/levels/L10/services';
/** L10 sim-observer probe: the cure regions (attacks, local peaks, encounter-group peaks), the first minute, the story
 * pacing (first Mega sighting, close sections, idle roadside entries, longest encounter gap, full arsenal, assault
 * peaks), the console charge, the cure release, the Mega's introduction and step, spawn records and blocked-path
 * diagnostics. */
import { SimPhase } from '../../../../../src/core/EventBus';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../../../src/sim/world/types';
import type { NavGrid } from '../../../../../src/sim/nav/NavGrid';
import { cure } from '../../../../../src/levels/L10/district';
import { cureEncounters } from '../../../../../src/levels/L10/encounters';
import { finale } from '../../../../../src/levels/L10/data/finale';
import { insideCureHangar } from '../../../../../src/levels/L10/data/story';
import { cureHangarWeapons } from '../../../../../src/levels/L10/mission';
import { l10EncountersOf } from '../../../../../src/levels/L10/services';
import { observeAttackStarts } from '../../../threat/attackStarts';
import { physicalPathEntry } from '../../../accept/census';
import type { LevelProbe, Point, ProbeContext } from '../probe';
import { barEligible } from '../../../../../src/render/HealthBars';
import { levelTen } from '../../../../../src/levels/L10';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
type Region = {
  ticks: number;
  attacks: number;
  groupAttacks: number;
  peak: number;
  normalPeak: number;
  regularPeak: number;
  dogPeak: number;
  alphaPeak: number;
  regularGroupPeaks: Record<string, number>;
};
const cureEncounterRegion = new Map(cureEncounters.map(group => [group.id, group.region]));

export class L10Probe implements LevelProbe {
  healthBarCells(specimen: EntitySnapshot) {
    const mega = structuredClone(specimen);
    mega.archetype = 'infected.alpha';
    mega.transform.x = 40;
    mega.infected!.pursuit = true;
    const eligible = (ignored: Set<number> | undefined) => barEligible(mega, { x: 0, z: 0 }, true, ignored, false, false, { level: levelTen });
    return [
      { label: 'pursuing Mega before cure installation', archetype: mega.archetype, distance: 40, expected: false, eligible: eligible(new Set([mega.id])) },
      { label: 'pursuing Mega after cure installation', archetype: mega.archetype, distance: 40, expected: true, eligible: eligible(undefined) },
    ];
  }
  pursuitRoute(world: SimWorld, e: EntitySnapshot, player: Point) {
    if (!e.infected?.pursuit) return undefined;
    const pursuit = l10PursuitOf(world);
    return pursuit ? { goal: player, source: pursuit.grid } : undefined;
  }
  private firstMinute = { ticks: 0, regularPeak: 0, dogPeak: 0, alphaPeak: 0 };
  private story = {
    firstMegaVisibleSeconds: null as number | null,
    closeSections: [] as number[],
    seen: 0,
    idleEntries: [] as number[],
    fullArsenal: false,
    outsideAssaultPeak: 0,
    assaultPeak: 0,
    /** PO 2026-11-30 ("Walking through an empty space without any fights"): longest stretch, in seconds, with no living ordinary infected within 12 m of the courier (hangar, story locks and death windows excluded; ends at the cure installation). */
    longestEncounterGap: 0,
    encounterGapAt: null as [number, number] | null,
  };
  private lastContact = 0;
  private moved = new Set<number>();
  private firstSightings: { id: number; seconds: number; archetype: string; state: string; speed: number; x: number; z: number }[] = [];
  private seenIds = new Set<number>();
  private regions: Record<string, Region> = {};
  private charge = { eligibleTicks: 0, incrementTicks: 0, invalidIncrements: 0, outsideTicks: 0, deadTicks: 0, maximum: 0, activeTicks: 0 };
  private chargeFrame = { eligible: false, charging: false, outside: false, dead: false };
  private beforeCharge = 0;
  private megaIntroduction: { tick: number; distance: number; route: string[] } | null = null;
  private maxMegaStep = 0;
  private megaPrevious: { id: number; x: number; z: number; tick: number } | null = null;
  private release: { tick: number; charge: number; installed: boolean; dead: boolean; distance: number } | null = null;
  private births = new Map<string, { tick: number; requested: Point; actual: Point }>();

  private regionRecord(id: string): Region {
    return (this.regions[id] ??= {
      ticks: 0,
      attacks: 0,
      groupAttacks: 0,
      peak: 0,
      normalPeak: 0,
      regularPeak: 0,
      dogPeak: 0,
      alphaPeak: 0,
      regularGroupPeaks: {},
    });
  }

  /** Mega pursuit state (null when there is none). */
  capture(world: SimWorld) {
    return { mega: structuredClone(l10PursuitOf(world)?.state ?? null) };
  }
  installAcceptance(world: SimWorld): void {
    observeAttackStarts(world, (_sourceId, targetId) => {
      if (world.systems.missions?.state.phase !== 'playing' || world.systems.missions.state.states['cure-released']) return;
      const p = world.entities.get(1)!.transform;
      const region = cure.regions.find(r => p.x >= r.envelope[0][0] && p.x <= r.envelope[1][0]);
      if (!region) return;
      const record = this.regionRecord(region.id);
      if (targetId === 1) record.attacks++;
      else if (world.entities.get(targetId)?.civilian?.survivor?.mode === 'follow') record.groupAttacks++;
    });
    // Eligibility belongs to the mission phase, after movement/combat. A courier
    // crossing into the radius during physics can legitimately charge this tick.
    world.events.on(
      'sim.tick',
      () => {
        const state = world.systems.missions!.state,
          player = world.entities.get(1)!;
        const console = world.systems.missions!.def.anchors['cure-console'];
        const inside = !!console && distance(player.transform, console) <= finale.holdRadius;
        const charging = !!state.states['charge-active'] && state.steps.hold?.status === 'active';
        this.chargeFrame = {
          charging,
          outside: !!console && !inside,
          dead: player.health.current <= 0,
          eligible: charging && player.health.current > 0 && inside && (state.counters['charge-ticks'] ?? 0) < 3600,
        };
      },
      SimPhase.missions - 0.01,
    );
  }
  beforeTick(world: SimWorld): void {
    this.beforeCharge = world.systems.missions!.state.counters['charge-ticks'] ?? 0;
  }
  afterTick(world: SimWorld): void {
    const afterCharge = world.systems.missions!.state.counters['charge-ticks'] ?? 0,
      beforeCharge = this.beforeCharge;
    const { charging, outside, dead, eligible } = this.chargeFrame;
    if (charging) {
      this.charge.activeTicks++;
      if (eligible) this.charge.eligibleTicks++;
      if (outside) this.charge.outsideTicks++;
      if (dead) this.charge.deadTicks++;
      if (afterCharge > beforeCharge) {
        this.charge.incrementTicks += afterCharge - beforeCharge;
        if (!eligible || afterCharge !== beforeCharge + 1) this.charge.invalidIncrements++;
      }
    }
    this.charge.maximum = Math.max(this.charge.maximum, afterCharge);
  }
  onEvent(world: SimWorld, event: GameEvent): void {
    if (event.type === 'checkpoint.restored') this.megaPrevious = null;
    if (event.type === 'mission.signal' && event.name === 'cure-released') {
      const m = world.systems.missions!.state,
        console = world.systems.missions!.def.anchors['cure-console'];
      this.release = {
        tick: event.tick,
        charge: m.counters['charge-ticks'],
        installed: !!m.states['cure-installed'],
        dead: !!m.states['mega-dead'],
        distance: distance(world.entities.get(1)!.transform, console),
      };
    }
  }
  observe(w: SimWorld, alive: EntitySnapshot[]): void {
    const s = w.systems.missions!.state,
      player = w.entities.get(1)!;
    this.observeStory(w, alive);
    if (s.states['cure-carried']) {
      const racks = [
        ...new Set(
          [...player.weapons!.LEFT.rack, ...player.weapons!.RIGHT.rack]
            .map(slot => slot.id)
            .filter(id => id.startsWith('weapon.') && id !== 'weapon.fists' && id !== 'weapon.kick'),
        ),
      ];
      this.story.fullArsenal ||= racks.length === cureHangarWeapons.length && cureHangarWeapons.every(id => racks.includes(id));
    }
    const r = cure.regions.find(r => player.transform.x >= r.envelope[0][0] && player.transform.x <= r.envelope[1][0]);
    if (r && !s.states['cure-released']) this.observeRegion(w, alive, r);
    if (w.tick <= 3600) {
      this.firstMinute.ticks++;
      this.firstMinute.regularPeak = Math.max(
        this.firstMinute.regularPeak,
        alive.filter(e => !e.archetype.includes('dog') && !e.archetype.includes('alpha')).length,
      );
      this.firstMinute.dogPeak = Math.max(this.firstMinute.dogPeak, alive.filter(e => e.archetype.includes('dog')).length);
      this.firstMinute.alphaPeak = Math.max(
        this.firstMinute.alphaPeak,
        alive.filter(e => e.archetype.includes('alpha') && !e.infected?.pursuit).length,
      );
    }
    const boss = l10PursuitOf(w)?.state,
      entity = l10PursuitOf(w)?.entity();
    if (boss?.id && entity && boss.mode !== 'dead') {
      this.megaIntroduction ??= { tick: boss.introducedAt, distance: distance(entity.transform, player.transform), route: [...boss.route] };
      if (this.megaPrevious?.id === boss.id && this.megaPrevious.tick === w.tick - 1)
        this.maxMegaStep = Math.max(this.maxMegaStep, distance(this.megaPrevious, entity.transform));
      this.megaPrevious = { id: boss.id, ...entity.transform, tick: w.tick };
    }
  }
  /** Assault peaks, the longest encounter gap and first sightings. */
  private observeStory(w: SimWorld, alive: EntitySnapshot[]): void {
    const s = w.systems.missions!.state,
      player = w.entities.get(1)!,
      story = this.story;
    const ordinary = alive.filter(e => !e.infected?.pursuit).length;
    // L10-04 "finale is the only crowd fight": the finale starts on the cure installation's apron (within holdRadius - 20 of the
    // console), where the assault's opening wave pre-stages, not only once the charge runs (orchestrator 2026-11-29).
    const consoleAt = w.systems.missions?.def.anchors['cure-console'],
      courierAt = w.entities.get(1)?.transform;
    const onApron =
      !!consoleAt && !!courierAt && Math.hypot(courierAt.x - consoleAt.x, courierAt.z - consoleAt.z) <= finale.holdRadius - 20;
    if (s.states['charge-active'] || onApron || s.states['cure-installed']) story.assaultPeak = Math.max(story.assaultPeak, ordinary);
    else story.outsideAssaultPeak = Math.max(story.outsideAssaultPeak, ordinary);
    if (s.phase === 'playing' && !s.states['cure-installed']) {
      const contact =
        insideCureHangar(player.transform) ||
        !!w.storyLock ||
        player.health.current <= 0 ||
        alive.some(e => !e.infected?.pursuit && distance(e.transform, player.transform) <= 12);
      if (contact) this.lastContact = w.tick;
      else if ((w.tick - this.lastContact) / 60 > story.longestEncounterGap) {
        story.longestEncounterGap = +((w.tick - this.lastContact) / 60).toFixed(1);
        story.encounterGapAt = [Math.round(player.transform.x), Math.round(player.transform.z)];
      }
    }
    for (const e of alive) {
      if ((e.motion?.speed ?? 0) > 0.1) this.moved.add(e.id);
      if (
        e.hidden ||
        e.infected?.hidden ||
        !w.systems.infected!.director.inFrame(e.transform, 1, true) ||
        w.systems.infected!.director.occluded(e.transform)
      )
        continue;
      if (e.infected?.pursuit) {
        story.firstMegaVisibleSeconds ??= w.tick / 60;
        // The former 500 m bins straddle the shortened regions. Score the three
        // legs of the hunt at the workshop and delivery joins.
        const section = player.transform.x < cure.anchors['r2-r3-seam'][0] ? 1 : player.transform.x < cure.anchors['r5-r6-seam'][0] ? 2 : 3;
        if (distance(e.transform, player.transform) < 30 && !story.closeSections.includes(section)) story.closeSections.push(section);
      } else if (!this.seenIds.has(e.id)) {
        this.seenIds.add(e.id);
        story.seen++;
        this.firstSightings.push({
          id: e.id,
          seconds: w.tick / 60,
          archetype: e.archetype,
          state: e.infected!.state,
          speed: e.motion?.speed ?? 0,
          x: e.transform.x,
          z: e.transform.z,
        });
        // A warned scare's birth frame and an attacking/staggered enemy have
        // zero velocity without being an idle roadside stand-in.
        if (!this.moved.has(e.id) && ['idle', 'wander'].includes(e.infected!.state)) story.idleEntries.push(e.id);
      }
    }
  }
  private observeRegion(w: SimWorld, alive: EntitySnapshot[], r: (typeof cure.regions)[number]): void {
    const record = this.regionRecord(r.id);
    const inside = (e: EntitySnapshot) =>
      e.transform.x >= r.envelope[0][0] &&
      e.transform.x <= r.envelope[1][0] &&
      e.transform.z >= r.envelope[0][1] &&
      e.transform.z <= r.envelope[1][1];
    const local = alive.filter(inside);
    const dogs = local.filter(e => e.archetype.includes('dog')).length,
      alphas = local.filter(e => e.archetype.includes('alpha') && !e.infected?.pursuit).length;
    record.ticks++;
    record.peak = Math.max(record.peak, local.length);
    record.normalPeak = Math.max(record.normalPeak, local.filter(e => !e.infected?.pursuit).length);
    record.dogPeak = Math.max(record.dogPeak, dogs);
    record.alphaPeak = Math.max(record.alphaPeak, alphas);
    record.regularPeak = Math.max(
      record.regularPeak,
      local.filter(e => !e.archetype.includes('dog') && !e.archetype.includes('alpha')).length,
    );
    const livingById = new Map(alive.map(actor => [actor.id, actor]));
    const groupCounts = new Map<string, number>();
    for (const [slot, id] of Object.entries(l10EncountersOf(w)?.state.spawned ?? {})) {
      const group = slot.slice(0, slot.indexOf(':'));
      if (cureEncounterRegion.get(group) !== r.id) continue;
      const entity = livingById.get(id);
      if (
        !entity ||
        entity.pendingAdmission ||
        entity.hidden ||
        entity.archetype.includes('dog') ||
        entity.archetype.includes('alpha') ||
        !inside(entity)
      )
        continue;
      groupCounts.set(group, (groupCounts.get(group) ?? 0) + 1);
    }
    for (const [group, count] of groupCounts) record.regularGroupPeaks[group] = Math.max(record.regularGroupPeaks[group] ?? 0, count);
  }
  acceptance() {
    return {
      firstMinute: this.firstMinute,
      regions: this.regions,
      charge: this.charge,
      l10Story: this.story,
      l10FirstSightings: this.firstSightings,
      megaIntroduction: this.megaIntroduction,
      maxMegaStep: this.maxMegaStep,
      release: this.release,
    };
  }

  onBirth(world: SimWorld, token: string, requested: Point, e: EntitySnapshot): void {
    this.births.set(token, {
      tick: world.tick,
      requested: { x: requested.x, z: requested.z },
      actual: { x: e.transform.x, z: e.transform.z },
    });
  }
  blockedDiagnostic(ctx: ProbeContext, e: EntitySnapshot, token: string, goal: Point, source: NavGrid): Record<string, unknown> {
    const w = ctx.world;
    return {
      archetype: e.archetype,
      y: e.transform.y,
      pursuit: !!e.infected?.pursuit,
      pending: !!e.pendingAdmission,
      state: e.infected?.state,
      radius: e.combat?.radius,
      goal,
      spawn: this.births.get(token) ?? null,
      ledger: Object.entries(l10EncountersOf(w)?.state.spawned ?? {})
        .filter(([, id]) => id === e.id)
        .map(([key]) => key),
      ground: w.systems.districts?.groundHeight(e.transform.x, e.transform.z),
      gridClear: source.clear(e.transform.x, e.transform.z, e.combat?.radius ?? 0.35),
      physicalClear: w.solids.clear(e.transform, e.combat?.radius ?? 0.35, e.id, false, 0.02),
      entry: physicalPathEntry(w, e, source) ?? null,
    };
  }
}
