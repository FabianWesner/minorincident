import { survivorRoster } from '../../data/survivorRoster';
/** E24 tuning in metres/seconds. The shelter falls on a seeded clock; losses never fail the mission. */
export const l6 = {
  flashlight: { x: 5, z: -0.65 },
  shelter: 24,
  breach: {
    model: 'npc.civilian-man-a.aftermath',
    firstCount: 4,
    secondCount: 5,
  },
  follow: {
    speed: 2.2,
    rejoinM: 5,
    strayM: 15,
    regroupM: 10,
    strayDwellS: 2,
    columnM: 25,
    gateGroupM: 8,
  },
  infected: 33,
  pressure: { group: 2, intervalS: 14, aheadM: 8, behindM: 8 },
  tunnel: { start: 30, end: 246, z: 15, width: 6.9 },
  exit: { centerZ: 15.9, approachZ: 14.1 },
  gates: [90, 150, 210],
  /** PO 12-16 "close automatically as soon as all survivors and the user have passed ... solid wall ... stay closed at least
   * for like 5 seconds, and then zombies can break through": the gate shuts itself `closeS` after the courier is `clearM`
   * past its line with every living survivor through (one still behind and within `reachM` holds it open), stays shut for
   * `holdS`, then infected can bash it open. The bulkhead around the 2.2 m opening is solid from wall to wall up to `top`. */
  gate: { closeS: 1, clearM: 0.9, reachM: 25, holdS: 5, wall: { half: 0.4, base: 0.55, top: 3.15, opening: 1.1, bore: 3.8 } },
  /** PO 10-20 #64: a closed entry hatch takes one bash per second from its waiting arrivals and breaks after `hits` (8 s). */
  hatch: { hits: 8, hitS: 1, safeS: 15, promptM: 3.3, standM: 0.9 },
  checkpoints: ['shelter', 'abandon', 'retreat-pressure', 'gate-90', 'mid-tunnel', 'gate-150', 'gate-210', 'exit-platform'],
  caption: 'Night. Still alive.',
} as const;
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
export const l6InjuryLines = {
  treatment: 'That ankle is swollen. Keep the wrap tight; I will help you stand.',
  patient: 'It hurts to put weight on it. Please do not leave me behind.',
  retreat: 'Stay with the crowd. We keep moving together.',
  tunnel: 'Into the tunnel! Everybody, move!',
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
