import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { indexedNormals } from './indexedNormals';

export type Point = [number, number, number];
type Ring = [height: number, xRadius: number, zRadius: number, xOffset?: number, zOffset?: number];
// Limit a single runtime upload to the hero mesh allowance and 16-bit indices.
const triangleBudget = 30_000;
const vertexBudget = 65_535;
const up = new Vector3(0, 1, 0);
const vertex = new Vector3();
const ink = new Color();

/** Small coloured meshes combined before upload. For figures every stamped vertex
 * also records the joint that carries it in the game's existing skeleton. */
export class Sculpt {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  readonly bones: string[] = [];
  joint = '';
  /** Semantic swatch on a crowd figure. */
  readonly paint: number[] = [];
  tint = 0;
  constructor(readonly segments = 12) {}
  /** Offset for owners attaching a per-vertex attribute to the next part. */
  get vertexCount() {
    return this.positions.length / 3;
  }
  private add(p: Vector3, shade: number) {
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(ink.r * shade, ink.g * shade, ink.b * shade);
    if (this.joint) {
      this.bones.push(this.joint);
      this.paint.push(this.tint);
    }
  }
  /** Horizontal elliptical cross-sections, base to crown. */
  profile(color: string, centre: Point, rings: Ring[], sides = this.segments, tilt?: Quaternion, cap = true) {
    ink.set(color);
    let previous = 0,
      lastPole = false;
    for (let j = 0; j < rings.length; j++) {
      const [y, rx, rz, x = 0, z = 0] = rings[j];
      const start = this.positions.length / 3;
      const pole = rx === 0 && rz === 0;
      // A shared vertex at a pole keeps normals continuous, and drops
      // the two redundant fans per ellipsoid on the smallest figures.
      for (let i = 0; i < (pole ? 1 : sides); i++) {
        const a = (i * Math.PI * 2) / sides;
        vertex.set(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz);
        if (tilt) vertex.applyQuaternion(tilt);
        vertex.x += centre[0];
        vertex.y += centre[1];
        vertex.z += centre[2];
        this.add(vertex, 0.72 + (0.32 * j) / (rings.length - 1));
      }
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides;
        if (j && !pole) this.indices.push(lastPole ? previous : previous + i, start + i, start + next);
        if (j && !lastPole) this.indices.push(pole ? start : start + next, previous + next, previous + i);
        if (cap && !pole && i > 0 && i < sides - 1) {
          if (j === 0) this.indices.push(start, start + i, start + next);
          if (j === rings.length - 1) this.indices.push(start, start + next, start + i);
        }
      }
      lastPole = pole;
      previous = start;
    }
  }
  /** Raised first-aid enamel with an open centre, on either face of a panel. */
  medicalRing(color: string, centre: Point, axis: 'x' | 'y' | 'z', diameter: number, depth: number) {
    const radius = diameter / 2,
      inner = radius * 0.66,
      half = depth / 2,
      tilt = axis === 'y' ? undefined : new Quaternion().setFromUnitVectors(up, new Vector3().setComponent(axis === 'x' ? 0 : 2, 1));
    this.profile(color, centre, [
      [-half, inner, inner],
      [-half, radius, radius],
      [half, radius, radius],
      [half, inner, inner],
      [-half, inner, inner],
    ], 16, tilt, false);
  }
  egg(color: string, centre: Point, radii: Point, sides = this.segments, tilt?: Quaternion) {
    if (this.joint) sides = Math.min(sides, this.segments);
    const rings: Ring[] = [];
    const n = Math.max(3, Math.floor(sides * 0.55));
    for (let i = 0; i <= n; i++) {
      const a = (i / n - 0.5) * Math.PI;
      const radius = i === 0 || i === n ? 0 : Math.cos(a);
      rings.push([Math.sin(a) * radii[1], radius * radii[0], radius * radii[2]]);
    }
    this.profile(color, centre, rings, sides, tilt);
  }
  rod(color: string, a: Point, b: Point, r: number, tip = r, sides = 8) {
    if (this.joint && this.segments <= 9) sides = Math.min(sides, this.segments - 1);
    const delta = new Vector3().fromArray(b).sub(vertex.fromArray(a));
    const h = delta.length();
    this.profile(
      color,
      a,
      [
        [0, r, r],
        [h, tip, tip],
      ],
      sides,
      new Quaternion().setFromUnitVectors(up, delta.normalize()),
    );
  }
  box(color: string, p: Point, d: Point, round = 0, yaw = 0) {
    if (this.joint && this.segments < 10) round = 0;
    const shape = round ? new RoundedBoxGeometry(...d, 1, round) : new BoxGeometry(...d);
    const start = this.positions.length / 3;
    ink.set(color);
    if (yaw) shape.rotateY(yaw);
    const attr = shape.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      vertex.fromBufferAttribute(attr, i);
      const shade = 0.89 + (0.22 * vertex.y) / d[1];
      vertex.x += p[0];
      vertex.y += p[1];
      vertex.z += p[2];
      this.add(vertex, shade);
    }
    if (shape.index) for (const i of shape.index.array) this.indices.push(start + i);
    else for (let i = 0; i < attr.count; i++) this.indices.push(start + i);
    shape.dispose();
  }
  /** A curved sheet with shared normals. Columns go along the weft,
   * rows down the fabric. Reverse each row for the inside face. */
  sheet(color: string, rows: Point[][], shades: number[]) {
    ink.set(color);
    const stride = rows[0].length;
    for (const [j, row] of rows.entries()) {
      for (const [i, p] of row.entries()) {
        const at = this.positions.length / 3;
        this.add(vertex.fromArray(p), shades[j]);
        if (j && i) {
          this.indices.push(at - stride - 1, at - stride, at, at, at - 1, at - stride - 1);
        }
      }
    }
  }
  geometry() {
    const triangles = this.indices.length / 3;
    const vertices = this.positions.length / 3;
    if (triangles > triangleBudget || vertices > vertexBudget) {
      console.warn(`Sculpt exceeds mesh budget (${triangles} triangles, ${vertices} vertices). Split or simplify this geometry.`);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    indexedNormals(g);
    return g;
  }
}

// A single tube crosses each bending joint. Sections are measured along
// each bone (0 = shoulder, 1 = elbow, 2 = wrist). Cut perpendicular to
// the overall axis so the profile stays round even on the widest rigs.
type Section = [number, number, number?];
export function limbSections(s: Sculpt, a: Point, b: Point, c: Point, lower: string, sides: number) {
  const centre = new Vector3(...b);
  const tilt = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...a).sub(new Vector3(...c)).normalize());
  const inverse = tilt.clone().invert();
  const top = new Vector3(...a).sub(centre).applyQuaternion(inverse);
  const bottom = new Vector3(...c).sub(centre).applyQuaternion(inverse);
  return (color: string, sections: Section[]) => {
    const first = s.bones.length;
    let below = 0;
    s.profile(
      color,
      b,
      sections.slice().reverse().map(([t, rx, rz = rx]) => {
        const axis = t <= 1 ? top : bottom;
        const d = Math.abs(t - 1);
        if (t > 1) below += rx ? sides : 1;
        return [d * axis.y, rx, rz, d * axis.x, d * axis.z];
      }),
      sides,
      tilt,
    );
    s.bones.fill(lower, first, first + below);
  };
}
