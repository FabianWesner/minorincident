/**
 * The run lanes of the D-CURE dispersal complex (L10 finale): dodge/run polylines in the finale's local frame (console at the
 * origin, ground plane [x, z]). District content: the D-CURE photo anchors name them; the L10 finale assembly
 * (src/levels/L10/data/finale.ts) lists them beside its props.
 */
export interface FinaleLane {
  id: string;
  /** Dodge/run polyline, ground plane. */ points: [number, number][];
  /** Free corridor half width the nav must keep clear. */ halfWidth: number;
  note: string;
}

/** Connected rocket-dodge / run lanes (each starts on an earlier lane), all inside the hold zone and clear of every prop. */
export const cureFinaleLanes: FinaleLane[] = [
  {
    id: 'lane-ew',
    points: [
      [-22, 2],
      [-10, 2],
      [0, 6],
      [12, 4],
      [22, 2],
    ],
    halfWidth: 2.5,
    note: 'west-east run past the console, the approach continues into it',
  },
  {
    id: 'lane-n',
    points: [
      [-4, 4.4],
      [-4, 8],
      [2, 18],
      [10, 20],
    ],
    halfWidth: 2.5,
    note: 'north loop between tank B and the sphere tank',
  },
  {
    id: 'lane-s',
    points: [
      [4.5, 5.25],
      [4.5, -3],
      [4.5, -12],
      [4.5, -20],
    ],
    halfWidth: 2.5,
    note: 'south lane between the platform and tank A, passes the installation point',
  },
];
