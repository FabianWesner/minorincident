import { weatherSurface } from './WeatherView';
// Adapted from Bruno Simon folio-2025 World/Grass.js and Wind.js (MIT, commit 41046b5).
import { BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, type Sphere, type Vector3 } from 'three/webgpu';
import { attribute, cos, mix, positionLocal, sin, uniform, renderGroup, vec3, cameraViewMatrix, float } from 'three/tsl';
import { Rng } from '../core/Rng';
import { worldLook } from '../data/worldLook';
import type { DistrictLayout } from '../content/districts/types';
import type { Materials } from './Materials';
import { lawnCellId, lawnGrid } from '../sim/district/lawnFire';
import { assetView } from '../assets/viewTraits';
import { shoots } from './district/grassDetail';

/** Dense, crossed tapered blades. Sparse prefix covers every lawn for mobile. */
export class Grass extends Mesh {
  private readonly fullCount: number;
  private readonly sparseCount: number;
  private readonly fireVertices: Map<string, number[]>;
  private readonly fireStates = new Map<string, string>();
  static material(materials: Materials, phase: ReturnType<typeof windPhase>) {
    const tip = attribute('tip', 'float'),
      burn = attribute('burn', 'float'),
      weight = tip.mul(tip).mul(0.08).mul(materials.look.nodes.windStrength).mul(weatherSurface.windStrength).mul(float(1).sub(burn));
    const blade = shoots(materials.look.nodes, tip);
    const color = blade.color;
    const material = materials.shaded(mix(color, vec3(0.045, 0.035, 0.025), burn));
    material.side = DoubleSide;
    material.normalNode = vec3(0, 1, 0).transformDirection(cameraViewMatrix);
    const gust = sin(positionLocal.x.mul(0.8).add(positionLocal.z.mul(0.35)).add(phase.mul(1.6))).add(
      sin(positionLocal.z.mul(1.7).sub(phase.mul(0.9))).mul(0.35),
    );
    const position = vec3(
      positionLocal.x.add(gust.mul(weight)),
      positionLocal.y.mul(materials.look.nodes.grassHeight.div(0.41)).mul(mix(float(1), float(0.2), burn)),
      positionLocal.z.add(cos(phase.add(positionLocal.x)).mul(weight).mul(0.45)),
    );
    material.positionNode = position.mul(vec3(1, blade.height, 1)).add(vec3(blade.lean.x, 0, blade.lean.y).mul(burn.oneMinus()));
    return material;
  }
  /** Lawns longer than this are cut into tiles, so frustum culling drops the grass far from the camera (one district-wide mesh drew every blade, ~200k triangles). */
  static readonly tileM = 40;
  /** One mesh per lawn tile; the blade-validity grid (footprints, paving) is built once and shared. */
  static tiles(layout: DistrictLayout, material: ReturnType<typeof Grass.material>, seed: number): Grass[] {
    const valid = Grass.validity(layout),
      out: Grass[] = [];
    for (const [index, lawn] of layout.lawns.entries()) {
      const w = lawn.max[0] - lawn.min[0],
        d = lawn.max[1] - lawn.min[1];
      const nx = Math.max(1, Math.ceil(w / Grass.tileM)),
        nz = Math.max(1, Math.ceil(d / Grass.tileM));
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const piece = {
            min: [lawn.min[0] + (w * i) / nx, lawn.min[1] + (d * j) / nz] as [number, number],
            max: [lawn.min[0] + (w * (i + 1)) / nx, lawn.min[1] + (d * (j + 1)) / nz] as [number, number],
          };
          out.push(new Grass(layout, material, seed, [piece], valid, `${index}:${i}:${j}`, index));
        }
    }
    return out;
  }
  /** Keep grass out of solid footprints and pedestrian paths. Bounds are precomputed and bucketed in a 4 m grid (D-GROVE: ~1.6 s -> a few ms per district). */
  private static validity(layout: DistrictLayout): (x: number, z: number) => boolean {
    const cell = 4,
      grid = new Map<number, ((x: number, z: number) => boolean)[]>();
    const key = (cx: number, cz: number) => cx * 100003 + cz;
    const insert = (minX: number, maxX: number, minZ: number, maxZ: number, test: (x: number, z: number) => boolean) => {
      for (let cx = Math.floor(minX / cell); cx <= Math.floor(maxX / cell); cx++)
        for (let cz = Math.floor(minZ / cell); cz <= Math.floor(maxZ / cell); cz++) {
          const list = grid.get(key(cx, cz));
          if (list) list.push(test);
          else grid.set(key(cx, cz), [test]);
        }
    };
    for (const p of layout.placements) {
      if (assetView(p.assetId)?.grassThrough) continue;
      if (p.assetId.includes('tree')) {
        const px = p.position[0],
          pz = p.position[2];
        insert(px - 0.36, px + 0.36, pz - 0.36, pz + 0.36, (x, z) => Math.abs(x - px) < 0.35 && Math.abs(z - pz) < 0.35);
        continue;
      }
      const minX = p.visualAabb.min[0] - 0.1,
        maxX = p.visualAabb.max[0] + 0.1,
        minZ = p.visualAabb.min[2] - 0.1,
        maxZ = p.visualAabb.max[2] + 0.1;
      insert(minX, maxX, minZ, maxZ, (x, z) => x > minX && x < maxX && z > minZ && z < maxZ);
    }
    for (const s of layout.surfaces) {
      if (s.surface !== 'tile' && s.surface !== 'asphalt') continue;
      const minX = Math.min(...s.polygon.map(p => p[0])),
        maxX = Math.max(...s.polygon.map(p => p[0])),
        minZ = Math.min(...s.polygon.map(p => p[1])),
        maxZ = Math.max(...s.polygon.map(p => p[1]));
      insert(minX, maxX, minZ, maxZ, (x, z) => x > minX && x < maxX && z > minZ && z < maxZ);
    }
    return (x: number, z: number) => !(grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []).some(test => test(x, z));
  }
  constructor(
    layout: DistrictLayout,
    material: ReturnType<typeof Grass.material>,
    seed: number,
    lawns: DistrictLayout['lawns'] = layout.lawns,
    valid: (x: number, z: number) => boolean = Grass.validity(layout),
    tile = '',
    lawnIndex = 0,
  ) {
    const rng = new Rng(seed, `grass:${layout.district}${tile ? ':' + tile : ''}`),
      positions: number[] = [],
      tips: number[] = [],
      fireVertices = new Map<string, number[]>();
    const original = layout.lawns[lawnIndex],
      grid = lawnGrid(original);
    const blade = (x: number, z: number, angle: number, height: number, width: number) => {
      const dx = Math.cos(angle) * width,
        dz = Math.sin(angle) * width;
      positions.push(x - dx, 0.015, z - dz, x + dx, 0.015, z + dz, x, height, z);
      tips.push(0, 0, 1);
    };
    let sparseCount = 0;
    for (const density of [5, 23]) {
      for (const lawn of lawns) {
        const count = Math.ceil((lawn.max[0] - lawn.min[0]) * (lawn.max[1] - lawn.min[1]) * density);
        for (let i = 0; i < count; i++) {
          const x = lawn.min[0] + rng.next() * (lawn.max[0] - lawn.min[0]),
            z = lawn.min[1] + rng.next() * (lawn.max[1] - lawn.min[1]);
          if (!valid(x, z)) continue;
          const height = 0.15 + rng.next() ** 2 * 0.26,
            angle = rng.next() * Math.PI,
            width = 0.045 + rng.next() * 0.035;
          const id = lawnCellId(
            layout.district,
            lawnIndex,
            Math.min(grid.nx - 1, Math.floor((x - original.min[0]) / grid.width)),
            Math.min(grid.nz - 1, Math.floor((z - original.min[1]) / grid.depth)),
          );
          const vertices = fireVertices.get(id) ?? [];
          vertices.push(positions.length / 3);
          fireVertices.set(id, vertices);
          blade(x, z, angle, height, width);
          blade(x, z, angle + Math.PI / 2, height * 0.85, width);
        }
      }
      if (density === 5) sparseCount = positions.length / 3;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('tip', new Float32BufferAttribute(tips, 1));
    geometry.setAttribute('burn', new Float32BufferAttribute(new Float32Array(tips.length), 1).setUsage(DynamicDrawUsage));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    super(geometry, material);
    this.fullCount = positions.length / 3;
    this.sparseCount = sparseCount;
    this.fireVertices = fireVertices;
    this.name = 'grass-gpu-wind';
    this.receiveShadow = true;
    // Every tile uses the same material and attribute layout. PreRenderer draws
    // all tiles, but only needs one representative to compile that program.
    this.userData.preRenderShared = true;
  }
  /** At street height the lawn surface continues behind its individual blades. */
  inRange(eye: Vector3, bounds: Sphere): boolean {
    bounds.copy(this.geometry.boundingSphere!).applyMatrix4(this.matrixWorld);
    return bounds.distanceToPoint(eye) < 16;
  }
  syncFire(states: ReadonlyMap<string, string>): void {
    const burn = this.geometry.getAttribute('burn');
    let changed = false;
    for (const [id, starts] of this.fireVertices) {
      const state = states.get(id) ?? 'intact';
      if (this.fireStates.get(id) === state) continue;
      this.fireStates.set(id, state);
      const value = state === 'scorched' ? 1 : state === 'burning' ? 0.35 : 0;
      for (const start of starts) for (let i = 0; i < 6; i++) burn.setX(start + i, value);
      changed = true;
    }
    if (changed) burn.needsUpdate = true;
  }
  setQuality(low: boolean, density: number = low ? worldLook.grassDensityLow : worldLook.grassDensity): void {
    const maximum = low ? this.sparseCount : this.fullCount,
      ratio = density / (low ? 5 : 28);
    this.geometry.setDrawRange(0, Math.floor((maximum * Math.min(1, ratio)) / 6) * 6);
  }
  dispose(): void {
    this.geometry.dispose();
  }
}
export const windPhase = () => uniform(0).setGroup(renderGroup);
