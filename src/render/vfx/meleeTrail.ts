import { BufferAttribute, type BufferGeometry, type Mesh, type MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';

// Same contact samples as the normal trail. The head of a spinning arc
// comes first, while the traveling path is ordered oldest to newest.
const divisions = 5;
const rows = 16 * divisions + 1;
const feather = [
  [0, 0, 0, 0],
  [0.087, 1.17, 1.15, 0.94],
  [0.19, 0.96, 0.59, 0.218],
  [0.55, 0.164, 0.054, 0.022],
  [0.757, 0, 0, 0],
  [0.826, 0.398, 0.235, 0.116],
  [0.9, 0, 0, 0],
] as const;
const cols = feather.length;
export class Sweep {
  private readonly position = new BufferAttribute(new Float32Array(rows * cols * 3), 3);
  private readonly color = new BufferAttribute(new Float32Array(rows * cols * 3), 3);
  private readonly inner = new Vector3();
  private readonly outer = new Vector3();
  private readonly point = new Vector3();

  constructor(
    private readonly g: BufferGeometry,
    private readonly path: Float32Array,
  ) {
    g.setAttribute('position', this.position);
    g.setAttribute('color', this.color);
    const indices: number[] = [];
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < cols - 1; j++) {
        const n = i * cols + j;
        indices.push(n, n + cols, n + 1, n + 1, n + cols, n + cols + 1);
      }
    g.setIndex(indices);
  }

  private at(out: Vector3, i: number, t: number, end: number, edge: boolean) {
    // Reconstruct the inner or outer edge of the source quads. The
    // Hermite tangents give a smooth path through each actual sample.
    const index = (j: number) => (j <= 0 ? (edge ? 3 : 0) : (Math.min(j, end) - 1) * 18 + (edge ? 6 : 15));
    const a = index(i - 1),
      b = index(i),
      c = index(i + 1),
      d = index(i + 2);
    const p = this.path;
    for (let k = 0; k < 3; k++) {
      const from = p[b + k],
        to = p[c + k];
      const m0 = (to - p[a + k]) * 0.5;
      const m1 = (p[d + k] - from) * 0.5;
      out.setComponent(k, from + t * m0 + t * t * ((3 - 2 * t) * (to - from) + (t - 2) * m0 + (t - 1) * m1));
    }
  }

  draw(vertices: number, spin = false) {
    const n = vertices / 6;
    this.g.setDrawRange(0, n * divisions * (cols - 1) * 6);
    if (!n) return;
    const steps = n * divisions;
    for (let i = 0; i <= steps; i++) {
      const t = i / divisions,
        k = Math.min(n - 1, Math.floor(t));
      this.at(this.inner, k, t - k, n, false);
      this.at(this.outer, k, t - k, n, true);
      const u = spin ? 1 - i / steps : i / steps;
      const strength = Math.sqrt(u) * Math.min(1, (1.032 - u) * 9) * Math.min(1, n / 3);
      const distance = this.inner.distanceTo(this.outer);
      const width = Math.min(0.94, (spin ? 0.235 : 0.159) / Math.max(distance, 0.001)) * (0.46 + 0.54 * u);
      for (const [j, [fraction, r, g, b]] of feather.entries()) {
        this.point.lerpVectors(this.outer, this.inner, fraction * width);
        const index = i * cols + j;
        this.position.setXYZ(index, this.point.x, this.point.y, this.point.z);
        this.color.setXYZ(index, r * strength, g * strength, b * strength);
      }
    }
    this.position.needsUpdate = this.color.needsUpdate = true;
  }
}

export function trailWriter(mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>, path: Float32Array) {
  const sweep = new Sweep(mesh.geometry, path);
  mesh.material.vertexColors = true;
  return (vertices: number, spin = false) => {
    mesh.visible = vertices > 0;
    sweep.draw(vertices, spin);
  };
}
