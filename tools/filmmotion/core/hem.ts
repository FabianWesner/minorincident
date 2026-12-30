// The clothes go on below the thigh: who sags or bows brings hanging hands down past the end of the measured outline, and the hem of a skirt or apron comes down over them.
import { clamp, ease, follow, qrot } from './math';
import { A, P, type Pose } from './pose';
import { B, closed, type Skeleton } from './skeleton';

const round = 24, high = 0.03, rows = 4, v = [0, 0, 0], back = [0, 0, 0, 1], own = [0, 0, 0, 1], palm = [0, 0, 0, 1];

/** Beside `Aside`, which knows the clothes down to the end of the thigh: hands that hang lower give way to the hem over them, up to four rows below. */
export class Hem {
  /** How far each arm gives way, to the outside and forwards, and how fast it does. */
  private readonly way = [[0, 0], [0, 0]];
  private readonly pace = [0, 0];
  private readonly push = [0, 0, 0];
  private readonly skin: Float64Array[];
  private readonly at: number[];
  constructor(private readonly s: Skeleton) {
    this.skin = s.palms.map(h => new Float64Array(h.skin.length));
    this.at = Array.from({ length: 16 }, () => -1);
    for (const [n, b] of [['legL', B.leg[0]], ['legR', B.leg[1]], ['handL', B.hand[0]], ['handR', B.hand[1]]] as const) this.at[b] = s.joints.indexOf(n);
  }
  /** Off its feet the arms start anew. */
  forget() { for (const w of this.way) w[0] = w[1] = 0; }
  /** How deep the drawn hand is in the hem; below zero it is free. It begins softly: each row further down it counts 2 cm less, so the arm gives way before the hand is in. */
  private look(a: number, turn: ArrayLike<number>, place: number[][], curl: number) {
    const { s, push } = this, h = B.hand[a], hand = place[this.at[h]], skin = this.skin[a];
    let deep = -1, read = false;
    for (const { body: b, low, far, most } of s.outline) {
      if (b < B.leg[0]) continue;
      const from = place[this.at[b]];
      for (let k = 0; k < 4; k++) { own[k] = turn[b * 4 + k]; back[k] = k < 3 ? -own[k] : own[k]; palm[k] = turn[h * 4 + k]; }
      if (!read) { closed(s.palms[a], curl, skin); read = true; }
      for (let i = 0; i < skin.length; i += 3) {
        qrot(v, palm, [skin[i], skin[i + 1], skin[i + 2]]);
        qrot(v, back, [v[0] + hand[0] - from[0], v[1] + hand[1] - from[1], v[2] + hand[2] - from[2]]);
        const under = (low - v[1]) / high - 2, l = Math.hypot(v[0], v[2]);
        if (under <= 0 || under > rows || l > most[0]) continue;
        const at = (Math.atan2(v[0], v[2]) / Math.PI / 2 + 1) * round - 0.5, k = Math.floor(at), near = far[k % round], next = far[(k + 1) % round], d = near + (next - near) * (at - k) - l - 0.02 * under;
        if (!near || !next || d <= deep) continue;
        deep = d;
        qrot(push, own, [v[0] / (l || 1), 0, v[2] / (l || 1)]);
      }
    }
    return deep;
  }
  /** `left`: how deep `Aside` still sees the hand when it has no more way to give: then the arm hangs further ahead, as it does from a bent back.
   * Gives way in the plan `p`; `share` of it for an arm that has something else to do, nothing unless it `sags`; `yaw` where the body faces. */
  write(p: Pose, a: number, left: number, share: number, sags: boolean, yaw: number, turn: ArrayLike<number>, place: number[][], curl: number, dt: number) {
    const way = this.way[a], { push } = this;
    if (!sags && way[0] + way[1] < 1e-4) return;
    const arm = this.s.upper + this.s.fore, hem = sags && share > 0.02 ? this.look(a, turn, place, curl) : -1, d = sags && share > 0.02 ? Math.max(hem, left) + 0.02 * arm : -1;
    if (left > hem) { push[0] = Math.sin(yaw); push[1] = 0; push[2] = Math.cos(yaw); }
    this.pace[a] = d > 0 ? Math.min(4, this.pace[a] + 40 * dt) : Math.max(0, this.pace[a] - 50 * dt);
    if (d > 0) {
      const sn = Math.sin(yaw), cs = Math.cos(yaw), out = (push[0] * cs - push[2] * sn) * (a ? -1 : 1), on = push[0] * sn + push[2] * cs, k = Math.min((2 * d) / arm, this.pace[a] * dt);
      way[0] = clamp(way[0] + k * Math.max(out - 0.5, 0.3), 0, 0.4); way[1] = clamp(way[1] + k * Math.max(on + 0.5, 0), 0, 0.4);
    } else {
      // Back slowly, and only where there is room.
      const k = 1 - follow(0.8, dt) * (sags ? ease(0.006, 0.03, -d) : 1);
      way[0] *= k; way[1] *= k;
    }
    const o = P.arm[a];
    p[o + A.out] += way[0] * share; p[o + A.swing] += way[1] * share;
  }
}
