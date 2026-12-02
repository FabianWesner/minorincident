/** Level 2 presentation: the fire-truck ride and dismount, the market doors and rescue cutaway, the fire-station facade. */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l2Station } from './data';
import type { SimWorld } from '../../sim/root/SimWorld';
import { dHypot } from '../../core/deterministicMath';

const stationSpeakers = new WeakMap<SimWorld, { until: number; at: number; id: number }>();

/** The nearest living crew member says the captain line, and keeps it for its duration. */
function stationCaptain(world: SimWorld, until: number): number {
  const previous = stationSpeakers.get(world);
  if (previous?.until === until && world.tick >= previous.at) return previous.id;
  const player = world.entities.get(1)?.transform;
  const crew = world.systems.missions?.state.l2?.crewIds ?? [];
  const candidates = player
    ? crew
        .flatMap(id => {
          const actor = world.entities.get(id);
          return actor?.civilian && !actor.hidden && actor.health.current > 0 && !actor.infection && !actor.infected
            ? [{ id, distance: dHypot(actor.transform.x - player.x, actor.transform.z - player.z) }]
            : [];
        })
        .sort((a, b) => a.distance - b.distance || a.id - b.id)
    : [];
  const id = candidates[0]?.id ?? 0;
  stationSpeakers.set(world, { until, at: world.tick, id });
  return id;
}

export const levelTwoPresentation: LevelPresentation = {
  config: {
    loading: {
      fullShaderWarmUp: true,
    },
    district: {
      decayReferences: true,
      townInstancing: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the rescue route',
        axe: 'the fire axe',
        doors: 'the bus doors',
        escape: 'the escape route',
        cluster: 'the survivors',
      },
      onboardingLessons: [5, 7],
    },
    actors: {
      walkToStoryVehicle: true,
    },
    crowd: { castOnly: true, heroTiers: true },
  },
  camera: {
    ridesAsPassenger: world => !!world.systems.missions?.state.l2?.seated,
    // The fire station facade and roof stay whole near the bays (start of the level).
    occlusion: (world, at) => {
      if (world.scenario !== 'L2') return undefined;
      const near = dHypot(at.x - l2Station.x, at.z - l2Station.z) <= 24 ? 'bld.fire-station' : null;
      return { keepWhole: near, keepRoof: near };
    },
  },
  courier: {
    seated: world => !!world.systems.missions?.state.l2?.seated,
    dismounting: (world, courier) =>
      world.systems.missions?.state.l2?.phase === 'arrived' && courier?.survivor?.scriptedClip === 'dismount',
  },
  district: {
    doors: world => {
      const market = world.systems.missions?.state.l2;
      if (!market) return undefined;
      return {
        open: market.doorsOpenAt > 0 && world.tick >= market.doorsOpenAt,
        rescueCutaway: market.atDoorsAt > 0 && market.released < market.trappedIds.length,
      };
    },
  },
  story: {
    /** In-person and radio speakers the authored lines omit. */
    caption: (_world, id, text) =>
      id === 'L2.captain' ? `Captain: ${text}` : ['L2.call', 'L2.dispatch', 'L2.radio'].includes(id) ? `Radio: ${text}` : undefined,
    bubble: world => world.systems.missions?.state.l2?.say,
    // The station script does not assign the captain line to a particular firefighter.
    speaking: (world, id) => {
      const subtitle = world.systems.missions?.state.subtitle;
      return world.scenario === 'L2' && subtitle?.id === 'L2.captain' && stationCaptain(world, subtitle.until) === id;
    },
  },
  vehicle: {
    storyVehicle: world => {
      const l2 = world.systems.missions?.state.l2;
      return l2 ? { id: l2.truckId, crewIds: l2.crewIds, seated: !!l2.seated } : undefined;
    },
  },
};
