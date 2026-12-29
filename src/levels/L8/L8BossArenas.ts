import { arenaBoss, bossDetails, editBossDetails, carrierTarget, clearCarrierTarget, setArenaBoss, type L8ArenaBoss } from './actorState';
import {
  l8PathWalls,
  l8ConnectorGates,
  l8AnimalHp,
  l8BossArenas,
  l8EncounterGates,
  l8GateClosed,
  type L8GateContext,
  l8PlazaGates,
  l8Route,
  l8YardGates,
  l8YardWalls,
  type L8BossId,
} from './data/bosses';
import { type SolidBox } from '../../sim/world/SolidGeometry';
import type { EntitySnapshot } from '../../sim/world/types';
import type { NavGrid } from '../../sim/nav/NavGrid';
import { tickFields } from '../../core/ticks';
import type { Mission } from '../../sim/missions/Mission';
import { requireClearPoint } from '../../sim/missions/kit/placement';
import { dist } from '../../core/maths';
import { l8Of } from './access';
import { walkNpc } from '../../sim/locomotion/walk';
import { updateArena } from './arenas/fight';
import { controlFight, controlLaneAndRoof, controlStaging } from './arenas/control';
import { hunt, monkeyHop } from './arenas/tactics';

export interface L8ArenaState {
  id: L8BossId;
  ids: number[];
  carrier: number;
  phase: 0 | 1 | 2 | 3;
  startedAt: number;
  endedAt: number;
  nextAt: number;
  cycle: number;
  wallHits: number;
  /** No close-range follow-up (zebra rear kick, elephant swipe) before this tick. */
  graceAt?: number;
  ledgeAt?: number;
  /** PO 11-30: the elephant has been moved to its yard pocket (visible before its fight). */ housed?: boolean;
  /** PO 11-30: next tick a flamingo may start a solo dive (dives staggered). */ diveAt?: number;
  openingAttack?: number;
  wallContacts?: string[];
  breachAt?: number;
  carrierRetryAt?: number;
  grabs: number;
  counters: number;
  lane?: { x: number; side: 1 | -1; staging: boolean; startedAt?: number };
  track?: { x: number; z: number; vx: number; vz: number; turn: number; at: number };
  /** The fight is committed (the courier 5 m inside, no civilian or the corgi in the cage): strays are returned. The entry
   * gate stays open (PO 2026-12-16); civilians wait outside, soldiers may follow her in. */
  armed?: boolean;
  /** The cleared pen's exit has shut behind the party for good. */
  shut?: boolean;
  /** Elephant fight: next summoned wave (PO 2026-12-16) and how many runners it has called. */
  summonAt?: number;
  summoned?: number;
  /** First tick the courier stood inside the enclosure while no animal had turned yet. */
  zoneAt?: number;
  /** Last tick the courier hit one of this arena's animals before its fight (PO UAT 7: being shot makes them aware). */
  awareAt?: number;
}
/** Tick fields of one boss arena (rebased with the L8 seam). */
export const arenaTicks = tickFields<L8ArenaState>({
  startedAt: 'tick',
  endedAt: 'tick',
  nextAt: 'tick',
  track: { obj: { at: 'tick' } },
  carrierRetryAt: 'tick',
  breachAt: 'tick',
  graceAt: 'tick',
  ledgeAt: 'tick',
  lane: { obj: { startedAt: 'tick' } },
  diveAt: 'tick',
  zoneAt: 'tick',
  awareAt: 'tick',
  summonAt: 'tick',
});
/** The last gate state each arena gate announced, and the tick since which a live arena animal has stood outside its
 * shut enclosure (stray clocks of a discarded timeline go with a restore). */
