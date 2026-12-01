/**
 * The five survivors hidden in L5 and carried through the rest of the campaign (L6 shelter, L9 bus, epilogue): names,
 * skins, hiding places, cues. Dale hides in the wrecked L4 convoy truck, so his spot derives from the L4 route.
 */
import { l4ConvoyStations, l4Route, l4RoutePose } from '../levels/L4/data';

type P = readonly [number, number];

/** Followers (E08 escort follow without a fail state) in every level: 2-5 m behind, run slower than the player and every
 *  infected; wait calls, cover search, reaction time, follower HP and the regrouping grace after a rescue. */
export const survivorFollow = {
  minM: 2,
  maxM: 5,
  runMs: 3.8,
  walkMs: 2.6,
  waitCallM: 10,
  waitEveryS: 12,
  coverM: 8,
  reactS: 1.2,
  hp: 60,
  rescueGraceS: 10,
};

/** How a hiding place hides its survivor. */
export type SurvivorCover = 'inside' | 'behind';
export interface RosterSurvivor {
  key: 'dale' | 'rosa' | 'okafor' | 'mia' | 'sam';
  name: string;
  /** Aftermath skin in the asset manifest. */
  model: string;
  role: string;
  /** Hiding place (spec 5.3). */
  place: string;
  cover: SurvivorCover;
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
/** Dale hides in the cab of the second convoy truck, where the L4 column parked on the plaza (now a wreck): out of sight of every street. */
const column = l4Route(),
  truck = l4RoutePose(column, l4ConvoyStations(column.length).end[3]);
const survivors: Omit<RosterSurvivor, 'outAt'>[] = [
  {
    key: 'dale',
    name: 'Dale',
    model: 'npc.dale.aftermath',
    role: 'mechanic',
    place: 'the cab of a wrecked military truck on the plaza',
    cover: 'behind',
    hideAt: [truck.x, truck.z],
    ringAt: [truck.x, truck.z - 3.1],
    prompt: 'Hold still or press E: open the truck cab',
    cue: { id: 'L5.cue.dale', text: 'Someone is banging on metal, close by.' },
    found: "You… you're real. Take me with you.",
  },
  {
    key: 'rosa',
    name: 'Rosa',
    model: 'npc.rosa.aftermath',
    role: 'paramedic',
    place: 'the pharmacy back room',
    cover: 'inside',
    hideAt: [58, 36.8],
    ringAt: [58, 41.3],
    prompt: 'Hold still 1s or press E: open the pharmacy door',
    cue: { id: 'L5.cue.rosa', text: 'Knocking from inside the pharmacy.' },
    found: "You're real. I have not seen anyone in hours. Take me with you.",
  },
  {
    key: 'okafor',
    name: 'Mr. Okafor',
    model: 'npc.mr-okafor.aftermath',
    role: 'retired teacher',
    place: 'the church vestry',
    cover: 'inside',
    hideAt: [-38, -2.7],
    ringAt: [-33.5, -2.7],
    prompt: 'Hold still or press E: open the vestry door',
    cue: { id: 'L5.cue.okafor', text: 'A voice, softly praying, from the church.' },
    found: 'Bless you, child. Please, take me with you.',
  },
  {
    key: 'mia',
    name: 'Mia',
    model: 'npc.mia.aftermath',
    role: 'shop clerk',
    place: 'the apartment stairwell above Harbor Street',
    cover: 'inside',
    hideAt: [-31.8699, -49.2],
    ringAt: [-30.3699, -44.4],
    prompt: 'Hold still or press E: call up the stairwell',
    cue: { id: 'L5.cue.mia', text: 'A radio crackles above Harbor Street.' },
    found: "Is it over? Please say it's over. Take me with you.",
  },
  {
    key: 'sam',
    name: 'Sam',
    model: 'npc.sam.aftermath',
    role: 'hunter',
    place: 'a wrecked bus on Lakeshore Avenue',
    cover: 'behind',
    hideAt: [-45, 46.3],
    ringAt: [-45, 50],
    prompt: 'Hold still 1s or press E: pry open the bus door',
    cue: { id: 'L5.cue.sam', text: 'A flashlight blinks inside the wrecked bus on Lakeshore Avenue.' },
    found: 'Thank God. I lost my rifle in the fighting. Take me with you.',
  },
];

export const survivorRoster: readonly RosterSurvivor[] = survivors.map(s => ({ ...s, outAt: s.ringAt }));
