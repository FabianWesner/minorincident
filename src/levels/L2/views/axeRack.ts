import { ExtrudeGeometry, Shape, type BufferGeometry } from 'three/webgpu';
import { axeStandX } from '../data';

/** The back of the rack, metres out from its anchor: before the brick pier and the frame of the bay, which stood through it. */
export const axeRackX = 1.7 - axeStandX;
type Size = readonly [number, number, number];
/**
 * The rack around its anchor in the station frame: a board with a pale frame, on it the axe with a wooden haft and a red head.
 * The axe hangs on the free side, away from the bay: the lamp and the bollard stand before the other half.
 */
export const axeRackParts: readonly { part: 'frame' | 'board' | 'haft' | 'head' | 'edge'; size: Size; at: Size }[] = [
  { part: 'frame', size: [0.08, 1.5, 1.7], at: [axeRackX, 1.55, 0] },
  { part: 'board', size: [0.12, 1.3, 1.5], at: [axeRackX + 0.05, 1.55, 0] },
  { part: 'haft', size: [0.14, 1.3, 0.14], at: [axeRackX + 0.16, 1.5, 0.38] },
  { part: 'head', size: [0.14, 0.5, 0.56], at: [axeRackX + 0.17, 1.99, 0.47] },
  { part: 'edge', size: [0.15, 0.5, 0.56], at: [axeRackX + 0.17, 1.99, 0.47] },
];

/** One metre along x, the outline in the plane of the board: from the pick by the haft to the flared blade, and the ground edge of the blade. */
const outline = (points: readonly (readonly [number, number])[]): BufferGeometry => {
  const shape = new Shape();
  points.forEach(([z, y], i) => (i ? shape.lineTo(-z, y) : shape.moveTo(-z, y)));
  return new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
};
export const axeHead = () =>
  outline([
    [-0.5, 0.02],
    [-0.28, 0.2],
    [0.04, 0.2],
    [0.36, 0.5],
    [0.44, 0.26],
    [0.47, 0],
    [0.44, -0.26],
    [0.36, -0.5],
    [0.04, -0.2],
    [-0.28, -0.16],
  ]);
export const axeEdge = () =>
  outline([
    [0.27, 0.42],
    [0.36, 0.5],
    [0.46, 0.27],
    [0.5, 0],
    [0.46, -0.27],
    [0.36, -0.5],
    [0.27, -0.42],
    [0.35, -0.2],
    [0.37, 0],
    [0.35, 0.2],
  ]);
