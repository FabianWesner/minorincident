// How each kind of hair, cloth and flesh moves. Read by the simulation, not stored in the figures' files.
export type Swing = {
  /** Pace of the first joint in swings per second, and how much slower each following one is. */
  hz: number; slower: number;
  /** 1 comes to rest without a swing, 0.2 swings on. */
  damping: number;
  /** Drag of the air, 1/s: what trails behind in a run. */
  air: number;
  /** How far gravity takes over when the figure bends, lies or hangs: 1 falls freely. */
  heavy: number;
  /** Hangs further down than it was sculpted: 0 as sculpted, 1 as if it had been sculpted without weight. */
  sag?: number;
  /** Largest bend of a joint against the one before, radians; for skirts and hems how far from the skin's place, as a share of the length. */
  bend: number;
  /** Thickness in metres at the size of a person (scaled with the figure). */
  thick: number;
  /** How high its middle line lies over the ground, metres at the size of a person; without it half its thickness. */
  rests?: number;
  /** Share of its carrier's movement it goes along with instead of feeling it: 0 swings by its full inertia, 1 as if the head stood still. */
  bound?: number;
  /** Share of its owner's speed it feels as wind; and with it a head that lies or hangs lets it fall like the dead. */
  trail?: number;
  /** The dead, when nothing holds it in shape any more; without it a third of `hz`. */
  dead?: { hz: number; damping: number };
  /** `bend` of the dead, when nothing holds it in shape any more. */
  slack?: number;
  /** On cloth that faces up its own weight holds it where it was sculpted: how fast it gets there, 1/s. */
  cling?: number;
  /** Lies on the head it grows from: it lifts off and falls back, but never swings into it. */
  outside?: boolean;
  /** Which bodies it may meet; a ring has its own list. */
  hits?: string[];
};
const trunk = ['chest', 'belly'];
export const swings: Record<string, Swing> = {
  /** Heavy hair on a rubber band: it goes along with the head and gives a little at every start, stop and blow. With its full inertia it stood out behind her or straight up, and swung through again and again. */
  pony: { hz: 2.2, slower: 1, damping: 0.45, air: 1.8, trail: 1.1, heavy: 1, sag: 0.35, bend: 0.45, bound: 0.95, dead: { hz: 0.6, damping: 3.3 }, slack: 0.8, thick: 0.03, rests: 0.085, hits: ['head', 'neck', 'pack', 'chest'] },
  lock: { hz: 3, slower: 0.75, damping: 0.24, air: 1.6, heavy: 0.6, bend: 0.34, thick: 0.008, hits: ['head', 'neck', 'chest'] },
  mop: { hz: 4.6, slower: 0.85, damping: 0.4, air: 1, heavy: 0.3, bend: 0.1, thick: 0, outside: true },
  curls: { hz: 4.2, slower: 1, damping: 0.22, air: 0.8, heavy: 0.25, bend: 0.28, thick: 0 },
  ribbon: { hz: 2.4, slower: 0.8, damping: 0.2, air: 2.2, heavy: 0.9, bend: 0.85, thick: 0.006, hits: ['belly', 'legR', 'legL'] },
  sash: { hz: 1, slower: 0.85, damping: 0.32, air: 1.6, heavy: 0.9, sag: 1, bend: 1.2, thick: 0.02, cling: 12, hits: [...trunk, 'legL', 'legR'] },
  cord: { hz: 2.1, slower: 0.9, damping: 0.2, air: 0.7, heavy: 0.75, bend: 0.8, thick: 0.008, cling: 12, hits: trunk },
  skirt: { hz: 2.1, slower: 0.72, damping: 0.42, air: 2.2, heavy: 1.7, bend: 0.6, thick: 0.025 },
  vest: { hz: 2.5, slower: 1, damping: 0.24, air: 0.6, heavy: 0.35, bend: 0.22, thick: 0 },
  sleeve: { hz: 2.2, slower: 1, damping: 0.24, air: 1.4, heavy: 0.7, bend: 0.3, thick: 0 },
  hood: { hz: 3, slower: 1, damping: 0.25, air: 0.6, heavy: 0.4, bend: 0.4, thick: 0 },
  pack: { hz: 3.4, slower: 1, damping: 0.26, air: 0, heavy: 0.3, bend: 0.13, thick: 0 },
};
export type Wobble = { hz: number; damping: number; heavy: number; /** Farthest shift in metres of a person. */ most: number };
export const wobbles: Record<string, Wobble> = {
  belly: { hz: 2.1, damping: 0.13, heavy: 0.4, most: 0.06 },
  /** The sides of a round trunk. */
  flank: { hz: 2.6, damping: 0.2, heavy: 0.2, most: 0.04 },
  cheek: { hz: 4.6, damping: 0.18, heavy: 0.6, most: 0.014 },
  ribs: { hz: 6, damping: 0.6, heavy: 0, most: 0.012 },
  /** The pack goes up and down on its straps. */
  pack: { hz: 3, damping: 0.2, heavy: 0.1, most: 0.022 },
};
/** The same parts of someone whose belly is about to burst. */
export const sacks: Record<string, Wobble> = {
  belly: { hz: 1.55, damping: 0.16, heavy: 0.4, most: 0.08 },
  flank: { hz: 1.7, damping: 0.18, heavy: 0.25, most: 0.06 },
};
