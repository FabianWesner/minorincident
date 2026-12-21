import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three/webgpu';
import type { FacadeState, Fracture } from '../../sim/destruction/FacadeDamage';

const cube = new BoxGeometry().toNonIndexed(),
  point = new Vector3(),
  color = new Color();
const brick = [0x8c4333, 0xb85f42, 0x793c37, 0x9d5337];
const stone = [0xa68f7e, 0x726257, 0x54454a, 0xc19776];

type Size = { x: number; y: number; z: number };
type Lane = (x: number, z: number, radius: number) => number | undefined;

function blocks(vertices: number[], colors: number[], lane?: Lane, hull?: Size) {
  return (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, tilt = 0, yaw = 0) => {
    const radius = Math.hypot(w, h, d) * 0.5;
    // A chair or wreck can move after the hit. Keep its loose pieces on the remaining hull.
    if (hull) {
      const r = Math.min(radius, Math.min(hull.x, hull.z) * 0.45);
      x = Math.max(r - hull.x / 2, Math.min(hull.x / 2 - r, x));
      z = Math.max(r - hull.z / 2, Math.min(hull.z / 2 - r, z));
      w *= r / radius;
      h *= r / radius;
      d *= r / radius;
    }
    const paving = lane?.(x, z, radius);
    if (paving !== undefined) {
      h = 0.022;
      tilt = 0;
    }
    color.setHex(tint);
    const ct = Math.cos(tilt),
      st = Math.sin(tilt),
      cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const pos = cube.getAttribute('position'),
      n = cube.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i);
      const px = point.x * w * ct - point.y * h * st;
      const vx = x + px * cy - point.z * d * sy;
      const vz = z + px * sy + point.z * d * cy;
      // A beam can straddle a raised pavement edge. Seat each end on its own support.
      const base = paving === undefined ? y : (lane?.(vx, vz, 0) ?? paving) + 0.012;
      vertices.push(vx, base + point.x * w * st + point.y * h * ct, vz);
      const l = 0.73 + n.getY(i) * 0.27 + n.getX(i) * 0.16;
      colors.push(color.r * l, color.g * l, color.b * l);
    }
  };
}

/** One flat-shaded buffer of exposed brickwork, room reveals and inert rubble per damaged model. */
export function ruinDetails(state: FacadeState, size: Size, lane?: Lane): BufferGeometry {
  const vertices: number[] = [],
    colors: number[] = [];
  const block = blocks(vertices, colors);
  const big = state.role === 'facade' || state.role === 'shed';
  const debris = blocks(vertices, colors, lane, big ? undefined : size);
  const room = ({ at, normal, bounds, kind }: Fracture) => {
    const a = normal[0] ? 0 : 2,
      b = 2 - a,
      s = normal[a],
      w = bounds.max[b] - bounds.min[b],
      h = bounds.max[1] - bounds.min[1];
    const face = (u: number, y: number, v: number, width: number, height: number, depth: number, tint: number, tilt = 0, emit = block) => {
      const x = (bounds.min[b] + bounds.max[b]) * 0.5 + u,
        z = at[a] + v * s;
      if (a === 2) emit(x, y, z, width, height, depth, tint, tilt);
      else emit(z, y, x, width, height, depth, tint, tilt, Math.PI / 2);
    };
    const lo = bounds.min[1],
      mid = lo + h / 2;
    const patch = kind === 'patch',
      back = patch ? 0.24 : kind === 'breach' ? 1.5 : 0.55;
    // A solid back, two returns, a floor and a header close the actual cut from oblique cameras.
    face(0, mid, -back, w + 0.12, h + 0.1, 0.24, patch ? 0x543831 : 0x694841);
    for (const side of [-1, 1]) {
      face(side * (w / 2 - 0.045), mid, -back / 2, 0.12, h, back + 0.16, 0x915743);
      face(0, mid + side * (h / 2 - 0.05), -back / 2, w, 0.12, back + 0.18, side < 0 ? 0xc28b5c : 0x754533);
    }
    if (patch) {
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 3; i++)
          face((i - 1) * w * 0.29 + (j % 2 ? 0.04 : -0.04), lo + (h * (j + 0.5)) / 4, -0.092, w * 0.27, h * 0.22, 0.13, brick[(j + i) % 4]);
    } else {
      for (let i = 0; i < 5; i++) face(0, lo + 0.17 + i * 0.18, -back + 0.14, w - 0.12, 0.16, 0.07, i % 2 ? 0x805641 : 0x714935);
      face(-w * 0.19, lo + h * 0.65, -back + 0.15, w * 0.3, h * 0.24, 0.09, 0xca9865);
      face(-w * 0.19, lo + h * 0.65, -back + 0.2, w * 0.23, h * 0.18, 0.05, 0x617071);
      face(w * 0.22, lo + h * 0.36, -back * 0.55, 0.11, h * 0.89, 0.1, 0xaa724b, -0.48);
      for (let i = 0; i < 12; i++) {
        const side = i % 2 ? 1 : -1;
        face(
          (w * 0.5 - 0.04) * side,
          lo + (h * (i + 0.5)) / 12,
          0,
          0.18 + 0.12 * Math.sin(i),
          h * 0.09,
          0.23,
          brick[i % 4],
          0.13 * Math.sin(i),
        );
      }
    }
    for (let i = 0; i < (state.blasts ? 32 : 6); i++) {
      const r = state.blasts ? 0.29 : 0.11;
      face(
        Math.sin(i * 17) * w * 0.58,
        0.09 + r * (0.6 + 0.48 * Math.sin(i)),
        0.1 + Math.cos(i * 13) * r * 3,
        r * 1.35,
        r * 0.76,
        r,
        stone[i % 4],
        Math.sin(i) * 0.7,
        debris,
      );
    }
  };
  if (state.collapsed) {
    const unit = Math.min(big ? 0.85 : 0.38, Math.min(size.x, size.z) * 0.36);
    for (let i = 0; i < (big ? 110 : 14); i++) {
      const x = Math.sin(45 * i) * size.x * 0.5,
        z = Math.cos(17 * i) * size.z * 0.5;
      const h = unit * (0.25 + 0.24 * Math.cos(i));
      const beam = big && i % 10 === 1;
      debris(
        x,
        h + unit * (beam ? 0.98 : 0.41),
        z,
        unit * (beam ? 3.7 : i % 4 ? 1 : 2.6),
        unit * (beam ? 0.19 : 0.48),
        unit * (beam ? 0.21 : 0.8),
        beam ? 0xa4714a : i % 3 === 0 ? brick[i % 4] : stone[i % 4],
        Math.sin(i * 4) * 0.69,
        i,
      );
    }
  } else
    for (const c of state.cuts)
      if (!c.remaining) {
        if (state.role === 'facade' || state.role === 'shed') room(c);
        else
          for (let j = 0; j < 8; j++)
            debris(c.at[0] + Math.sin(j) * 0.35, 0.13, c.at[2] + Math.cos(j) * 0.38, 0.18, 0.09, 0.16, stone[j % 4], j, j);
      }
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(vertices, 3))
    .setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
