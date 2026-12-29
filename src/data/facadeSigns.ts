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
  /** Board centre height: world metres, or metres above the footprint's base with `fromBase`. */
  readonly y: number;
  readonly fromBase?: true;
  readonly zHalf: number;
  readonly half: number;
  /** Lettering size in atlas pixels (default 60). */
  readonly titlePx?: number;
  /** Two short brackets join the board to the authored entrance panel 0.325 m behind it. */
  readonly brackets?: true;
}
/** A board on the lot's local +Z face: face distance, board centre along local X and height, and half extents. */
export interface ZFaceSign {
  readonly face: 'z';
  readonly faceZ: number;
  readonly xOff: number;
  readonly xHalf: number;
  readonly y: number;
  readonly half: number;
}
/** The asset carries its own named board in its authored LODs: no atlas sign. */
export interface OwnBoard {
  readonly face: 'own';
}
export type FacadeSign = (XFaceSign | CentreXSign | ZFaceSign | OwnBoard) & {
  /** The asset's LOD2 carries the board (it covers the unlettered top row of the entrance directory): the atlas board shows
   * only while the building draws LOD2. */
  readonly lod2Board?: true;
  /** Only buildings of this asset placed under this label (lower case) get the board. */
  readonly onlyLabel?: string;
};

/** The hospital LOD2 board covers the unlettered top row of its entrance directory. */
const facadeSignsByAsset: Readonly<Record<string, FacadeSign>> = {
  'bld.garage-detached': { face: 'x', faceX: 1.53, y: 3.25, zOff: 0, zHalf: 0.7, half: 0.09 },
  'bld.hospital': { face: 'x', faceX: 10.54, y: 3.09, zOff: -8, zHalf: 2.35, half: 0.35, lod2Board: true },
  'bld.mainstreet-brick': { face: 'x', faceX: 2.86, y: 5.6, zOff: -0.025, zHalf: 0.525, half: 0.25 },
  'bld.park-lodge': { face: 'x', faceX: 3.955, y: 2.64, zOff: 0, zHalf: 1.1, half: 0.075 },
  'bld.zoo-gate': { face: 'x', faceX: 4.75, y: 3.21, zOff: 0, zHalf: 0.9, half: 0.17 },
  'bld.police-station': { face: 'x', faceX: 4.19, y: 2.96, zOff: 3, zHalf: 1.2, half: 0.17 },
  'bld.police': { face: 'x', faceX: (4.19 * 10) / 12, y: (2.96 * 5) / 6.85, zOff: 1.5, zHalf: 0.6, half: (0.17 * 5) / 6.85 },
  'bld.cure-security-post': { face: 'x', faceX: 4.69, y: 4.38, zOff: -0.25, zHalf: 1.1, half: 0.12 },
  'bld.cure-motor-shelter': { face: 'x', faceX: 4.45, y: 4.3, zOff: 0, zHalf: 1.1, half: 0.2 },
  'bld.cure-warehouse': { face: 'x', faceX: 12.61, y: 5.75, zOff: 0, zHalf: 1.1, half: 0.1 },
  // The vestibule wall above the canopy backs the full board.
  'bld.cure-lab-main': { face: 'centre-x', dx: 13.705, y: 4.1, zHalf: 2.3, half: 0.19, titlePx: 96 },
  // Replaces the lettering on the authored entrance board; it stands clear of the raised original letters.
  'bld.reptile-house': { face: 'centre-x', dx: 5.08, y: 3, fromBase: true, zHalf: 1.2, half: 0.28, brackets: true },
  'bld.supermarket': { face: 'z', faceZ: 4.563, xOff: 0, xHalf: 1.1, y: 3.1, half: 0.2 },
  'bld.pharmacy': { face: 'z', faceZ: 3.22, xOff: 0, xHalf: 1.1, y: 3.1, half: 0.2 },
  // The gym's camera-facing entrance is on local +Z; a tree screens the +X side.
  'bld.gym': { face: 'z', faceZ: 7.05, xOff: 0, xHalf: 1.5, y: 3.2, half: 0.35 },
  // The Food Court reuses the diner lot; its low entrance monument on local +X is not tree-screened. Other diners keep
  // their own board.
  'bld.joes-diner': { face: 'x', faceX: 1.405, y: 2.24, zOff: 4.2175, zHalf: 1.35, half: 0.9, onlyLabel: 'food court' },
  // Named physical signs in the authored LODs. The fire station keeps its own "SUNSET GROVE / FIRE DEPT" board; a second
  // atlas board over it flipped with the see-through cut.
  'bld.gas-station': { face: 'own' },
  'bld.maple-hardware': { face: 'own' },
  'bld.school': { face: 'own' },
  'bld.substation': { face: 'own' },
  'bld.fire-station': { face: 'own' },
};

/** Sign lookup by the local building name, retained for consumers of the shared table. */
export const facadeSigns: Readonly<Record<string, FacadeSign>> = Object.fromEntries(
  Object.entries(facadeSignsByAsset).map(([id, sign]) => [id.slice(4), sign]),
);

/** The sign of a building asset (`bld.<name>`), if it has one. */
export function facadeSignOfAsset(assetId: string): FacadeSign | undefined {
  return facadeSign(`${assetId}:`);
}
/** The sign of a placed building (by its `bld.<name>:` id), if its asset has one. */
export function facadeSign(buildingId: string): FacadeSign | undefined {
  const asset = /^bld\.([a-z-]+):/.exec(buildingId)?.[1] ?? '';
  return Object.hasOwn(facadeSigns, asset) ? facadeSigns[asset] : undefined;
}
