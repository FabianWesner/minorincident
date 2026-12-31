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

interface Batch {
  mesh: InstancedMesh;
  references: Object3D[];
  material: ReturnType<Materials['shaded']>;
}
interface GroundCoverBatch {
  geometry: BufferGeometry;
  mesh: InstancedMesh;
  placements: Matrix4[];
  bounds: Sphere[];
  visibleIndices: Int32Array;
  tall: boolean;
}
export class Foliage extends Group {
  private readonly cover: GroundCoverBatch[] = [];
  private coverCell = '';
  /** Solid stems and petals need the same frustum as the cutout crowns.
   * Their materials are borrowed from the district palette. */
  addGroundCover(geometry: BufferGeometry, material: import('three').Material, placements: Matrix4[], tall: boolean, loose?: import('./loose/LooseView').LooseView) {
    const mesh = new InstancedMesh(geometry, material, placements.length);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.count = 0;
    // Street planting transforms are fixed at installation. The caster
    // margin still depends on quality, so keep the unexpanded spheres.
    const bounds = placements.map(pose => geometry.boundingSphere!.clone().applyMatrix4(pose));
    const visibleIndices = new Int32Array(placements.length).fill(-1);
    if (loose && geometry.name === 'street-drift') placements.forEach((pose, i) => {
      const e = pose.elements, size = new Vector3().setFromMatrixScale(pose);
      loose.sheet(e[12], e[14], Math.atan2(e[8], e[0]), true, body => {
        pose.compose(body.position, body.rotation, size);
        bounds[i].copy(geometry.boundingSphere!).applyMatrix4(pose);
        const slot = visibleIndices.indexOf(i, 0);
        if (slot < 0 || slot >= mesh.count) return;
        mesh.setMatrixAt(slot, pose);
        mesh.instanceMatrix.needsUpdate = true;
      });
    });
    this.cover.push({ geometry, mesh, placements, bounds, visibleIndices, tall });
    this.coverCell = '';
    this.add(mesh);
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
    for (const { mesh } of this.batches) mesh.castShadow = !low;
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
    for (const { mesh, references } of this.batches) {
      if (mesh.geometry !== crown) mesh.geometry = crown;
      let count = 0;
      const limit = Math.ceil(references.length * this.materials.look.values.foliageDensity);
      for (let i = 0; i < limit; i++) {
        const reference = references[i];
        if (reference.userData.fireCharred) continue;
        this.bounds.center.copy(reference.position);
        this.bounds.radius = Math.max(reference.scale.x, reference.scale.y, reference.scale.z) * 1.45;
        if (view.streetLevel) {
          const distanceSq = view.camera.position.distanceToSquared(this.bounds.center);
          // Match the street horizon used for the trees themselves.
          if (distanceSq < (this.bounds.radius + 0.2) ** 2 || distanceSq > (73 + this.bounds.radius) ** 2) continue;
        }
        if (this.frustum.intersectsSphere(this.bounds)) mesh.setMatrixAt(count++, reference.matrix);
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
  /** Depth-blind projected quad area, in multiples of the viewport. Includes discarded SDF pixels,
   * so it is a conservative fill-rate measure; divided by the crown pixel mask it bounds card overdraw.
   * Runs only when the debug snapshot is requested, never in the frame update. */
  private submittedCardScreenArea(): number {
    let area = 0;
    const positions = this.geometry.getAttribute('position'),
      matrix = new Matrix4(),
      transform = new Matrix4();
    const point = new Vector3();
    for (const { mesh } of this.batches)
      for (let instance = 0; instance < mesh.count; instance++) {
        mesh.getMatrixAt(instance, matrix);
        transform.multiplyMatrices(this.projection, matrix);
        for (let card = 0; card < (this.low ? 40 : 80); card++) {
          let polygon = Array.from({ length: 4 }, (_, i) => {
            point.fromBufferAttribute(positions, card * 4 + i).applyMatrix4(transform);
            return [point.x * 0.5 + 0.5, point.y * 0.5 + 0.5];
          });
          for (const [axis, edge, above] of [
            [0, 0, true],
            [0, 1, false],
            [1, 0, true],
            [1, 1, false],
          ] as const) {
            const clipped: number[][] = [];
            for (let i = 0; i < polygon.length; i++) {
              const a = polygon[i],
                b = polygon[(i + 1) % polygon.length];
              const inside = above ? a[axis] >= edge : a[axis] <= edge,
                next = above ? b[axis] >= edge : b[axis] <= edge;
              if (inside) clipped.push(a);
              if (inside !== next) {
                const t = (edge - a[axis]) / (b[axis] - a[axis]);
                clipped.push(a.map((v, k) => v + (b[k] - v) * t));
              }
            }
            polygon = clipped;
          }
          area +=
            Math.abs(
              polygon.reduce((sum, a, i) => {
                const b = polygon[(i + 1) % polygon.length];
                return sum + a[0] * b[1] - a[1] * b[0];
              }, 0),
            ) * 0.5;
        }
      }
    return area;
  }
  getState() {
    return {
      density: this.materials.look.values.foliageDensity,
      height: this.materials.look.values.foliageHeight,
      windStrength: this.materials.look.values.windStrength,
      submittedCardScreenArea: this.submittedCardScreenArea(),
      crowns: this.batches.reduce((n, b) => n + b.references.length, 0),
      visible: this.batches.reduce((n, b) => n + b.mesh.count, 0),
      cardsPerCrown: this.low ? 40 : 80,
      playerHole: this.player.value.toArray(),
      targetHole: this.target.value.toArray(),
      holeRadius: this.holeRadius.value,
    };
  }
  dispose(): void {
    for (const { mesh, material } of this.batches) {
      mesh.dispose();
      material.dispose();
    }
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
