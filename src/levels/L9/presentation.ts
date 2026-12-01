/** Level 9 presentation: the crash shot and the crossing view switches. */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l9Course } from './data';
import { l9Of } from './access';

export const levelNinePresentation: LevelPresentation = {
  config: {
    loading: {
      missionShaderWarmUp: true,
    },
    district: {
      wideRailCrossings: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: { start: 'the crossing', 'crossing-start': 'the crossing', 'outskirts-approach': 'the outskirts' },
      hidesProgressionPanel: true,
    },
    actors: {
      ambientDogsAnyCoat: true,
      talkingPassengers: true,
    },
    // Crossing set pieces spawn dog packs after the render cast is assembled: register their rig and coats now.
    crowd: {
      castOnly: true,
      infectedOnlyCast: true,
      futureAlphas: true,
      castRoles: () => ['infected.dog', 'inf.dog', 'infected.zebra'],
    },
  },
  camera: {
    shot: world => l9Of(world.missions)?.cameraPose() ?? null,
  },
  courier: {
    // Weapons stay stowed for the whole forced-crash ending.
    crash: world => {
      const phase = String(l9Of(world.missions)?.state.phase);
      return {
        stowed: ['dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(phase),
        downed: ['fall', 'impact', 'dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(phase),
      };
    },
  },
  story: {
    // The bus and crash lines name their live speaker (Sam, or Private Reyes when he drives).
    caption: (world, id, text) => {
      if (world.scenario !== 'L9') return undefined;
      const driving = l9Of(world.missions)?.driving.state;
      const samName = world.entities.get(driving?.samId ?? 0)?.civilian?.survivor?.key === 'reyes' ? 'Private Reyes' : 'Sam';
      if (id === 'L9.mega-drive') return text.replace(/^Sam:/, `${samName}:`);
      const name = ['L9.briefing', 'L9.stall.sam', 'L9.sam-stays'].includes(id)
        ? samName
        : id === 'L9.clingers'
          ? 'Mia'
          : ['L9.bus.dale', 'L9.bus.dale-beat'].includes(id)
            ? 'Dale'
            : id === 'L9.okafor'
              ? 'Mr. Okafor'
              : undefined;
      return name ? `${name}: ${text}` : text;
    },
    speaking: (world, id) => {
      const subtitle = world.missions?.state.subtitle;
      if (world.scenario !== 'L9' || !subtitle) return false;
      const driving = l9Of(world.missions)?.driving.state;
      if (['L9.briefing', 'L9.mega-drive', 'L9.stall.sam', 'L9.sam-stays'].includes(subtitle.id)) return driving?.samId === id;
      const key = ['L9.mega-what', 'L9.clingers'].includes(subtitle.id)
        ? 'mia'
        : ['L9.bus.dale', 'L9.bus.dale-beat'].includes(subtitle.id)
          ? 'dale'
          : subtitle.id === 'L9.okafor'
            ? 'okafor'
            : undefined;
      return (
        !!key && (driving?.roster.some(actorId => actorId === id && world.entities.get(actorId)?.civilian?.survivor?.key === key) ?? false)
      );
    },
  },
  objective: {
    // One fixed destination for each driving sub-objective; it changes only when the evacuation stage completes.
    marker: mission => {
      if (mission.def.id !== 'L9' || l9Of(mission)?.state.phase !== 'driving') return undefined;
      const drv = l9Of(mission)!.driving.state,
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
  hud: {
    // E only climbs out of the open hatch during a hold.
    drivingHold: (world, carId) => {
      const mission = world.missions;
      return !!(
        l9Of(mission) &&
        l9Of(mission)!.state.carId === carId &&
        l9Of(mission)!.state.phase === 'driving' &&
        l9Of(mission)!.driving
      );
    },
    vehicleRamWarning: (world, vehicleId) => {
      const bus = l9Of(world.missions)?.driving.state;
      return bus?.busId === vehicleId && (bus.busRamAt ?? 0) > world.tick;
    },
  },
  vehicle: {
    crashId: world => l9Of(world.missions)?.state.carId,
  },
};
