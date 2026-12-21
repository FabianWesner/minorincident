import { finale, tripBreaker } from './data/finale';
import { chargeArrival } from './encounters/assault';
import { cureEncounterSpot } from './encounters';
import { insideCureHangar } from './data/story';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
import type { Mission } from '../../sim/missions/Mission';
import { respawnHold } from '../../sim/missions/Respawn';

const BREAKER = (i: number) => `arena-breaker-${i}`;
const SQUAD = (trip: number, i: number) => `breaker-squad-${trip}-${i}`;

/** Power trips during the 60 s cure charge: three authored breaker boxes, two authored infections groups,
 * a paused charge and a corgi that barks and runs to the dead breaker. */
export class FinalePower {
  private restartSquad = false;
  constructor(private readonly mission: Mission) {}
  private consoleAt() {
    return this.mission.def.anchors['cure-console'];
  }
  breakerPos(index: number): { x: number; z: number } | undefined {
    const c = this.consoleAt(),
      b = finale.breakers[index];
    return c && b ? { x: c.x + b.at[0], z: c.z + b.at[1] } : undefined;
  }
  private tripOf(breaker: number): number {
    const seed = this.mission.world.seed;
    return finale.powerTrips.findIndex((_, trip) => tripBreaker(seed, trip) === breaker);
  }
  private boxOf(trip: number): number {
    return tripBreaker(this.mission.world.seed, trip);
  }
  /** Create the three authored breaker props once the arena is equipped. */
  ensure(): void {
    const { world, state } = this.mission,
      act = world.systems.interactables;
    if (!act || !state.states['arena-equipped']) return;
    for (let i = 0; i < finale.breakers.length; i++) {
      const key = BREAKER(i),
        existing = state.actors[key] === undefined ? undefined : world.entities.get(state.actors[key]);
      if (existing?.interactable) continue;
      const at = this.breakerPos(i);
      if (!at) continue;
      const id = act.spawn('breaker', at, {
        radius: finale.breaker.radiusM,
        holdTime: finale.breaker.holdS,
        instant: false,
        label: 'Reset the breaker',
      });
      state.actors[key] = id;
      const c = world.entities.get(id)!.interactable!;
      c.completed = true;
      c.powered = true;
      c.progress = 1;
    }
  }
  /** Reconcile each breaker's interactable state with the mission's resumable beat flags. */
  sync(): void {
    const { world, state } = this.mission;
    for (let i = 0; i < finale.breakers.length; i++) {
      const trip = this.tripOf(i),
        ent = state.actors[BREAKER(i)] === undefined ? undefined : world.entities.get(state.actors[BREAKER(i)]),
        c = ent?.interactable;
      if (!c) continue;
      const dead = trip >= 0 && state.states[`breaker-${trip + 1}-tripped`] && !state.states[`breaker-${trip + 1}-reset`];
      if (dead) {
        if (c.completed || c.powered) {
          c.completed = false;
          c.powered = false;
          c.progress = 0;
          c.interruptedAt = -1;
        }
      } else if (!c.completed || !c.powered) {
        c.completed = true;
        c.powered = true;
        c.progress = 1;
      }
    }
  }
  /** Called after a checkpoint restore: release the recorded breaker group so the retry restarts the beat cleanly. */
  afterRestore(): void {
    const { world, state } = this.mission,
      ai = world.systems.infected;
    for (const key of Object.keys(state.actors)) {
      if (!key.startsWith('breaker-squad-')) continue;
      const e = world.entities.get(state.actors[key]);
      if (e) ai?.release(e);
      delete state.actors[key];
    }
    this.restartSquad = state.counters['active-breaker'] > 0;
    this.sync();
  }
  private spawnSquad(trip: number): void {
    const { world, state } = this.mission,
      ai = world.systems.infected,
      chunks = world.systems.chunks,
      def = finale.powerTrips[trip],
      box = this.boxOf(trip),
      at = this.breakerPos(box);
    if (!ai || !chunks || !at) return;
    const hold = respawnHold(world),
      support = world.systems.districts?.groundHeight(at.x, at.z) ?? 0;
    for (const [i, archetype] of def.roles.entries()) {
      const angle = (i / def.roles.length) * Math.PI * 2 + 0.6,
        r = finale.breaker.squadRadiusM + (i % 2) * 0.8,
        slot = { x: at.x + dCos(angle) * r, z: at.z + dSin(angle) * r, archetype };
      const spot =
        cureEncounterSpot(
          ai.nav,
          slot,
          (x, z) => chunks.resident(x, z) && ai.nav.clear(x, z, 0.4) && !insideCureHangar({ x, z }) && ai.director.safe(archetype, { x, z }),
          33,
        ) ?? at;
      if (ai.population.room('ceiling') < 1) ai.population.makeRoom();
      if (ai.population.room('ceiling') < 1) continue;
      const y = (world.systems.districts?.groundHeight(spot.x, spot.z) ?? support) + 0.7;
      const id = ai.spawn(archetype, { x: spot.x, y, z: spot.z }, { state: 'chase' });
      const e = world.entities.get(id)!;
      e.transform.y = y;
      e.levelActor = { ...e.levelActor, l10BreakerSquad: true };
      state.actors[SQUAD(trip, i)] = id;
      chargeArrival(ai, id, 1);
      if (hold) {
        const brain = e.infected?.human;
        if (brain) {
          brain.pauseUntil = Math.max(brain.pauseUntil, hold.until);
          brain.ignoreId = 1;
          brain.ignoreUntil = hold.until;
          brain.looking = false;
        }
        if (e.combat) e.combat.attacking = false;
      }
    }
  }
  /** Smash a breaker at a charge threshold, pause the charge and send the authored group in. */
  trip(trip: number): void {
    const { world, state } = this.mission,
      def = finale.powerTrips[trip],
      box = this.boxOf(trip),
      at = this.breakerPos(box);
    if (!at || !def) return;
    state.states[`breaker-${trip + 1}-tripped`] = true;
    state.states['power-lost'] = true;
    state.counters['active-breaker'] = trip + 1;
    this.sync();
    world.events.emit({ type: 'vfx.effect', tick: world.tick, kind: 'electric', position: { x: at.x, y: 1, z: at.z }, radius: 2 });
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'l10-power-lost' });
    const dog = [...world.entities.iterate()].find(e => e.companion);
    if (dog) {
      const dx = at.x - dog.transform.x,
        dz = at.z - dog.transform.z,
        d = dHypot(dx, dz) || 1;
      world.events.emit({
        type: 'corgi.bark',
        tick: world.tick,
        id: dog.id,
        threatId: state.actors[BREAKER(box)] ?? 0,
        direction: { x: dx / d, z: dz / d },
      });
    }
    this.spawnSquad(trip);
  }
  /** Resume charging if the active dead breaker was reset by the courier. Returns true on the transition. */
  checkReset(): boolean {
    const { world, state } = this.mission,
      active = state.counters['active-breaker'] ?? 0;
    if (active <= 0) return false;
    const trip = active - 1,
      def = finale.powerTrips[trip],
      box = this.boxOf(trip);
    if (!def) return false;
    const ent = state.actors[BREAKER(box)] === undefined ? undefined : world.entities.get(state.actors[BREAKER(box)]);
    if (!ent?.interactable?.completed || !ent.interactable.powered) return false;
    state.counters['active-breaker'] = 0;
    state.states['power-lost'] = false;
    state.states[`breaker-${trip + 1}-reset`] = true;
    for (let i = 0; i < def.roles.length; i++) delete state.actors[SQUAD(trip, i)];
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'l10-breaker-reset' });
    return true;
  }
  /** Per-tick power bookkeeping: breaker props, restored beat squads and the reset transition. */
  update(): void {
    this.ensure();
    const { state } = this.mission,
      pendingTrip = finale.powerTrips.some((_, t) => !state.states[`breaker-${t + 1}-tripped`]);
    this.mission.world.systems.infected?.population.reserve('L10.breakers', pendingTrip ? finale.powerTrips[0].roles.length : 0);
    this.checkReset();
    this.sync();
    const active = state.counters['active-breaker'] ?? 0;
    if (active > 0 && this.restartSquad) {
      this.restartSquad = false;
      this.spawnSquad(active - 1);
    }
  }
  /** The corgi runs to the dead breaker while power is lost. */
  corgiLookout(): void {
    const { world, state } = this.mission,
      active = state.counters['active-breaker'] ?? 0;
    if (active <= 0) return;
    const trip = active - 1,
      def = finale.powerTrips[trip],
      at = def && this.breakerPos(this.boxOf(trip)),
      dog = [...world.entities.iterate()].find(e => e.companion);
    const companion = world.systems.npcs?.companion;
    if (at && dog && companion && dog.companion?.state !== 'hide') companion.waitAt(dog.id, at);
  }
}
