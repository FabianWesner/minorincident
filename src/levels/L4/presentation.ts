/** Level 4 presentation: the courier seated in the convoy, the cellar grade and the Fairhaven view switches. */
import type { AccentFire, LevelPresentation } from '../../presentation/levelPresentation';
import { l4, l4InfectedArchetypes, l4InfectedLooks, l4FirefighterLooks } from './data';
import { pedestrianLooks } from '../../data/npcs';

const clock = (ticks: number) => {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// Keep indices stable when the next block catches. The shared emitter
// owns lifetime, culling, smoke, embers and the practical light pool.
const depot: readonly AccentFire[] = [
  { x: -30.48, z: 4.03, radius: 1.55, car: false, radiance: 1.59, preburnS: 0.74 },
  { x: -10.67, z: -14.8, radius: 1.91, car: true, radiance: 1.73, preburnS: 0.58 },
];
const column: readonly AccentFire[] = [
  ...depot,
  { x: -10.76, z: 10.77, radius: 1.44, car: true, radiance: 1.16, preburnS: 1.22 },
  { x: -24.31, z: 13.21, radius: 1.86, car: false, radiance: 1.42, preburnS: 0.85 },
];
export const harborFires: readonly AccentFire[] = [
  { x: 40.76, z: -42.61, radius: 1.73, car: true, radiance: 1.55, preburnS: 1.06 },
  { x: -8.05, z: -42.9, radius: 1.85, car: true, radiance: 1.5, preburnS: 1.3 },
  { x: -46.77, z: -42.59, radius: 1.79, car: true, radiance: 1.63, preburnS: 1.15 },
];
const retreat: readonly AccentFire[] = [
  ...column,
  { x: -23.92, z: -6.49, radius: 2.08, car: false, radiance: 1.78, preburnS: 1.27 },
  { x: -11.12, z: 2.1, radius: 2.03, car: true, radiance: 1.6, preburnS: 0.98 },
  { x: 23.65, z: 43.08, radius: 1.62, car: true, radiance: 1.74, preburnS: 1.38 },
  { x: 51.56, z: 5.82, radius: 1.81, car: true, radiance: 1.37, preburnS: 1.06 },
  { x: 51.84, z: -21.18, radius: 1.64, car: true, radiance: 1.82, preburnS: 1.33 },
  ...harborFires,
];
const quiet: readonly AccentFire[] = [];

export const levelFourPresentation: LevelPresentation = {
  config: {
    loading: {
      fullShaderWarmUp: true,
    },
    district: {
      decayReferences: true,
      townInstancing: true,
    },
    lighting: {
      indoorGrade: true,
      cutawayFadeM: 6.7,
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
      modelAssets: { 'veh.fuel-truck': 'veh.bowser' },
    },
    crowd: {
      civilianAlarm: ({ states }) => !!states.turned && !states.barred,
      castOnly: true,
      heroTiers: true,
      futureAlphas: true,
      // Sprinters always wear a shared soldier/civilian/suit skin: their unused default batch need not delay loading.
      castRoles: () => l4InfectedArchetypes.filter(id => id !== 'infected.sprinter'),
      castLooks: [...l4InfectedLooks, ...l4FirefighterLooks],
      bakeDeliveryWaitMs: Infinity,
      sharedHumanSurface: true,
      // The low far mesh reads as triangular camouflage at the close zoom: bodies keep their close surface.
      lowPoseHoldDistanceM: 3,
      lowOffscreenMuzzleBudget: 0,
      castRefreshFrames: Infinity,
      // The fixed close cast is prepared behind the loading barrier: no first-use LOD0 bake during the war.
      heroModels: [...pedestrianLooks.models, 'npc.national-guard'],
      waitingIdles: true,
      idleSoldierAimPitch: -0.62,
    },
    audio: { baseAlarm: { ...l4.alarm, trigger: 'l4.firstTurn', retrigger: 'l4.siren' } },
  },
  camera: {
    ridesAsPassenger: world => !!world.systems.missions?.state.l4?.seated,
  },
  lighting: {
    indoor: world => !!world.systems.missions?.state.l4?.descendAt,
    fireSources(world) {
      const state = world.systems.missions?.state.l4;
      if (!state || state.descendAt) return quiet;
      if (state.lineBreakAt) return retreat;
      const [first, nests] = state.director.lines;
      return nests?.brokeAt ? column : first?.brokeAt ? depot : quiet;
    },
  },
  story: {
    speaking: (world, id) =>
      world.scenario === 'L4' && world.systems.missions?.state.subtitle?.id === 'L4.gun' && world.systems.missions.state.l4?.qmId === id,
  },
  objective: {
    // The street routing may steer around closed streets, but the visible destination stays the cellar door for the
    // whole escape objective.
    marker: mission => {
      if (mission.world && mission.state.steps.hide?.status === 'active') {
        const door = mission.def.anchors['l4-cellar-door'];
        if (door) return door;
      }
      return undefined;
    },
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
  },
};
