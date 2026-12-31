import { assetView } from '../../assets/viewTraits';
import { Vector3, Group, Matrix4, type BufferGeometry } from 'three/webgpu';
import type { Placement } from '../../content/districts/types';
import type { LevelView, LevelViewHost } from '../levelView';
import { basket, rambler, shrub, trough, troughs } from './flowerClusters';
import { cypress, porchEdging, porchSpray } from './floweringTrees';
import { Sculpt } from '../props/Sculpt';
import { drift, rosette, verge } from './vergePlanting';
import { artsOf } from '../districtArt';
import { clover, patches } from './groundCover';
import { armYaw, lanternReveal } from './lampOcclusion';

function curb(paint: string, compact: boolean) {
  const s = new Sculpt();
  s.box('#534751', [0, 0.005, 0.087], [1, 0.01, 0.206]);
  s.box('#9f8990', [0, 0.012, 0.1], [0.993, 0.01, 0.17]);
  s.box(paint, [0, 0.048, -0.057], [0.991, 0.09, 0.16], compact ? 0 : 0.014);
  return s.geometry();
}

function utilityCover() {
  const s = new Sculpt();
  for (const [h, r, c] of [
    [0, 0.412, '#514854'],
    [0.006, 0.355, '#97816c'],
    [0.012, 0.333, '#403643'],
    [0.018, 0.31, '#645159'],
  ] as const)
    s.profile(
      c,
      [0, h, 0],
      [
        [0, r, r],
        [0.008, r - 0.004, r - 0.004],
      ],
      32,
    );
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.063,
      z = Math.sqrt(0.292 ** 2 - x * x);
    s.box('#483d49', [x, 0.026, 0], [0.025, 0.004, z * 1.92]);
    for (const sign of [-1, 1]) s.box('#ad9075', [x, 0.029, sign * 0.109], [0.028, 0.003, 0.012]);
  }
  for (let j = 0; j < 8; j++) {
    const x = Math.cos(j * 0.7854) * 0.382,
      z = Math.sin(j * 0.7854) * 0.382;
    s.rod('#b59b83', [x, 0.008, z], [x, 0.013, z], 0.013, 0.011, 6);
  }
  return s.geometry();
}

type Instances = { tall: boolean; kind: string; geometry: BufferGeometry; placements: Matrix4[] };
type Stamp = (x: number, y: number, z: number, yaw?: number, scale?: number) => void;
export type BedLayout = (
  plant: (x: number, z: number, scale: number, flower?: boolean) => void,
  planting: Stamp,
  compact: boolean,
  random: () => number,
  cypress: Stamp,
  ornament: (geometry: BufferGeometry) => Stamp,
) => void;
/** Dressing follows the actual street polygons and the displayed surface under
 * each plant. No additional colliders, lane changes, entities or game RNG draws. */
