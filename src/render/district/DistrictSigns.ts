/** Facility facade sign selection, atlas painting and static sign mesh assembly for a district. */
import { texture as sampleTexture } from 'three/tsl';
import {
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  SRGBColorSpace,
  Uint16BufferAttribute,
  Mesh,
} from 'three/webgpu';
import type { Materials } from '../Materials';
import { facadeSign, type CentreXSign, type XFaceSign } from '../../data/facadeSigns';
import { enamel, streetQuad } from './streetPlates';
import { assetView } from '../../assets/viewTraits';
import { artsOf } from '../districtArt';
import type { DistrictParts } from './DistrictBuild';
type SignBuilding = { id: string; assetId: string; label: string; aabb: { min: number[]; max: number[] } };
type SignPlacement = { assetId: string; id: string; position: [number, number, number]; yaw: number; scale: [number, number, number] };
/** Shared state of one district's sign batch while it is assembled. */
interface SignAtlas {
  canvas: HTMLCanvasElement;
  positions: number[];
  uvs: number[];
  indices: number[];
}
const SIGN_CELL_W = 512,
  SIGN_CELL_H = 128,
  SIGN_COLUMNS = 4;
/** One static facade sign per distinct authored facility name, packed into one atlas and one mesh. */
export function buildFacadeSigns(
  parts: DistrictParts,
  root: Group,
  district: string,
  origin: [number, number],
  buildings: SignBuilding[],
  placements: SignPlacement[],
  materials: Materials,
): void {
  // A district art's freestanding signs (DistrictArt.freestandingSigns) stand on two posts in front of their building.
  const freestanding = (id: string) => artsOf(district).some(art => art.freestandingSigns?.some(prefix => id.startsWith(prefix)));
  const rows = facadeSignRows(buildings);
  const names = artsOf(district).find(art => art.streetNames)?.streetNames;
  const posts = names
    ? placements.filter(p => assetView(p.assetId)?.streetPost).map(p => ({ p, labels: names(p.position[0], p.position[2]) }))
    : [];
  const labels = [...new Set(posts.flatMap(post => post.labels))];
  const cells = rows.length + labels.length;
  if (!cells) return;
  const canvas = document.createElement('canvas');
  canvas.width = SIGN_CELL_W * SIGN_COLUMNS;
  canvas.height = SIGN_CELL_H * Math.ceil(cells / SIGN_COLUMNS);
  const atlas: SignAtlas = { canvas, positions: [], uvs: [], indices: [] };
  const ctx = canvas.getContext('2d')!;
  rows.forEach((b, i) => {
    const px = (i % SIGN_COLUMNS) * SIGN_CELL_W,
      py = Math.floor(i / SIGN_COLUMNS) * SIGN_CELL_H;
    parts.signs.push(drawSignCell(ctx, b, px, py));
    appendCell(atlas, atlas.indices, i);
    pushSignQuad(atlas.positions, b, placements, freestanding(b.id));
  });
  const indicesBySign = rows.map((_, i) => atlas.indices.slice(i * 6, i * 6 + 6));
  // The lodge entrance marker is freestanding; its two posts share the sign batch.
  rows.forEach((b, i) => {
    if (freestanding(b.id)) addSignPosts(atlas, indicesBySign[i], i, placements.find(row => row.id === b.id)!);
  });
  rows.forEach((b, i) => {
    const sign = facadeSign(b.id);
    if (sign?.face === 'centre-x' && sign.brackets) addSignBrackets(atlas, indicesBySign[i], i, b, sign);
  });
  labels.forEach((name, index) => {
    const i = rows.length + index;
    ctx.save();
    ctx.translate((i % SIGN_COLUMNS) * SIGN_CELL_W, Math.floor(i / SIGN_COLUMNS) * SIGN_CELL_H);
    enamel(ctx, name, SIGN_CELL_W, SIGN_CELL_H);
    ctx.restore();
  });
  for (const { p, labels: pair } of posts) {
    const indices: number[] = [];
    indicesBySign.push(indices);
    pair.forEach((name, blade) => {
      for (const side of [-1, 1]) {
        appendCell(atlas, indices, rows.length + labels.indexOf(name));
        streetQuad(atlas.positions, p, blade, side);
      }
    });
  }
  addSignBatchMesh(parts, root, {
    district,
    origin,
    rows: [...rows, ...posts.map(post => post.p)],
    placements,
    materials,
    atlas,
    indicesBySign,
  });
}

