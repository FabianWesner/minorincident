/**
 * Fairhaven after the L4 war (the L5 aftermath, W5): where the five survivors hide, the weapons dropped in the streets, the fires,
 * the Metro station and the authored anchors. L5 plays its search on these facts; L7 later walks the same ruined streets, so the
 * facts live here and neither package reads the other. World metres on D-FAIR (origin at the map centre, X east, Z south).
 */
import { l4ConvoyStations, l4Route, l4RoutePose } from './camp';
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
  lookoutAfterS: 0,
  occupants: 24,
  stationX: 37.7854,
  stationZ: -78,
} as const;

/** How a hiding place hides its survivor. */
export type L5Cover = 'inside' | 'behind';
/** A roster survivor and the hiding place this level puts them in (spec 5.3). */
export interface L5Survivor extends RosterSurvivor {
  /** Hiding place. */
  place: string;
  cover: L5Cover;
  /** Where the survivor is hidden (inside the building or vehicle: out of sight and out of reach) and where the player stands to find them. */
  hideAt: P;
  ringAt: P;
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
    prompt: 'Hold still or press E: open the truck cab',
    cue: { id: 'L5.cue.dale', text: 'Someone is banging on metal, close by.' },
    found: "You… you're real. Take me with you.",
  },
  rosa: {
    place: 'the pharmacy back room',
    cover: 'inside',
    hideAt: [58, 36.8],
    ringAt: [58, 41.3],
    prompt: 'Hold still 1s or press E: open the pharmacy door',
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
    prompt: 'Hold still 1s or press E: pry open the bus door',
    cue: { id: 'L5.cue.sam', text: 'A flashlight blinks inside the wrecked bus on Lakeshore Avenue.' },
    found: 'Thank God. I lost my rifle in the fighting. Take me with you.',
  },
};
export const l5Survivors: readonly L5Survivor[] = survivorRoster.map(s => ({ ...s, ...hiding[s.key], outAt: hiding[s.key].ringAt }));

/** Named world points authored into the L5 layout copy (the cellar anchors come from the layout's own cellar placement). */
export const l5Anchors: Record<string, P> = {
  // Replaced from the actual shared entry door by levelFiveLayouts.
  'l5-out': [66.4, 41.74],
  'l5-plaza': [-17, 3],
  'l5-metro-foot': [38.1854, -50.6],
  'photo-l5-basement-exit': [66.4, 41.74],
  'photo-l5-sign-of-life': [-45, 42.4],
  'photo-l5-group-of-five': [10, -39],
  'photo-l5-metro-shelter': [40.7854, -60.4],
  'photo-l5-metro-doors': [37.7854, -48.5],
};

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
