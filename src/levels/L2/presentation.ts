/** Level 2 presentation: the fire-truck ride and dismount, the market doors and rescue cutaway, the fire-station facade. */
import { lineRules } from './lineRules';
import { storyCast } from '../../presentation/storyCast';
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { bridgeApproachM, rescueFires } from './rescueDressing';
import { l2Station } from './data';
import { l2Of } from './access';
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
          // Keep the nozzle operator at the engine during the captain's line.
          return id !== crew[4] && actor?.civilian && !actor.hidden && actor.health.current > 0 && !actor.infection && !actor.infected
            ? [{ id, distance: dHypot(actor.transform.x - player.x, actor.transform.z - player.z) }]
            : [];
        })
        .sort((a, b) => a.distance - b.distance || a.id - b.id)
    : [];
  const id = candidates[0]?.id ?? 0;
  stationSpeakers.set(world, { until, at: world.tick, id });
  return id;
}

/** Who the crew are. The recorded lines are men's voices and the nearest one speaks, so the woman has the hose, whose place never speaks. */
const crewLooks = ['person.darnell', 'person.crewman', 'person.darnell', 'person.crewman', 'person.hose'] as const;

export const levelTwoPresentation: LevelPresentation = {
  cast: storyCast(
    [...new Set(crewLooks)].map(look => ({
      look,
      matches: (world, e) => {
        const place = world.systems.missions?.state.l2?.crewIds?.indexOf(e.id) ?? -1;
        return place >= 0 && crewLooks[place % crewLooks.length] === look;
      },
    })),
  ),
  objective: {
    text: mission => {
      const calm = mission.state.steps.calm;
      if (calm?.status !== 'active' || mission.state.steps.axe?.status !== 'completed') return;
      const rescue = l2Of(mission);
      if (!rescue) return;
      const remaining = calm.started + rescue.alarmDelayTicks - mission.world.tick;
      const seconds = Math.max(0, Math.ceil(remaining / 60));
      return `Stand by for dispatch · 0:${String(seconds).padStart(2, '0')}`;
    },
  },
  config: {
    loading: {
      fullShaderWarmUp: true,
    },
    effects: { ambientFires: rescueFires },
    district: {
      courierLettering: 'S U N S E T   G R O V E',
      copingStone: 'khakiLight',
      modelAssets: { 'decay.rubble-pile': 'decay.masonry', 'wpn.police-baton': 'prop.lost-truncheon' },
      // The tree on the outside of the bend at (24, 51.8) overhangs the lane.
      crownRadiusScale: { 'D-GROVE/prop.street-tree:1134': 0.56 },
      modelBaseOffsetsM: { 'bld.river-bridge': -bridgeApproachM.deckY },
      boundaryRails: [
        { token: 'navy', heightScale: 0, heightOffset: 0.39, centerScale: 0, centerOffset: 0.205, widthExtra: 0.14, depthExtra: 0.14 },
        { token: 'silver', heightScale: 0, heightOffset: 0.12, centerScale: 0, centerOffset: 0.451, widthExtra: 0.17, depthExtra: 0.17 },
        { token: 'navy', heightScale: 0, heightOffset: 0.23, centerScale: 1, centerOffset: -0.32, widthExtra: 0.01, depthExtra: 0.01 },
        {
          token: 'schoolBusYellow',
          heightScale: 0,
          heightOffset: 0.065,
          centerScale: 1,
          centerOffset: -0.175,
          widthExtra: 0.04,
          depthExtra: 0.04,
        },
      ],
      decayReferences: true,
      townInstancing: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the rescue route',
        axe: 'the fire axe',
        doors: 'the market doors',
        escape: 'the escape route',
        cluster: 'the survivors',
      },
      onboardingLessons: [5, 7],
    },
    crowd: {
      civilianAlarm: ({ states }) => !!states.alarm && !states.crossed,
      castOnly: true,
      heroTiers: true,
    },
  },
  camera: {
    ridesAsPassenger: world => !!world.systems.missions?.state.l2?.seated,
    // The fire station facade and roof stay whole near the bays (start of the level).
    // Behind the engine and behind the house it would hide her: there it opens like any other house.
    occlusion: (world, at) => {
      if (world.scenario !== 'L2') return undefined;
      const back = at.x < l2Station.x - 1.5;
      const near = !back && dHypot(at.x - l2Station.x, at.z - l2Station.z) <= 24 ? 'bld.fire-station' : null;
      return { keepWhole: near, keepRoof: near };
    },
  },
  story: {
    line: (_world, id) => lineRules[id],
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
};
