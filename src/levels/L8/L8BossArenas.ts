import { phaseOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import {
  l8FlamingoLanding,
  l8PathWalls,
  l8ConnectorGates,
  l8BossArenas,
  l8EncounterGates,
  l8GateClosed,
  l8PlazaGates,
  l8Route,
  l8YardGates,
  l8YardWalls,
  inRect,
  type L8BossId,
} from './data/bosses';
import type { InfectedSpecialMove } from '../../data/infected';
import { propFootprint } from '../../sim/interact/PropSystem';
import { boxContact, type SolidBox } from '../../sim/world/SolidGeometry';
import { Status } from '../../sim/combat/Status';
import { resetResponse } from '../../sim/locomotion/MotionResponse';
import { animalSpine, infectedContactDistance } from '../../sim/ai/CharacterSeparation';
import type { EntitySnapshot } from '../../sim/world/types';
import { tickFields } from '../../core/ticks';
import { actorRadius } from '../../sim/world/SolidRegistry';
import type { Mission } from '../../sim/missions/Mission';
import { requireClearPoint } from '../../sim/missions/kit/placement';
import { dist } from '../../core/maths';
import { l8Of } from './access';
import { dHypot, dAtan2, dCos, dSin } from '../../core/deterministicMath';
import { walkNpc } from '../../sim/npc/walk';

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
  /** The entry gate shuts behind the courier; the group waits outside until the cage clears. */
  armed?: boolean;
  /** First tick the courier stood inside the enclosure while no animal had turned yet. */
  zoneAt?: number;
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
});
/** The last gate state each arena gate announced, and the tick since which a live arena animal has stood outside its
 * shut enclosure (stray clocks of a discarded timeline go with a restore). */
