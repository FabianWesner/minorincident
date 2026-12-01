/** Level 4 presentation: the courier seated in the convoy, the cellar grade and the Fairhaven view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l4 } from './data';
import { l4Of } from './access';

const clock = (ticks: number) => {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const levelFourPresentation: LevelPresentation = {
  view: {
    decayReferences: true,
    flatCorpsePiles: true,
    staticNpcMatrices: true,
    onboardingLessons: [7, 8],
    fullFrameCinematics: true,
    fullShaderWarmUp: true,
    groveInstancing: true,
    cellarGrade: true,
    revealPrewarm: true,
    sharedCrowdRegistry: true,
  },
  ridesAsPassenger: world => !!world.missions?.state.l4?.seated,
  cellar: world => world.scenario === 'L4' && !!world.missions?.state.l4?.descendAt,
  // The street routing may steer around closed streets, but the visible destination stays the cellar door for the
  // whole escape objective.
  markerAnchor: mission => {
    if (mission.def.id === 'L4' && mission.world && mission.state.steps.hide?.status === 'active') {
      const door = mission.def.anchors['l4-cellar-door'];
      if (door) return door;
    }
    return undefined;
  },
  // The final waypoint sits in the storefront entrance; its ring stays visible through the shell at the door.
  ringThroughWalls: (mission, anchor) =>
    mission.def.id === 'L4' &&
    mission.state.steps.hide?.status === 'active' &&
    Math.hypot(anchor.x - mission.def.anchors['l4-cellar-door'].x, anchor.z - mission.def.anchors['l4-cellar-door'].z) < 0.01,
  objectiveText: (mission, fallback) => {
    const s = mission.state,
      w = mission.world;
    if (s.l4?.phase === 'war') {
      const third = s.l4.director.lines[2];
      const end = Math.min(
        s.l4.warAt + l4.lineBreak.defenseS * 60,
        (third.brokeAt || s.l4.turnAt + l4.director.lines[2].dueS * 60) + l4.lineBreak.fallBackS * 60,
      );
      // PO 10-23: the fight is at the wall. An Alpha battering a breach site, then the open breach, name the place.
      const b = s.l4.breaches ?? {},
        open = (['west', 'north', 'south'] as const).filter(k => b[k]?.openAt).sort((p, q) => b[q]!.openAt - b[p]!.openAt)[0];
      const coming = (['west', 'north', 'south'] as const).find(k => b[k]?.announcedAt && !b[k]?.openAt);
      const text = open ? `Hold the ${open} breach` : coming ? `Alpha at the ${coming} wall` : fallback;
      return `${text} · ${clock(end - w.tick)} remaining`;
    }
    if (s.l4?.barredAt && s.steps.wait?.status === 'active')
      return `${fallback} · ${clock(s.l4.barredAt + l4.cellar.battleAfterBarredS * 60 - w.tick)} remaining`;
    return undefined;
  },
  speakingNpc: (world, id) =>
    world.scenario === 'L4' && world.missions?.state.subtitle?.id === 'L4.gun' && world.missions.state.l4?.qmId === id,
  // The evacuation buses of the convoy carry the evacuees round-robin.
  coachRoster: (world, coachId) => {
    const convoy = world.missions?.state.l4;
    const buses = convoy?.convoyIds.filter((_, index) => l4.convoy.vehicles[index].asset === 'veh.evac-bus') ?? [];
    return convoy && buses.includes(coachId)
      ? convoy.evacueeIds.filter((_, index) => index % buses.length === buses.indexOf(coachId))
      : undefined;
  },
  scriptedSeatVehicle: world => {
    const state = world.missions?.state.l4;
    return state?.seated ? state.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)] : undefined;
  },
  // The tank and the helicopter enter during the war.
  futureVehicleAssets: world => (world.scenario === 'L4' ? [l4.tank.asset, l4.heli.asset] : []),
  // The quartermaster issues the machine gun on the alarm tick (no pickup entity).
  issuedWeapons: world => (l4Of(world.missions) ? [l4.machineGun.id] : []),
};