function freshRuntime() {
  return {
    gateStates: new Map<string, boolean>(),
    strays: new Map<number, number>(),
    /** The elephant has already spared the courier once in this attempt (arenas/moves.hit). */
    elephantMercy: false,
    /** Route grids at a big animal's own body clearance, per radius, rebuilt when the infected grid changes (arenas/moves.walk). */
    bodyNavs: new Map<number, { source: NavGrid; revision: number; tick: number; grid: NavGrid }>(),
  };
}
/** Arena state belongs to the L8 checkpoint seam. Turns retain the original healthy animal's entity ID. */
export class L8BossArenas {
  /** Runtime state outside the checkpoint seam: fresh at construction and on every restore. */
  runtime = freshRuntime();
  constructor(readonly mission: Mission) {}
  get w() {
    return this.mission.world;
  }
  get state(): L8ArenaState[] {
    return l8Of(this.mission)!.state.arenas;
  }
  prepare(): void {
    const w = this.w,
      zoo = l8Of(this.mission)!,
      civilians = w.systems.npcs!.civilians;
    for (const def of l8BossArenas) {
      this.mission.placeAnchor(`arena-${def.id}`, { x: def.entry.x, z: def.entry.z, radius: 2 });
      const ids = zoo.state.animals.filter(
        id => w.entities.get(id)?.civilian?.enclosureAnimal === def.id || w.entities.get(id)?.archetype === `infected.${def.id}`,
      );
      const first = w.entities.get(ids[0])?.transform ?? def.centre;
      const originalCount = ids.length;
      for (let i = ids.length; i < def.count; i++) {
        const offset = i - originalCount + 1;
        const at =
          def.id === 'monkey'
            ? requireClearPoint(w, { x: -17 + (offset % 3) * 2.6, z: 23 + Math.floor(offset / 3) * 2.4 }, 0.5, 3, `l8.${def.id}.healthy`)
            : requireClearPoint(w, { x: first.x + offset * 1.3, z: first.z }, 0.5, 10, `l8.${def.id}.healthy`);
        const to = def.id === 'monkey' ? null : requireClearPoint(w, { x: at.x + 1.5, z: at.z }, 0.5, 4, `l8.${def.id}.routine`);
        const waypoints =
          def.id === 'monkey'
            ? [0, 1, 2, 3].map(n => ({ x: -18 + ((offset * 3 + n * 5) % 8), z: 22 + ((offset * 5 + n * 3) % 9) }))
            : [at, to!];
        if (def.id === 'monkey') waypoints[2] = { x: -15.35, z: 27 };
        const id = civilians.spawn('cashier', at, { enclosureAnimal: def.id === 'lion' ? 'lioness' : def.id, waypoints });
        if (def.id === 'monkey') {
          const c = w.entities.get(id)!.civilian!;
          c.pauseUntil = w.tick + 30 + offset * 23;
          c.waypoint = offset % waypoints.length;
          c.panic!.walkSpeed = 0.65 + offset * 0.055;
        }
        ids.push(id);
        zoo.state.animals.push(id);
      }
      this.state.push({
        id: def.id,
        ids,
        carrier: 0,
        phase: 0,
        startedAt: 0,
        endedAt: 0,
        nextAt: 0,
        cycle: 0,
        wallHits: 0,
        grabs: 0,
        counters: 0,
      });
    }
  }
  /** What `l8GateClosed` decides on, for the barriers and for the drawn fences. */
  gateContext(): L8GateContext {
    const zoo = l8Of(this.mission)!;
    return { arenas: this.state, sealed: !!zoo.state.sealedAt, followers: zoo.followers().map(e => e.transform) };
  }
  /** Every cell door follows `l8GateClosed`; the plaza and yard keep their own locks. */
  updateGates(): void {
    const breached = this.state.some(a => a.id === 'elephant' && !!a.breachAt);
    if (this.runtime.gateStates.get('breach') !== breached) {
      this.runtime.gateStates.set('breach', breached);
      this.barrier('l8.yard-wall.2', 900812, { ...l8YardWalls[2], y: 1.5, halfY: 1.5 }, !breached);
    }
    const yardClosed = this.state.some(a => a.id !== 'elephant' && a.phase !== 3);
    if (this.runtime.gateStates.get('yard') !== yardClosed) {
      this.runtime.gateStates.set('yard', yardClosed);
      l8PathWalls.forEach((wall, i) => this.barrier(`l8.path-wall.${i}`, 900890 + i, { ...wall, y: 1.5, halfY: 1.5 }, true));
      l8YardWalls.forEach((wall, i) =>
        this.barrier(`l8.yard-wall.${i}`, 900810 + i, { ...wall, y: 1.5, halfY: 1.5 }, !(i === 2 && breached)),
      );
      l8YardGates.forEach((gate, i) => this.barrier(`l8.yard-gate.${i}`, 900820 + i, { ...gate, y: 1.5, halfY: 1.5 }, yardClosed));
    }
    const ctx = this.gateContext();
    const pathClosed = l8GateClosed('path.0', ctx);
    if (this.runtime.gateStates.get('pond-path') !== pathClosed) {
      this.runtime.gateStates.set('pond-path', pathClosed);
      this.barrier('l8.path-wall.0', 900890, { ...l8PathWalls[0], y: 1.5, halfY: 1.5 }, pathClosed);
    }
    l8Route.forEach((stage, i) => {
      for (const [side, box, navId] of [
        ['entry', stage.entry, 900840 + i * 2],
        ['exit', stage.exit, 900841 + i * 2],
      ] as const) {
        if (!box) continue;
        const key = `${stage.id}.${side}`,
          closed = l8GateClosed(key, ctx);
        if (side === 'exit' && closed && this.state[i].phase === 3) this.state[i].shut = true;
        if (this.runtime.gateStates.get(key) === closed) continue;
        this.runtime.gateStates.set(key, closed);
        this.barrier(`l8.route-gate.${key}`, navId, { ...box, y: 1.5, halfY: 1.5 }, closed);
      }
    });
    Object.entries(l8PlazaGates).forEach(([side, box], i) => {
      const key = `plaza.${side}`,
        closed = l8GateClosed(key, ctx);
      if (this.runtime.gateStates.get(key) === closed) return;
      this.runtime.gateStates.set(key, closed);
      this.barrier(`l8.plaza-gate.${side}`, 900860 + i, { ...box, y: 1.5, halfY: 1.5 }, closed);
    });
    l8ConnectorGates.forEach((box, i) => {
      const key = `connector.${i}`;
      // These public-lane branches stay closed while animal arenas remain.
      // Reopen the lane network for the elephant finale after the earlier fights.
      const finalApproachOpen = this.state.filter(a => a.id !== 'elephant').every(a => a.phase === 3);
      const closed = l8GateClosed(key, ctx) && !finalApproachOpen;
      if (this.runtime.gateStates.get(key) === closed) return;
      this.runtime.gateStates.set(key, closed);
      this.barrier(`l8.connector-gate.${i}`, 900880 + i, { ...box, y: 1.5, halfY: 1.5 }, closed);
    });
    // The elephant's drive-out gate shuts while he is loose in the yard.
    const elephant = this.state.find(a => a.id === 'elephant');
    if (elephant) {
      const eastBreachAt = l8Of(this.mission)!.state.perimeterGateBreaks?.[3];
      const eastBreachOpen = eastBreachAt != null && this.w.tick >= eastBreachAt;
      const closed = !!this.mission.state.states.breached && elephant.phase !== 3 && !eastBreachOpen;
      if (this.runtime.gateStates.get('elephant') !== closed) {
        this.runtime.gateStates.set('elephant', closed);
        this.barrier(
          'l8.arena-gate.elephant',
          900830 + l8BossArenas.findIndex(a => a.id === 'elephant'),
          { ...l8EncounterGates.elephant, y: 1, halfY: 1 },
          closed,
        );
      }
      // PO 2026-12-16: the yard entry stays open through the fight (soldiers may follow her in); it only waits for the
      // earlier pens. The east perimeter breach remains available to attackers.
      const entryClosed = yardClosed;
      if (this.runtime.gateStates.get('elephantEntry') !== entryClosed) {
        this.runtime.gateStates.set('elephantEntry', entryClosed);
        this.barrier('l8.arena-gate.elephant-entry', 900834, { ...l8EncounterGates.elephantEntry, y: 1.5, halfY: 1.5 }, entryClosed);
      }
      const exitClosed = elephant.phase !== 3;
      if (this.runtime.gateStates.get('elephantExit') !== exitClosed) {
        this.runtime.gateStates.set('elephantExit', exitClosed);
        this.barrier('l8.arena-gate.elephant-exit', 900835, { ...l8EncounterGates.elephantExit, y: 1.5, halfY: 1.5 }, exitClosed);
      }
    }
  }
  private barrier(id: string, navId: number, wall: SolidBox, closed: boolean): void {
    this.w.solids.setBarrier(id, closed ? wall : null);
    this.w.events.emit({ type: 'world.blocker.changed', tick: this.w.tick, id: navId, blocked: closed, wall });
  }
  /** A landed gorilla hit (any source, thrown props included) gives the courier 1.5 s before its next move (was 2.5 s; g-l8-uat). */
  courierHit(sourceId: number): void {
    const house = this.state.find(a => a.id === 'gorilla');
    const from = arenaBoss(this.w.entities.get(sourceId))?.arena;
    if (house && from === 'gorilla') house.graceAt = Math.max(house.graceAt ?? 0, this.w.tick + 90);
    // PO 11-30 rebalance (flock, pride and pack now press her): a landed hit still buys her a short beat to answer it, so
    // two animals never land on the same breath (lion 4 s: pounce + pin is the big one; a bird 1.25 s; a monkey 1 s).
    const arena = (from === 'lion' || from === 'flamingo' || from === 'monkey') && this.state.find(a => a.id === from);
    if (arena) arena.graceAt = Math.max(arena.graceAt ?? 0, this.w.tick + (from === 'lion' ? 240 : from === 'flamingo' ? 75 : 60));
  }
  /** PO 2026-11-30 ('the second one attacks when I shoot the first one'): shooting a lion sends its mate at her: a telegraphed
   * flank pounce from behind her facing (the existing hunt), at most every 5 s per lion and never inside the post-hit grace. */
  animalHit(targetId: number, sourceId: number): void {
    const w = this.w,
      boss = arenaBoss(w.entities.get(targetId));
    const hitArena = sourceId === 1 && this.state.find(a => a.ids.includes(targetId));
    if (hitArena && hitArena.phase === 0) hitArena.awareAt = w.tick;
    if (sourceId === 1 && boss?.arena === 'monkey') monkeyHop(this, w.entities.get(targetId)!);
    if (sourceId !== 1 || boss?.arena !== 'lion') return;
    const arena = this.state.find(a => a.id === 'lion')!;
    if (arena.phase < 1 || arena.phase > 2) return;
    const mate = arena.ids
      .map(id => w.entities.get(id))
      .find((v): v is EntitySnapshot => !!v?.infected && v.health.current > 0 && v.id !== targetId);
    const m = arenaBoss(mate);
    if (
      !mate ||
      !m ||
      mate.infected!.specialAttack ||
      m.hunt ||
      mate.infected!.grabUntil > w.tick ||
      w.tick < (bossDetails(mate).retaliateAt ?? 0) ||
      // g-l8-lions: a mate already on her (inside its 8 m pounce reach, where it now stalks and swipes) needs no call; the
      // extra flank leaps from behind were most of the lion damage once both lions press her (bots: 60-80 % of it).
      dist(mate.transform, w.entities.get(1)!.transform) <= 8
    )
      return;
    editBossDetails(mate).retaliateAt = w.tick + 300;
    hunt(this, mate, true);
    arenaBoss(mate)!.hunt!.mate = true;
    this.announce(
      mate.archetype === 'infected.lion'
        ? 'The lion circles behind you. Watch your back!'
        : 'The lioness circles behind you. Watch your back!',
    );
  }
  /** Called by the shared same-ID turn event before the ordinary infected brain can leave the enclosure. */
  turned(id: number): void {
    const arena = this.state.find(a => a.ids.includes(id)),
      e = this.w.entities.get(id);
    if (!arena || !e?.infected || arena.phase === 3) return;
    const def = l8BossArenas.find(a => a.id === arena.id)!;
    e.health.current = e.health.max = l8AnimalHp(def, e.archetype);
    setArenaBoss(e, { arena: arena.id, slot: arena.ids.indexOf(id), engaged: arena.phase > 0, exposedUntil: 0, readyAt: 0 });
    e.combat!.allyResist = 0.1;
    e.infected.grabUntil = 0;
    e.infected.state = 'chase';
    if (arena.id === 'monkey' && arenaBoss(e)!.slot === def.count - 1) {
      e.health.current = e.health.max = def.hp * 2;
      e.combat!.radius = 0.42;
    }
  }
  update(): void {
    if (!this.mission.state.states.breached) return;
    this.updateGates();
    const w = this.w,
      player = w.entities.get(1)!;
    for (const arena of this.state) updateArena(this, arena, w, player);
  }
  /** Finite, physical animal-contact leg. Ordinary damage/grab interruption still owns its failure. */
  controlCarrier(e: EntitySnapshot): boolean {
    const b = e.infected!,
      target = this.w.entities.get(carrierTarget(e) ?? 0);
    if (!target?.civilian || target.health.current <= 0 || target.infection) {
      clearCarrierTarget(e);
      return false;
    }
    if (e.emerging) return false;
    b.state = 'chase';
    e.combat!.attacking = false;
    // Every carrier must be able to complete its physical approach. The
    // arena's primary carrier is also checked by update(), but additional
    // paddock attackers use this shared control path alone.
    if (
      dist(e.transform, target.transform) < 1.8 &&
      target.civilian.state !== 'grabbed' &&
      this.w.systems.combat!.query.visible(e.transform, target.transform, target.id)
    ) {
      this.w.systems.npcs!.civilians.outbreak!.grab(target, e);
      return true;
    }
    walkNpc(this.w, e, target.transform, 4.8, b, 0.8, 48000, undefined, { routed: true });
    return true;
  }
  /** Intent runs in the normal infected phase; static sweeps and Damage remain authoritative. */
  control(e: EntitySnapshot): boolean {
    const boss = arenaBoss(e);
    if (!boss) return false;
    const w = this.w,
      arena = this.state.find(a => a.id === boss.arena)!;
    const def = l8BossArenas.find(a => a.id === boss.arena)!,
      p = w.entities.get(1)!,
      b = e.infected!;
    const roofHarasser = arena.id === 'monkey' && (boss.slot === 2 || boss.slot === 5);
    const c: BossTick = { boss, w, arena, def, p, b, roofHarasser };
    return controlLaneAndRoof(this, e, c) ?? controlStaging(this, e, c) ?? controlFight(this, e, c);
  }
  announce(text: string): void {
    this.mission.state.subtitle = { id: 'L8.arena', text, until: this.w.tick + 300 };
  }
  signal(arena: L8ArenaState, name: string): void {
    this.w.events.emit({ type: 'mission.signal', tick: this.w.tick, name: `l8.arena.${arena.id}.${name}` });
  }
  statusText(): string | null {
    const p = this.w.entities.get(1)!.transform;
    const arena = this.state.find(a => a.phase > 0 && a.phase < 3 && dist(p, l8BossArenas.find(d => d.id === a.id)!.centre) < 32);
    if (!arena) return null;
    const name = l8BossArenas.find(d => d.id === arena.id)!.name;
    if (arena.id === 'flamingo' && arena.phase === 2) {
      const remaining = arena.ids.filter(id => (this.w.entities.get(id)?.health.current ?? 0) > 0).length;
      return `${name} · Phase 2 · ${remaining} left`;
    }
    return `${name} · Phase ${arena.phase}`;
  }
  swapBlocked(): boolean {
    return this.w.systems.infected!.active.some(
      e => e.health.current > 0 && arenaBoss(e)?.arena === 'monkey' && e.infected!.grabUntil > this.w.tick,
    );
  }
  /** After the seam restored (and rebased) the arenas: stray clocks of the discarded timeline go; a live arena opens with
   * 3 s before the next move (the gorilla used to pound her 0.3 s after the restore). */
  restore(): void {
    this.runtime = freshRuntime();
    this.updateGates();
    for (const a of this.state)
      if (a.phase === 1 || a.phase === 2) {
        a.nextAt = Math.max(a.nextAt, this.w.tick + 180);
        a.graceAt = Math.max(a.graceAt ?? 0, this.w.tick + 180);
      }
  }
}

/** One boss tick's arena, definition, brain and courier (`L8BossArenas.control` steps). */
export type BossTick = {
  boss: L8ArenaBoss;
  w: L8BossArenas['w'];
  arena: L8ArenaState;
  def: (typeof l8BossArenas)[number];
  p: EntitySnapshot;
  b: NonNullable<EntitySnapshot['infected']>;
  roofHarasser: boolean;
};
