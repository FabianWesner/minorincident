import { Vector3, type BufferGeometry } from 'three/webgpu';

const cells = 24;
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3();

/** Height of a flattened model over its footprint, so loose pieces can lie on it instead of inside it. */
export class HullTop {
  private readonly heights = new Float32Array(cells * cells).fill(-1);
  constructor(private readonly size: { x: number; z: number }) {}
  /** Takes the triangles in model space, after the collapse. */
  add(geometry: BufferGeometry): void {
    const pos = geometry.getAttribute('position'),
      index = geometry.index;
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(i) : i);
      b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2);
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-9) continue;
      const left = this.cell(Math.min(a.x, b.x, c.x), this.size.x),
        right = this.cell(Math.max(a.x, b.x, c.x), this.size.x),
        near = this.cell(Math.min(a.z, b.z, c.z), this.size.z),
        far = this.cell(Math.max(a.z, b.z, c.z), this.size.z);
      for (let j = Math.max(0, near); j <= Math.min(cells - 1, far); j++)
        for (let k = Math.max(0, left); k <= Math.min(cells - 1, right); k++) {
          const x = ((k + 0.5) / cells - 0.5) * this.size.x,
            z = ((j + 0.5) / cells - 0.5) * this.size.z;
          const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area,
            v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const y = a.y + u * (b.y - a.y) + v * (c.y - a.y);
          if (y > this.heights[j * cells + k]) this.heights[j * cells + k] = y;
        }
    }
  }
  at(x: number, z: number): number | undefined {
    const k = this.cell(x, this.size.x),
      j = this.cell(z, this.size.z);
    if (k < 0 || j < 0 || k >= cells || j >= cells) return;
    const y = this.heights[j * cells + k];
    return y < 0 ? undefined : y;
  }
  private cell(v: number, span: number): number {
    return Math.floor((v / span + 0.5) * cells);
  }
}
