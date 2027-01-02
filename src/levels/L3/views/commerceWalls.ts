import { Mesh, Object3D, type Group, type Vector3 } from 'three/webgpu';
import { attribute, varying } from 'three/tsl';
import { palette } from '../../../data/palette';
import type { StaticCollider } from '../../../content/districts/types';
import type { DistrictArtBuild } from '../../../render/districtArt';
import { runningBond } from '../../../render/district/surfacePaint';
import { Sculpt } from '../../../render/props/Sculpt';

import { blastWall, cordon, quay, spanRail, stationFence } from './perimeter';

type Bounds = StaticCollider['aabb'];
const capHeight = 0.139;
const postSpacing = 3.2;
const bedSpacing = 1.57;

function partyWall(s: Sculpt, { min, max }: Bounds) {
  const x = (min[0] + max[0]) / 2,
    z = (min[2] + max[2]) / 2;
  const width = max[0] - min[0],
    depth = max[2] - min[2],
    top = max[1];
  const skirting = 0.422;
  s.box(palette.brick, [x, (top + skirting) / 2, z], [width, top - skirting, depth]);
  s.box(palette.canvasTan, [x, skirting / 2, z], [width + 0.062, skirting, depth]);
  s.box(palette.navy, [x, skirting, z], [width + 0.069, 0.04, depth]);
  s.box(palette.navySeam, [x, top, z], [width + 0.065, 0.061, depth + 0.07]);
  s.box(palette.sidewalk, [x, top + capHeight / 2, z], [width + 0.146, capHeight, depth + 0.14], 0.033);
  const bays = Math.ceil(depth / postSpacing);
  for (let i = 0; i <= bays; i++) {
    const centre = min[2] + 0.13 + ((depth - 0.26) * i) / bays;
    s.box(palette.brick, [x, top / 2, centre], [width + 0.132, top, 0.26]);
    s.box(palette.canvasTan, [x, top + 0.125, centre], [width + 0.232, 0.16, 0.367], 0.041);
    for (const side of [-1, 1]) {
      const railX = x + side * (width / 2 + 0.076);
      s.box(palette.navy, [railX, top - 0.493, centre], [0.048, 0.385, 0.16]);
      s.box(palette.khakiLight, [railX, top - 0.43, centre], [0.063, 0.093, 0.174]);
    }
    s.box(palette.sidewalk, [x, 0.279, centre], [width + 0.214, 0.549, 0.372]);
  }
}

function garden(s: Sculpt, refs: Object3D[], { min, max }: Bounds) {
  const width = max[0] - min[0],
    depth = max[2] - min[2],
    xMid = (max[0] + min[0]) / 2,
    zMid = (max[2] + min[2]) / 2;
  s.box(palette.woodWarm, [xMid, max[1] / 2, zMid], [width, max[1], depth]);
  s.box(palette.foliageDark, [xMid, max[1] - 0.047, zMid], [width - 0.18, 0.14, depth - 0.18]);
  for (const z of [min[2], max[2]]) {
    for (const y of [0.13, 0.36, 0.59]) s.box(palette.khakiSeam, [xMid, y, z], [width, 0.202, 0.065]);
    for (let x = min[0] + 0.12; x < max[0]; x += bedSpacing) {
      s.box(palette.khaki, [x, 0.372, z], [0.106, 0.744, 0.146]);
    }
  }
  const nx = Math.ceil(width / bedSpacing),
    nz = Math.ceil(depth / bedSpacing);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = min[0] + ((i + 0.5) * width) / nx,
        z = min[2] + ((j + 0.5) * depth) / nz;
      const leaf = new Object3D();
      leaf.position.set(x, max[1] + 0.057, z);
      leaf.scale.set((0.64 * width) / nx, 0.42 + 0.14 * Math.sin(x * 11 + z * 2), (0.65 * depth) / nz);
      refs.push(leaf);
    }
}

const sectionsByKind: Record<string, (s: Sculpt, bounds: Bounds) => void> = {
  'party-wall': partyWall,
  'sec-fence': stationFence,
  't-wall': blastWall,
  'razor-wire': cordon,
  'highway-jersey': spanRail,
  parapet: quay,
};

const sectionLength = 36;
export const terraceKey = 'terrace-trim';

// The reverse view down the viaduct takes in every block of the city.
// Drop whole sections only beyond the district's 73 m street range,
// with a further margin for shadows. The overhead view keeps its own culling.
export function showTerraces(sections: readonly Object3D[], eye: Vector3 | undefined) {
  for (const section of sections) {
    if (!(section instanceof Mesh)) continue;
    const { center, radius } = section.geometry.boundingSphere;
    const origin = section.parent!.position;
    section.visible = !eye || Math.hypot(center.x + origin.x - eye.x, center.z + origin.z - eye.z) <= 90 + radius;
  }
}

export function terraceTrim(root: Group, { district, materials, foliage, ownedMaterials, keep }: DistrictArtBuild) {
  const beds: Object3D[] = [];
  const sections = new Map<string, Sculpt>();
  for (const { id, aabb } of district.layout.colliders) {
    const kind = id.split(':')[1];
    const draw = sectionsByKind[kind];
    if (!draw && kind !== 'back-garden') continue;
    // Keep opposite sides of the avenue independently cullable and within 16-bit indices.
    const key = `${Math.floor(aabb.min[0] / sectionLength)},${Math.floor(aabb.min[2] / sectionLength)}`;
    const s = sections.get(key) ?? new Sculpt();
    sections.set(key, s);
    if (kind === 'back-garden') garden(s, beds, aabb);
    else draw(s, aabb);
  }
  foliage.addCrowns(beds, ['foliageDark', 'foliageLight'], district.origin);
  const ink = varying(attribute('color', 'vec3'));
  const brick = ink.r.greaterThan(ink.g.mul(3.9));
  const material = materials.shaded(brick.select(runningBond(ink), ink)).seeThrough();
  ownedMaterials.push(material);
  return [...sections.values()].map(s => {
    const mesh = new Mesh(s.geometry(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.geometry.computeBoundingSphere();
    keep(terraceKey, mesh);
    root.add(mesh);
    return mesh.geometry;
  });
}
