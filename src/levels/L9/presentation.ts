/** Level 9 presentation: the crash shot and the crossing view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l9Course } from './data';

export const levelNinePresentation: LevelPresentation = {
  view: {
    ambientDogsAnyCoat: true,
    talkingPassengers: true,
    wideRailCrossings: true,
    hidesProgressionPanel: true,
    missionShaderWarmUp: true,
    // Crossing set pieces spawn dog packs after the render cast is assembled: register their rig and coats now.
    crowd: {
      castOnly: true,
      infectedOnlyCast: true,
      futureAlphas: true,
      castRoles: () => ['infected.dog', 'inf.dog', 'infected.zebra'],
    },
  },
  cameraPose: world => world.missions?.l9?.cameraPose() ?? null,
  // One fixed destination for each driving sub-objective; it changes only when the evacuation stage completes.
  markerAnchor: mission => {
    if (mission.def.id !== 'L9' || mission.l9?.state.phase !== 'driving') return undefined;
    const drv = mission.l9.driving.state,
      b = l9Course.bridge,
      e = l9Course.evacuation;
    return drv.evacuationDone ? { x: (b.x + b.endX) / 2, z: 0, radius: b.halfZ } : { x: e.x, z: e.z, radius: e.radius - 2 };
  },
  objectiveText: mission => {
    const crash = mission.l9?.state;
    if (crash?.phase === 'driving') return mission.l9!.driving.text();
    if (crash && (crash.phase === 'approach' || crash.phase === 'fall')) return 'Stay in the armored vehicle';
    return undefined;
  },
  // E only climbs out of the open hatch during a hold.
  drivingHold: (world, carId) => {
    const mission = world.missions;
    return !!(mission?.l9 && mission.l9.state.carId === carId && mission.l9.state.phase === 'driving' && mission.l9.driving);
  },
  // The bus and crash lines name their live speaker (Sam, or Private Reyes when he drives).
  caption: (world, id, text) => {
    if (world.scenario !== 'L9') return undefined;
    const driving = world.missions?.l9?.driving.state;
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
  speakingNpc: (world, id) => {
    const subtitle = world.missions?.state.subtitle;
    if (world.scenario !== 'L9' || !subtitle) return false;
    const driving = world.missions?.l9?.driving.state;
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
  crashVehicleId: world => world.missions?.l9?.state.carId,
  // Weapons stay stowed for the whole forced-crash ending.
  scriptedCrash: world => {
    const phase = String(world.missions?.l9?.state.phase);
    return {
      stowed: ['dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(phase),
      downed: ['fall', 'impact', 'dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(phase),
    };
  },
  vehicleRamWarning: (world, vehicleId) => {
    const bus = world.missions?.l9?.driving.state;
    return bus?.busId === vehicleId && (bus.busRamAt ?? 0) > world.tick;
  },
};