export class Street implements LevelView {
  readonly object = new Group();
  private readonly posts: [number, number][] = [];
  private seed = 3217;
  private random = () => (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  private batches: Instances[] = [];
  constructor(
    private host: LevelViewHost,
    private pavedBed?: (x: number, z: number) => boolean,
    season: 'summer' | 'ash' = 'summer',
    beds?: BedLayout,
  ) {
    this.object.name = 'Street planting';
    const district = host.districts()!;
    const compact = host.quality() === 'low';
    const layout = district.world.districts[0].layout;
    if (season === 'ash') {
      // The burned district keeps its kerbs, utility covers and leaf litter.
      const leaves = this.batch(drift(this.random, false, compact), false, 'leaf');
      this.roads(
        leaves,
        leaves,
        () => {},
        () => {},
      );
      this.installBatches();
      this.update();
      return;
    }
    const bowl = basket(compact);
    const flowers = this.batch(bowl, true, 'basket');
    const planting = this.batch(shrub(compact), true, 'shrub');
    const planter = this.batch(trough(compact), true, 'planter');
    for (const [x, , z] of troughs(layout.decorations ?? [])) planter(x, 0, z, 0);
    const pine = this.batch(cypress(compact), true, 'tree');
    const spray = this.batch(porchSpray(compact), true, 'flower');
    const edging = this.batch(porchEdging(compact));
    const vine = this.batch(rambler(compact), true, 'vine');
    const litter = this.batch(drift(this.random, false, compact), false, 'leaf');
    const petals = this.batch(drift(this.random, true, compact), false, 'petal');
    const grass = this.batch(verge(this.random, compact), false, 'grass');
    const blooms = ['#ff6656', '#ffe886', '#fffbe2', '#fd7fa3', ''].map(c =>
      this.batch(rosette(this.random, c, compact ? 10 : 15), false, 'flower'),
    );
    const plant = (x: number, z: number, scale: number, flower = true) => {
      const h = district.groundAt(x, z) ?? 0;
      if (h > 0.02 || this.pavedBed?.(x, z)) return;
      const n = flower ? Math.floor(this.random() * blooms.length) : 4;
      const yaw = 6.28 * this.random();
      // The lawn continues under the garage and station in the base mesh.
      // Keep the roots clear of the higher forecourts and their rim tiles.
      for (const dx of [-0.2, 0.2]) for (const dz of [-0.2, 0.2]) if (district.world.groundHeight(x + dx, z + dz) > 0.14) return;
      blooms[n](x, h, z, yaw, scale);
    };
    this.roads(litter, petals, grass, plant);
    this.cloverBeds(compact);
    for (const p of layout.placements) {
      const [x, , z] = p.position;
      const traits = assetView(p.assetId);
      if (traits?.planting === 'porch') this.porch(p, spray, edging);
      if (traits?.planting === 'side') {
        const c = Math.cos(p.yaw),
          d = Math.sin(p.yaw),
          scale = p.scale[0];
        for (const k of [-1, 1]) {
          pine(x + (-2.814 * c + k * 3.45 * d) * scale, 0, z + (k * 3.45 * c + 2.814 * d) * scale, p.yaw + k, scale);
          const bed = (u: number, y: number, v: number, size: number) =>
            planting(x + (u * c + k * v * d) * scale, y * scale, z + (k * v * c - u * d) * scale, u + k, size * scale);
          for (const u of [-2.05, 0.45]) bed(u, 0.57, 3.45, 0.94);
          for (let j = 0; j < 5; j++) bed(-1.955 + j * 0.29, 1.033, 3.19, 0.5);
          bed(3.58, 0.84, 2.145, 1.55);
        }
      }
      if (traits?.metalwork === 'lantern') {
        this.posts.push([x, z]);
        flowers(x, 0, z, armYaw);
      }
      const border = traits?.border;
      if (border?.rail && Math.sin(x * 37 + z * 4.1) > 0.13) vine(x, border.rail, z, p.yaw);
      if (traits?.planting === 'base') {
        for (let i = 0; i < 6; i++) plant(x + 0.46 * Math.cos(i), z + 0.46 * Math.sin(i), 0.63 + this.random() * 0.63, i % 2 === 0);
        const a = x + 1,
          b = z + 0.7;
        petals(a, district.groundAt(a, b) ?? 0, b, 2, 1.3);
      } else if (border) {
        const sign = this.random() > 0.5 ? 1 : -1;
        for (let i = 0; i < 3; i++) {
          const side = sign * border.side,
            along = this.random() * 2 - 1;
          plant(
            x + side * Math.cos(p.yaw) + along * Math.sin(p.yaw),
            z - side * Math.sin(p.yaw) + along * Math.cos(p.yaw),
            0.5 + this.random() * 0.56,
            i === 1,
          );
        }
      } else if (traits?.planting === 'pots') {
        for (let i = -1; i <= 1; i++) plant(x - 0.4, z + i * 0.43, 0.96);
      }
    }
    beds?.(plant, planting, compact, this.random, pine, geometry => this.batch(geometry, true));
    this.installBatches(bowl);
    this.update();
  }
  private installBatches(bowl?: BufferGeometry) {
    const materials = this.host.materials!;
    // A district can omit an entire family, e.g. hanging baskets.
    this.batches = this.batches.filter(b => {
      if (b.placements.length) return true;
      b.geometry.dispose();
      return false;
    });
    for (const b of this.batches) {
      const material = materials.fromVertexColors(b.geometry === bowl ? 'surface:basket' : b.tall ? 'surface:facade' : 'surface:garden');
      if (b.geometry === bowl) material.maskNode = lanternReveal(materials.look).mask;
      if (b.tall) material.seeThrough();
      const district = this.host.districts()!;
      district.foliage.addGroundCover(b.geometry, material, b.placements, b.tall, district.loose, b.kind);
    }
  }
  private cloverBeds(compact: boolean) {
    const district = this.host.districts()!;
    const beds = artsOf(district.world.districts[0].id).flatMap(art => art.groundCover ?? []);
    if (!beds.length) return;
    patches(
      beds,
      (x, z) => !this.pavedBed?.(x, z) && (district.groundAt(x, z) ?? Infinity) <= 0.012 && district.world.groundHeight(x, z) < 0.1,
      this.batch(clover(compact), false, 'clover'),
    );
  }
  private porch(p: Placement, spray: ReturnType<Street['batch']>, edging: ReturnType<Street['batch']>) {
    const [x, , z] = p.position;
    const c = Math.cos(p.yaw),
      d = Math.sin(p.yaw),
      scale = p.scale[0];
    edging(x, 0, z, p.yaw, scale);
    const bed = (u: number, v: number, a: number) => {
      const phase = u * 4.12 + v * 3.1 + x;
      spray(
        x + (u * c + v * d) * scale,
        (0.575 + 0.073 * Math.sin(phase)) * scale,
        z + (v * c - u * d) * scale,
        p.yaw + a + 0.38 * Math.cos(phase),
        scale * (0.977 + 0.16 * Math.sin(phase * 2.14)),
      );
    };
    for (const k of [-1, 1]) for (let j = 0; j < 10; j++) bed(-3.59 + j * 0.78, k * 3.445, k < 0 ? Math.PI : 0);
    // Two separate runs leave the front steps open.
    for (const v of [-3.11, -2.453, 0.076, 0.81, 1.65, 2.385, 3.136]) bed(3.987, v, Math.PI / 2);
  }
  private batch(geometry: BufferGeometry, tall = false, kind = 'ornament') {
    geometry.computeBoundingSphere();
    const b: Instances = { tall, kind, geometry, placements: [] };
    this.batches.push(b);
    return (x: number, y: number, z: number, yaw = 0, scale = 1) => {
      b.placements.push(
        new Matrix4()
          .makeRotationY(yaw)
          .scale(new Vector3(scale, scale, scale))
          .setPosition(x, y, z),
      );
    };
  }
  private roads(
    litter: ReturnType<Street['batch']>,
    petals: ReturnType<Street['batch']>,
    grass: ReturnType<Street['batch']>,
    plant: (x: number, z: number, scale: number) => void,
  ) {
    const kerbs = ['#d9b7a3', '#e4bfaa', '#f2ac3d'].map(c => this.batch(curb(c, this.host.quality() === 'low'), false, 'kerb'));
    const cover = this.batch(utilityCover(), false, 'kerb');
    const district = this.host.districts()!;
    const roads = district.world.districts[0].layout.surfaces.filter(s => s.surface === 'asphalt');
    for (const { polygon } of roads) {
      const [[x0, z0], , [x1, z1]] = polygon;
      const vertical = x1 - x0 < z1 - z0;
      const half = (vertical ? x1 - x0 : z1 - z0) / 2;
      const start = vertical ? z0 : x0,
        end = vertical ? z1 : x1;
      for (let t = start + 0.5; t < end; t++) {
        const x = vertical ? (x0 + x1) / 2 : t,
          z = vertical ? t : (z0 + z1) / 2;
        if (Math.floor(t - start) % 19 === 7) cover(x + 0.83, 0.053, z + 0.87, this.random() * 3);
        for (const sign of [-1, 1]) {
          const dx = vertical ? sign : 0,
            dz = vertical ? 0 : sign;
          const yaw = Math.atan2(-dx, -dz);
          const cx = x + dx * half,
            cz = z + dz * half;
          const paved = (side: number) => (district.groundAt(cx + dx * 0.22 + dz * side, cz + dz * 0.22 + dx * side) ?? 0) >= 0.096;
          if (!paved(0.47) || !paved(-0.47)) continue;
          const near = roads.some(r => {
            const [[a, b], , [c, d]] = r.polygon;
            return c - a < d - b !== vertical && cx > a - 2 && cx < c + 2 && cz > b - 2 && cz < d + 2;
          });
          kerbs[near ? 2 : Math.floor(this.random() * 2)](cx, 0.052, cz, yaw);
          if (this.random() < 0.34) {
            const distance = (this.random() < 0.63 ? 2.16 : 3.52) + (half - 2.5);
            const px = x + distance * dx,
              pz = z + distance * dz;
            (this.random() < 0.6 ? litter : petals)(px, (district.groundAt(px, pz) ?? 0) + 0.005, pz, yaw, 0.45 + this.random() * 0.51);
          }
          const verge = 4.68 + (half - 2.5);
          const vx = x + dx * verge,
            vz = z + dz * verge,
            h = district.groundAt(vx, vz) ?? 0;
          if (h <= 0.01 && !this.pavedBed?.(vx, vz)) {
            if (district.world.groundHeight(vx, vz) < 0.14) grass(vx, h, vz, yaw);
            if (this.random() < 0.42) plant(vx, vz, 0.5 + this.random() * 0.68);
          }
        }
      }
    }
  }
  update() {
    lanternReveal(this.host.materials!.look).update(this.host, this.posts);
  }
  dispose() {
    this.batches.length = 0;
  }
}
