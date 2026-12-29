/** PO 2026-12-21: the siren calls a real reinforcement (two fireteams of four riflemen) that holds the Lakeshore
 * post and fights beside the courier, and its soldiers draw infected like the courier when they fire or are close. */
type P = readonly [number, number];

export const l4SirenSquad = {
  /** First fireteam arrives ~5 s after the siren, second ~15 s; each holds its posts with the ordinary army rifle stats. */
  fireteams: [
    {
      delayS: 5,
      from: [24, 47] as P,
      posts: [
        [-1, 29.5],
        [-7.5, 29],
        [2, 33.5],
        [-6, 36.5],
      ] as readonly P[],
    },
    {
      delayS: 15,
      from: [29, 48] as P,
      posts: [
        [-8.5, 24.5],
        [4, 25.5],
        [-1, 20.5],
        [5, 30],
      ] as readonly P[],
    },
  ] as readonly { readonly delayS: number; readonly from: P; readonly posts: readonly P[] }[],
  face: [-12, 12] as P,
  arrivedM: 2,
  reportS: 20,
} as const;

/** After the siren, a live soldier firing within `shotM` or standing within `nearM` is sensed as a threat like the courier.
 * Bodies farther than `armyJoinM` from the courier keep joining the army's retreat fight. */
export const l4SirenThreat = {
  nearM: 16,
  shotM: 16,
  /** A sensed live soldier counts like the courier with this threat priority (m) over her and bystanders. */
  soldierBiasM: 12,
  armyJoinM: 30,
} as const;
