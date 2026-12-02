import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { stateHash } from '../../../../../src/sim/world/stateHash';
import { l8Of } from '../../../../../src/levels/L8/access';
import type { LevelProbe } from '../probe';

type Initial = Map<number, { id: number; archetype: string; species: string | null; victimClass: string; variant: string | null }>;
type Turns = Map<
  number,
  {
    id: number;
    startTick: number;
    endTick: number | null;
    seconds: number | null;
    initial: unknown;
    finalArchetype: string | null;
    finalVariant: string | null;
  }
>;
const classify = (actor: EntitySnapshot) =>
  actor.civilian?.enclosureAnimal
    ? 'animal'
    : actor.civilian?.ally?.role === 'soldier'
      ? 'soldier'
      : /^npc\.(zookeeper|vet|groundskeeper)$/.test(actor.archetype)
        ? 'staff'
        : 'civilian';
// Turn, attack, bite and damaging-hit ledgers by victim class.
function listen(world: SimWorld, initial: Initial, turns: Turns, attacks: object[], hits: object[]): void {
  world.events.on('outbreak.infection', event => {
    if (event.type !== 'outbreak.infection') return;
    if (event.phase === 'stagger')
      turns.set(event.entityId, {
        id: event.entityId,
        startTick: event.tick,
        endTick: null,
        seconds: null,
        initial: initial.get(event.entityId),
        finalArchetype: null,
        finalVariant: null,
      });
    if (event.phase === 'infected') {
      const row = turns.get(event.entityId),
        actor = world.entities.get(event.entityId);
      if (row && actor)
        Object.assign(row, {
          endTick: event.tick,
          seconds: (event.tick - row.startTick) / 60,
          finalArchetype: actor.archetype,
          finalVariant: actor.infected?.variant ?? null,
        });
    }
  });
  world.events.on('infected.attack', event => {
    if (event.type === 'infected.attack')
      attacks.push({
        ...event,
        victimClass: initial.get(event.targetId)?.victimClass ?? (event.targetId === 1 ? 'player' : 'other'),
      });
  });
  world.events.on('outbreak.bite', event => {
    if (event.type === 'outbreak.bite')
      hits.push({ ...event, successfulBite: true, victimClass: initial.get(event.targetId)?.victimClass ?? 'other' });
  });
  world.events.on('combat.hit', event => {
    if (event.type === 'combat.hit' && event.amount > 0 && world.entities.get(event.sourceId)?.infected)
      hits.push({ ...event, victimClass: initial.get(event.targetId)?.victimClass ?? (event.targetId === 1 ? 'player' : 'other') });
  });
}

function finishContact(world: SimWorld) {
  const finalHash = stateHash(world.getState());
  const zoo = l8Of(world.systems.missions!)!.state;
  const finalBoarding = {
    carId: zoo.carId,
    driver: world.systems.vehicles!.active,
    roster: zoo.roster.map(id => {
      const actor = world.entities.get(id);
      return {
        id,
        hp: actor?.health.current,
        infected: !!actor?.infected,
        passengerOf: actor?.passengerOf ?? null,
        hidden: actor?.hidden,
      };
    }),
    transfer: l8Of(world.systems.missions!)!.transferOrNull(),
  };
  return { finalHash, finalBoarding };
}

/** Read-only L8 outbreak measurements for the shared simulation observer. */
export function createContactProbe(world: SimWorld) {
  const initial: Initial = new Map();
  const turns: Turns = new Map();
  const attacks: object[] = [],
    hits: object[] = [],
    arrivals: object[] = [],
    markers: object[] = [];
  const seen = new Set<number>(),
    stationary = new Map<number, { ticks: number; maximum: number; x: number; z: number; routine: string; state: string }>();
  let markerKey = '',
    finalHash = '',
    peak = 0,
    finalBoarding: object | null = null;

  const probe: LevelProbe = {
    beforeTick: () => {
      // beforeBegin precedes the mission's population preparation. Capture
      // after begin, immediately before its first ordinary simulation tick.
      if (!initial.size)
        for (const actor of world.entities.iterate())
          if (actor.civilian)
            initial.set(actor.id, {
              id: actor.id,
              archetype: actor.archetype,
              species: actor.civilian.enclosureAnimal ?? null,
              victimClass: classify(actor),
              variant: actor.civilian.variant,
            });
    },
    afterTick: () => {
      const zoo = l8Of(world.systems.missions!)!.state;
      peak = Math.max(
        peak,
        world.systems.infected!.active.filter(actor => actor.health.current > 0 && !actor.hidden && !actor.pendingAdmission).length,
      );
      if (!zoo.breachedAt)
        for (const [id] of initial) {
          const actor = world.entities.get(id);
          if (!actor?.civilian || actor.hidden || actor.health.current <= 0) continue;
          const row = stationary.get(id) ?? {
            ticks: 0,
            maximum: 0,
            x: actor.transform.x,
            z: actor.transform.z,
            routine: actor.civilian.routine,
            state: actor.civilian.state,
          };
          row.ticks = Math.hypot(actor.transform.x - row.x, actor.transform.z - row.z) < 0.0001 ? row.ticks + 1 : 0;
          row.maximum = Math.max(row.maximum, row.ticks);
          row.x = actor.transform.x;
          row.z = actor.transform.z;
          stationary.set(id, row);
        }
      for (const admission of zoo.arrivals) {
        const actor = world.entities.get(admission.id);
        if (seen.has(admission.id) || !actor || actor.hidden || actor.pendingAdmission) continue;
        seen.add(admission.id);
        arrivals.push({
          ...admission,
          observedTick: world.tick,
          position: { ...actor.transform },
          inNativeCamera: world.systems.infected!.director.inPlayerView(actor.transform),
          archetype: actor.archetype,
        });
      }
      const marker = world.systems.missions!.state.marker,
        anchor = marker ? world.systems.missions!.def.anchors[marker] : null;
      const nextKey = JSON.stringify([marker, anchor?.x, anchor?.z]);
      if (nextKey !== markerKey) {
        markers.push({ tick: world.tick, marker, anchor: anchor ? { ...anchor } : null });
        markerKey = nextKey;
      }
    },
  };

  return {
    listen: () => listen(world, initial, turns, attacks, hits),
    probe,
    finish: () => {
      ({ finalHash, finalBoarding } = finishContact(world));
    },
    result: () => ({
      initial: [...initial.values()],
      turns: [...turns.values()],
      attacks,
      hits,
      arrivals,
      markers,
      peak,
      calmMotion: [...stationary].map(([id, row]) => ({ id, ...row, maximumSeconds: row.maximum / 60 })),
      finalBoarding,
      nativeStateHash: finalHash,
    }),
    counts: () => ({ turns: turns.size, attacks: attacks.length, admitted: arrivals.length, peak }),
  };
}
