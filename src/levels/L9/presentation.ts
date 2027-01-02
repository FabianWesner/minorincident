/** Level 9 presentation: the crash shot and the crossing view switches. */
import { storyCast } from '../../presentation/storyCast';
import { ordinaryVehicleReadout, type LevelPresentation, type VehicleDurabilityReadout } from '../../presentation/levelPresentation';
import { l9Course, l9SetPieceTuning } from './data';
import { l9PatrolTypes, l9RouteMix } from './LevelNineEncounters';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { l9Of } from './access';
import { dogCoats } from '../../data/dogAppearance';
import { survivorName } from '../../sim/missions/survivorName';

export const levelNinePresentation: LevelPresentation = {
  // The cab sees the last three beyond the pedestrian forecast.
  cast: storyCast(
    [
      {
        look: 'person.reyes',
        matches(world, e) {
          if (e.civilian?.survivor?.key === 'reyes') return true;
          // A turn removes civilian.survivor. The first soldier takes Sam's place only when Sam is absent.
          const driving = l9Of(world.systems.missions)?.driving.state;
          return driving?.samId === e.id && driving.soldiers[0] === e.id;
        },
      },
    ],
    // The crash is its scene: from the bridge on nobody is needed sooner.
    world => (/^(bridge|outskirts-approach)$/.test(world.systems.missions?.state.checkpoint ?? '') ? ['inf.mega-alpha'] : []),
    ['inf.common-worker', 'inf.screamer', 'inf.brute'],
  ),
  // The Mega of her drive is a figure of the story that nobody fights: no health bar gives it away.
  actor: { mandatoryBar: e => (e.contactExempt === undefined ? undefined : false) },
  vehicle: {
    smokeColumn: (entity, low) => {
      if (!entity.vehicle?.floor || (entity.vehicle.stage ?? 0) < 3) return undefined;
      const heavy = entity.vehicle.stage === 4;
      return {
        rate: (heavy ? 5 : 2) * (low ? 0.5 : 1),
        size: heavy ? 1.8 : 0.65,
        shade: heavy ? 0.22 : 0.5,
        trail: (heavy ? 1.4 : 0.7) * (low ? 0.5 : 1),
      };
    },
    damageEffects: (entity, ordinary) => {
      if (!entity?.vehicle?.floor) ordinary();
    },
    headlightsExpected: entity => (entity.vehicle?.stage ?? 0) < 3,
    // PO 2026-12-17: "when I drive over things like that ... It has to shake": the orange boost strips are rumble strips.
    rumble: entity => {
      const { x, z } = entity.transform,
        b = l9Course.boost;
      return l9Course.boosts.some(s => Math.abs(x - s.x) < b.halfX + 2 && Math.abs(z - s.z) < b.halfZ) ? 1 : 0;
    },
    durabilityReadout: (entity): VehicleDurabilityReadout | undefined => {
      if (!entity.vehicle?.floor && entity.vehicle?.stage === undefined) return undefined;
      const ordinary = ordinaryVehicleReadout(entity);
      if (entity.vehicle.floor && entity.health.current <= 0)
        return {
          label: 'APC barely functional',
          valueText: 'Barely functional',
          attributes: { 'data-stage': String(entity.vehicle.stage ?? 0), 'data-floor': 'true', 'data-warning': 'false' },
        };
      return { ...ordinary, attributes: { ...ordinary.attributes, 'data-stage': String(entity.vehicle.stage ?? 0) } };
    },
    exitHint: entity => (entity.vehicle?.floor ? '' : undefined),
    damageVisibility: entity => (entity.vehicle?.floor ? { door: false, smoke: false } : undefined),
  },
  config: {
    district: {},
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the crossing',
        'crossing-start': 'the crossing',
        'river-road': 'the river road',
        'outskirts-approach': 'the outskirts',
      },
    },
    actors: {
      modelAssets: { 'veh.fuel-truck': 'veh.bowser' },
      futurePetModels: dogCoats.map(coat => `amb.dog${coat ? `.${coat}` : ''}`),
    },
    crowd: {
      civilianAlarm: ({ states }) => !!states['crash-started'] && !states['crash-finished'],
      castOnly: true,
      infectedOnlyCast: true,
      futureAlphas: true,
      // Every route group, patrol and set piece joins after the render cast is assembled.
      castRoles: () => [
        ...Object.values(l9RouteMix).flat(),
        ...l9PatrolTypes,
        ...l9SetPieceTuning.pack.types,
        ...l9SetPieceTuning.roadblock.horde,
        ...regularInfectedModels,
        'inf.dog',
      ],
    },
  },
  story: {
    // The bus and crash lines name their live speaker (Sam, or Private Reyes when he drives); a fallen speaker's lines
    // use the short nameless alternates, never a dead actor's name or voice.
    caption: (world, id, text) => {
      if (world.scenario !== 'L9') return undefined;
      if (id.endsWith('.alone')) return text;
      const driving = l9Of(world.systems.missions)?.driving.state;
      const sam = world.entities.get(driving?.samId ?? 0),
        samAlive = !!sam && !!sam.civilian && sam.health.current > 0 && !sam.infected && !sam.infection,
        samName = samAlive ? survivorName(sam!) : '';
      if (id === 'L9.mega-drive') return samName ? text.replace(/^Sam:/, `${samName}:`) : text.replace(/^Sam:\s*/, '');
      const name = ['L9.briefing', 'L9.sam-stays'].includes(id)
        ? samName
        : id === 'L9.clingers'
          ? 'Mia'
          : ['L9.bus.dale', 'L9.bus.dale-beat'].includes(id)
            ? 'Dale'
            : id === 'L9.okafor'
              ? 'Mr. Okafor'
              : undefined;
      if (name) return `${name}: ${text}`;
      return id.startsWith('L9.zoo-stampede') || id.startsWith('L9.bus.warning') ? text.replace(/^Sam:\s*/, '') : text;
    },
    speaking: (world, id) => {
      const subtitle = world.systems.missions?.state.subtitle;
      if (world.scenario !== 'L9' || !subtitle) return false;
      const driving = l9Of(world.systems.missions)?.driving.state;
      if (['L9.briefing', 'L9.mega-drive', 'L9.sam-stays'].includes(subtitle.id)) {
        const sam = world.entities.get(driving?.samId ?? 0);
        return driving?.samId === id && !!sam && !!sam.civilian && sam.health.current > 0 && !sam.infected && !sam.infection;
      }
      if (subtitle.id.endsWith('.alone')) return false;
      const key = ['L9.mega-what', 'L9.clingers'].includes(subtitle.id)
        ? 'mia'
        : ['L9.bus.dale', 'L9.bus.dale-beat'].includes(subtitle.id)
          ? 'dale'
          : subtitle.id === 'L9.okafor'
            ? 'okafor'
            : undefined;
      return (
        !!key &&
        (driving?.roster.some(
          actorId =>
            actorId === id &&
            world.entities.get(actorId)?.civilian?.survivor?.key === key &&
            world.entities.get(actorId)!.health.current > 0,
        ) ??
          false)
      );
    },
  },
  objective: {
    // One fixed destination for each driving sub-objective; it changes only when the evacuation stage completes.
    marker: mission => {
      const crash = l9Of(mission);
      if (crash?.state.phase !== 'driving') return undefined;
      const drv = crash.driving.state,
        b = l9Course.bridge,
        e = l9Course.evacuation;
      return drv.evacuationDone ? { x: (b.x + b.endX) / 2, z: 0, radius: b.halfZ } : { x: e.x, z: e.z, radius: e.radius - 2 };
    },
    text: mission => {
      const crash = l9Of(mission)?.state;
      if (crash?.phase === 'driving') return l9Of(mission)!.driving.text();
      if (crash && (crash.phase === 'approach' || crash.phase === 'fall')) return 'Stay in the armored vehicle';
      return undefined;
    },
  },
};
