import type { InfectedStrike } from '../../../data/motionTimings';

export type StandingMove = Exclude<InfectedStrike, 'ankle' | 'snap'>;
// Body-space angles in degrees. Mirroring swaps the arms and the signs of both outward angles.
// Elevation is independent on each bone, so an elbow can fold without shortening the forearm.
type Arm = [upperElevation: number, upperOut: number, lowerElevation: number, lowerOut: number];
type Weight = [advance: number, drop: number, lateral: number];
type Spine = [pitch: number, twist: number, roll: number, gaze: number];
type Key = [hips: Weight, spine: Spine, lead: Arm, other?: Arm];
type Beat = {
  step: [forward: number, out: number];
  /** After the hit the other foot has to catch him, there. */
  save?: [forward: number, out: number];
  wind: Key;
  hit: Key;
  follow: Key;
};

// Positive pitch arches back. Positive twist pulls the striking shoulder back.
// Positions are fractions of the loaded leg length, independent of character height.
// prettier-ignore
export const strikeKeys: Record<StandingMove, Beat> = {
  reach: {
    step: [0.79, 0.09],
    wind: [[-0.09,0.11,-0.09], [-8,12,-7,8], [30,72,48,38], [21,68,35,34]],
    hit: [[0.67,0.14,0.06], [-58,-9,3,-12], [46,12,41,3], [37,14,39,4]],
    follow: [[0.59,0.18,0.08], [-61,-18,8,-27], [4,1,-17,-25], [-5,9,-23,-21]],
  },
  rake: {
    step: [0.48,0.25],
    wind: [[-0.05,0.07,0.17], [-14,49,6,2], [8,115,19,94], [-41,32,14,-4]],
    hit: [[0.51,0.12,-0.07], [-28,-31,-13,-10], [12,-16,4,-38], [-36,127,-56,121]],
    follow: [[0.21,0.19,-0.22], [-39,-84,-21,-28], [-12,-82,-36,-110], [-38,143,-64,166]],
  },
  cleave: {
    step: [0.5,0.15],
    wind: [[0.1,-0.035,0], [30,0,0,40], [72,110,91,16], [68,104,89,6]],
    hit: [[0.45,0.33,0.01], [-51,-8,3,-29], [-9,18,-41,-10]],
    follow: [[0.41,0.39,0.04], [-68,-15,6,-57], [-24,16,-65,2]],
  },
  shove: {
    step: [0.69,0.21],
    wind: [[-0.19,0.38,0], [-39,0,0,-6], [-14,159,35,28]],
    hit: [[0.69,0.22,0], [-10,0,0,-3], [-4,6,-6,-2]],
    follow: [[0.64,0.19,0], [-16,0,0,-5], [-27,30,-12,28]],
  },
  bite: {
    step: [0.53,0.04],
    wind: [[0.03,0.05,0.06], [-14,-21,14,39], [-68,-12,56,-48]],
    hit: [[0.66,0.07,0.04], [-77,-9,16,-61], [-64,10,57,-52]],
    follow: [[0.22,0.17,-0.08], [-51,27,-16,-41], [-81,40,52,-29]],
  },
  stumble: {
    step: [0.64,0.18],
    save: [0.98,0.12],
    wind: [[-0.08,0.19,-0.18], [-36,22,-39,-44], [-66,86,-70,0], [17,103,-39,77]],
    hit: [[0.49,0.25,0.17], [-74,-34,36,-47], [-17,16,-41,3], [8,149,-35,129]],
    follow: [[0.57,0.36,0.12], [-84,-13,15,-62], [-47,12,-76,-8], [-32,132,-67,85]],
  },
  flail: {
    step: [0.42,0.22],
    wind: [[0.07,0.02,-0.13], [7,21,-24,24], [78,61,97,46], [-38,81,-21,56]],
    hit: [[0.48,0.13,0.16], [-27,-26,29,-17], [0,26,-18,-29], [74,71,95,54]],
    follow: [[0.03,0.06,-0.15], [2,34,-31,30], [48,72,88,24], [-34,56,-42,7]],
  },
  howl: {
    step: [0,0],
    wind: [[-0.05,0.16,0], [-14,0,0,15], [-52,68,-31,53]],
    hit: [[0.14,-0.04,0], [26,0,0,66], [-23,104,-16,88]],
    follow: [[0.13,-0.03,0], [19,0,0,56], [-34,107,-21,92]],
  },
  shriek: {
    step: [0,0.16],
    wind: [[-0.08,0.39,0], [-25,0,0,-25], [19,82,9,-62]],
    hit: [[-0.03,0.36,0], [-52,0,0,-18], [11,66,7,-73]],
    follow: [[-0.09,0.33,0], [-47,6,-9,-22], [13,73,9,-76]],
  },
};