function freshRuntime() {
  return { gateStates: new Map<string, boolean>(), strays: new Map<number, number>() };
}
/** Arena state belongs to the L8 checkpoint seam. Turns retain the original healthy animal's entity ID. */
export class L8BossArenas {
  /** Runtime state outside the checkpoint seam: fresh at construction and on every restore. */
  private runtime = freshRuntime();
  constructor(private readonly mission: Mission) {}
  private get w() {
    return this.mission.world;
  }
  get state(): L8ArenaState[] {
    return l8Of(this.mission)!.state.arenas;
  }
  prepare(): void {
    const w = this.w,
      zoo = l8Of(this.mission)!,
      civilians = w.npcs!.civilians;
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
    const ctx = {
      arenas: this.state,
      sealed: !!l8Of(this.mission)!.state.sealedAt,
      followers: l8Of(this.mission)!
        .followers()
        .map(e => e.transform),
    };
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
      // The solo yard closes behind the courier once the outside party clears
      // the threshold. The east perimeter breach remains available to attackers.
      const entryClosed = yardClosed || (elephant.phase > 0 && elephant.phase < 3 && !!elephant.armed);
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
  /** A landed gorilla hit (any source, thrown props included) gives the courier 2.5 s before its next move. */
  courierHit(sourceId: number): void {
    const house = this.state.find(a => a.id === 'gorilla');
    const from = this.w.entities.get(sourceId)?.infected?.arenaBoss?.arena;
    if (house && from === 'gorilla') house.graceAt = Math.max(house.graceAt ?? 0, this.w.tick + 150);
    // PO 11-30 rebalance (flock, pride and pack now press her): a landed hit still buys her a short beat to answer it, so
    // two animals never land on the same breath (lion 4 s: pounce + pin is the big one; a bird 1.25 s; a monkey 1 s).
    const arena = (from === 'lion' || from === 'flamingo' || from === 'monkey') && this.state.find(a => a.id === from);
    if (arena) arena.graceAt = Math.max(arena.graceAt ?? 0, this.w.tick + (from === 'lion' ? 240 : from === 'flamingo' ? 75 : 60));
  }
  /** PO 2026-11-30 ('the second one attacks when I shoot the first one'): shooting a lion sends its mate at her: a telegraphed
   * flank pounce from behind her facing (the existing hunt), at most every 5 s per lion and never inside the post-hit grace. */
  animalHit(targetId: number, sourceId: number): void {
    const w = this.w,
      boss = w.entities.get(targetId)?.infected?.arenaBoss;
    if (sourceId !== 1 || boss?.arena !== 'lion') return;
    const arena = this.state.find(a => a.id === 'lion')!;
    if (arena.phase < 1 || arena.phase > 2) return;
    const mate = arena.ids
      .map(id => w.entities.get(id))
      .find((v): v is EntitySnapshot => !!v?.infected && v.health.current > 0 && v.id !== targetId);
    const m = mate?.infected?.arenaBoss;
    if (!mate || !m || mate.infected!.specialAttack || m.hunt || mate.infected!.grabUntil > w.tick || w.tick < (m.retaliateAt ?? 0)) return;
    m.retaliateAt = w.tick + 300;
    this.hunt(mate, true);
    mate.infected!.arenaBoss!.hunt!.mate = true;
    this.announce(
      mate.archetype === 'infected.lion'
        ? 'The lion circles behind you — watch your back!'
        : 'The lioness circles behind you — watch your back!',
    );
  }
  /** Called by the shared same-ID turn event before the ordinary infected brain can leave the enclosure. */
  turned(id: number): void {
    const arena = this.state.find(a => a.ids.includes(id)),
      e = this.w.entities.get(id);
    if (!arena || !e?.infected || arena.phase === 3) return;
    const def = l8BossArenas.find(a => a.id === arena.id)!;
    e.health.current = e.health.max = def.hp;
    e.infected.arenaBoss = { arena: arena.id, slot: arena.ids.indexOf(id), engaged: arena.phase > 0, exposedUntil: 0, readyAt: 0 };
    e.combat!.allyResist = 0.1;
    e.infected.grabUntil = 0;
    e.infected.state = 'chase';
    if (arena.id === 'monkey' && e.infected.arenaBoss.slot === def.count - 1) {
      e.health.current = e.health.max = def.hp * 2;
      e.combat!.radius = 0.42;
    }
  }
  update(): void {
    if (!this.mission.state.states.breached) return;
    this.updateGates();
    const w = this.w,
      player = w.entities.get(1)!;
    for (const arena of this.state) this.updateArena(arena, w, player);
  }
  /** One arena tick: the doorway and follower state, the elephant housing, then the cast and the fight. */
  private updateArena(arena: L8ArenaState, w: L8BossArenas['w'], player: EntitySnapshot): void {
    if (arena.phase === 3) return;
    const def = l8BossArenas.find(a => a.id === arena.id)!;
    const previous = this.state[this.state.indexOf(arena) - 1];
    const routeOpen = previous ? previous.phase === 3 : !!l8Of(this.mission)!.state.sealedAt;
    const stage = l8Route.find(r => r.id === arena.id)!,
      inZone = inRect(player.transform, stage.zone);
    // The gorilla house starts the fight only once she is well inside (not from the doorway, where the MG deleted it in 4 s).
    const deep = inZone && (!stage.depth || !stage.entry || dist(player.transform, stage.entry) >= stage.depth);
    const entryGate = stage.entry ?? (arena.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
    const cast = l8Of(this.mission)!.state;
    const followers = [
      ...l8Of(this.mission)!.followers(),
      ...[cast.haleId, cast.reyesId, ...cast.guards]
        .map(id => w.entities.get(id))
        .filter((e): e is EntitySnapshot => !!e && e.health.current > 0 && !e.infected && !e.infection && e.passengerOf === undefined),
    ];
    // A body still standing in the entry doorway counts as inside: shutting the gate on it pushes it back into the cage
    // (c1-fix: the corgi stepping out past the gate line was shoved back in by the closing barrier and stayed trapped).
    const doorway = (e: EntitySnapshot) =>
      !!entryGate &&
      Math.abs(e.transform.x - entryGate.x) <= entryGate.halfX + actorRadius(e) + 0.3 &&
      Math.abs(e.transform.z - entryGate.z) <= entryGate.halfZ + actorRadius(e) + 0.3;
    const inside = (e: EntitySnapshot) => inRect(e.transform, stage.zone) || doorway(e);
    const followersInside =
      followers.some(inside) || [...w.entities.iterate()].some(e => !!e.companion && e.passengerOf === undefined && !e.hidden && inside(e));
    // PO 2026-11-25: "they should all be zombies ... at the moment when the zombie attack starts". Every zoo
    // animal turns with the breach; the fight itself still starts when the courier enters its cage.
    for (const id of arena.ids) {
      const e = w.entities.get(id);
      if (e?.civilian && !e.infection && e.health.current > 0 && e.civilian.state !== 'grabbed')
        w.npcs!.civilians.outbreak!.infect(e, arena.carrier || 1);
    }
    // The elephant has turned at the breach, but the yard encounter waits
    // until the preceding enclosures are clear.
    // PO 2026-11-30 ('The elephant only appears after I went on the yellow circle ... Why is it not there the whole time?'):
    // the turned bull is moved once, at the outbreak (the courier is at the plaza, far out of view), from its west house to the
    // strip pocket behind the yard's breakable north wall (89, 42). It paces and rams there in sight of the whole approach
    // from the gorilla house, and the fight starts from where it stands (no relocation at the engagement).
    if (arena.id === 'elephant' && arena.phase === 0 && !arena.housed) {
      const bull = w.entities.get(arena.ids[0]);
      if (
        bull?.infected &&
        bull.health.current > 0 &&
        !bull.emerging &&
        !bull.infectionRise &&
        dist(player.transform, { x: 89, z: 42 }) > 40 &&
        w.solids.relocate(bull, { x: 89, z: 42, y: 0.7 }, 'l8.elephant-yard-pen', 2)
      ) {
        arena.housed = true;
        bull.infected.path.length = 0;
        bull.infected.goal = -1;
        if (bull.infected.arenaBoss) delete bull.infected.arenaBoss.pace;
      }
    }
    if (arena.id === 'elephant' && !routeOpen) return;
    const ctx = { def, routeOpen, inZone, deep, entryGate, followersInside, doorway };
    const roster = this.arenaCast(arena, w, player, ctx);
    if (!roster) return;
    const { healthy, live } = roster;
    if (!arena.phase) return;
    this.arenaFight(arena, w, ctx, healthy, live);
  }
  /** Carriers walk residents to the animals, the empty-cage clear, and the fight start when the courier is deep inside (null: arena done). */
  private arenaCast(
    arena: L8ArenaState,
    w: L8BossArenas['w'],
    player: EntitySnapshot,
    ctx: {
      def: (typeof l8BossArenas)[number];
      routeOpen: boolean;
      inZone: boolean;
      deep: boolean;
      entryGate: { x: number; z: number; halfX: number; halfZ: number } | undefined;
      followersInside: boolean;
      doorway: (e: EntitySnapshot) => boolean;
    },
  ) {
    const { def, routeOpen, inZone, deep, entryGate, followersInside } = ctx;
    this.observeMotion(arena, player);
    const healthy = arena.ids.map(id => w.entities.get(id)).filter(e => e?.civilian && !e.infection && e.health.current > 0);
    // Residents physically walk from real tunnels to animals; a player can interrupt every grab.
    if (arena.carrier && (w.entities.get(arena.carrier)?.health.current ?? 0) <= 0) {
      arena.carrier = 0;
      arena.carrierRetryAt = w.tick + 300;
    }
    if (!arena.carrier && healthy.length && w.tick >= (arena.carrierRetryAt ?? 0) && (routeOpen || arena.id === 'flamingo'))
      arena.carrier =
        arena.id === 'flamingo' && !l8Of(this.mission)!.state.animalBiteStarted
          ? 0
          : arena.id === 'flamingo' && (w.entities.get(l8Of(this.mission)!.state.animalInterceptionId)?.health.current ?? 0) > 0
            ? l8Of(this.mission)!.state.animalInterceptionId
            : l8Of(this.mission)!.arenaCarrier(healthy[0]!.id);
    const carrier = w.entities.get(arena.carrier),
      victim = healthy[0];
    if (carrier?.infected && carrier.health.current > 0 && !carrier.emerging && victim) {
      if (carrier.infected.arenaCarrier !== victim.id) {
        w.infected!.pursueTarget(carrier.id, victim.id);
        carrier.infected.arenaCarrier = victim.id;
      }
      if (dist(carrier.transform, victim.transform) < 1.8 && victim.civilian!.state !== 'grabbed')
        w.npcs!.civilians.outbreak!.grab(victim, carrier);
    }
    const live = arena.ids.map(id => w.entities.get(id)).filter((e): e is EntitySnapshot => !!e?.infected && e.health.current > 0);
    if (arena.id === 'elephant' && arena.phase === 1) {
      const elephant = w.entities.get(arena.ids[0]);
      if (elephant?.emerging && w.tick - arena.startedAt >= 60) elephant.emerging = false;
    }
    if (arena.phase === 0 && arena.ids.every(id => (w.entities.get(id)?.health.current ?? 0) <= 0)) {
      arena.phase = 3;
      arena.endedAt = w.tick;
      this.signal(arena, 'cleared');
      this.cleared(arena);
      return null;
    }
    // The fight starts when the courier steps into the enclosure (the next one on the route), never from a distance. An animal that no
    // tunnel runner could reach through the closed gates turns the moment the courier is among them.
    if (
      arena.phase === 0 &&
      routeOpen &&
      deep &&
      !followersInside &&
      !live.length &&
      !arena.ids.some(id => !!w.entities.get(id)?.infection) &&
      healthy.length
    ) {
      arena.zoneAt ??= w.tick;
      if (w.tick - arena.zoneAt >= 150) for (const e of healthy) w.npcs!.civilians.outbreak!.infect(e!, arena.carrier || 1);
    }
    // Finish any visible first infection before the flock fight begins; a
    // later bird turns without a collapse/rise once the encounter is active.
    const flockTurning = arena.id === 'flamingo' && arena.ids.some(id => !!w.entities.get(id)?.infection);
    if (arena.phase === 0 && routeOpen && live.length && deep && !followersInside && !flockTurning && !l8Of(this.mission)!.protecting())
      this.engageArena(arena, w, player, def, live);
    if (
      arena.phase > 0 &&
      !arena.armed &&
      !followersInside &&
      inZone &&
      entryGate &&
      dHypot(player.transform.x - entryGate.x, player.transform.z - entryGate.z) >= 5
    )
      arena.armed = true;
    return { healthy, live };
  }
  /** The fight starts: phase one, the gorilla's opening charge, the elephant's yard breach (and a field kit for a hurt courier), the checkpoint. */
  private engageArena(
    arena: L8ArenaState,
    w: L8BossArenas['w'],
    player: EntitySnapshot,
    def: (typeof l8BossArenas)[number],
    live: EntitySnapshot[],
  ): void {
    arena.phase = 1;
    arena.startedAt = w.tick;
    arena.nextAt = w.tick + 90;
    arena.armed = false;
    // The gorilla opens with a charge-and-pound (cycle 3), not a roar from across the house.
    if (arena.id === 'gorilla') {
      arena.cycle = 2;
      arena.nextAt = w.tick + 20;
    }
    if (arena.id === 'elephant') {
      // The old elephant breaks into the vehicle yard for the final stand;
      // preserve the turned animal's entity and health for the whole fight.
      const elephant = live[0]!;
      const breached =
        dist(elephant.transform, { x: 89, z: 42 }) <= 8 ||
        w.solids.relocate(elephant, { x: 89, z: 42, y: 0.7 }, 'l8.elephant-wall-breach', 2);
      if (breached) {
        elephant.emerging = true;
        elephant.infected!.path.length = 0;
        elephant.infected!.goal = -1;
        // PO 2026-11-30: the housed bull breaks out of its pocket through the yard's north wall (88, 46) into the open yard, so the
        // fight is in the yard, not in the entry strip beside her (browser: the strip start cost 5 deaths in 150 s).
        const target = arena.housed ? { x: 88, z: 51 } : player.transform,
          dx = target.x - elephant.transform.x,
          dz = target.z - elephant.transform.z,
          d = dHypot(dx, dz) || 1;
        elephant.transform.yaw = -dAtan2(dz, dx);
        // L8-11 (probe: this opening charge hit her 1.2 s after the engagement, 70 HP, while the camera was on Hale's cinematic):
        // the wall breach is a story beat. It stops 3 m short of her and never damages her; the fight starts 4 s after it lands.
        this.start(elephant, 'elephant.charge', 60, arena.housed ? d : Math.max(0, d - 3), 1.75, { x: dx / d, z: dz / d });
        arena.openingAttack = elephant.infected!.specialAttack!.attackId;
        arena.nextAt = w.tick + 360;
        arena.graceAt = Math.max(arena.graceAt ?? 0, w.tick + 300);
        // L8-11 rest beat (high browser run: she reached the yard at 32 HP after the gorilla, the first swipe killed her 5.6 s in;
        // resting heals 2 HP/s, walking a third of that, and the real-input route enters the yard from the west, not along the
        // service lane): a hurt courier finds a field kit at her feet as the finale opens (collected through the pickup system).
        if (player.health.current > 0 && player.health.current < player.health.max * 0.7)
          w.pickups!.spawn('medkit', { x: player.transform.x, z: player.transform.z });
      }
    }
    for (const e of live) e.infected!.arenaBoss!.engaged = !(arena.id === 'monkey' && e.infected!.arenaBoss!.slot === 6);
    // Capture the committed encounter so restore does not recapture a dirty rack.
    this.mission.checkpoint(`arena-${arena.id}`, def.entry);
    this.announce(`${def.name}: ${def.counter}`);
    this.signal(arena, 'engaged');
  }
  /** The armed fight: strays returned through the entry gate, the HP ledger, phase two and the clear. */
  private arenaFight(
    arena: L8ArenaState,
    w: L8BossArenas['w'],
    ctx: {
      def: (typeof l8BossArenas)[number];
      routeOpen: boolean;
      inZone: boolean;
      deep: boolean;
      entryGate: { x: number; z: number; halfX: number; halfZ: number } | undefined;
      followersInside: boolean;
      doorway: (e: EntitySnapshot) => boolean;
    },
    healthy: (EntitySnapshot | undefined)[],
    live: EntitySnapshot[],
  ): void {
    const { def, entryGate, doorway } = ctx;
    // Any authored animals that have not yet turned still belong to the
    // fixed encounter; make them hostile rather than opening around them.
    for (const e of healthy) w.npcs!.civilians.outbreak!.infect(e!, arena.carrier || 1);
    // L8-11 (high browser run, P1 'Stuck 120 s on Kill zebras 3/4'): a retry respawns her in the entry doorway with the gate
    // open until she is 5 m in; a zebra that chased her out through it was then shut outside, unseen and unreachable. An animal
    // that stays outside its armed enclosure for 2 s is returned just inside the entry gate.
    // (Not the monkeys: their leader waits in its house west of the primate gate until phase 2.)
    if (arena.armed && entryGate && arena.id !== 'monkey' && arena.id !== 'flamingo')
      for (const e of live) {
        // Outside = across the entry gate's fence line from the enclosure centre, near the gate (the zone is inset, and the zebra
        // stampede lanes run along its edges, so the zone rectangle itself is not the fence).
        const across =
          entryGate.halfX < entryGate.halfZ
            ? Math.sign(e.transform.x - entryGate.x) !== Math.sign(def.centre.x - entryGate.x)
            : Math.sign(e.transform.z - entryGate.z) !== Math.sign(def.centre.z - entryGate.z);
        if (!across || dist(e.transform, entryGate) > 14 || doorway(e) || e.infected!.specialAttack) {
          this.runtime.strays.delete(e.id);
          continue;
        }
        const since = this.runtime.strays.get(e.id) ?? w.tick;
        this.runtime.strays.set(e.id, since);
        if (w.tick - since < 120) continue;
        const dx = def.centre.x - entryGate.x,
          dz = def.centre.z - entryGate.z,
          d = dHypot(dx, dz) || 1;
        if (w.solids.relocate(e, { x: entryGate.x + (dx / d) * 4, z: entryGate.z + (dz / d) * 4, y: e.transform.y }, 'l8.arena-stray', 3)) {
          e.infected!.path.length = 0;
          e.infected!.goal = -1;
          this.runtime.strays.delete(e.id);
        }
      }
    const pendingTurns = arena.ids.some(id => {
      const e = w.entities.get(id);
      return !!e?.infection || e?.civilian?.state === 'grabbed';
    });
    const total = arena.ids.reduce((hp, id) => {
      const e = w.entities.get(id);
      return hp + (e?.civilian && e.health.current > 0 ? def.hp : Math.max(0, e?.health.current ?? 0));
    }, 0);
    const halfDown =
      arena.ids.filter(id => {
        const e = w.entities.get(id);
        return e?.infected && e.health.current <= 0;
      }).length >= Math.ceil(def.count / 2);
    const secondPhase =
      arena.id === 'lion'
        ? halfDown
        : arena.id === 'elephant'
          ? total <= def.hp / 2
          : ['flamingo', 'zebra', 'monkey'].includes(arena.id)
            ? halfDown
            : total <= (def.hp * def.count) / 2;
    if (arena.phase === 1 && secondPhase) {
      arena.phase = 2;
      if (arena.id === 'monkey') this.announce('The leader is coming out — clear the whole pack!');
      if (arena.id === 'elephant') this.announce('The elephant is enraged — faster charges!');
      if (arena.id !== 'elephant') arena.nextAt = Math.min(arena.nextAt, w.tick + 60);
      this.signal(arena, 'phase-2');
    }
    if (!pendingTurns && arena.ids.every(id => (w.entities.get(id)?.health.current ?? 0) <= 0)) {
      arena.phase = 3;
      arena.endedAt = w.tick;
      const carrier = w.entities.get(arena.carrier);
      if (carrier?.infected) delete carrier.infected.arenaCarrier;
      arena.carrier = 0;
      for (const e of live) {
        w.infected!.cancelSpecial(e.id);
        e.infected!.arenaBoss!.engaged = false;
        e.infected!.state = 'scatter';
        e.infected!.arenaBoss!.scattered = true;
      }
      this.signal(arena, 'cleared');
      this.cleared(arena);
    }
  }
  /** The exit (and the next entry) open at once; the restore point sits in the exit gate and a keeper line names the way on. */
  private cleared(arena: L8ArenaState): void {
    this.updateGates();
    for (const follower of l8Of(this.mission)!.followers()) {
      if (follower.civilian?.survivor) delete follower.civilian.survivor.arenaWait;
      const ally = follower.civilian?.ally;
      if (ally?.arenaWait) {
        delete ally.arenaWait;
        ally.post = null;
        ally.run = null;
        ally.hold = false;
      }
    }
    const stage = l8Route.find(r => r.id === arena.id)!;
    if (!stage.exit) return;
    this.mission.checkpoint(`cleared-${arena.id}`, { x: stage.exit.x, z: stage.exit.z });
    const next = l8Route[l8Route.findIndex(r => r.id === arena.id) + 1];
    if (next) this.mission.radio(next.clearedLine);
  }
  /** Finite, physical animal-contact leg. Ordinary damage/grab interruption still owns its failure. */
  controlCarrier(e: EntitySnapshot): boolean {
    const b = e.infected!,
      target = this.w.entities.get(b.arenaCarrier ?? 0);
    if (!target?.civilian || target.health.current <= 0 || target.infection) {
      delete b.arenaCarrier;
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
      this.w.combat!.query.visible(e.transform, target.transform, target.id)
    ) {
      this.w.npcs!.civilians.outbreak!.grab(target, e);
      return true;
    }
    walkNpc(this.w, e, target.transform, 4.8, b, 0.8, 48000, undefined, { routed: true });
    return true;
  }
  /** Intent runs in the normal infected phase; static sweeps and Damage remain authoritative. */
  control(e: EntitySnapshot): boolean {
    const boss = e.infected?.arenaBoss;
    if (!boss) return false;
    const w = this.w,
      arena = this.state.find(a => a.id === boss.arena)!;
    const def = l8BossArenas.find(a => a.id === boss.arena)!,
      p = w.entities.get(1)!,
      b = e.infected!;
    const roofHarasser = arena.id === 'monkey' && (boss.slot === 2 || boss.slot === 5);
    const c: BossTick = { boss, w, arena, def, p, b, roofHarasser };
    return this.controlLaneAndRoof(e, c) ?? this.controlStaging(e, c) ?? this.controlFight(e, c);
  }
  /** From the engaged flag on: the fight steps in order; the first one that decides ends the tick. */
  private controlFight(e: EntitySnapshot, c: BossTick): boolean {
    const { boss, arena, p } = c;
    boss.engaged = arena.phase !== 3 && !(arena.id === 'monkey' && boss.slot === 6 && arena.phase < 2);
    if (p.health.current <= 0 || arena.phase === 3) return true;
    return (
      this.controlEngaged(e, c) ??
      this.controlRecovery(e, c) ??
      this.controlApproach(e, c) ??
      this.controlScavenge(e, c) ??
      this.controlLead(e, c)
    );
  }
  /** The zebra lane outside the stage and the monkey roof harassers. */
  private controlLaneAndRoof(e: EntitySnapshot, c: BossTick): boolean | undefined {
    const { boss, w, arena, def, p, b, roofHarasser } = c;
    if (arena.id === 'zebra' && arena.phase > 0 && arena.phase < 3) {
      const stage = l8Route.find(r => r.id === 'zebra')!;
      if (!inRect(p.transform, stage.zone)) {
        // A courier who backs out of the paddock cannot be the target of a
        // fence-side staging line. Drop that lane and return the herd to its
        // spaced home positions until she re-enters.
        arena.lane = undefined;
        if (b.specialAttack) w.infected!.cancelSpecial(e.id);
        const slot = boss.slot - (def.count - 1) / 2;
        this.walk(e, { x: def.centre.x + slot * 4, z: def.centre.z }, 2);
        return true;
      }
    }
    if (roofHarasser) {
      const inArena = dist(p.transform, def.centre) <= def.radius;
      if (arena.phase > 0 && arena.phase < 3 && inArena && !boss.roof && !boss.traversal && !boss.scattered && w.tick >= boss.readyAt)
        this.traverse(e, { x: -12, y: 4.8, z: boss.slot === 2 ? 12.5 : 15.5 }, true);
      if ((!inArena || boss.scattered) && (boss.roof || boss.traversal?.roof) && (!boss.traversal || boss.traversal.roof)) {
        w.infected!.cancelSpecial(e.id);
        this.traverse(e, { x: -6, y: 0.7, z: 14 }, false);
      }
      if (boss.traversal) {
        this.traverseStep(e);
        return true;
      }
      if (boss.roof) {
        if (b.specialAttack) this.advanceMove(e, arena);
        else if (arena.phase > 0 && arena.phase < 3 && w.tick >= boss.readyAt) {
          if (w.infected!.props.nearestObject(e, 3)) {
            this.start(e, 'monkey.debris', 48, 0, 1.2);
            boss.readyAt = w.tick + 120;
          } else {
            this.traverse(e, { x: -6, y: 0.7, z: 14 }, false);
            boss.readyAt = w.tick + 360;
          }
        }
        return true;
      }
    }
    return undefined;
  }
  /** Gorilla traversal and ledge throws, scattered retreat and the pre-fight phase (orbit, victims, the elephant hold). */
  private controlStaging(e: EntitySnapshot, c: BossTick): boolean | undefined {
    const { boss, w, arena, def, b } = c;
    if (arena.id === 'gorilla' && boss.traversal) {
      this.traverseStep(e);
      return true;
    }
    if (arena.id === 'gorilla' && boss.ledgeThrow) {
      // The rock shelf top is at y=3; place the body's centre above it,
      // matching the .7 m centre height used on the arena floor.
      if (!boss.roof) {
        this.traverse(e, { x: 69, y: 3.7, z: -25 }, true);
        return true;
      }
      if (b.specialAttack) {
        this.advanceMove(e, arena);
        return true;
      }
      if (boss.barrage && !boss.scavengeId) this.scavenge(e);
      if (!boss.barrage && !boss.scavengeId && !b.specialAttack) {
        boss.ledgeThrow = false;
        // L8-11 (ledge is a short telegraphed phase, not a siege): after its throws the gorilla comes down and stays on the floor,
        // where she can hit it, for at least 10 s (plus the 1.5 s descent) before it may climb again.
        arena.ledgeAt = w.tick + 90 + 600;
        this.traverse(e, { x: 65, y: 0.7, z: -28 }, false);
        return true;
      }
      // Continue into the shared scavenge and throw handling below.
    }
    if (boss.scattered) {
      this.walk(e, { x: def.centre.x + 10, z: def.centre.z - 8 }, 6);
      return true;
    }
    if (!arena.phase) {
      const victim = arena.ids.map(id => w.entities.get(id)).find(v => v?.civilian && !v.infection && v.health.current > 0);
      if (arena.id === 'zebra') {
        // Keep converted zebras grazing in a spaced home line even while a
        // tunnel carrier is turning the rest of the herd.
        const slot = boss.slot - (def.count - 1) / 2;
        this.walk(e, { x: def.centre.x + slot * 4, z: def.centre.z }, 2);
      } else if (victim) {
        this.walk(e, victim.transform, 3);
        if (dist(e.transform, victim.transform) < 1.8 && victim.civilian!.state !== 'grabbed') w.npcs!.civilians.outbreak!.grab(victim, e);
      } else if (arena.id === 'elephant') {
        // r32 (PO "This guy is not doing anything"): a bull that turned before his finale paces his fence line
        // and rams it every few seconds instead of standing idle; his bar stays hidden until the fight engages.
        const home = (boss.pace ??= { x: e.transform.x, z: e.transform.z }),
          leg = Math.floor(w.tick / 210) % 3;
        if (leg === 2 && !b.specialAttack) {
          if (w.tick % 210 === 0) this.start(e, 'elephant.swipe', 42, 0, 0);
          else this.walk(e, home, 2);
        } else if (b.specialAttack) this.advanceMove(e, arena);
        else this.walk(e, { x: home.x + (leg ? 3.5 : -3.5), z: home.z }, 2.6);
      } else this.orbit(e, arena, def.centre, 2);
      return true;
    }
    return undefined;
  }
  /** Stall recovery, the monkey leader entry, grabs, lion exposure, the chest-beat interrupt and moves in progress. */
  private controlEngaged(e: EntitySnapshot, c: BossTick): boolean | undefined {
    const { boss, w, arena, def, p, b } = c;
    if (arena.id === 'zebra' || arena.id === 'elephant') {
      const progress = boss.motionProgress;
      if (!progress || b.specialAttack || dist(e.transform, progress) > 0.02) boss.motionProgress = { ...e.transform, at: w.tick };
      else if (w.tick - progress.at >= 90 && w.tick >= (arena.id === 'elephant' ? (arena.graceAt ?? 0) : 0)) {
        // A blocked fence approach becomes a new, visible charge at the courier.
        // Never leave a large animal waiting indefinitely for its navigation goal.
        this.start(
          e,
          arena.id === 'elephant' ? 'elephant.charge' : 'zebra.stampede',
          60,
          arena.id === 'elephant' ? 44 : 36,
          arena.id === 'elephant' ? 1.75 : 0.9,
        );
        boss.motionProgress = { ...e.transform, at: w.tick };
        return true;
      }
    }

    if (arena.id === 'monkey' && boss.slot === def.count - 1 && arena.phase < 2) {
      this.walk(e, { x: -22, z: 14 }, 3.5);
      return true;
    }
    if (arena.id === 'monkey' && boss.slot === 6 && arena.phase === 2 && !boss.leaderEntered) {
      this.walk(e, { x: -6, z: 14 }, 6);
      if (dist(e.transform, { x: -6, z: 14 }) < 1) boss.leaderEntered = true;
      else return true;
    }
    if (b.grabUntil > w.tick) {
      if (((boss.shakeHits ?? 0) > 0 && arena.id === 'monkey') || (arena.id === 'lion' && b.grabHits >= 2)) {
        b.grabUntil = 0;
        arena.counters++;
        this.recover(e, 120);
      } else {
        if (
          (arena.id === 'monkey' || arena.id === 'lion') &&
          w.tick >= b.grabNextTick &&
          dist(e.transform, p.transform) < 1.8 &&
          w.combat!.query.visible(e.transform, p.transform)
        ) {
          b.grabNextTick = w.tick + 30;
          const attackId = w.infected!.arenaAttackId();
          const lion = arena.id === 'lion';
          const amount = w.combat!.damage.apply({
            sourceId: e.id,
            targetId: 1,
            attackId,
            actionId: lion ? 'infected.lion.bite' : 'infected.monkey.grab',
            origin: e.transform,
            direction: { x: b.dx, z: b.dz },
            base: lion ? 28 : 20,
            multiplier: 1,
            type: 'melee',
            knockback: 0,
            stagger: 0,
          });
          w.events.emit({
            type: 'infected.attack',
            tick: w.tick,
            sourceId: e.id,
            targetId: 1,
            attackId,
            special: lion ? 'lion.bite' : 'monkey.grab',
            amount,
          });
        }
        this.walk(e, p.transform, 2);
        return true;
      }
    }
    if (arena.id === 'lion' && w.tick < boss.exposedUntil && !b.specialAttack) return true;
    if (
      b.specialAttack?.move === 'gorilla.roar' &&
      b.specialAttack.stage === 'telegraph' &&
      boss.displayHp !== undefined &&
      e.health.current < boss.displayHp
    ) {
      arena.counters++;
      boss.enraged = false;
      this.recover(e, 150);
      this.announce('Chest beat interrupted — punish the stagger!');
      return true;
    }
    if (b.specialAttack) {
      this.advanceMove(e, arena);
      return true;
    }
    return undefined;
  }
  /** Gorilla cover and grace, the lion bite, Hale's key beat, stuns, readiness and follow-up throws. */
  private controlRecovery(e: EntitySnapshot, c: BossTick): boolean | undefined {
    const { boss, w, arena, p } = c;
    if (arena.id === 'gorilla' && this.gorillaCover(e, arena, p)) return true;
    // After a gorilla hit lands she gets 2.5 s before its next move starts (probe: throw then pound 1.5 s later, two pounds
    // 1.7 s apart, three ledge throws at 1.7 s; 3 low deaths). It prowls (or holds its shelf) meanwhile.
    if (arena.id === 'gorilla' && w.tick < (arena.graceAt ?? 0)) {
      if (!boss.roof) this.orbit(e, arena, p.transform, 3);
      return true;
    }
    if (arena.id === 'lion' && dist(e.transform, p.transform) <= 2.8 && w.tick >= boss.readyAt && w.tick >= (arena.graceAt ?? 0)) {
      this.start(e, 'lion.swipe', 24, 0, 2.8);
      boss.readyAt = w.tick + 210;
      return true;
    }
    // Hale's key beat can only fire in the first 30 ticks (LevelEightZoo); after that this opening loop re-charged her every
    // ~4 s with no cooldown whenever Hale was absent or far, so it is limited to that window.
    if (arena.id === 'elephant' && !this.mission.state.states['hale-keys'] && w.tick - arena.startedAt < 30) {
      const d = dist(e.transform, p.transform);
      // Hale remains with the survivor group outside the yard; the elephant
      // commits its opening breach charge toward the courier inside.
      if (d > 10) this.walk(e, p.transform, 6);
      else
        this.start(e, 'elephant.charge', 54, d + 1, 1.75, {
          x: (p.transform.x - e.transform.x) / (d || 1),
          z: (p.transform.z - e.transform.z) / (d || 1),
        });
      return true;
    }
    if (Status.stunned(e, w.tick)) return true;
    if (w.tick < boss.readyAt) {
      if (arena.id === 'elephant') this.walk(e, this.predict(e, 0.8, arena), 5);
      else this.orbit(e, arena, p.transform, 3);
      return true;
    }
    if (boss.followUpThrow) {
      delete boss.followUpThrow;
      this.scavenge(e);
    }
    return undefined;
  }
  /** An approach run and the hunt toward the courier. */
  private controlApproach(e: EntitySnapshot, c: BossTick): boolean | undefined {
    const { boss, w, arena, p, b } = c;
    if (boss.approach) {
      const move = boss.approach,
        radius = move === 'gorilla.roar' ? 8 : 5;
      const gap = dist(e.transform, p.transform);
      if (gap > radius - 0.8) {
        // r39-markers (r38-vqa P2-4: 'the gorilla stayed 4.3 m away in chase for 3 min, the courier in the NE corner with her group between
        // them'): the walk to striking range is blocked by the group, so it never arrived and never struck. When it has not moved for 1.5 s
        // it strikes from where it stands if the area reaches her (the pound/roar radius, plus its 2 m body reach), and otherwise throws
        // a prop over the group (the barrage cycle); with nothing to throw it pounds regardless, so the fight always advances.
        const stuck = boss.approachProgress;
        if (!stuck || dist(e.transform, stuck) > 0.25) boss.approachProgress = { x: e.transform.x, z: e.transform.z, at: w.tick };
        else if (w.tick - stuck.at >= 90) {
          delete boss.approachProgress;
          b.path.length = 0;
          b.goal = -1;
          if (
            arena.id === 'gorilla' &&
            w.solids.sweep(
              e,
              { x: (p.transform.x - e.transform.x) / (gap || 1), z: (p.transform.z - e.transform.z) / (gap || 1) },
              2,
              e.combat!.radius,
              false,
              false,
            ) < 0.3 &&
            this.unwedge(e, p.transform)
          )
            return true;
          if (gap <= radius + 2) {
            delete boss.approach;
            this.start(e, move, 40, 0, radius + 2);
            return true;
          }
          delete boss.approach;
          if (w.infected!.props.nearestObject(e, 25, true)) {
            boss.barrage = 3;
            this.scavenge(e);
          } else this.start(e, move, 40, 0, radius);
          return true;
        }
        this.walk(e, this.predict(e, 0.8, arena), arena.id === 'gorilla' ? 8.5 : arena.phase === 2 ? 6.5 : 5.5);
        return true;
      }
      delete boss.approachProgress;
      delete boss.approach;
      this.start(e, move, arena.id === 'gorilla' && move === 'gorilla.pound' ? 42 : 60, 0, radius);
      return true;
    }
    if (boss.hunt) {
      const hunt = boss.hunt;
      const sprint = arena.phase === 2 ? 8 : 6.72;
      if (dist(e.transform, hunt) > 1.2 && w.tick < hunt.until) {
        this.walk(e, hunt, hunt.flank || arena.phase === 2 ? sprint : 3.2);
        return true;
      }
      if (dist(e.transform, p.transform) > 9) {
        hunt.until = w.tick;
        this.walk(e, p.transform, sprint);
        return true;
      }
      const dx = p.transform.x - e.transform.x,
        dz = p.transform.z - e.transform.z,
        gap = dHypot(dx, dz) || 1;
      const run = Math.max(0, gap - infectedContactDistance(e.combat!.radius) - (animalSpine[e.archetype ?? ''] ?? 0));
      // Cover is useful while stalking, but a leap cannot pass through a jersey
      // barrier. Navigate around it before committing the visible windup.
      if (w.solids.sweep(e, { x: dx / gap, z: dz / gap }, run, e.combat!.radius, false, false) + 0.05 < run) {
        this.walk(e, p.transform, sprint);
        return true;
      }
      if (w.tick < (arena.graceAt ?? 0)) {
        this.walk(e, hunt, 3.2);
        return true;
      }
      // A mate's retaliation leap is a lighter, telegraphed rake (40 HP, short knockdown, no pin): pressure, not an execution.
      boss.mateLunge = !!hunt.mate;
      delete boss.hunt;
      this.start(e, hunt.flank ? 'lion.flank' : 'lion.pounce', 36, 8, 1);
      return true;
    }
    return undefined;
  }
  /** Gorilla scavenging for throwables and smash targets. */
  private controlScavenge(e: EntitySnapshot, c: BossTick): boolean | undefined {
    const { boss, w, arena, p, b } = c;
    if (arena.id === 'gorilla' && boss.barrage && !boss.scavengeId) this.scavenge(e);
    if (boss.scavengeId) {
      if (arena.id === 'gorilla' || arena.id === 'monkey') {
        const progress = boss.scavengeProgress;
        if (!progress || dist(e.transform, progress) > 0.25) boss.scavengeProgress = { x: e.transform.x, z: e.transform.z, at: w.tick };
        else if (w.tick - progress.at >= 120) {
          // A displaced prop can leave a locally blocked route. Resume the fight
          // rather than spending the whole phase trying to walk through cover.
          delete boss.scavengeId;
          delete boss.scavengeProgress;
          boss.barrage = 0;
          b.path.length = 0;
          b.goal = -1;
          if (arena.id === 'gorilla') {
            this.unwedge(e, p.transform);
            boss.approach = 'gorilla.pound';
          } else this.start(e, 'monkey.grab', 48, 10, 0.8);
          return true;
        }
      }
      const object = w.entities.get(boss.scavengeId),
        prop = w.props?.items.find(p => p.entityId === boss.scavengeId);
      const pose = prop?.body.translation() ?? object?.transform;
      if (!pose) {
        delete boss.scavengeId;
        delete boss.scavengeProgress;
      } else if (dist(e.transform, pose) > 2.4) {
        this.walk(e, pose, arena.phase === 2 ? 5.5 : 4);
        return true;
      } else {
        delete boss.scavengeId;
        delete boss.scavengeProgress;
        this.start(e, arena.id === 'monkey' ? 'monkey.debris' : 'gorilla.grab-throw', arena.phase === 2 ? 36 : 48, 0, 1);
        return true;
      }
    }
    if (boss.smashId) {
      const object = w.destruction?.objects.find(o => o.id === boss.smashId);
      if (!object || object.state.collapsed) delete boss.smashId;
      else {
        const pose = w.destruction!.pose(object).p,
          at = { x: pose[0], z: pose[2] };
        if (dist(e.transform, at) > 1.6) {
          this.walk(e, at, 5);
          return true;
        }
        this.start(e, 'gorilla.pound', 60, 0, 5);
        return true;
      }
    }
    return undefined;
  }
  /** Zebra kicks and lane staging, then the herd lead's next move toward the courier. */
  private controlLead(e: EntitySnapshot, c: BossTick): boolean {
    const { boss, w, arena, def, p } = c;
    // PO 2026-11-25: "they're not attacking me. I can just stay there and do nothing." Between stampedes a zebra closes in and
    // kicks (the move turns its rear to her; 36-tick windup to dodge) instead of needing her to stand exactly behind it.
    // L8-11 (PO: 'the player must have a fair chance'): each zebra kept its own 4 s kick timer, so the herd chained four kicks
    // in 4 s (100 HP, stand-and-shoot probe death at 9 m). The herd now kicks one at a time, at least 4 s apart (as one zebra did).
    if (arena.id === 'zebra' && dist(e.transform, p.transform) < 2.4 && w.tick >= boss.readyAt && w.tick >= (arena.graceAt ?? 0)) {
      this.start(e, 'zebra.kick', 36, 0, 2);
      boss.readyAt = w.tick + 240;
      arena.graceAt = w.tick + 240;
      return true;
    }
    if (arena.id === 'zebra' && arena.lane?.staging) {
      const lane = arena.lane;
      const aim = this.predict(e, 1 + Math.abs(p.transform.z - (lane.side === 1 ? 16 : 48)) / 15, arena);
      lane.x = Math.max(46, Math.min(74, aim.x));
      const goal = { x: lane.x + (boss.slot - 1.5) * 0.95, z: lane.side === 1 ? 16 : 48 };
      this.walk(e, goal, 7);
      const members = arena.ids.map(id => w.entities.get(id)).filter((v): v is EntitySnapshot => !!v?.infected && v.health.current > 0);
      const ready = members.every(v => !v.infected!.specialAttack && w.tick >= v.infected!.arenaBoss!.readyAt);
      const aligned = members.every(v => dist(v.transform, { x: lane.x + (v.infected!.arenaBoss!.slot - 1.5) * 0.95, z: goal.z }) < 1.6);
      // A straggler at a fence must not leave the rest of the herd waiting.
      if ((ready && aligned) || w.tick - (lane.startedAt ?? w.tick) >= 90) {
        lane.staging = false;
        arena.nextAt = w.tick + (arena.phase === 2 ? 360 : 480);
        for (const member of members) this.start(member, 'zebra.stampede', 60, 36, 0.9, { x: 0, z: lane.side });
      }
      return true;
    }
    const lead =
      arena.ids.find(id => {
        const member = w.entities.get(id);
        return member && member.health.current > 0 && !member.infected?.arenaBoss?.roof && !member.infected?.arenaBoss?.traversal;
      }) === e.id;
    // The flock stays home until the courier comes (it used to chase her to the plaza, where the soldiers shot it before its title showed).
    if (arena.id === 'flamingo' && dist(p.transform, def.centre) > def.radius + 12) {
      this.orbit(e, arena, def.centre, 5);
      return true;
    }
    if (lead && w.tick >= arena.nextAt && (arena.id !== 'elephant' || w.tick >= (arena.graceAt ?? 0))) {
      arena.cycle++;
      arena.nextAt =
        w.tick +
        (arena.id === 'elephant'
          ? arena.phase === 2
            ? 330
            : 450
          : arena.id === 'monkey'
            ? arena.phase === 2
              ? 210
              : 300
            : arena.phase === 2
              ? 300
              : 420);
      this.beginCycle(e, arena);
    } else if (arena.id === 'lion' && arena.phase === 2 && boss.slot === 1 && w.tick >= boss.readyAt) {
      this.hunt(e, true);
      boss.readyAt = w.tick + 360;
    } else if (arena.id === 'elephant' && dist(e.transform, p.transform) < 4 && w.tick >= (arena.graceAt ?? 0)) {
      // PO 11-30: up close he alternates the trunk swipe with the reared stomp (leave the ring).
      if (arena.cycle % 2) this.start(e, 'elephant.swipe', 42, 0, 5.5);
      else this.start(e, 'elephant.stomp', 60, 0, 6);
      boss.readyAt = w.tick + 300;
    } else if (arena.id === 'elephant') this.walk(e, this.predict(e, 0.8, arena), 5);
    else if (arena.id === 'flamingo') {
      // PO 2026-11-30 ('Flamingos ... are not really attacking, so I can shoot them one by one'): between the flock's volleys
      // every bird that has landed takes its own telegraphed dive at her (red lane, 0.6 s windup), staggered at least
      // 0.9 s (phase 2: 0.65 s) apart and never inside the 1.25 s after a dive hit her.
      if (
        w.tick >= boss.readyAt &&
        w.tick >= (arena.graceAt ?? 0) &&
        w.tick >= (arena.diveAt ?? 0) &&
        dist(e.transform, p.transform) <= 18 &&
        w.combat!.query.visible(e.transform, p.transform)
      ) {
        this.start(e, 'flamingo.dive', 36, 15, 1.1);
        arena.diveAt = w.tick + (arena.phase === 2 ? 40 : 55);
        boss.readyAt = w.tick + 150;
      } else this.orbit(e, arena, def.centre, 6);
    } else if (arena.id === 'zebra') this.walk(e, p.transform, 7);
    else this.orbit(e, arena, p.transform, 4);
    return true;
  }
  /** r42-arenas (r41-vqa: 'the gorilla is dead in ~7 s to the MG ... and never hits her'). Its HP is untouched; a gorilla that loses >= 90 HP in 1.5 s
   * while she is still more than 6 m away breaks line of sight behind the nearest standing pillar for ~2 s, then comes out at a run with a pound, so a
   * stand-and-spray courier gets the fight on the animal's terms (a cover dance, then claws) instead of deleting it from the doorway. */
  private gorillaCover(e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot): boolean {
    const w = this.w,
      boss = e.infected!.arenaBoss!,
      b = e.infected!;
    const mark = boss.hpMark;
    if (!mark || w.tick - mark.at > 90) boss.hpMark = { hp: e.health.current, at: w.tick };
    const gap = dist(e.transform, p.transform);
    if (boss.cover) {
      const c = boss.cover;
      if (w.tick >= c.until || gap < 3) {
        delete boss.cover;
        boss.coverAt = w.tick + 240;
        boss.approach = 'gorilla.pound';
        boss.hpMark = { hp: e.health.current, at: w.tick };
        return false;
      }
      if (dist(e.transform, c) > 1) {
        this.walk(e, c, 8.5);
        c.hold = w.tick;
        return true;
      }
      c.until = Math.min(c.until, (c.hold ?? w.tick) + 90);
      return true;
    }
    if (arena.phase < 1 || w.tick < (boss.coverAt ?? 0) || gap <= 6 || !mark || mark.hp - e.health.current < 90 || w.tick - mark.at > 90)
      return false;
    // Hide spot: a point beside a standing pillar that the courier's rifle line does not reach (the pillars are thin in x and long in z, so the spot depends on where she stands).
    const spots = (w.destruction?.objects.filter(o => o.id.includes('l8-gorilla-pillar') && !o.state.collapsed) ?? [])
      .flatMap(o =>
        [
          [-2.4, -2.4],
          [-2.4, 0],
          [-2.4, 2.4],
          [2.4, -2.4],
          [2.4, 0],
          [2.4, 2.4],
          [0, -3.2],
          [0, 3.2],
        ].map(([ox, oz]) => ({ x: o.home.p[0] + ox, z: o.home.p[2] + oz })),
      )
      .filter(c => !w.combat!.query.shotVisible(p.transform, { ...c, y: 0.7 }) && dist(c, p.transform) > 5)
      .sort((a, c) => dist(p.transform, a) + 0.3 * dist(e.transform, a) - dist(p.transform, c) - 0.3 * dist(e.transform, c));
    if (!spots.length) {
      boss.coverAt = w.tick + 240;
      return false;
    }
    b.path.length = 0;
    b.goal = -1;
    boss.cover = { ...spots[0], until: w.tick + 240 };
    return true;
  }
  /** Lead uses resolved past movement, including a sustained turn. Changing direction after the cue beats it. */
  private observeMotion(arena: L8ArenaState, p: EntitySnapshot): void {
    const w = this.w;
    const observed = arena.ids.some(id => {
      const e = w.entities.get(id);
      return (
        e?.infected &&
        e.health.current > 0 &&
        dist(e.transform, p.transform) <= 32 &&
        (w.combat!.query.visible(e.transform, p.transform) || w.infected!.hearing.hears(e, p.transform, 1))
      );
    });
    if (!observed) return;
    const last = arena.track,
      dt = last ? (w.tick - last.at) / 60 : 0;
    const dx = last ? p.transform.x - last.x : 0,
      dz = last ? p.transform.z - last.z : 0;
    const valid = dt > 0 && dt < 0.1 && dHypot(dx, dz) < 1;
    const vx = valid ? dx / dt : 0,
      vz = valid ? dz / dt : 0;
    const turn =
      last && dHypot(vx, vz) > 1 && dHypot(last.vx, last.vz) > 1
        ? Math.max(-1.2, Math.min(1.2, dAtan2(last.vx * vz - last.vz * vx, last.vx * vx + last.vz * vz) / dt))
        : 0;
    arena.track = { x: p.transform.x, z: p.transform.z, vx, vz, turn: (last?.turn ?? 0) * 0.8 + turn * 0.2, at: w.tick };
  }
  private predict(e: EntitySnapshot, seconds: number, arena: L8ArenaState): { x: number; z: number } {
    const p = this.w.entities.get(1)!.transform,
      t = arena.track;
    if (!t)
      return this.w.combat!.query.visible(e.transform, p) && dist(e.transform, p) <= 32
        ? { x: p.x, z: p.z }
        : { x: e.transform.x + dCos(e.transform.yaw) * 6, z: e.transform.z - dSin(e.transform.yaw) * 6 };
    if (this.w.tick - t.at > 2) return { x: t.x, z: t.z };
    if (Math.abs(t.turn) < 0.05) return { x: p.x + t.vx * seconds, z: p.z + t.vz * seconds };
    const angle = t.turn * seconds,
      s = dSin(angle),
      c = dCos(angle);
    return { x: p.x + (t.vx * s + t.vz * (c - 1)) / t.turn, z: p.z + (t.vx * (1 - c) + t.vz * s) / t.turn };
  }
  private beginCycle(e: EntitySnapshot, arena: L8ArenaState): void {
    const live = arena.ids.map(id => this.w.entities.get(id)).filter((v): v is EntitySnapshot => !!v?.infected && v.health.current > 0);
    if (arena.id === 'flamingo') {
      // Launch birds with a clear lane first, so a flock does not waste its
      // dives immediately colliding with its own members or the enclosure.
      const p = this.w.entities.get(1)!;
      const lanes = live
        .filter(bird => !bird.infected!.specialAttack)
        .map(bird => {
          const target = this.predict(bird, Math.min(2.5, 0.6 + dist(bird.transform, p.transform) / 17), arena);
          const dx = target.x - bird.transform.x,
            dz = target.z - bird.transform.z,
            length = dHypot(dx, dz) || 1;
          const clear = this.w.solids.sweep(bird, { x: dx / length, z: dz / length }, length, bird.combat!.radius, false, true);
          return { bird, length, clear };
        })
        .sort((a, b) => b.clear / b.length - a.clear / a.length || a.length - b.length);
      for (const { bird } of lanes.slice(0, 3)) this.start(bird, 'flamingo.dive', 36, 15, 1.1);
    } else if (arena.id === 'zebra') {
      const side = arena.cycle % 2 ? 1 : -1,
        predicted = this.predict(e, 2.2, arena);
      arena.lane = { x: Math.max(46, Math.min(74, predicted.x)), side, staging: true, startedAt: this.w.tick };
    } else if (arena.id === 'lion') {
      if (live.length > 1 && arena.cycle % 2 === 0) {
        this.start(e, 'lion.roar', 36, 0, 8);
        const lioness = live.find(v => v.infected!.arenaBoss!.slot === 1);
        if (lioness && !lioness.infected!.specialAttack) this.hunt(lioness, true);
      } else this.hunt(e, false);
    } else if (arena.id === 'elephant') {
      // PO 2026-11-30 ('far too weak and boring. Doesn't make any special moves'): the climax cycles charge, trumpet and stomp.
      // Trumpet (0.8 s, trunk up): calls the infected of the yard to her and two runners through the nearest broken gate.
      // Stomp (1 s rear-up, 6 m ring): radial shockwave, 30 HP and a short knockdown; from afar it is a charge instead.
      const d = dist(e.transform, this.w.entities.get(1)!.transform),
        turn = arena.cycle % 3;
      if (turn === 1) this.start(e, 'elephant.trumpet', 48, 0, 0);
      else if (turn === 2 && d <= 9) this.start(e, 'elephant.stomp', 60, 0, 6);
      else this.start(e, 'elephant.charge', arena.phase === 2 ? 42 : 54, 44, 1.75);
    } else if (arena.id === 'gorilla') {
      const pillar =
        arena.phase === 2 && arena.cycle % 2 === 0
          ? this.w.destruction?.objects
              .filter(o => o.id.includes('l8-gorilla-pillar') && !o.state.collapsed)
              .sort(
                (a, b) => dist(e.transform, { x: a.home.p[0], z: a.home.p[2] }) - dist(e.transform, { x: b.home.p[0], z: b.home.p[2] }),
              )[0]
          : undefined;
      if (arena.cycle % 4 === 1) e.infected!.arenaBoss!.approach = 'gorilla.roar';
      // A ledge visit is at most two telegraphed throws (it was three, and a static courier on the floor could barely hit back),
      // and the climb waits for its 10 s floor time after the last visit.
      else if (arena.cycle % 4 === 2 && this.w.tick >= (arena.ledgeAt ?? 0)) {
        e.infected!.arenaBoss!.ledgeThrow = true;
        e.infected!.arenaBoss!.barrage = 2;
      } else if (dist(e.transform, this.w.entities.get(1)!.transform) < 3.8) this.start(e, 'gorilla.grab-slam', 42, 0, 2.8);
      else if (dist(e.transform, this.w.entities.get(1)!.transform) < 5 && this.w.infected!.props.nearestObject(e, 25, true)) {
        e.infected!.arenaBoss!.barrage = 3;
        this.scavenge(e);
      } else if (pillar) e.infected!.arenaBoss!.smashId = pillar.id;
      else e.infected!.arenaBoss!.approach = 'gorilla.pound';
    } else {
      // PO 2026-11-30 ('They should do more, eg attacking my survivors while I fight'): every other cycle one monkey grabs debris
      // and lobs it over the fence at the waiting group (telegraphed landing ring; it stays inside its pen).
      const thrower =
        arena.cycle % 2 === 0
          ? this.lobAtGroup(
              arena,
              live.filter(
                m =>
                  !m.infected!.arenaBoss!.roof &&
                  !m.infected!.arenaBoss!.traversal &&
                  ![2, 5, 6].includes(m.infected!.arenaBoss!.slot) &&
                  !m.infected!.specialAttack,
              ),
            )
          : undefined;
      for (const member of live) {
        if (
          member === thrower ||
          member.infected!.arenaBoss!.roof ||
          member.infected!.arenaBoss!.traversal ||
          (member.infected!.arenaBoss!.slot === 6 && arena.phase < 2)
        )
          continue;
        if ((arena.cycle + phaseOf(keyed(member), 3)) % 3 === 0) this.scavenge(member);
        else this.start(member, 'monkey.grab', 48 + member.infected!.arenaBoss!.slot * 2, 10, 0.8);
      }
    }
  }
  /** PO 2026-11-30: one monkey at a time picks up debris inside the pen and lobs it at the nearest waiting survivor (8 HP and a short
   * knockdown on a survivor; the lob arcs over the fence and the gate barrier). The animal never leaves the pen. */
  private lobAtGroup(arena: L8ArenaState, candidates: EntitySnapshot[]): EntitySnapshot | undefined {
    const w = this.w,
      stage = l8Route.find(r => r.id === arena.id)!,
      gate = stage.entry;
    if (!gate || arena.phase < 1 || arena.phase > 2 || arena.ids.some(id => !!w.entities.get(id)?.infected?.arenaBoss?.throwAt))
      return undefined;
    const group = l8Of(this.mission)!
      .followers()
      .filter(
        f =>
          f.health.current > 0 &&
          !f.infected &&
          !f.infection &&
          f.passengerOf === undefined &&
          !inRect(f.transform, stage.zone) &&
          dist(f.transform, gate) <= 14,
      )
      .sort((a, b) => dist(a.transform, gate) - dist(b.transform, gate) || a.id - b.id);
    const thrower = candidates
      .filter(c => !c.infected!.arenaBoss!.scavengeId && w.infected!.props.nearestObject(c, 25))
      .sort((a, b) => dist(a.transform, gate) - dist(b.transform, gate) || a.id - b.id)[0];
    if (!group.length || !thrower) return undefined;
    thrower.infected!.arenaBoss!.throwAt = { id: group[0].id, x: group[0].transform.x, z: group[0].transform.z };
    this.scavenge(thrower);
    if (!thrower.infected!.arenaBoss!.scavengeId && !thrower.infected!.specialAttack) {
      delete thrower.infected!.arenaBoss!.throwAt;
      return undefined;
    }
    w.events.emit({ type: 'mission.signal', tick: w.tick, name: `l8.arena.${arena.id}.lob`, actorId: thrower.id });
    this.announce('A monkey is lobbing debris at your group!');
    return thrower;
  }
  private hunt(e: EntitySnapshot, flank: boolean): void {
    const p = this.w.entities.get(1)!.transform;
    // The flanker aims behind the courier's facing, rather than merely choosing
    // a point to the side of its own current position.
    let at = { x: p.x - dCos(p.yaw) * 7, z: p.z + dSin(p.yaw) * 7 };
    if (!flank) {
      const covers = [
        [-64, -30],
        [-55, -36],
        [-66, -40],
      ].map(([x, z]) => {
        const cx = x - p.x,
          cz = z - p.z,
          cd = dHypot(cx, cz) || 1;
        return { x: x + (cx / cd) * 2, z: z + (cz / cd) * 2 };
      });
      at = covers.sort((a, b) => dist(e.transform, a) - dist(e.transform, b))[0];
    }
    e.infected!.arenaBoss!.hunt = { ...at, until: this.w.tick + (flank ? 150 : 120), flank };
    if (!flank) this.announce('A low growl behind the rocks — watch for the pounce.');
  }
  /** Existing roof is real cover; the fixed climb/drop arc is body-clear and serialized, with no position jump. */
  private traverse(e: EntitySnapshot, to: { x: number; y: number; z: number }, roof: boolean): void {
    const boss = e.infected!.arenaBoss!;
    boss.traversal = { start: this.w.tick, from: { x: e.transform.x, y: e.transform.y, z: e.transform.z }, to, roof };
    e.infected!.perched = true;
    e.combat!.attacking = false;
  }
  private traverseStep(e: EntitySnapshot): void {
    const boss = e.infected!.arenaBoss!,
      t = boss.traversal!,
      f = Math.min(1, (this.w.tick - t.start) / 90);
    this.w.solids.wrote(e, 'l8.monkey-roof');
    Object.assign(e.transform, {
      x: t.from.x + (t.to.x - t.from.x) * f,
      y: t.from.y + (t.to.y - t.from.y) * f + dSin(Math.PI * f) * 2,
      z: t.from.z + (t.to.z - t.from.z) * f,
    });
    this.w.spatial.set(e.id, e.transform.x, e.transform.z);
    if (f === 1) {
      boss.roof = t.roof;
      e.infected!.perched = t.roof;
      delete boss.traversal;
      // The descent lands without collision; the gorilla's landing mark (65, -28) is inside a pillar's footprint, where it stood wedged
      // for minutes. Settle on the nearest clear floor instead.
      if (!t.roof) this.w.solids.relocate(e, { x: t.to.x, y: 0.7, z: t.to.z }, 'l8.gorilla-landing', 6);
    }
  }
  /** A body pinned against cover (a pillar next to its landing mark, a displaced prop) cannot be freed by walk paths: hop it to the nearest clear spot
   * with a free line toward the courier, at most 4.5 m away, so the fight always advances. */
  private unwedge(e: EntitySnapshot, goal: { x: number; z: number }): boolean {
    const w = this.w,
      r = actorRadius(e),
      i = e.infected!;
    i.path.length = 0;
    i.goal = -1;
    const gx = goal.x - e.transform.x,
      gz = goal.z - e.transform.z,
      gd = dHypot(gx, gz) || 1;
    let best: { x: number; z: number } | null = null,
      bestScore = -Infinity;
    for (const ring of [1.5, 2.5, 3.5, 4.5])
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8,
          c = { x: e.transform.x + dCos(a) * ring, z: e.transform.z + dSin(a) * ring };
        if (!w.solids.clear({ x: c.x, y: 0.7, z: c.z }, r + 0.15, e.id, false)) continue;
        const dx = goal.x - c.x,
          dz = goal.z - c.z,
          d = dHypot(dx, dz) || 1,
          probe = { ...e, transform: { ...e.transform, x: c.x, z: c.z } } as EntitySnapshot;
        const free = w.solids.sweep(probe, { x: dx / d, z: dz / d }, Math.min(3, d), r, false, false);
        const score = Math.min(free, 3) * 2 + (gd - d) - ring * 0.3;
        if (free >= 1.5 && score > bestScore) {
          best = c;
          bestScore = score;
        }
      }
    return !!best && w.solids.relocate(e, { x: best.x, y: 0.7, z: best.z }, 'l8.gorilla-unwedge', 0.5);
  }
  private scavenge(e: EntitySnapshot): void {
    const object = this.w.infected!.props.nearestObject(e, 25, (e.infected!.arenaBoss!.barrage ?? 0) > 0);
    if (object) {
      e.infected!.arenaBoss!.scavengeId = object.id;
      delete e.infected!.arenaBoss!.scavengeProgress;
    } else {
      e.infected!.arenaBoss!.barrage = 0;
      delete e.infected!.arenaBoss!.throwAt;
      if (e.archetype === 'infected.monkey') this.start(e, 'monkey.grab', 60, 10, 0.8);
      else e.infected!.arenaBoss!.approach = 'gorilla.pound';
    }
  }
  private start(
    e: EntitySnapshot,
    move: InfectedSpecialMove,
    windup: number,
    range: number,
    radius: number,
    axis?: { x: number; z: number },
  ): void {
    const w = this.w,
      p = w.entities.get(1)!,
      arena = this.state.find(a => a.id === e.infected!.arenaBoss!.arena)!;
    const speed =
      arena.id === 'flamingo'
        ? 17
        : arena.id === 'zebra'
          ? 15
          : (move === 'gorilla.grab-throw' || move === 'monkey.debris') && arena.phase === 2
            ? 18
            : 12;
    const throwAt = move === 'monkey.debris' ? e.infected!.arenaBoss!.throwAt : undefined;
    if (throwAt) {
      const victim = w.entities.get(throwAt.id);
      if (victim && victim.health.current > 0) {
        throwAt.x = victim.transform.x;
        throwAt.z = victim.transform.z;
      }
      delete e.infected!.arenaBoss!.throwAt;
    }
    const predicted = throwAt ?? this.predict(e, Math.min(2.5, windup / 60 + dist(e.transform, p.transform) / speed), arena);
    const target = { id: throwAt?.id ?? 1, x: predicted.x, z: predicted.z };
    const dx = target.x - e.transform.x,
      dz = target.z - e.transform.z,
      d = dHypot(dx, dz) || 1;
    const attackId = w.infected!.arenaAttackId();
    const a = (e.infected!.specialAttack = {
      move,
      attackId,
      stage: 'telegraph',
      startTick: w.tick,
      activeTick: w.tick + windup,
      cooldownExpiry: w.tick + 420,
      recoveryUntil: 0,
      target,
      area: { x: e.transform.x, z: e.transform.z, radius, dx: axis?.x ?? dx / d, dz: axis?.z ?? dz / d },
      hitIds: [],
      ...(arena.id === 'elephant' ? { bait: { x: p.transform.x, z: p.transform.z } } : {}),
      destination: { x: e.transform.x + (axis?.x ?? dx / d) * range, z: e.transform.z + (axis?.z ?? dz / d) * range },
    });
    if (move === 'gorilla.roar') {
      e.infected!.arenaBoss!.exposedUntil = a.activeTick;
      e.infected!.arenaBoss!.displayHp = e.health.current;
    }
    if (move === 'gorilla.grab-throw' || move === 'monkey.debris')
      w.infected!.props.launchSpecial(e, a, 3, 25, arena.phase === 2 ? 18 : 12, true);
    e.infected!.attackId = attackId;
    e.infected!.state = 'attack';
    e.infected!.until = a.activeTick;
    e.infected!.grabHits = 0;
    e.infected!.arenaBoss!.shakeHits = 0;
    e.combat!.attacking = true;
    e.transform.yaw = -dAtan2(a.area.dz, a.area.dx) + (move === 'zebra.kick' ? Math.PI : 0);
    if (e.locomotion) resetResponse(e.locomotion);
    w.events.emit({
      type: 'telegraph',
      tick: w.tick,
      sourceId: e.id,
      attackId,
      move,
      special: move,
      duration: windup / 60,
      startTick: w.tick,
      activeTick: a.activeTick,
      cooldownExpiry: a.cooldownExpiry,
      target,
      area: a.area,
    });
  }
  private advanceMove(e: EntitySnapshot, arena: L8ArenaState): void {
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack!;
    if (a.stage === 'telegraph' && this.activateMove(e, arena)) return;
    const p = w.entities.get(1)!;
    if (this.moveInPlace(e, arena, p)) return;
    const range = dist(a.area, a.destination!),
      travelled = dist(e.transform, a.area);
    const speed =
      arena.id === 'elephant'
        ? arena.phase === 2
          ? 18
          : 14
        : arena.id === 'zebra'
          ? 15
          : arena.id === 'flamingo'
            ? arena.phase === 2
              ? 21
              : 17
            : 12;
    const step = Math.min(speed / 60, Math.max(0, range - travelled));
    if (
      arena.id === 'elephant' &&
      !arena.breachAt &&
      e.transform.x > 84 &&
      e.transform.x < 92 &&
      e.transform.z < 46 &&
      e.transform.z + e.combat!.radius + step >= 45.35
    ) {
      const wall = w.destruction?.objects.find(o => o.id === 'D-ZOO/l8-yard-north-wall');
      if (wall) {
        // This military wall is protected from incidental player fire until the
        // elephant's telegraphed contact resolves through the destruction owner.
        wall.protected = false;
        w.destruction!.impact(wall.id, 'boss.elephant.charge', 1000);
        arena.breachAt = w.tick;
        this.updateGates();
        w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l8.elephant-wall-breach', actorId: e.id });
      }
    }

    const staticClear = w.solids.sweep(e, { x: a.area.dx, z: a.area.dz }, step, e.combat!.radius, false, false);
    let clear = w.solids.sweep(
      e,
      { x: a.area.dx, z: a.area.dz },
      step,
      e.combat!.radius,
      arena.id === 'zebra' || arena.id === 'elephant' ? 'side' : false,
      true,
    );
    if (
      arena.id === 'flamingo' &&
      !w.infected!.nav.clear(e.transform.x + a.area.dx * clear, e.transform.z + a.area.dz * clear, e.combat!.radius)
    )
      clear = 0;
    const leap = arena.id === 'lion' && (a.move === 'lion.pounce' || a.move === 'lion.flank');
    if (leap) {
      // The pounce lands with the muzzle at the courier (same contact rule as the shared pounce), not through her.
      const px = p.transform.x - e.transform.x,
        pz = p.transform.z - e.transform.z,
        along = px * a.area.dx + pz * a.area.dz,
        lateral = Math.abs(px * a.area.dz - pz * a.area.dx);
      const contact = infectedContactDistance(e.combat!.radius) + (animalSpine[e.archetype ?? ''] ?? 0);
      if (along >= 0 && lateral <= contact) clear = Math.min(clear, Math.max(0, along - Math.sqrt(contact ** 2 - lateral ** 2)));
    }
    w.solids.wrote(e, 'l8.arena-special');
    e.transform.x += a.area.dx * clear;
    e.transform.z += a.area.dz * clear;
    // A real leap arc (0.8 m at mid-flight) for the lion's pounce; the renderer poses the body over it.
    if (leap)
      e.transform.y =
        (w.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) +
        0.7 +
        dSin(Math.PI * Math.min(1, (travelled + clear) / Math.max(0.5, range))) * 0.8;
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    this.contactHit(e, arena, p, leap);
    this.finishTravel(e, arena, p, leap, { clear, staticClear, step, travelled, range, speed });
  }
  /** Moves that resolve in place (recovery, grab-slam, dive return, roars, trumpet, strikes, throws); true when the tick is done. */
  private moveInPlace(e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot): boolean {
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack!,
      boss = b.arenaBoss!;
    if (a.stage === 'recovery') {
      if (w.tick >= a.recoveryUntil) {
        w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'expiry' });
        delete b.specialAttack;
        b.state = 'chase';
      }
      return true;
    }
    if (a.move === 'gorilla.grab-slam') {
      const d = dist(e.transform, p.transform),
        dot = ((p.transform.x - e.transform.x) * a.area.dx + (p.transform.z - e.transform.z) * a.area.dz) / (d || 1);
      if (d <= a.area.radius && dot > 0.45) this.hit(e, boss.enraged ? 72 : 54, 150);
      this.recover(e, 150);
      return true;
    }
    if (a.move === 'flamingo.dive' && a.impactTick !== undefined) {
      // A dive has one damaging outbound lane. Its return is a visible flight
      // to this bird's lit pad, never another pass through the courier.
      const landing = l8FlamingoLanding(boss.slot);
      if (dist(e.transform, landing) <= 0.6 || w.tick - a.impactTick >= 300) this.recover(e, 120);
      else this.walk(e, landing, 6);
      return true;
    }
    if (a.move === 'lion.roar') {
      this.recover(e, 120);
      return true;
    }
    if (a.move === 'elephant.trumpet') {
      for (const o of w.infected!.active)
        if (o.health.current > 0 && !o.infected!.arenaBoss && !o.hidden && dist(o.transform, e.transform) <= 30)
          w.infected!.pursueTarget(o.id, 1);
      for (let n = 0; n < 2; n++) l8Of(this.mission)!.arenaCarrier(1);
      this.announce('The elephant trumpets — the infected are coming!');
      this.recover(e, 90);
      return true;
    }
    if (['gorilla.roar', 'gorilla.pound', 'elephant.swipe', 'elephant.stomp', 'zebra.kick', 'lion.swipe'].includes(a.move)) {
      this.strikeMove(e, arena, p);
      return true;
    }
    if (a.move === 'gorilla.grab-throw' || a.move === 'monkey.debris') {
      if (!a.projectile && !w.infected!.props.launchSpecial(e, a, 3, 25, arena.phase === 2 ? 18 : 12)) {
        this.recover(e, 120);
        return true;
      }
      if (w.infected!.props.updateSpecial(e, a)) {
        if (boss.barrage) boss.barrage--;
        this.recover(e, boss.barrage ? 48 : 120);
      }
      return true;
    }
    return false;
  }
  /** The telegraph ends: the move becomes active (thrown props announced); true while it must still wait for its active tick. */
  private activateMove(e: EntitySnapshot, arena: L8ArenaState): boolean {
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack!,
      boss = b.arenaBoss!;
    if (a.projectile) w.infected!.props.holdSpecial(e, a);
    if (a.move === 'gorilla.roar') {
      if (boss.displayHp !== undefined && e.health.current < boss.displayHp) {
        arena.counters++;
        boss.enraged = false;
        this.recover(e, 150);
        this.announce('Chest beat interrupted — punish the stagger!');
        return true;
      }
      boss.exposedUntil = a.activeTick;
    }
    if (w.tick < a.activeTick) return true;
    if (a.move === 'gorilla.roar') {
      boss.enraged = true;
      this.announce('The gorilla is enraged!');
    }
    a.stage = 'active';
    if (a.projectile)
      w.events.emit({ type: 'infected.prop-thrown', tick: w.tick, sourceId: e.id, propId: a.projectile.objectId, attackId: a.attackId });
    w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'active' });
    return false;
  }
  /** In-place strikes (roars, pounds, swipes, stomps, kicks) resolve at their impact tick. */
  private strikeMove(e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot): void {
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack!,
      boss = b.arenaBoss!;
    if (a.move === 'gorilla.pound' && boss.smashId) {
      const object = w.destruction?.objects.find(o => o.id === boss.smashId);
      if (
        object &&
        dist(e.transform, { x: object.home.p[0], z: object.home.p[2] }) <= 1.8 &&
        w.destruction!.impact(object.id, 'boss.gorilla.smash', 300)
      ) {
        arena.counters++;
        boss.followUpThrow = true;
      }
      delete boss.smashId;
    }
    const dx = p.transform.x - e.transform.x,
      dz = p.transform.z - e.transform.z,
      d = dHypot(dx, dz);
    const dot = (dx * a.area.dx + dz * a.area.dz) / (d || 1);
    if (a.move === 'lion.swipe' && a.impactTick !== undefined && w.tick < a.impactTick + 12) return;
    if (a.move === 'lion.swipe' && a.impactTick !== undefined) {
      a.hitIds.length = 0;
      a.attackId = w.infected!.arenaAttackId();
    }
    if (d <= a.area.radius && (a.move !== 'elephant.swipe' || dot >= 0) && (a.move !== 'zebra.kick' || dot >= Math.SQRT1_2))
      this.hit(
        e,
        a.move === 'gorilla.roar'
          ? boss.enraged
            ? 16
            : 8
          : a.move === 'zebra.kick'
            ? 25
            : a.move === 'elephant.swipe'
              ? 40
              : a.move === 'elephant.stomp'
                ? 25
                : a.move === 'lion.swipe'
                  ? 24
                  : boss.enraged
                    ? 48
                    : 30,
        a.move === 'gorilla.roar' ? 60 : a.move === 'gorilla.pound' || a.move === 'elephant.stomp' ? 90 : 30,
      );
    if (a.move === 'lion.swipe' && a.impactTick === undefined) {
      a.impactTick = w.tick;
      return;
    }
    this.recover(e, a.move === 'lion.swipe' ? 90 : 120);
  }
  /** A travelling move that reaches the courier hits her once (a leap lands on her contact ring). */
  private contactHit(e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot, leap: boolean): void {
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack!,
      boss = b.arenaBoss!;
    if (
      dist(e.transform, p.transform) <=
      (leap
        ? Math.max(a.area.radius + 0.35, infectedContactDistance(e.combat!.radius) + (animalSpine[e.archetype ?? ''] ?? 0) + 0.1)
        : a.area.radius + 0.35)
    ) {
      const firstContact = !a.hitIds.includes(1);
      const mateLunge = leap && !!boss.mateLunge;
      this.hit(
        e,
        arena.id === 'elephant'
          ? 60
          : arena.id === 'monkey'
            ? 35
            : arena.id === 'flamingo'
              ? 30
              : arena.id === 'lion'
                ? mateLunge
                  ? 40
                  : 70
                : 35,
        arena.id === 'elephant' ? 70 : mateLunge ? 45 : leap ? 120 : arena.id === 'zebra' ? 90 : 0,
      );
      if (firstContact && !mateLunge && a.hitIds.includes(1) && (arena.id === 'lion' || arena.id === 'monkey')) {
        b.grabUntil = w.tick + 120;
        b.grabNextTick = w.tick + 30;
        b.grabHits = 0;
        b.heardTargetId = 1;
        arena.grabs++;
        if (arena.id === 'lion' && p.survivor?.knockdown) p.survivor.knockdown.pinned = true;
      }
    }
  }
  /** A travelling move ends on landing, a blocked sweep, its full range or its time limit: recovery and the miss/dodge outcome. */
  private finishTravel(
    e: EntitySnapshot,
    arena: L8ArenaState,
    p: EntitySnapshot,
    leap: boolean,
    m: { clear: number; staticClear: number; step: number; travelled: number; range: number; speed: number },
  ): void {
    const { clear, staticClear, step, travelled, range, speed } = m;
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack!;
    const landed =
      leap && dist(e.transform, p.transform) <= infectedContactDistance(e.combat!.radius) + (animalSpine[e.archetype ?? ''] ?? 0) + 0.05;
    if (landed || clear + 0.001 < step || travelled + step >= range || w.tick - a.activeTick > (range / speed + 1) * 60) {
      if (leap) e.transform.y = (w.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
      const side = Math.abs((p.transform.x - a.area.x) * a.area.dz - (p.transform.z - a.area.z) * a.area.dx);
      const barrier = arena.id === 'elephant' && staticClear + 0.001 < step ? this.elephantBarrier(e) : undefined;
      // A near wall/truck still counts after a real lured run and sidestep; the elephant need not pass the old bait pose.
      if (arena.id === 'elephant' && barrier && dist(e.transform, a.area) >= 1 && side > a.area.radius + 0.35) {
        (arena.wallContacts ??= []).push(barrier);
        arena.wallHits++;
        arena.counters++;
        this.announce('Elephant staggered — fire now!');
        if (arena.wallHits >= 3)
          w.combat!.damage.apply({
            sourceId: 1,
            targetId: e.id,
            attackId: a.attackId,
            actionId: 'arena.elephant.wall',
            arenaScenery: true,
            origin: p.transform,
            direction: { x: a.area.dx, z: a.area.dz },
            base: e.health.max * 10,
            multiplier: 1,
            type: 'status',
            knockback: 0,
            stagger: 0,
            permanent: true,
          });
      }
      if (a.move === 'flamingo.dive') a.impactTick = w.tick;
      else this.recover(e, leap && b.grabUntil <= w.tick ? 90 : 120);
    }
  }
  /** A decorative bush can stop a charge, but only authored walls/fences or the yard truck count toward the tactic. */
  private elephantBarrier(e: EntitySnapshot): string | undefined {
    const out = { depth: 0, nx: 0, nz: 0, inside: false };
    const touches = (b: SolidBox) =>
      b.y + b.halfY > e.transform.y - 0.6 &&
      b.y - b.halfY < e.transform.y + 0.65 &&
      boxContact(b, e.transform.x, e.transform.z, e.combat!.radius + 0.03, out).depth >= 0;
    const elephantArena = this.state.find(arena => arena.id === 'elephant');
    if (
      elephantArena &&
      elephantArena.phase > 0 &&
      elephantArena.phase < 3 &&
      touches({ x: 116, z: 80, y: 1, halfX: 0.25, halfZ: 8, halfY: 1 })
    )
      return 'l8.arena-gate.elephant';
    for (const d of this.w.districts?.districts ?? [])
      for (const c of d.decay.colliders) {
        if (!/wall|fence/.test(c.id)) continue;
        const { min, max } = c.aabb;
        if (
          touches({
            x: (min[0] + max[0]) / 2 + d.origin[0],
            z: (min[2] + max[2]) / 2 + d.origin[1],
            y: (min[1] + max[1]) / 2,
            halfX: (max[0] - min[0]) / 2,
            halfZ: (max[2] - min[2]) / 2,
            halfY: (max[1] - min[1]) / 2,
          })
        )
          return c.id;
      }
    for (const p of this.w.props?.items ?? []) {
      if ((!/wall|fence/.test(p.assetId) && !p.id.endsWith('/l8-elephant-truck')) || !p.body.isEnabled()) continue;
      const b = propFootprint(p);
      if (touches(b.navFootprint ? { ...b, ...b.navFootprint } : b)) return p.id;
    }
    return undefined;
  }
  private hit(e: EntitySnapshot, amount: number, stun: number): void {
    const w = this.w,
      a = e.infected!.specialAttack!,
      p = w.entities.get(1)!;
    if (a.hitIds.includes(1) || !w.combat!.query.visible(e.transform, p.transform)) return;
    if (this.state.find(s => s.id === 'elephant')?.openingAttack === a.attackId) return;
    a.hitIds.push(1);
    // L8-11 (PO: 'the player must have a fair chance'): the herd runs one stampede abreast at 0.95 m spacing, so two or three
    // zebras reached her on the same tick (70 to 105 HP at once, high probe death 2). One stampede tramples her once.
    // A trampled courier is down 1.5 s; no rear kick lands in the 4 s after (the probe's deaths were stampede, then two kicks in 6 s).
    // L8-11 (low browser run: charge 70 then swipe 55 three seconds later, six deaths in a row from full HP): a charged courier
    // gets 5 s to rise and step clear before the trunk swipe.
    // Native probe (high, stand 4 m): a cycle charge 5.4 s after the first one, 70 + 70 HP from full. Any elephant hit now holds
    // every next elephant move (charge or swipe) for 6 s, so she can rise, step clear and fire back.
    if (a.move === 'elephant.charge' || a.move === 'elephant.swipe' || a.move === 'elephant.stomp') {
      const yard = this.state.find(s => s.id === 'elephant')!;
      yard.graceAt = Math.max(yard.graceAt ?? 0, w.tick + 480);
    }
    if (a.move === 'zebra.stampede') {
      const herd = this.state.find(s => s.id === 'zebra')!;
      herd.graceAt = Math.max(herd.graceAt ?? 0, w.tick + 240);
    }
    if (a.move === 'zebra.stampede')
      for (const id of this.state.find(s => s.id === 'zebra')!.ids) {
        const other = w.entities.get(id)?.infected?.specialAttack;
        if (other?.move === 'zebra.stampede' && !other.hitIds.includes(1)) other.hitIds.push(1);
      }
    const damage = w.combat!.damage.apply({
      sourceId: e.id,
      targetId: 1,
      attackId: a.attackId,
      actionId: `infected.${a.move}`,
      origin: e.transform,
      direction: { x: a.area.dx, z: a.area.dz },
      base: amount,
      multiplier: 1,
      type: 'melee',
      knockback: ['zebra.kick', 'zebra.stampede', 'gorilla.grab-slam', 'elephant.swipe', 'elephant.stomp', 'lion.swipe'].includes(a.move)
        ? a.move === 'zebra.stampede'
          ? 2
          : a.move === 'gorilla.grab-slam'
            ? 3.5
            : 3
        : 0,
      stagger: 0,
      knockdownTicks: stun,
    });
    w.events.emit({
      type: 'infected.attack',
      tick: w.tick,
      sourceId: e.id,
      targetId: 1,
      attackId: a.attackId,
      special: a.move,
      amount: damage,
    });
  }
  private recover(e: EntitySnapshot, ticks: number): void {
    const w = this.w,
      b = e.infected!,
      a = b.specialAttack;
    if (b.arenaBoss?.arena === 'gorilla' && a?.move !== 'gorilla.roar' && a?.move !== 'gorilla.grab-slam') ticks = Math.min(ticks, 60);
    b.arenaBoss!.exposedUntil = w.tick + ticks;
    b.arenaBoss!.readyAt = Math.max(b.arenaBoss!.readyAt, w.tick + ticks);
    if (a) {
      a.stage = 'recovery';
      a.recoveryUntil = w.tick + ticks;
      w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'recovery' });
    }
    b.state = 'chase';
    e.combat!.attacking = false;
    if (e.locomotion) resetResponse(e.locomotion);
  }
  private orbit(e: EntitySnapshot, arena: L8ArenaState, at: { x: number; z: number }, speed: number): void {
    const def = l8BossArenas.find(a => a.id === arena.id)!;
    const slot = e.infected!.arenaBoss!.slot;
    const angle = this.w.tick / 130 + (slot * Math.PI * 2) / def.count;
    // v3-D1 (review: 'the gorilla stands in chase state beside the ring while the courier dies 3 to 5 times'): between its moves
    // the gorilla circled 2 m round the courier, so every cycle that began with her inside 3.8 m was a grab-slam (54 HP and 2.5 s
    // down). It now prowls at 6 m round her (2 m round its own centre as before); closing in is the telegraphed charge-and-pound,
    // and the slam punishes a courier who walks into it.
    const r = arena.id === 'gorilla' ? (at === def.centre ? 2 : 6) : arena.id === 'elephant' ? 2 : arena.id === 'lion' ? 12 : 7;
    const target = arena.id === 'flamingo' ? l8FlamingoLanding(slot) : { x: at.x + dCos(angle) * r, z: at.z + dSin(angle) * r };
    this.walk(e, dist(e.transform, def.centre) > def.radius ? def.centre : target, speed);
  }
  private walk(e: EntitySnapshot, at: { x: number; z: number }, speed: number): void {
    const budget = ['elephant', 'gorilla'].includes(e.infected!.arenaBoss!.arena) && e.infected!.arenaBoss!.engaged ? 48000 : 1600;
    walkNpc(this.w, e, at, speed, e.infected!, 0.2, budget, undefined, { routed: true });
  }
  private announce(text: string): void {
    this.mission.state.subtitle = { id: 'L8.arena', text, until: this.w.tick + 300 };
  }
  private signal(arena: L8ArenaState, name: string): void {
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
    return this.w.infected!.active.some(
      e => e.health.current > 0 && e.infected!.arenaBoss?.arena === 'monkey' && e.infected!.grabUntil > this.w.tick,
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
type BossTick = {
  boss: NonNullable<NonNullable<EntitySnapshot['infected']>['arenaBoss']>;
  w: L8BossArenas['w'];
  arena: L8ArenaState;
  def: (typeof l8BossArenas)[number];
  p: EntitySnapshot;
  b: NonNullable<EntitySnapshot['infected']>;
  roofHarasser: boolean;
};
