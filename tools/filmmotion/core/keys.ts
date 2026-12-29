// Poses along a line of time, joined by curves that never overshoot a key: a hand that is planted in two keys stays planted.
import { P, type Pose, keepTold, newPose, told, turnPose } from './pose';
export type Key = { t: number; pose: Pose };
const quats = new Set<number>();
for (const a of P.arm) quats.add(a + 15);
for (const l of P.leg) quats.add(l + 3);
export class Keys {
  readonly keys: Key[] = [];
  private speed: Float64Array[] = [];
  /** Kept as seen from the figure's own heading: a curve along the axes of the world would be another one in every heading. */
  constructor(private readonly yaw = 0) {}
  add(t: number, seen: Pose) {
    const pose = turnPose(seen.slice(), -this.yaw);
    // Same half of the turn sphere as the key before, so numbers can be mixed.
    const last = this.keys.at(-1)?.pose;
    if (last) for (const q of quats) if (last[q] * pose[q] + last[q + 1] * pose[q + 1] + last[q + 2] * pose[q + 2] + last[q + 3] * pose[q + 3] < 0) for (let k = 0; k < 4; k++) pose[q + k] *= -1;
    this.keys.push({ t, pose });
    this.speed = [];
    return this;
  }
  private slopes() {
    const { keys } = this;
    this.speed = keys.map((k, i) => {
      const o = new Float64Array(P.size), a = keys[i - 1], b = keys[i + 1];
      if (!a || !b) return o;
      for (let c = 0; c < P.size; c++) {
        const d0 = (k.pose[c] - a.pose[c]) / (k.t - a.t), d1 = (b.pose[c] - k.pose[c]) / (b.t - k.t);
        // Harmonic mean: through a key at speed if the way goes on, to a rest if it turns back.
        if (d0 * d1 > 0) o[c] = (2 * d0 * d1) / (d0 + d1);
      }
      // No speed towards a neighbour that does not tell the place.
      for (const { at, long, by, none } of told) if (a.pose[by] === none || k.pose[by] === none || b.pose[by] === none) o.fill(0, at, at + long);
      return o;
    });
  }
  sample(t: number, out: Pose) {
    const { keys } = this;
    if (!this.speed.length) this.slopes();
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], h = Math.max(1e-6, b.t - a.t), u = Math.min(1, Math.max(0, (t - a.t) / h)), u2 = u * u, u3 = u2 * u;
    const w0 = 2 * u3 - 3 * u2 + 1, w1 = 3 * u2 - 2 * u3, d0 = (u3 - 2 * u2 + u) * h, d1 = (u3 - u2) * h, s0 = this.speed[i], s1 = this.speed[Math.min(i + 1, keys.length - 1)];
    for (let c = 0; c < P.size; c++) out[c] = a.pose[c] * w0 + b.pose[c] * w1 + s0[c] * d0 + s1[c] * d1;
    for (const q of quats) {
      const l = 1 / (Math.hypot(out[q], out[q + 1], out[q + 2], out[q + 3]) || 1);
      for (let k = 0; k < 4; k++) out[q + k] *= l;
    }
    keepTold(out, a.pose, b.pose);
    turnPose(out, this.yaw);
  }
}
export { newPose };