function appendCell(atlas: SignAtlas, indices: number[], i: number) {
  const px = (i % SIGN_COLUMNS) * SIGN_CELL_W,
    py = Math.floor(i / SIGN_COLUMNS) * SIGN_CELL_H;
  const { canvas } = atlas;
  const base = atlas.positions.length / 3,
    u0 = (px + 1) / canvas.width,
    u1 = (px + SIGN_CELL_W - 1) / canvas.width;
  const v0 = 1 - (py + SIGN_CELL_H - 1) / canvas.height,
    v1 = 1 - (py + 1) / canvas.height;
  atlas.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
/** The buildings that get an atlas sign: one per distinct label, minus generic names and assets with their own boards. */
function facadeSignRows(buildings: SignBuilding[]): SignBuilding[] {
  const generic =
    /^(?:.*\bhouse|residential fringe|countryside|city edge|next city|farm outbuilding|outbuilding|building|kessler's cellar)$/i;
  const chosen = new Map<string, SignBuilding>();
  for (const building of buildings) {
    const label = building.label.trim().toLowerCase(),
      sign = facadeSign(building.id);
    if (
      sign?.face !== 'own' &&
      (sign?.onlyLabel === undefined || label === sign.onlyLabel) &&
      (!generic.test(building.label.trim()) || label === 'primate house' || label === 'reptile house') &&
      !chosen.has(label)
    )
      chosen.set(label, building);
  }
  return [...chosen.values()];
}
/** Paints one sign's atlas cell and returns its title. */
function drawSignCell(ctx: CanvasRenderingContext2D, b: SignBuilding, px: number, py: number): string {
  ctx.fillStyle = '#17242b';
  ctx.fillRect(px + 2, py + 2, SIGN_CELL_W - 4, SIGN_CELL_H - 4);
  ctx.strokeStyle = '#c4d2d2';
  ctx.lineWidth = 6;
  ctx.strokeRect(px + 8, py + 8, SIGN_CELL_W - 16, SIGN_CELL_H - 16);
  const title = b.label.trim().replace(/(^|\s)\S/g, c => c.toUpperCase());
  ctx.fillStyle = '#f5f3e9';
  const sign = facadeSign(b.id);
  ctx.font = `600 ${(sign?.face === 'centre-x' ? sign.titlePx : undefined) ?? 60}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, px + SIGN_CELL_W / 2, py + SIGN_CELL_H / 2, SIGN_CELL_W - 50);
  return title;
}
/** Pushes the four corners of one sign board, placed per asset (default: centred on the building's +Z face). */
function pushSignQuad(positions: number[], b: SignBuilding, placements: SignPlacement[], freestanding: boolean): void {
  const min = b.aabb.min,
    max = b.aabb.max;
  const cx = (min[0] + max[0]) / 2,
    cz = (min[2] + max[2]) / 2;
  const lot = () => placements.find(row => row.id === b.id)!;
  const sign = facadeSign(b.id);
  if (sign?.face === 'centre-x') {
    const faceX = cx + sign.dx,
      signY = sign.fromBase ? min[1] + sign.y : sign.y,
      halfWidth = sign.zHalf,
      halfHeight = sign.half;
    positions.push(
      ...[faceX, signY - halfHeight, cz + halfWidth, faceX, signY - halfHeight, cz - halfWidth],
      ...[faceX, signY + halfHeight, cz - halfWidth, faceX, signY + halfHeight, cz + halfWidth],
    );
  } else if (sign?.face === 'z') pushZFaceQuad(positions, lot(), sign.faceZ, sign.xOff, sign.xHalf, sign.y, sign.half);
  else if (freestanding) pushZFaceQuad(positions, lot(), 5.1, 3, 1.1, 1.65, 0.3);
  else if (sign?.face === 'x') pushXFaceQuad(positions, lot(), sign);
  else {
    const width = Math.max(0.95, Math.min(2.35, (max[0] - min[0]) * 0.46)),
      height = 0.58,
      z = max[2] + 0.045;
    const cy = Math.max(1.65, Math.min(3.1, min[1] + (max[1] - min[1]) * 0.55));
    positions.push(
      ...[cx - width / 2, cy - height / 2, z, cx + width / 2, cy - height / 2, z],
      ...[cx + width / 2, cy + height / 2, z, cx - width / 2, cy + height / 2, z],
    );
  }
}
/** A board on the lot's local +Z face at `faceZLocal`, spanning (xOff ± xHalf) wide and (yBase ± yHalf) high. */
function pushZFaceQuad(
  positions: number[],
  p: SignPlacement,
  faceZLocal: number,
  xOff: number,
  xHalf: number,
  yBase: number,
  yHalf: number,
): void {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    faceZ = faceZLocal * p.scale[2];
  const vertex = (side: number, vertical: number) => {
    const x = (xOff + side * xHalf) * p.scale[0];
    positions.push(
      p.position[0] + c * x + s * faceZ,
      p.position[1] + (yBase + vertical * yHalf) * p.scale[1],
      p.position[2] - s * x + c * faceZ,
    );
  };
  vertex(-1, -1);
  vertex(1, -1);
  vertex(1, 1);
  vertex(-1, 1);
}
/** A board on the lot's local +X face (data/facadeSigns.ts). */
function pushXFaceQuad(positions: number[], p: SignPlacement, sign: XFaceSign): void {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    faceX = sign.faceX * p.scale[0],
    y = p.position[1] + sign.y * p.scale[1];
  const vertex = (side: number, vertical: number) => {
    const localZ = (sign.zOff + side * sign.zHalf) * p.scale[2];
    positions.push(p.position[0] + c * faceX + s * localZ, y + vertical * sign.half * p.scale[1], p.position[2] - s * faceX + c * localZ);
  };
  vertex(1, -1);
  vertex(-1, -1);
  vertex(-1, 1);
  vertex(1, 1);
}
/** Appends one quad to sign `i`'s index range, textured with a flat colour from the cell's border. */
function signFace(atlas: SignAtlas, signIndices: number[], i: number, vertices: number[][]): void {
  const uvX = ((i % SIGN_COLUMNS) * SIGN_CELL_W + 24) / atlas.canvas.width,
    uvY = 1 - (Math.floor(i / SIGN_COLUMNS) * SIGN_CELL_H + 24) / atlas.canvas.height;
  const n = atlas.positions.length / 3;
  for (const v of vertices) {
    atlas.positions.push(...v);
    atlas.uvs.push(uvX, uvY);
  }
  signIndices.push(n, n + 1, n + 2, n, n + 2, n + 3);
}
/** The two posts under a freestanding sign. */
function addSignPosts(atlas: SignAtlas, signIndices: number[], i: number, p: SignPlacement): void {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  const vertex = (x: number, y: number, z: number) => [
    p.position[0] + c * x * p.scale[0] + s * z * p.scale[2],
    p.position[1] + y * p.scale[1],
    p.position[2] - s * x * p.scale[0] + c * z * p.scale[2],
  ];
  const face = (vertices: number[][]) => signFace(atlas, signIndices, i, vertices);
  for (const x of [2.05, 3.95]) {
    const x0 = x - 0.06,
      x1 = x + 0.06,
      z0 = 5.04,
      z1 = 5.16;
    face([vertex(x0, 0, z1), vertex(x1, 0, z1), vertex(x1, 1.4, z1), vertex(x0, 1.4, z1)]);
    face([vertex(x1, 0, z0), vertex(x0, 0, z0), vertex(x0, 1.4, z0), vertex(x1, 1.4, z0)]);
    face([vertex(x0, 0, z0), vertex(x0, 0, z1), vertex(x0, 1.4, z1), vertex(x0, 1.4, z0)]);
    face([vertex(x1, 0, z1), vertex(x1, 0, z0), vertex(x1, 1.4, z0), vertex(x1, 1.4, z1)]);
  }
}
/** A centre-x board standing clear of raised original lettering: two short brackets connect it to the entrance panel
 * behind it without adding a draw call. */
function addSignBrackets(atlas: SignAtlas, signIndices: number[], i: number, b: SignBuilding, sign: CentreXSign): void {
  const cx = (b.aabb.min[0] + b.aabb.max[0]) / 2,
    cz = (b.aabb.min[2] + b.aabb.max[2]) / 2,
    y = sign.fromBase ? b.aabb.min[1] + sign.y : sign.y;
  const x0 = cx + sign.dx - 0.325,
    x1 = cx + sign.dx,
    y0 = y - 0.04,
    y1 = y + 0.04;
  const face = (vertices: number[][]) => signFace(atlas, signIndices, i, vertices);
  for (const z of [cz - (sign.zHalf - 0.1), cz + (sign.zHalf - 0.1)]) {
    const z0 = z - 0.04,
      z1 = z + 0.04;
    face([
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ]);
    face([
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [x0, y1, z0],
    ]);
    face([
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ]);
    face([
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ]);
  }
}
/** Uploads the atlas and the sign geometry as one mesh and registers the batch for per-sign visibility. */
function addSignBatchMesh(
  parts: DistrictParts,
  root: Group,
  batch: {
    district: string;
    origin: [number, number];
    rows: Pick<SignBuilding, 'id' | 'assetId'>[];
    placements: SignPlacement[];
    materials: Materials;
    atlas: SignAtlas;
    indicesBySign: number[][];
  },
): void {
  const { district, origin, rows, placements, materials, atlas, indicesBySign } = batch;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(atlas.positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(atlas.uvs, 2));
  geometry.setIndex(new Uint16BufferAttribute(indicesBySign.flat(), 1).setUsage(DynamicDrawUsage));
  geometry.computeVertexNormals();
  parts.signBatches.push({
    geometry,
    district,
    origin,
    ids: rows.map(b => b.id),
    indicesBySign,
    supports: rows.map(b => ({ asset: b.assetId, position: placements.find(p => p.id === b.id)!.position })),
    visible: 'uninitialized',
  });
  parts.ownedGeometry.push(geometry);
  const texture = new CanvasTexture(atlas.canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  parts.textures.push(texture);
  const material = materials.shaded(sampleTexture(texture).rgb.mul(2.5));
  material.side = DoubleSide;
  parts.ownedMaterials.push(material);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'facility-signs';
  mesh.frustumCulled = true;
  root.add(mesh);
}
