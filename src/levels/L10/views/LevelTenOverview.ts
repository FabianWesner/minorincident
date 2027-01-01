import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
} from 'three/webgpu';
import { positionGeometry, positionView, positionWorld } from 'three/tsl';
import { Sculpt } from '../../../render/props/Sculpt';
import { aerialMap, valley } from './valley';
import { Rng } from '../../../core/Rng';
import { noise } from '../../../render/SurfaceDetail';
import { worldAssets } from '../../../content/assets/worldDefinitions';
import { palette } from '../../../data/palette';
import type { DistrictWorld } from '../../../sim/world/DistrictWorld';

/** Keep the distinctive finale/campus/farm silhouettes; other buildings use the two-draw map LOD. */
export const overviewLandmarks = new Set([
  'bld.farm-barn-ruin',
  'bld.farm-house-ruin',
  'bld.cure-motor-shelter',
  'bld.cure-lab-main',
  'bld.cure-lab-annex',
  'kit.dispersal-turbine-hall',
  'kit.dispersal-filtration-tower',
  'kit.dispersal-tank-bullet',
  'kit.dispersal-tank-sphere',
  'kit.dispersal-platform',
]);

const mistClouds = 22;
/** The first sun on the land, as the light of the last scenes has it. */
const dawn = new Color(palette.mustardLight).lerp(new Color(palette.orange), 0.25).multiplyScalar(0.8);
const groveRadiusM = 110;
const crownCount = 3200;

/** At altitude a tree is a sunlit crown with a blue foot. Use the same
 * silhouette for all stands and vary its scale and lean per instance. */
function treetops(bounds: DistrictWorld['nav']) {
  const s = new Sculpt(8),
    rng = new Rng(51, 'canopy');
  s.profile(
    palette.apronSage,
    [0, 0, 0],
    [
      [0, 0.64, 0.7],
      [0.2, 1, 1],
      [0.68, 0.86, 0.7],
      [1, 0, 0],
    ],
  );
  s.egg(palette.oliveLight, [0.44, 0.7, 0.13], [0.65, 0.48, 0.52]);
  const crowns = new InstancedMesh(s.geometry(), new MeshBasicNodeMaterial({ vertexColors: true, fog: false }), crownCount);
  const t = new Object3D(),
    shade = new Color();
  const marginM = 2500;
  let index = 0;
  for (let n = 0; n < 230; n++) {
    const x = bounds.min[0] + rng.next() * (bounds.max[0] - bounds.min[0]);
    const z = (n % 2 ? 1 : -1) * (bounds.max[1] + groveRadiusM + rng.next() * marginM);
    for (let i = 0; i < 16 && index < crownCount; i++) {
      const radius = 15 + rng.next() * 22;
      t.position.set(x + groveRadiusM * (2 * rng.next() - 1), 0, z + groveRadiusM * (2 * rng.next() - 1));
      t.rotation.y = rng.next() * Math.PI;
      t.scale.set(radius, radius * 1.3, radius);
      t.updateMatrix();
      crowns.setMatrixAt(index, t.matrix);
      crowns.setColorAt(index++, shade.setScalar(0.65 + rng.next() * 0.55));
    }
  }
  crowns.count = index;
  return crowns;
}

/** Stamp a pitched roof with warm east and shaded west pitches in one batch. */
function rooftops(world: DistrictWorld) {
  const s = new Sculpt();
  for (const d of world.districts)
    for (const p of d.decay.placements) {
      if (overviewLandmarks.has(p.assetId) || worldAssets[p.assetId]?.category !== 'building' || d.decay.removed.includes(p.id)) continue;
      const { min, max } = p.visualAabb;
      const x = (min[0] + max[0]) / 2 + d.origin[0],
        z = (min[2] + max[2]) / 2 + d.origin[1];
      const w = max[0] - min[0],
        depth = max[2] - min[2],
        height = max[1];
      s.box(palette.sidewalk, [x, height * 0.36, z], [w, height * 0.72, depth]);
      const roof = w > 18 ? palette.denimLight : palette.brick;
      for (const side of [-1, 1]) {
        const ridge = height * 0.88,
          pitch = side * 0.5;
        const half = w / 2 + 0.5;
        const line = (y: number, offset: number): [number, number, number][] => [
          [x - side * half, y, z + offset],
          [x + side * half, y, z + offset],
        ];
        s.sheet(roof, [line(ridge * 0.8, depth * pitch), line(height, 0)], [side > 0 ? 0.68 : 1.28, 1.15]);
      }
    }
  return new Mesh(s.geometry(), new MeshBasicNodeMaterial({ vertexColors: true, fog: false, side: DoubleSide }));
}

export class LevelTenOverview extends Group {
  readonly landmarks = overviewLandmarks;
  private readonly buildings: ReturnType<typeof rooftops>;
  private readonly landscape: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly forest: InstancedMesh;
  private readonly mist: InstancedMesh;
  private readonly mistTransform = new Object3D();

  constructor(world: DistrictWorld) {
    super();
    this.name = 'L10-panorama';
    this.visible = false;
    const map = aerialMap(world.districts[0].layout.roads.edges);
    const terrain = new PlaneGeometry(valley.extentM, valley.extentM);
    this.landscape = new Mesh(terrain, new MeshBasicNodeMaterial({ map, color: dawn, fog: false }));
    this.landscape.rotation.x = -Math.PI / 2;
    this.landscape.position.set(valley.centreX, -0.04, 0);
    this.buildings = rooftops(world);
    this.forest = treetops(world.nav);
    const vapour = new MeshBasicNodeMaterial({ color: palette.teeLavender, transparent: true, depthWrite: false, fog: false });
    vapour.opacityNode = positionGeometry.xz
      .length()
      .smoothstep(0.05, 0.95)
      .oneMinus()
      .pow(1.5)
      .mul(noise(positionWorld.xz.mul(0.009)).mul(0.09).add(0.07))
      // Banks near the lens would wash out the whole picture.
      .mul(positionView.z.negate().smoothstep(500, 1600));
    this.mist = new InstancedMesh(new SphereGeometry(1, 16, 8), vapour, mistClouds);
    this.mist.frustumCulled = false;
    this.add(this.landscape, this.buildings, this.forest, this.mist);
  }
  setCureTide(x: number, z: number, radius: number): void {
    // The tide follows the route west from the complex: low banks of green dust spread over the whole level.
    for (let i = 0; i < mistClouds; i++) {
      const u = i / (mistClouds - 1),
        spread = Math.min(radius, 3800) * (0.05 + u * 0.95),
        cloud = this.mistTransform;
      cloud.position.set(x - spread, 22 + (i % 3) * 12, z + Math.sin(i * 2.4) * (60 + (i % 5) * 34));
      cloud.scale.set(170 + (i % 3) * 80, 20 + (i % 4) * 10, 120 + (i % 4) * 45);
      cloud.updateMatrix();
      this.mist.setMatrixAt(i, cloud.matrix);
    }
    this.mist.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.forest.dispose();
    this.mist.dispose();
    this.landscape.material.map?.dispose();
    for (const mesh of [this.landscape, this.buildings, this.forest, this.mist]) {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
  }
}
