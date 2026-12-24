import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshBasicNodeMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three/webgpu';
import type { CrowdPosePalette } from '../CrowdPosePalette';

/** Proportions of the exposed-back wound marker, as fractions of the figure's standing height. */
export const weakSpotFractions = {
  centreHeight: 0.67,
  width: 0.143,
  height: 0.19,
  /** How far the patch stands off the skin. */
  lift: 0.008,
} as const;
const cells = 8,
  side = cells + 1,
  count = side * side;

export function weakSpotMetrics(figureHeight: number) {
  return {
    centreHeight: figureHeight * weakSpotFractions.centreHeight,
    width: figureHeight * weakSpotFractions.width,
    height: figureHeight * weakSpotFractions.height,
    lift: figureHeight * weakSpotFractions.lift,
  };
}

/** The patch on one drawn surface: rest-pose points on the back, each with the joints and weights of the skin under it. */
export interface WeakSpotFit {
  readonly points: Float32Array;
  readonly joints: readonly number[];
  /** `count` weights per entry of `joints`. */
  readonly weights: readonly Float32Array[];
}

/** An empty grid, filled every frame by `poseWeakSpot`. */
export function weakSpotGeometry() {
  const uv = new Float32Array(count * 2),
    faces: number[] = [];
  for (let i = 0; i < count; i++) {
    uv[i * 2] = (i % side) / cells;
    uv[i * 2 + 1] = Math.floor(i / side) / cells;
  }
  for (let row = 0; row < cells; row++)
    for (let column = 0; column < cells; column++) {
      const a = row * side + column;
      faces.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  return geometry;
}

/** Lay the patch over the drawn back: the outermost skin behind each grid point (rest pose, facing +X), lifted off it. */
export function fitWeakSpot(surface: BufferGeometry): WeakSpotFit {
  const position = surface.getAttribute('position'),
    parts = surface.getAttribute('_parts') ?? surface.getAttribute('_part_index'),
    skin = surface.getAttribute('_skin'),
    index = surface.index!;
  surface.computeBoundingBox();
  const { min, max } = surface.boundingBox!,
    size = weakSpotMetrics(max.y - min.y);
  const corners = new Uint32Array(count * 3),
    shares = new Float32Array(count * 3),
    points = new Float32Array(count * 3).fill(Infinity);
  for (let i = 0; i < count; i++) {
    points[i * 3 + 1] = min.y + size.centreHeight + (Math.floor(i / side) / cells - 0.5) * size.height;
    points[i * 3 + 2] = ((i % side) / cells - 0.5) * size.width;
  }
  for (let face = 0; face < index.count; face += 3) {
    const [a, b, c] = [index.getX(face), index.getX(face + 1), index.getX(face + 2)];
    const ay = position.getY(a),
      az = position.getZ(a),
      by = position.getY(b) - ay,
      bz = position.getZ(b) - az,
      cy = position.getY(c) - ay,
      cz = position.getZ(c) - az;
    const area = by * cz - bz * cy;
    if (Math.abs(area) < 1e-12) continue;
    for (let i = 0; i < count; i++) {
      const y = points[i * 3 + 1] - ay,
        z = points[i * 3 + 2] - az,
        v = (y * cz - z * cy) / area,
        w = (by * z - bz * y) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const x = position.getX(a) * (1 - v - w) + position.getX(b) * v + position.getX(c) * w;
      if (x >= points[i * 3]) continue;
      points[i * 3] = x;
      corners.set([a, b, c], i * 3);
      shares.set([1 - v - w, v, w], i * 3);
    }
  }
  const weights = new Map<number, Float32Array>();
  const add = (joint: number, i: number, weight: number) => {
    if (weight <= 0) return;
    let row = weights.get(joint);
    if (!row) weights.set(joint, (row = new Float32Array(count)));
    row[i] += weight;
  };
  for (let i = 0; i < count; i++)
    for (let k = i * 3; k < i * 3 + 3; k++) {
      const vertex = corners[k],
        packed = skin.getX(vertex),
        w1 = skin.getY(vertex),
        w2 = skin.getZ(vertex),
        w3 = skin.getW(vertex) % 1;
      add(Math.floor(parts.getX(vertex)), i, (1 - w1 - w2 - w3) * shares[k]);
      add(packed % 32, i, w1 * shares[k]);
      add(Math.floor(packed / 32) % 32, i, w2 * shares[k]);
      add(Math.floor(packed / 1024), i, w3 * shares[k]);
    }
  lift(points, size.lift);
  return { points, joints: [...weights.keys()], weights: [...weights.values()] };
}

/** Stand the grid off the skin along its own normals. */
function lift(points: Float32Array, distance: number) {
  const source = points.slice(),
    at = (i: number, out: Vector3) => out.fromArray(source, i * 3);
  const a = new Vector3(),
    b = new Vector3(),
    up = new Vector3(),
    normal = new Vector3();
  for (let i = 0; i < count; i++) {
    const column = i % side,
      row = Math.floor(i / side);
    at(i + (column < cells ? 1 : 0), normal).sub(at(i - (column ? 1 : 0), a));
    at(i + (row < cells ? side : 0), up).sub(at(i - (row ? side : 0), b));
    normal.cross(up).normalize();
    // Columns run along +Z and rows along +Y, so the back's outside is -X.
    if (normal.x > 0) normal.negate();
    for (let axis = 0; axis < 3; axis++) points[i * 3 + axis] += normal.getComponent(axis) * distance;
  }
}

/** The drawn pose of one figure, as `CombatMotion` leaves it. */
export interface DrawnPose {
  poses: CrowdPosePalette;
  frame: number;
  blend: [number, number];
  transform: Matrix4;
}
const joint = new Matrix4(),
  bind = new Matrix4(),
  point = new Vector3();

/** Move the patch with the skin it lies on, in world space. */
export function poseWeakSpot(geometry: BufferGeometry, fit: WeakSpotFit, { poses, frame, blend, transform }: DrawnPose): void {
  const position = geometry.getAttribute('position') as BufferAttribute,
    out = position.array as Float32Array;
  out.fill(0);
  for (const [k, part] of fit.joints.entries()) {
    poses
      .part(frame, ...blend, part, joint)
      .premultiply(transform)
      .multiply(bind.fromArray(poses.clip.binds!, part * 16));
    const weights = fit.weights[k];
    for (let i = 0; i < count; i++) {
      if (!weights[i]) continue;
      point.fromArray(fit.points, i * 3).applyMatrix4(joint);
      out[i * 3] += point.x * weights[i];
      out[i * 3 + 1] += point.y * weights[i];
      out[i * 3 + 2] += point.z * weights[i];
    }
  }
  position.needsUpdate = true;
}

/** The wound throbs: brightness of the raw tissue at a simulation tick. */
export const weakSpotGlow = (tick: number) => 1.25 + 0.35 * Math.sin(tick / 6);

/** Clotted, ragged torn-tissue swatch with a transparent cut-out edge (not an opaque disc). */
export function weakSpotTexture() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((2 * i + 1) / size - 1) * 1.05,
        y = ((2 * j + 1) / size - 1) * 0.94;
      const angle = Math.atan2(y, x);
      const edge = 0.84 + 0.11 * Math.sin(3 * angle + 0.7) + 0.065 * Math.cos(5 * angle - 1.2) + 0.04 * Math.sin(9 * angle + 0.3);
      const grain = Math.sin(37 * x + 17 * y) * Math.sin(21 * y - 11 * x);
      const radius = Math.hypot(x, y) + 0.045 * Math.sin(7 * angle) + grain * 0.035;
      const alpha = radius < edge ? 255 : 0;
      // A diagonal raw core inside the dark clotted rim, with exposed pale fibres.
      const along = x * 0.78 + y * 0.62,
        across = x * 0.62 - y * 0.78;
      const core = Math.hypot(along / 0.5, across / (0.17 + 0.035 * Math.sin(11 * along))) + grain * 0.04;
      const slit = Math.abs(across - 0.07 * Math.sin(6 * along)) < 0.035 + 0.01 * grain;
      const fibre = Math.sin(18 * across + 6 * along) + Math.cos(13 * along - 3 * across) + grain * 0.4;
      let tint: number;
      if (radius > edge - 0.13) tint = 0x24060c;
      else if (radius > edge - 0.27) tint = 0x7a1020;
      else if (slit) tint = 0x260810;
      else if (core < 0.85 && fibre > 0) tint = 0xffd59a;
      else if (core < 1 && fibre > 1.05) tint = 0xff8a4a;
      else if (fibre > 1.35) tint = 0xf0503a;
      else tint = radius > 0.42 ? 0xb01c2a : 0xe03a2c;
      const k = (j * size + i) * 4;
      pixels[k] = tint >> 16;
      pixels[k + 1] = (tint >> 8) & 255;
      pixels[k + 2] = tint & 255;
      pixels[k + 3] = alpha;
    }
  const map = new DataTexture(pixels, size, size);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function weakSpotMaterial() {
  const map = weakSpotTexture();
  const material = new MeshBasicNodeMaterial({
    map,
    alphaTest: 0.35,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  return { material, map };
}
