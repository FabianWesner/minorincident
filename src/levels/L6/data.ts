import { survivorRoster } from '../../data/survivorRoster';
import { dCos } from '../../core/deterministicMath';
/** E24 tuning in metres/seconds. The shelter falls on a seeded clock; losses never fail the mission. */
export const l6 = {
  shelter: { high: 24, low: 24 },
  breach: {
    model: 'npc.civilian-man-a.aftermath',
    first: [30, 40],
    firstCount: 4,
    secondCount: 5,
    secondDelay: [20, 30],
    abandonS: 15,
    telegraphS: 2,
    streamS: 10,
  },
  follow: {
    speed: 2.2,
    stragglerM: 15,
    collectM: 3,
    rejoinM: 5,
    strayM: 15,
    regroupM: 10,
    strayDwellS: 2,
    aheadM: 12,
    columnM: 25,
    gateGroupM: 8,
  },
  infected: { high: 33, low: 33 },
  pressure: { group: 2, intervalS: 14, aheadM: 8, behindM: 8 },
  tunnel: { start: 30, end: 246, z: 15, width: 6.9 },
  exit: { centerZ: 15.9, approachZ: 14.1 },
  gates: [90, 150, 210],
  /** PO 10-20 #64: a closed entry hatch takes one bash per second from its waiting arrivals and breaks after `hits` (8 s). */
  hatch: { hits: 8, hitS: 1, safeS: 15, promptM: 3.3, standM: 0.9 },
  checkpoints: ['shelter', 'abandon', 'retreat-pressure', 'gate-90', 'mid-tunnel', 'gate-150', 'gate-210', 'exit-platform'],
  caption: 'Night. Still alive.',
} as const;
/** Benches for the shelter's sitting routine, including slots for carried L5 survivors. */
export const l6ShelterSeats = Array.from({ length: Math.ceil((l6.shelter.high + survivorRoster.length - 1) / 5) }, (_, k) => {
  const i = 1 + k * 5,
    yaw = i % 2 ? Math.PI : 0;
  // The eastern first-row routine stood on the station stairs (x 4.3..7.7). Keep its
  // bench and standing approach on the shelter floor beside them.
  const x = i === 6 ? 2.5 : -8 + (i % 8) * 2.3 - dCos(yaw) * 0.33;
  return { x, z: -11 + Math.floor(i / 8) * 2.5, yaw };
});
export const l6BreachModels = [
  l6.breach.model,
  'npc.civilian-man-b.aftermath',
  'npc.civilian-woman-b.aftermath',
  'npc.civilian-woman-a',
  'npc.civilian-elderly',
] as const;
/** Fixed shelter and maintenance cast, including every possible carried L5 survivor. */
export const l6CastModels = [
  ...new Set([
    ...l6BreachModels,
    'npc.marcus.aftermath',
    'npc.shelter-survivor.bandaged',
    'npc.shelter-survivor.lying',
    'npc.shelter-survivor.sitting',
    'npc.civilian-man-b.aftermath',
    'npc.civilian-woman-b.aftermath',
    ...survivorRoster.map(s => s.model),
  ]),
];
export const l6Doors = [
  { x: -10, z: -18 },
  { x: 10, z: -18 },
  ...[54, 126, 198].map(x => ({ x, z: 11.2 })),
  ...[78, 162, 228].map(x => ({ x, z: 18.8 })),
];
export const l6PhotoSpots = [
  ['l6-shelter-calm', [0, -2]],
  ['l6-first-breach', [-10, -14]],
  ['l6-shelter-fails', [0, -4]],
  ['l6-tunnel-retreat', [110, 15]],
  ['l6-chokepoint', [150, 15]],
  ['l6-straggler', [130, 15]],
  ['l6-exit-night', [268, 15]],
] as const;
export const l6InjuryLines = {
  treatment: 'That ankle is swollen. Keep the wrap tight; I will help you stand.',
  patient: 'It hurts to put weight on it. Please do not leave me behind.',
  retreat: 'Stay with the crowd. We keep moving together.',
  straggler: 'My leg hurts, but I can keep up. Stay with the crowd!',
  rejoin: 'Lean on me. We will get you to the others.',
};

/** Alternating sides leave the opposite half of the tunnel open. */
export const l6Entries = [2, 5, 3, 6, 4, 7].map((door, i) => ({ door, count: 1, label: i % 2 ? 'Maintenance hatch' : 'Side passage' }));
/** Only authored service mouths admit tunnel cohorts; announced arrivals stay bound to their own hatch. */
export function l6SpawnCandidates(requested: number, wave: number, closedDoors: readonly number[]): number[] {
  const serviceDoors = l6Entries.map(entry => entry.door);
  const route =
    wave === 1 || wave === 2
      ? [0, 1].filter(door => door === requested)
      : wave === 4 || wave === 5
        ? serviceDoors.filter(door => door === requested)
        : wave === 3
          ? [...serviceDoors.filter(door => door === requested), ...serviceDoors.filter(door => door !== requested)]
          : [];
  return route.filter(index => !closedDoors.includes(index));
}
/** r42 Alpha mix (docs/design/boss-and-alpha-moves.md: L6 Screamer in the tunnels, Leaper): the front member of these entry doors. */
export const l6HatchAlphas: Readonly<Record<number, 'screamer' | 'leaper'>> = { 3: 'screamer', 4: 'leaper' };
