// The ground and solid boxes a body can stand on, trip over or slide down. Flat data, no engine.
import type { Vec } from './math';
/** An upright box, turned about Y. */
export type Box = { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number };
export class World {
  boxes: Box[] = [];
  /** Smooth ground: slopes, dents. */
  land: (x: number, z: number) => number = () => 0;
  flat = true;
  private cos: number[] = [];
  private sin: number[] = [];
  add(b: Box) {
    this.boxes.push(b);
    this.cos.push(Math.cos(b.yaw));
    this.sin.push(Math.sin(b.yaw));
    return this;
  }
  /** Without boxes again. */
  clear() { this.boxes.length = this.cos.length = this.sin.length = 0; }
  /** Height of what one can stand on at a place, looking down from `from`. */
  top(x: number, z: number, from = 1e9, margin = 0) {
    let y = this.flat ? 0 : this.land(x, z);
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i], c = this.cos[i], s = this.sin[i], dx = x - b.x, dz = z - b.z, t = b.y + b.hy;
      if (t > y && t <= from && Math.abs(dx * c - dz * s) <= b.hx - margin && Math.abs(dx * s + dz * c) <= b.hz - margin) y = t;
    }
    return y;
  }
  /** Way out of the solid for a point: writes the normal, returns the depth (0: free). `climb`: a box whose top is no further above the point leads up, never back. */
  depth(n: Vec, x: number, y: number, z: number, near = true, climb = 0) {
    let d = 0;
    const g = this.flat ? 0 : this.land(x, z);
    if (y < g) {
      if (this.flat) (n[0] = 0), (n[1] = 1), (n[2] = 0), (d = -y);
      else {
        const e = 0.02, a = (this.land(x + e, z) - this.land(x - e, z)) / (2 * e), b = (this.land(x, z + e) - this.land(x, z - e)) / (2 * e), l = 1 / Math.sqrt(1 + a * a + b * b);
        n[0] = -a * l; n[1] = l; n[2] = -b * l;
        d = (g - y) * l;
      }
    }
    if (near)
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i], c = this.cos[i], s = this.sin[i], dx = x - b.x, dz = z - b.z;
        const u = dx * c - dz * s, w = dx * s + dz * c, v = y - b.y;
        const a = b.hx - Math.abs(u), e = b.hy - Math.abs(v), f = b.hz - Math.abs(w);
        if (a <= 0 || e <= 0 || f <= 0) continue;
        const low = b.hy - v < climb ? b.hy - v : Math.min(a, e, f);
        if (low <= d) continue;
        d = low;
        if (low === b.hy - v) (n[0] = 0), (n[1] = 1), (n[2] = 0);
        else if (a <= f) {
          const k = Math.sign(u) || 1;
          n[0] = c * k; n[1] = 0; n[2] = -s * k;
          d = a;
        } else {
          const k = Math.sign(w) || 1;
          n[0] = s * k; n[1] = 0; n[2] = c * k;
          d = f;
        }
      }
    return d;
  }
  /** Is any box within `r` of this place? */
  crowded(x: number, y: number, z: number, r: number) {
    for (const b of this.boxes) if (Math.abs(x - b.x) < r + b.hx + b.hz && Math.abs(z - b.z) < r + b.hx + b.hz && y - r < b.y + b.hy && y + r > b.y - b.hy) return true;
    return false;
  }
}
