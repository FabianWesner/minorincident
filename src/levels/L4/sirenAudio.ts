type P = readonly [number, number];

/** PO 2026-12-17: the air-raid wail from the town-hall horns for the whole lure (slow 9 s sweeps), then it fades. */
export const l4SirenAudio = {
  holdS: 23,
  fadeS: 4,
  periodS: 9,
  lowHz: 180,
  highHz: 540,
  speakerGain: 1.8,
  bedGain: 0.3,
  speakers: [
    [-21, -18.5],
    [-19.5, -18.5],
  ] as readonly P[],
};
