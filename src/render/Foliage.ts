import { weatherSurface } from './WeatherView';
// Adapted from Bruno Simon folio-2025 World/Foliage.js (MIT).
// Adapted from Bruno Simon folio-2025 World/Bushes.js (MIT).
// Adapted from Bruno Simon folio-2025 World/Trees.js (MIT).
import {
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Object3D,
  Quaternion,
  RGBAFormat,
  Sphere,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {
  attribute,
  dot,
  float,
  fract,
  min,
  mix,
  mx_noise_float,
  normalWorld,
  positionLocal,
  positionView,
  positionWorld,
  rotateUV,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { Rng } from '../core/Rng';
import { paletteTokens, type PaletteToken } from '../data/palette';
import type { Materials } from './Materials';
import type { View } from './View';
import type { windPhase } from './Grass';
import { seeThrough } from './SeeThrough';
import { submittedCardScreenArea } from './landscape/crownArea';
import { gone, type GroundCoverBatch } from './landscape/coverBatch';

/** Original leaf-cluster signed distance field, built from pointed oval leaves. No reference bitmap is shipped. */
export function leafClusterSdf(size = 128): Uint8Array {
  const rng = new Rng(71, 'own-leaf-cluster');
  const spray = (count: number, scale: number) =>
    Array.from({ length: count }, (_, i) => {
      const angle = i * 2.399963,
        radius = (0.45 - scale * 0.06) * Math.sqrt(i / count),
        turn = angle + rng.next();
      return {
        x: 0.5 + Math.cos(angle) * radius,
        y: 0.5 + Math.sin(angle) * radius,
        cos: Math.cos(turn),
        sin: Math.sin(turn),
        r: scale * (0.047 + rng.next() * 0.02),
      };
    });
  // R holds the canopy mask. B carries the larger leaves of low shrubs,
  // with their sunlit and shaded halves in G. One sample serves both.
  const data = new Uint8Array(size * size * 4);
  for (const [channel, count, scale] of [
    [0, 64, 1],
    [2, 15, 2.15],
  ]) {
    const leaves = spray(count, scale);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let distance = -1,
          fold = 0;
        for (const leaf of leaves) {
          const dx = (x + 0.5) / size - leaf.x,
            dy = (y + 0.5) / size - leaf.y;
          const u = (dx * leaf.cos + dy * leaf.sin) / leaf.r;
          const v = (-dx * leaf.sin + dy * leaf.cos) / (leaf.r * 0.58);
          const d = (1 - Math.sqrt(u * u + v * v) - 0.13 * Math.abs(u * v)) * leaf.r;
          if (d > distance) {
            distance = d;
            fold = (v > 0 ? 168 : 36) + 71 * Math.abs(u);
          }
        }
        const value = Math.round(Math.max(0, Math.min(1, 0.5 + distance * 9)) * 255);
        const at = (y * size + x) * 4;
        data[at + channel] = value;
        if (channel === 2) data[at + 1] = Math.min(255, fold);
        data[at + 3] = 255;
      }
  }
  return data;
}

/** Eighty cards, with a spatially uniform first forty for the low tier. Bent normals make the cluster read as one crown.
 * All cards face the one direction of the game view. `round`: they lie around the crown instead, for a lens in the street
 * that sees it from any side (faced one way, a crown across the street was a few slanted streaks). */
export function crownGeometry(round = false): BufferGeometry {
  const rng = new Rng(41, 'leaf-cards'),
    positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    weights: number[] = [],
    indices: number[] = [];
  const spin = new Rng(43, 'leaf-cards-round'),
    face = new Quaternion(),
    ahead = new Vector3(0, 0, 1);
  for (let i = 0; i < 80; i++) {
    const y = 1 - (2 * ((i % 40) + 0.5)) / 40,
      angle = i * 2.399963;
    const r = 0.68 + rng.next() * 0.25,
      h = Math.sqrt(1 - y * y);
    const center = new Vector3(Math.cos(angle) * h, y, Math.sin(angle) * h).multiplyScalar(r);
    const turn = rng.next() * Math.PI * 2,
      size = 0.38 + rng.next() * 0.09;
    if (round) face.setFromUnitVectors(ahead, center.clone().normalize().add(new Vector3(spin.next() - 0.5, spin.next() - 0.5, spin.next() - 0.5).multiplyScalar(1.7)).normalize());
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const dx = (u - 0.5) * size * 2,
        dy = (v - 0.5) * size * 2;
      const p = center.clone().add(new Vector3(dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn), 0).applyQuaternion(face));
      const n = p.clone().normalize().lerp(center.clone().normalize(), 0.85).normalize();
      positions.push(...p.toArray());
      normals.push(...n.toArray());
      uvs.push(u, v);
      weights.push(0.5 + y * 0.5);
    }
    const start = i * 4;
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('leafWeight', new Float32BufferAttribute(weights, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** Small coherent Perlin gust; r2 can use the same node and phase for grass. */
export const foliageWind = (phase: ReturnType<typeof windPhase>) => mx_noise_float(vec3(positionWorld.xz.mul(0.23), phase.mul(0.28)));

interface WornCrown {
  mesh: InstancedMesh;
  bite: boolean;
}
interface Batch {
  mesh: InstancedMesh;
  references: Object3D[];
  material: ReturnType<Materials['shaded']>;
  worn?: Map<string, WornCrown>;
  hedges?: number[];
}
export const crownFlat = [1.06, 0.34, 1.06] as const;
/** A crown pressed down to a mat on the spot where it stood: `crown` carries its place in the world, so only its size may be scaled. */
export function flattenCrown(crown: Matrix4, out: Matrix4): Matrix4 {
  out.makeScale(crownFlat[0], crownFlat[1], crownFlat[2]).multiply(crown);
  out.elements[12] = crown.elements[12];
  out.elements[14] = crown.elements[14];
  return out;
}

/** Own leaf cards of a crown with one upper-front bite removed (a subset of the whole cluster). */
export function crownBite(base: BufferGeometry): { geometry: BufferGeometry; lowKept: number; highKept: number } {
  const index = base.index!, pos = base.getAttribute('position'),
    attrs = Object.entries(base.attributes), axis = [0.7, 0.55, 0.3], al = Math.hypot(...axis),
    ax = axis.map(v => v / al), kept: number[] = [];
  for (let card = 0; card < 80; card++) {
    let cx = 0, cy = 0, cz = 0;
    for (let v = 0; v < 4; v++) {
      cx += pos.getX(card * 4 + v); cy += pos.getY(card * 4 + v); cz += pos.getZ(card * 4 + v);
    }
    const l = Math.hypot(cx, cy, cz) || 1;
    if ((cx * ax[0] + cy * ax[1] + cz * ax[2]) / l < 0.3) kept.push(card);
  }
  const geometry = new BufferGeometry(),
    remap = new Map<number, number>(),
    lowKept = kept.filter(c => c < 40).length;
  let n = 0;
  for (const card of kept) for (let v = 0; v < 4; v++) remap.set(card * 4 + v, n++);
  for (const [name, attr] of attrs) {
    const src = attr as unknown as { itemSize: number; count: number; getComponent(i: number, c: number): number };
    const out = new Float32Array(n * src.itemSize);
    let k = 0;
    for (const card of kept) for (let v = 0; v < 4; v++) {
      const vi = card * 4 + v;
      for (let c = 0; c < src.itemSize; c++) out[k++] = src.getComponent(vi, c);
    }
    geometry.setAttribute(name, new Float32BufferAttribute(out, src.itemSize));
  }
  const idx: number[] = [];
  for (const card of kept) for (let t = 0; t < 6; t++) idx.push(remap.get(index.getX(card * 6 + t))!);
  geometry.setIndex(idx);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, lowKept, highKept: kept.length };
}
export class Foliage extends Group {
  private readonly cover: GroundCoverBatch[] = [];
  private coverCell = '';
  /** Solid stems and petals need the same frustum as the cutout crowns.
   * Their materials are borrowed from the district palette. */
  addGroundCover(
    geometry: BufferGeometry,
    material: import('three').Material,
    placements: Matrix4[],
    tall: boolean,
    loose?: import('./loose/LooseView').LooseView,
    kind = 'ornament',
  ) {
    const mesh = new InstancedMesh(geometry, material, placements.length);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.count = 0;
    // Street planting transforms are fixed at installation. The caster
    // margin still depends on quality, so keep the unexpanded spheres.
    const bounds = placements.map(pose => geometry.boundingSphere!.clone().applyMatrix4(pose));
    const visibleIndices = new Int32Array(placements.length).fill(-1),
      slots = new Int32Array(placements.length).fill(-1);
    if (loose && geometry.name === 'street-drift') placements.forEach((pose, i) => {
      const e = pose.elements, size = new Vector3().setFromMatrixScale(pose);
      loose.sheet(e[12], e[14], Math.atan2(e[8], e[0]), true, body => {
        pose.compose(body.position, body.rotation, size);
        bounds[i].copy(geometry.boundingSphere!).applyMatrix4(pose);
        const slot = slots[i];
        if (slot < 0 || slot >= mesh.count || visibleIndices[slot] !== i) return;
        mesh.setMatrixAt(slot, pose);
        mesh.instanceMatrix.needsUpdate = true;
      });
    });
    this.cover.push({
      geometry,
      mesh,
      placements,
      bounds,
      visibleIndices,
      slots,
      kind,
      worn: new Uint8Array(placements.length),
      tall,
    });
    this.coverCell = '';
    this.add(mesh);
  }
  private static readonly trample: Record<string, [number, number]> = {
    grass: [0.22, 0.05],
    flower: [0.2, 0.04],
    clover: [0.18, 0.04],
    shrub: [1, 0.28],
    planter: [1, 0.26],
  };
  private groundCells(b: GroundCoverBatch) {
    if (b.cells) return b.cells;
    const cells = new Map<number, number[]>();
    for (let i = 0; i < b.placements.length; i++) {
      const e = b.placements[i].elements,
        key = Math.floor(e[12] / 1.5) * 65536 + Math.floor(e[14] / 1.5);
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(i);
    }
    return (b.cells = cells);
  }
  private writeWorn(b: GroundCoverBatch, i: number) {
    const slot = b.slots[i];
    if (slot < 0 || slot >= b.mesh.count || b.visibleIndices[slot] !== i) return;
    b.mesh.setMatrixAt(slot, b.placements[i]);
    b.mesh.instanceMatrix.needsUpdate = true;
  }
  private wearOne(b: GroundCoverBatch, i: number, factor: number) {
    const base = (b.original ??= new Float32Array(b.placements.length * 16));
    const e = b.placements[i].elements;
    if (!b.worn[i]) for (let n = 0; n < 16; n++) base[i * 16 + n] = e[n];
    b.worn[i] = Math.max(1, Math.round(factor * 100));
    const o = i * 16,
      widen = 1 + (1 - factor) * 0.18;
    e[0] = base[o] * widen;
    e[1] = base[o + 1];
    e[2] = base[o + 2] * widen;
    e[4] = base[o + 4];
    e[5] = base[o + 5] * factor;
    e[6] = base[o + 6];
    e[8] = base[o + 8] * widen;
    e[9] = base[o + 9];
    e[10] = base[o + 10] * widen;
    b.bounds[i].copy(b.geometry.boundingSphere!).applyMatrix4(b.placements[i]);
    this.writeWorn(b, i);
    b.wornCount = (b.wornCount ?? 0) + 1;
  }
  /** Flatten ground cover under feet (light) or a car, blast or heavy debris (heavy). */
  wear(x: number, z: number, radius: number, heavy: boolean, out?: number[]): number {
    let changed = 0;
    const span = Math.ceil(radius / 1.5),
      cx = Math.floor(x / 1.5),
      cz = Math.floor(z / 1.5),
      r2 = radius * radius;
    for (const b of this.cover) {
      const levels = Foliage.trample[b.kind];
      if (!levels || (levels[1] >= 1 && !heavy)) continue;
      const cells = this.groundCells(b);
      for (let gx = cx - span; gx <= cx + span; gx++)
        for (let gz = cz - span; gz <= cz + span; gz++) {
          const list = cells.get(gx * 65536 + gz);
          if (!list) continue;
          for (const i of list) {
            if (b.worn[i] === gone) continue;
            const e = b.placements[i].elements,
              dx = e[12] - x,
              dz = e[14] - z;
            if (dx * dx + dz * dz > r2) continue;
            const factor = heavy ? levels[1] : levels[0],
              before = b.worn[i] ? b.worn[i] / 100 : 1;
            if (before <= factor + 0.01) continue;
            if (out && b.kind === 'planter' && factor < 0.5 && before > 0.5) out.push(e[12], e[14]);
            this.wearOne(b, i, factor);
            changed++;
          }
        }
    }
    return changed;
  }
  /** First potted planter along a melee sweep, so a heavy blow can break it. */
  planterHit(ox: number, oz: number, dx: number, dz: number, range: number): { x: number; z: number } | undefined {
    const len = Math.hypot(dx, dz);
    if (!len) return;
    const nx = dx / len,
      nz = dz / len;
    let best: { x: number; z: number } | undefined,
      bestT = range;
    for (const b of this.cover) {
      if (b.kind !== 'planter') continue;
      const cells = this.groundCells(b);
      const minX = Math.floor((Math.min(ox, ox + dx) - 0.7) / 1.5),
        maxX = Math.floor((Math.max(ox, ox + dx) + 0.7) / 1.5),
        minZ = Math.floor((Math.min(oz, oz + dz) - 0.7) / 1.5),
        maxZ = Math.floor((Math.max(oz, oz + dz) + 0.7) / 1.5);
      for (let gx = minX; gx <= maxX; gx++)
        for (let gz = minZ; gz <= maxZ; gz++) {
          const list = cells.get(gx * 65536 + gz);
          if (!list) continue;
          for (const i of list) {
            const e = b.placements[i].elements,
              px = e[12] - ox,
              pz = e[14] - oz,
              t = Math.max(0, Math.min(range, px * nx + pz * nz)),
              u = px - nx * t,
              v = pz - nz * t;
            if (u * u + v * v > 0.55 * 0.55 || t >= bestT) continue;
            bestT = t;
            best = { x: e[12], z: e[14] };
          }
        }
    }
    return best;
  }
  /** Takes away overhead planting whose carrier is gone and returns where it hung. `loose` also gets the plant's own length axis. */
  dropCover(loose: (kind: string, x: number, y: number, z: number, dx: number, dz: number) => boolean): [number, number][] {
    const dropped: [number, number][] = [];
    for (const b of this.cover) {
      if (!b.tall) continue;
      for (let i = 0; i < b.placements.length; i++) {
        const e = b.placements[i].elements;
        if (b.worn[i] === gone || !loose(b.kind, e[12], e[13], e[14], e[8], e[10])) continue;
        this.wearOne(b, i, 0);
        for (let n = 0; n < 11; n++) e[n] = 0;
        b.bounds[i].copy(b.geometry.boundingSphere!).applyMatrix4(b.placements[i]);
        b.worn[i] = gone;
        this.writeWorn(b, i);
        dropped.push([e[12], e[14]]);
      }
    }
    return dropped;
  }
  /** A checkpoint or level reset puts every flattened plant back. */
  resetWear(): void {
    let changed = false;
    for (const b of this.cover) {
      if (!b.original || !b.wornCount) continue;
      for (let i = 0; i < b.placements.length; i++) {
        if (!b.worn[i]) continue;
        const e = b.placements[i].elements, o = i * 16;
        for (let n = 0; n < 16; n++) e[n] = b.original[o + n];
        b.bounds[i].copy(b.geometry.boundingSphere!).applyMatrix4(b.placements[i]);
        b.worn[i] = 0;
        this.writeWorn(b, i);
      }
      b.wornCount = 0;
      changed = true;
    }
    if (changed) this.coverCell = '';
  }
  private updateCover(camera: View['camera'], street: boolean) {
    if (!this.cover.length) return;
    const { x, y, z } = camera.position,
      q = camera.quaternion;
    // Repack only when crossing a quarter metre or changing the lens. Cull
    // against the presented camera, including dialogue and vehicle framing.
    const low = this.low;
    const cell = [Number(street), Number(low), x * 4, y * 4, z * 4, q.x * 100, q.y * 100, q.z * 100, q.w * 100, camera.fov * 2, camera.aspect * 100]
      .map(Math.round)
      .join(',');
    if (cell === this.coverCell) return;
    this.coverCell = cell;
    for (const b of this.cover) {
      const mesh = b.mesh;
      let count = 0;
      // Kerbs and litter already have contact shading. On LOW reserve
      // shadow draws for overhead objects, and tighten the extra caster margin.
      mesh.castShadow = street ? b.tall && b.geometry.boundingSphere!.radius > 1 : b.tall || (!low && b.geometry.boundingSphere!.center.y > 0.1);
      const range = street ? (b.tall ? 13 : 8) + b.geometry.boundingSphere!.radius * 2 : Infinity;
      const margin = street ? 0.55 : mesh.castShadow ? (b.tall ? (low ? 1.83 : 4.35) : 1.48) : 0.88;
      let changed = false;
      for (let i = 0; i < b.bounds.length; i++) {
        if (street) {
          const distanceSq = camera.position.distanceToSquared(b.bounds[i].center);
          // Decorative leaves have no physical collider. Remove only the
          // cluster enveloping the lens, before its near plane cuts petals.
          if (distanceSq > range * range || (b.tall && distanceSq < (b.bounds[i].radius + 0.28) ** 2)) continue;
        }
        this.bounds.copy(b.bounds[i]);
        this.bounds.radius += margin;
        if (!this.frustum.intersectsSphere(this.bounds)) continue;
        // Shrinking a prefix only changes the count. Upload newly exposed slots on growth.
        if (count >= mesh.count || b.visibleIndices[count] !== i) {
          b.visibleIndices[count] = i;
          mesh.setMatrixAt(count, b.placements[i]);
          changed = true;
        }
        b.slots[i] = count;
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (changed) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
  private readonly geometry = crownGeometry();
  /** Built with the first lens in the street. */
  private round?: BufferGeometry;
  private readonly sdf = new DataTexture(leafClusterSdf(), 128, 128, RGBAFormat);
  private readonly batches: Batch[] = [];
  private readonly worn = new Map<string, string>();
  private readonly wornCounts = new Map<string, number>();
  private readonly wearable = new Set<string>();
  private readonly preparing = new Set<InstancedMesh>();
  private readonly bite = crownBite(this.geometry);
  /** The bitten crown for a lens in the street, like `round`. */
  private roundBite?: ReturnType<typeof crownBite>;
  private readonly flatScratch = new Matrix4();
  private readonly zeroMatrix = new Matrix4().makeScale(0, 0, 0);
  private readonly player = seeThrough.center;
  private readonly target = uniform(new Vector2(-10, -10));
  /** Arena canopy thinning: world x, z and radius of a disc whose crowns keep only a sparse share of their leaf cards, so the
   * fight below stays readable (monkey arena: opaque crowns hid the pack and the survivor group). Radius 0 = off. */
  private readonly thin = uniform(new Vector3(0, 0, 0));
  private readonly playerDepth = seeThrough.depth;
  private readonly targetDepth = uniform(0);
  private readonly holeRadius = seeThrough.radius;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly bounds = new Sphere();
  private readonly point = new Vector3();
  private low = false;
  reveal = true;
  constructor(
    private readonly materials: Materials,
    private readonly phase: ReturnType<typeof windPhase>,
  ) {
    super();
    this.name = 'leaf-card-crowns';
    this.sdf.minFilter = this.sdf.magFilter = LinearFilter;
    this.sdf.needsUpdate = true;
  }
  /** Layout crown empties already contain their world position and three ellipsoid radii. */
  addCrowns(references: Object3D[], colors: [PaletteToken, PaletteToken], origin: [number, number]): void {
    if (!references.length) return;
    const gradient = normalWorld.y.mul(0.5).add(0.5).smoothstep(0.15, 0.95);
    const wind = foliageWind(this.phase).mul(this.materials.look.nodes.windStrength).mul(weatherSurface.windStrength),
      gust = varying(wind);
    const cluster = texture(this.sdf, rotateUV(uv(), gust.mul(0.12), vec2(0.5)));
    // Ground cover needs transmitted light under trees. Taper it out below the canopy.
    const lowGrowth = varying(positionWorld.y.smoothstep(1.45, 2.2).oneMinus());
    const leaf = mix(cluster.r, cluster.b, lowGrowth);
    const folded = cluster.g.mul(lowGrowth);
    const base = mix(
      this.materials.sample(uniform(paletteTokens.indexOf(colors[0]))),
      this.materials.sample(uniform(paletteTokens.indexOf(colors[1]))),
      gradient,
    );
    const aspect = vec2(screenSize.x.div(screenSize.y), 1);
    const hole = (center: typeof this.player, depth: typeof this.playerDepth, scale = 1, inner = 0.55) =>
      positionView.z
        .greaterThan(depth)
        .select(smoothstep(this.holeRadius.mul(scale * inner), this.holeRadius.mul(scale), screenUV.sub(center).mul(aspect).length()), 1);
    // Clear combat space through foreground crowns; solid walls keep their tighter body-sized cut.
    // Inside the thinning disc, crown cards above head height survive only as a sparse dither (full thinning in the inner part, a 5 m ramp at the rim).
    const rim = this.thin.z.sub(positionWorld.xz.sub(this.thin.xy).length()).div(5).clamp(0, 1);
    const noise = fract(fract(dot(screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715))).mul(52.9829189));
    const sparse = positionWorld.y
      .greaterThan(1.7)
      .and(this.thin.z.greaterThan(0))
      .select(noise.greaterThanEqual(rim.mul(0.58)).select(float(1), float(0)), float(1));
    // A stack of alpha-tested cards otherwise redraws a solid ring. Use one
    // screen-space threshold through all layers and mute the surviving fringe.
    const feather = min(hole(this.player, this.playerDepth, 1.48, 0.56), hole(this.target, this.targetDepth));
    // Resolve the fringe with the scene's four MSAA samples. Jitter by just
    // one sample across the card stack instead of discarding whole pixels.
    const coverage = feather.mul(1.25).sub(noise.mul(0.25)).clamp(0, 1);
    const neutral = dot(base, vec3(0.21, 0.72, 0.07));
    const fringe = mix(vec3(neutral), base, feather.mul(0.8).add(0.2));
    const material = this.materials.shaded(
      fringe.mul(folded.mul(0.72).sub(lowGrowth.mul(0.32)).add(1)),
      vec3(0.081, 0.146, 0.035).mul(folded).mul(gradient.mul(0.66).add(0.34)),
      { opacity: coverage },
    );
    material.opacityNode = leaf.mul(sparse).mul(coverage.greaterThan(0).select(float(1), float(0)));
    material.maskShadowNode = leaf.greaterThan(0.5);
    material.alphaTest = 0.5;
    material.alphaToCoverage = true;
    material.side = DoubleSide;
    material.transparent = false;
    material.positionNode = positionLocal.add(vec3(wind.mul(0.035), 0, wind.mul(0.02)).mul(attribute('leafWeight', 'float')));
    material.name = 'pal_leaf-card-crown';
    const mesh = new InstancedMesh(this.geometry, material, references.length);
    mesh.castShadow = !this.low;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const facing = new Vector3(1, 1.38, 1).normalize();
    const refs = references.map((reference, i) => {
      const object = new Object3D();
      object.position.copy(reference.position);
      object.position.x += origin[0];
      object.position.z += origin[1];
      object.scale.copy(reference.scale);
      object.up.set(Math.sin(i * 2.4), Math.cos(i * 2.4), 0);
      object.lookAt(object.position.clone().add(facing));
      object.updateMatrix();
      object.matrix
        .makeRotationFromQuaternion(object.quaternion)
        .premultiply(new Matrix4().makeScale(...reference.scale.toArray()))
        .setPosition(object.position);
      object.userData.placementId = reference.userData.placementId;
      object.userData.foliageMatrix = object.matrix.clone();
      object.userData.foliageScaleY = object.scale.y;
      return object;
    });
    this.batches.push({ mesh, references: refs, material });
    this.add(mesh);
  }
  /** Placement ids whose asset has wear 'hedge'; only their crowns carry worn forms. */
  setWearable(ids: Iterable<string>): void {
    this.wearable.clear();
    for (const id of ids) this.wearable.add(id);
    for (const batch of this.batches) batch.hedges = undefined;
  }
  private countWorn(form: string, delta: number): void {
    const n = (this.wornCounts.get(form) ?? 0) + delta;
    if (n > 0) this.wornCounts.set(form, n);
    else this.wornCounts.delete(form);
  }
  /** Worn hedges keep their own leaf cards: a bitten crown or a low, slightly wider mat. */
  setWorn(id: string, form: string | null): void {
    const old = this.worn.get(id);
    if (old === form) return;
    if (old && old !== 'hedge|bare') this.countWorn(old, -1);
    if (form) {
      this.worn.set(id, form);
      if (form === 'hedge|bare') return;
      this.countWorn(form, 1);
      if (this.batches.some(b => !b.worn?.has(form))) this.prepareWorn([form]);
    } else this.worn.delete(id);
  }
  clearWorn(): void {
    this.worn.clear();
    this.wornCounts.clear();
  }
  /** Create worn crown draws for hedge references only; each is shown once at no size to build its pipeline. */
  prepareWorn(forms: readonly string[] = ['hedge|bite', 'hedge|flat']): void {
    for (const batch of this.batches) {
      const hedges = (batch.hedges ??= batch.references.flatMap((r, i) => (this.wearable.has(r.userData.placementId as string) ? [i] : [])));
      batch.worn ??= new Map();
      if (!hedges.length) continue;
      for (const form of forms) {
        if (batch.worn.has(form)) continue;
        const bite = form === 'hedge|bite',
          mesh = new InstancedMesh(bite ? this.bite.geometry : this.geometry, batch.material, hedges.length);
        mesh.name = 'worn-crown:' + form;
        mesh.castShadow = !this.low;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.count = 1;
        mesh.setMatrixAt(0, this.zeroMatrix);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
          if ((camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera) mesh.userData.drawn = true;
        };
        this.preparing.add(mesh);
        this.add(mesh);
        batch.worn.set(form, { mesh, bite });
      }
    }
  }
  private crownMatrix(form: string, reference: Object3D, out: Matrix4): Matrix4 {
    return form === 'hedge|flat' ? flattenCrown(reference.matrix, out) : out.copy(reference.matrix);
  }
  syncFire(states: ReadonlyMap<string, string>): void {
    for (const { references } of this.batches)
      for (const reference of references)
        reference.userData.fireCharred = states.get(reference.userData.placementId as string) === 'charred';
  }
  /** Scale the authored crown about ground level; collision remains an authored asset property. */
  applyLook(): void {
    const height = this.materials.look.values.foliageHeight;
    for (const { references } of this.batches)
      for (const reference of references) {
        reference.matrix.copy(reference.userData.foliageMatrix);
        for (const row of [1, 5, 9, 13]) reference.matrix.elements[row] *= height;
        reference.position.y = reference.matrix.elements[13];
        reference.scale.y = reference.userData.foliageScaleY * height;
      }
  }
  /** Thin the crowns over a world disc (see `thin`); radius 0 restores them. */
  setThinZone(x: number, z: number, radius: number): void {
    this.thin.value.set(x, z, radius);
  }
  setQuality(low: boolean): void {
    this.low = low;
    for (const geometry of [this.geometry, this.round]) geometry?.setDrawRange(0, (low ? 40 : 80) * 6);
    for (const batch of this.batches) {
      batch.mesh.castShadow = !low;
      for (const worn of batch.worn?.values() ?? []) worn.mesh.castShadow = !low;
    }
  }
  /** Reveal only foliage between the camera and the live combat subjects. Screen UV has a top-left origin. */
  update(view: View, player?: { x: number; y: number; z: number }, target?: { x: number; y: number; z: number }): void {
    const actorScale = view.camera.aspect < 1 ? 1.25 : 1;
    for (const [entity, center, depth] of [
      [player, this.player, this.playerDepth],
      [target, this.target, this.targetDepth],
    ] as const) {
      if (!entity || !this.reveal) {
        center.value.set(-10, -10);
        depth.value = 0;
        continue;
      }
      // A card behind the chest can still occlude the legs: gate at the actor's
      // farthest body depth (feet plus shoe/backpack extent), independently of
      // the projected hole centre. The margin includes corners behind the root.
      this.point.set(entity.x, entity.y - 0.7, entity.z).applyMatrix4(view.camera.matrixWorldInverse);
      depth.value = this.point.z - 0.65;
      this.point.set(entity.x, entity.y - 0.7 + 1.15 * actorScale, entity.z).project(view.camera);
      center.value.set(this.point.x * 0.5 + 0.5, 0.5 - this.point.y * 0.5);
    }
    // Keep the courier, held weapon and nearby corgi clear inside a bounded
    // opening. Six metres erased entire nearby trees, leaving bare trunks.
    this.holeRadius.value = player
      ? Math.max(
          seeThrough.solidRadius.value,
          1.8 /
            (2 *
              Math.tan((view.camera.fov * Math.PI) / 360) *
              view.camera.position.distanceTo(this.point.set(player.x, player.y, player.z))),
        )
      : 0;
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse),
      view.camera.coordinateSystem,
    );
    this.updateCover(view.camera, view.streetLevel);
    if (view.streetLevel && !this.round) (this.round = crownGeometry(true)).setDrawRange(0, this.geometry.drawRange.count);
    const crown = view.streetLevel ? this.round! : this.geometry;
    const bitten = view.streetLevel ? (this.roundBite ??= crownBite(this.round!)) : this.bite;
    const visible = (reference: Object3D) => {
      this.bounds.center.copy(reference.position);
      this.bounds.radius = Math.max(reference.scale.x, reference.scale.y, reference.scale.z) * 1.45;
      if (view.streetLevel) {
        const distanceSq = view.camera.position.distanceToSquared(this.bounds.center);
        // Match the street horizon used for the trees themselves.
        if (distanceSq < (this.bounds.radius + 0.2) ** 2 || distanceSq > (73 + this.bounds.radius) ** 2) return false;
      }
      return this.frustum.intersectsSphere(this.bounds);
    };
    for (const { mesh, references, worn, hedges } of this.batches) {
      if (mesh.geometry !== crown) mesh.geometry = crown;
      let count = 0;
      const batchLimit = Math.ceil(references.length * this.materials.look.values.foliageDensity);
      for (let i = 0; i < batchLimit; i++) {
        const reference = references[i];
        if (reference.userData.fireCharred || this.worn.has(reference.userData.placementId as string)) continue;
        if (visible(reference)) mesh.setMatrixAt(count++, reference.matrix);
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (const [form, entry] of worn ?? []) {
        const wornMesh = entry.mesh,
          count = this.wornCounts.get(form) ?? 0;
        if (this.preparing.has(wornMesh)) {
          if (!wornMesh.userData.drawn && !count) continue;
          this.preparing.delete(wornMesh);
          if (!count && wornMesh.userData.drawn) {
            wornMesh.visible = false;
            wornMesh.count = 0;
            continue;
          }
        }
        if (!count) {
          if (wornMesh.visible) {
            wornMesh.visible = false;
            wornMesh.count = 0;
          }
          continue;
        }
        let n = 0;
        for (const i of hedges ?? []) {
          if (i >= batchLimit) continue;
          const reference = references[i];
          if (reference.userData.fireCharred || this.worn.get(reference.userData.placementId as string) !== form) continue;
          if (visible(reference)) wornMesh.setMatrixAt(n++, this.crownMatrix(form, reference, this.flatScratch));
        }
        wornMesh.count = n;
        wornMesh.visible = n > 0;
        if (!n) continue;
        wornMesh.instanceMatrix.needsUpdate = true;
        wornMesh.geometry = entry.bite ? bitten.geometry : crown;
        if (entry.bite) bitten.geometry.setDrawRange(0, (this.low ? bitten.lowKept : bitten.highKept) * 6);
      }
    }
  }
  getState() {
    return {
      density: this.materials.look.values.foliageDensity,
      height: this.materials.look.values.foliageHeight,
      windStrength: this.materials.look.values.windStrength,
      submittedCardScreenArea: submittedCardScreenArea(this.geometry, this.batches, this.low, this.projection),
      crowns: this.batches.reduce((n, b) => n + b.references.length, 0),
      visible: this.batches.reduce((n, b) => n + b.mesh.count, 0),
      cardsPerCrown: this.low ? 40 : 80,
      playerHole: this.player.value.toArray(),
      targetHole: this.target.value.toArray(),
      holeRadius: this.holeRadius.value,
    };
  }
  dispose(): void {
    for (const { mesh, material, worn } of this.batches) {
      mesh.dispose();
      material.dispose();
      for (const entry of worn?.values() ?? []) {
        this.preparing.delete(entry.mesh);
        entry.mesh.dispose();
      }
    }
    this.preparing.clear();
    this.wornCounts.clear();
    this.bite.geometry.dispose();
    this.roundBite?.geometry.dispose();
    this.geometry.dispose();
    this.round?.dispose();
    for (const { mesh, geometry } of this.cover) {
      mesh.dispose();
      geometry.dispose();
    }
    this.cover.length = 0;
    this.sdf.dispose();
    this.clear();
  }
}
