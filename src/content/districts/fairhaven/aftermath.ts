/**
 * Fairhaven after the L4 war (the L5 aftermath, W5): where the five survivors hide, the weapons dropped in the streets, the fires,
 * the Metro station and the authored anchors. L5 plays its search on these facts; L7 later walks the same ruined streets, so the
 * facts live here and neither package reads the other. World metres on D-FAIR (origin at the map centre, X east, Z south).
 */
import { l4ConvoyStations, l4Route, l4RoutePose } from './camp';
import { dCos, dSin } from '../../../core/deterministicMath';
import { survivorRoster, type RosterSurvivor } from '../../../data/survivorRoster';

type P = readonly [number, number];

/** Street pickups share their positions/assets with the W5 dressing and their action ids with campaign carry-over. */
export const l5DroppedWeapons = (
  [
    [-26.2, -11.4, 'wpn.assault-rifle'],
    [-24.6, 16, 'wpn.assault-rifle'],
    [-13.4, -2.6, 'wpn.assault-rifle'],
    [-31.6, 5.4, 'wpn.machine-gun'],
    [-9, 12.4, 'wpn.assault-rifle'],
    [7, -8.4, 'wpn.pistol'],
    [-20, 4, 'wpn.shotgun'],
    [-72, 44.8, 'wpn.assault-rifle'],
  ] as const
).map(([x, z, assetId], i) => ({
  x,
  z,
  assetId,
  yaw: i * 2.1,
  actionId:
    assetId === 'wpn.pistol' ? 'weapon.handgun' : assetId === 'wpn.machine-gun' ? 'weapon.army-mg' : assetId.replace('wpn.', 'weapon.'),
}));

/** Metro: the trigger at the foot of the entrance, every living follower crosses, the residents are shown briefly, then the shutter rolls shut. */
export const l5Metro = {
  triggerM: 1.2,
  gatherM: 15,
  waitS: 10,
  occupantViewS: 3,
  /** The shutter is down after so long, the screen goes dark, and the level is over (s). */
  shutterS: 5,
  darkS: 5.3,
  overS: 6.2,
  lookoutAfterS: 0,
  occupants: 24,
  occupantBounds: { min: 20, max: 30 },
  rescuedSurvivorCapacity: survivorRoster.length,
  stationX: 37.7854,
  stationZ: -78,
} as const;

/** How a hiding place hides its survivor. */
export type L5Cover = 'inside' | 'behind';
/** The door in the side of a wreck, in metres of the wreck's own frame (+x ahead, +z its right). */
export interface WreckDoor {
  /** Where the wreck stands. */
  wreck: { x: number; z: number; yaw: number };
  /** The middle of the opening in its right side, and half its width. */
  along: number;
  across: number;
  half: number;
  /** Height of the floor behind it, and where the way down begins and ends, outwards from the opening. */
  floor: number;
  steps: readonly [from: number, to: number];
  /** How far inside he sits. */
  inside: number;
  /** Straight out so far before he turns: past what lies beside the wreck. */
  clear: number;
  /** The leaf: its lower and upper edge over the ground, its colour in the palette, and one or two wings. */
  leaf: { from: number; to: number; colour: 'schoolBusYellow' | 'olive'; wings: 1 | 2 };
}
/** The middle of the door and the way out of it, in the world. */
export function wreckDoorway({ wreck: w, along, across }: WreckDoor): { x: number; z: number; nx: number; nz: number } {
  const nx = dSin(w.yaw),
    nz = dCos(w.yaw);
  return { x: w.x + along * nz + across * nx, z: w.z - along * nx + across * nz, nx, nz };
}
/** A roster survivor and the hiding place this level puts them in (spec 5.3). */
export interface L5Survivor extends RosterSurvivor {
  /** Hiding place. */
  place: string;
  cover: L5Cover;
  /** Where the survivor is hidden (inside the building or vehicle: out of sight and out of reach) and where the player stands to find them. */
  hideAt: P;
  ringAt: P;
  /** The front door does not open: out at the back, and this way round the corner. */
  round?: readonly P[];
  /** Out through this door of the wreck. */
  door?: WreckDoor;
  /** Past the courier, by these places into the open: between her and the wreck the wreck would cover him. The last one is where he stands and speaks. */
  past?: readonly P[];
  /** Reachable discovery anchor: the sound, interaction and reveal all use ringAt. */
  prompt: string;
  outAt: P;
  /** Sign of life: what the player hears within 25 m (subtitle) and the line the survivor says when found. */
  cue: { id: string; text: string };
  found: string;
}
/** Dale hides in the cab of the second convoy truck, where the war's column parked on the plaza (now a wreck): out of sight of every street. */
const column = l4Route(),
  truck = l4RoutePose(column, l4ConvoyStations(column.length).end[3]);
