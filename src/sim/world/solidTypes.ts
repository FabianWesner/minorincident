/** Shared solid contact coordinates and tolerances used by admission and static hull queries. */
export type Point = { x: number; z: number; y: number; yaw?: number };
export const tolerance = 0.02,
  skin = 0.001;

export interface BodyProof {
  tick: number;
  radius: number;
  exemption: number | string | undefined;
  blocked: number;
  blocker: number;
  crowded: boolean;
  crowdUntil: number;
}
export interface CollisionOffender {
  tick: number;
  actor: number;
  other: number | string;
  depth: number;
  inside: boolean;
  writer: string;
}
