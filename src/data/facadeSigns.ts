/**
 * Facade sign boards of building assets, keyed by asset name (the `bld.<name>:` part of a placed building id): where the
 * district view mounts the atlas board of a building whose entrance is not on the default +Z face, and its lettering
 * size. Local units, scaled by the placement.
 */

/** A board on the lot's local +X face: face distance, board height, board centre along local Z and half extents. */
export interface XFaceSign {
  readonly face: 'x';
  readonly faceX: number;
  readonly y: number;
  readonly zOff: number;
  readonly zHalf: number;
  readonly half: number;
}
/** A board on the +X face measured from the building's footprint centre (world-aligned AABB), with its own lettering. */
export interface CentreXSign {
  readonly face: 'centre-x';
  readonly dx: number;
  readonly y: number;
  readonly zHalf: number;
  readonly half: number;
  /** Lettering size in atlas pixels (default 60). */
  readonly titlePx?: number;
}
export type FacadeSign = XFaceSign | CentreXSign;

/** The hospital LOD2 board covers the unlettered top row of its entrance directory. */
export const facadeSigns: Readonly<Record<string, FacadeSign>> = {
  'garage-detached': { face: 'x', faceX: 1.53, y: 3.25, zOff: 0, zHalf: 0.7, half: 0.09 },
  hospital: { face: 'x', faceX: 10.54, y: 3.09, zOff: -8, zHalf: 2.35, half: 0.35 },
  'mainstreet-brick': { face: 'x', faceX: 2.86, y: 5.6, zOff: -0.025, zHalf: 0.525, half: 0.25 },
  'park-lodge': { face: 'x', faceX: 3.955, y: 2.64, zOff: 0, zHalf: 1.1, half: 0.075 },
  'zoo-gate': { face: 'x', faceX: 4.75, y: 3.21, zOff: 0, zHalf: 0.9, half: 0.17 },
  'police-station': { face: 'x', faceX: 4.19, y: 2.96, zOff: 3, zHalf: 1.2, half: 0.17 },
  police: { face: 'x', faceX: (4.19 * 10) / 12, y: (2.96 * 5) / 6.85, zOff: 1.5, zHalf: 0.6, half: (0.17 * 5) / 6.85 },
  'cure-security-post': { face: 'x', faceX: 4.69, y: 4.38, zOff: -0.25, zHalf: 1.1, half: 0.12 },
  'cure-motor-shelter': { face: 'x', faceX: 4.45, y: 4.3, zOff: 0, zHalf: 1.1, half: 0.2 },
  'cure-warehouse': { face: 'x', faceX: 12.61, y: 5.75, zOff: 0, zHalf: 1.1, half: 0.1 },
  // The vestibule wall above the canopy backs the full board.
  'cure-lab-main': { face: 'centre-x', dx: 13.705, y: 4.1, zHalf: 2.3, half: 0.19, titlePx: 96 },
};

/** The sign of a placed building (by its `bld.<name>:` id), if its asset has one. */
export function facadeSign(buildingId: string): FacadeSign | undefined {
  const asset = /^bld\.([a-z-]+):/.exec(buildingId)?.[1] ?? '';
  return Object.hasOwn(facadeSigns, asset) ? facadeSigns[asset] : undefined;
}