const hiding: Record<RosterSurvivor['key'], Omit<L5Survivor, keyof RosterSurvivor | 'outAt'>> = {
  dale: {
    place: 'the cab of a wrecked military truck on the plaza',
    cover: 'behind',
    hideAt: [truck.x, truck.z],
    ringAt: [truck.x, truck.z - 3.1],
    // The burned-out column stands a little out of line (aftermathLayout.ts).
    door: { wreck: { x: truck.x, z: truck.z, yaw: truck.yaw + 0.06 }, along: 0.67, across: 1.29, half: 0.55, floor: 1.16, steps: [-0.15, 0.75], inside: 0.95, clear: 0.9, leaf: { from: 1.02, to: 2.76, colour: 'olive', wings: 1 } },
    past: [
      [truck.x + 1.2, truck.z - 2.8],
      [truck.x + 1.2, truck.z - 4.7],
    ],
    prompt: 'Hold still or press E: open the truck cab',
    cue: { id: 'L5.cue.dale', text: 'Someone is banging on metal inside the army truck on the plaza.' },
    found: "You… you're real. Take me with you.",
  },
  rosa: {
    place: 'the pharmacy back room',
    cover: 'inside',
    hideAt: [58, 36.8],
    ringAt: [58, 41.3],
    round: [
      [57.6, 33.8],
      [54.2, 33.8],
      [54.2, 40.9],
    ],
    prompt: 'Hold still 1s or press E: call through the pharmacy door',
    cue: { id: 'L5.cue.rosa', text: 'Knocking from inside the pharmacy.' },
    found: "You're real. I have not seen anyone in hours. Take me with you.",
  },
  okafor: {
    place: 'the church vestry',
    cover: 'inside',
    hideAt: [-38, -2.7],
    ringAt: [-33.5, -2.7],
    prompt: 'Hold still or press E: open the vestry door',
    cue: { id: 'L5.cue.okafor', text: 'A voice, softly praying, from the church.' },
    found: 'Bless you, child. Please, take me with you.',
  },
  mia: {
    place: 'the apartment stairwell above Harbor Street',
    cover: 'inside',
    hideAt: [-31.8699, -49.2],
    ringAt: [-30.3699, -44.4],
    prompt: 'Hold still or press E: call up the stairwell',
    cue: { id: 'L5.cue.mia', text: 'A radio crackles above Harbor Street.' },
    found: "Is it over? Please say it's over. Take me with you.",
  },
  sam: {
    place: 'a wrecked bus on Lakeshore Avenue',
    cover: 'behind',
    hideAt: [-45, 46.3],
    ringAt: [-45, 50],
    door: { wreck: { x: -45, z: 46.3, yaw: 0.04 }, along: 1.53, across: 1.56, half: 0.52, floor: 0.98, steps: [-0.7, 0.45], inside: 1.2, clear: 1.75, leaf: { from: 0.45, to: 2.95, colour: 'schoolBusYellow', wings: 2 } },
    prompt: 'Hold still 1s or press E: pry open the bus door',
    cue: { id: 'L5.cue.sam', text: 'A flashlight blinks inside the wrecked bus on Lakeshore Avenue.' },
    found: 'Thank God. I lost my rifle in the fighting. Take me with you.',
  },
};
export const l5Survivors: readonly L5Survivor[] = survivorRoster.map(s => ({ ...s, ...hiding[s.key], outAt: hiding[s.key].past?.at(-1) ?? hiding[s.key].ringAt }));

export const l5Fires: readonly { at: P; r: number; deep?: boolean }[] = [
  { at: [-20, 24.6], r: 1.2 },
  { at: [12.2, -12], r: 1.4 },
  { at: [-12.4, 8], r: 1.2 },
  { at: [-12.4, -10], r: 1.2 },
  { at: [-6, 44.4], r: 1.0 },
  { at: [15.8, 12.6], r: 1.0 },
  { at: [30, -43.4], r: 1.0 },
  { at: [-58.4, 22], r: 1.0 },
  { at: [-47, -29], r: 1.6, deep: true },
  { at: [23.9, -8.5], r: 1.6, deep: true },
  { at: [40, 12.2], r: 1.6, deep: true },
  { at: [-68, -1.2], r: 1.6, deep: true },
  { at: [-31.9, -51], r: 1.6, deep: true },
];
