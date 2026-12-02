/** Level 4 presentation: the courier seated in the convoy, the cellar grade and the Fairhaven view switches. */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l4, l4InfectedArchetypes, l4InfectedLooks, l4FirefighterLooks } from './data';
import { pedestrianLooks } from '../../data/npcs';
import { l4Of } from './access';
import { dHypot } from '../../core/deterministicMath';

const clock = (ticks: number) => {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const levelFourPresentation: LevelPresentation = {
  config: {
    loading: {
      fullShaderWarmUp: true,
      revealPrewarm: true,
      sharedCrowdRegistry: true,
    },
    district: {
      decayReferences: true,
      townInstancing: true,
    },
    lighting: {
      indoorGrade: true,
    },
    camera: {
      fullFrameCinematics: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the convoy',
        arrival: 'the military camp',
        turn: 'the plaza',
        'line-1': 'the first defense line',
        nests: 'the gun nests',
        armor: 'the armored vehicles',
        'line-break': 'the cellar entrance',
      },
      onboardingLessons: [7, 8],
    },
    actors: {
      flatCorpsePiles: true,
      staticNpcMatrices: true,
    },
    crowd: {
      castOnly: true,
      heroTiers: true,
      futureAlphas: true,
      // Sprinters always wear a shared soldier/civilian/suit skin: their unused default batch need not delay loading.
      castRoles: () => l4InfectedArchetypes.filter(id => id !== 'infected.sprinter'),
      castLooks: [...l4InfectedLooks, ...l4FirefighterLooks],
      bakedDelivery: true,
      sharedHumanSurface: true,
      // The low far mesh reads as triangular camouflage at the close zoom: bodies keep their close surface.
      humanCorpseDetail: true,
      lowCrowdBudget: true,
      fixedCast: true,
      // The fixed close cast is prepared behind the loading barrier: no first-use LOD0 bake during the war.
      heroModels: [...pedestrianLooks.models, 'npc.national-guard'],
      waitingIdles: true,
      relaxedSoldiers: true,
    },
    audio: { baseAlarm: { ...l4.alarm, trigger: 'l4.firstTurn' }, vehicleRadio: l4.radio },
  },
  camera: {
    ridesAsPassenger: world => !!world.systems.missions?.state.l4?.seated,
  },
  courier: {
    // The quartermaster issues the machine gun on the alarm tick (no pickup entity).
    issuedWeapons: world => (l4Of(world.systems.missions) ? [l4.machineGun.id] : []),
  },
  lighting: {
    indoor: world => world.scenario === 'L4' && !!world.systems.missions?.state.l4?.descendAt,
  },
  story: {
    speaking: (world, id) =>
      world.scenario === 'L4' && world.systems.missions?.state.subtitle?.id === 'L4.gun' && world.systems.missions.state.l4?.qmId === id,
  },
  objective: {
    // The street routing may steer around closed streets, but the visible destination stays the cellar door for the
    // whole escape objective.
    marker: mission => {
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
      dHypot(anchor.x - mission.def.anchors['l4-cellar-door'].x, anchor.z - mission.def.anchors['l4-cellar-door'].z) < 0.01,
    text: (mission, fallback) => {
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
  },
  vehicle: {
    // The evacuation buses of the convoy carry the evacuees round-robin.
    coachRoster: (world, coachId) => {
      const convoy = world.systems.missions?.state.l4;
      const buses = convoy?.convoyIds.filter((_, index) => l4.convoy.vehicles[index].asset === 'veh.evac-bus') ?? [];
      return convoy && buses.includes(coachId)
        ? convoy.evacueeIds.filter((_, index) => index % buses.length === buses.indexOf(coachId))
        : undefined;
    },
    seatVehicle: world => {
      const state = world.systems.missions?.state.l4;
      return state?.seated ? state.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)] : undefined;
    },
    // The tank and the helicopter enter during the war.
    futureAssets: world => (world.scenario === 'L4' ? [l4.tank.asset, l4.heli.asset] : []),
  },
  audio: {
    // The convoy bus plays its radio from the ride until the outbreak alarm (the first turn leaves the plaza phase).
    vehicleRadio: world => {
      const s = world.systems.missions?.state.l4;
      return s
        ? {
            on: s.phase === 'convoy' || s.phase === 'plaza',
            seated: !!s.seated,
            busId: s.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)],
          }
        : undefined;
    },
    siegeSince: world => world.systems.missions?.state.l4?.barredAt,
  },
};
