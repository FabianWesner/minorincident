import type { StagedCourier } from '../../../../src/render/levelView';
import type { Figure } from '../../core/figure';
import { cross, ease, qaxis, qbasis, qconj, qmul, qrot, qslerp, unit } from '../../core/math';
import { Solved } from '../../core/pose';
import { B, bodies, type Skeleton } from '../../core/skeleton';
import { Skinning } from '../../core/skinning';

/** Keep walking under the greeting, blast reaction and reach to the rack. */
export class Gesture {
  private readonly solve: Solved;
  private readonly skin: Skinning;
  private readonly turns = new Float64Array(64);

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
  }

  // A cutaway can be in a different district from the walking solver.
  // Place its first frame directly on the director's mark.
  standing(mark: { x: number; z: number; yaw: number }) {
    const frame = qaxis([], 0, 1, 0, mark.yaw + Math.PI / 2);
    for (let j = 0; j < this.turns.length; j += 4) this.turns.set(frame, j);
    for (const i of [0, 1]) {
      const arm = qmul([], frame, qaxis([], 0, 0, 1, i ? -0.14 : 0.14));
      this.turns.set(arm, 4 * B.arm[i]);
      const fore = qmul([], arm, qaxis([], 1, 0, 0, -0.28));
      this.turns.set(fore, 4 * B.fore[i]);
      this.turns.set(fore, 4 * B.hand[i]);
    }
    this.skin.write(this.turns, [mark.x, this.s.at[0][1], mark.z], this.solve.collar, [0, 0], [0.24, 0.24]);
    return this.skin;
  }

  /** Both hands on a bar before her, from above, the thumbs towards each other. */
  hold(f: Figure, hip: number[], { left, right, flat, weight = 1, lean = 0 }: NonNullable<StagedCourier['hold']>) {
    const { solve, s, skin, turns } = this, frame = qaxis([], 0, 1, 0, f.intent.yaw);
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    turns.set(f.drawn);
    const head = turns.subarray(B.head * 4, B.head * 4 + 4);
    qmul(head, head, qaxis([], 1, 0, 0, 0.3 * weight));
    const waist = f.skin.place[s.joints.indexOf('torso')], bow = qmul([], qmul([], frame, qaxis([], 1, 0, 0, lean)), qconj([], frame));
    for (const b of lean ? [B.belly, B.chest] : []) { const q = turns.subarray(b * 4, b * 4 + 4); qmul(q, bow, q); }
    for (const [i, at] of [left, right].entries()) {
      const arm = B.arm[i], sign = i ? -1 : 1, shoulder = f.skin.place[s.joints.indexOf(bodies[arm])];
      const up = qrot([], bow, shoulder.map((x, k) => x - waist[k]));
      solve.at[arm] = waist.map((x, k) => x + up[k] + hip[k] - f.skin.hip[k]);
      // The fingers go over it and down behind it.
      const palm = [0, 0, 0, 1], z = local(-sign, 0, 0), x = unit(cross([], flat ? local(0, -1, -0.15) : local(0, 0.45, -1), z));
      qbasis(palm, x, cross([], z, x), z);
      const pad = qrot([], palm, s.grip[i]);
      solve.reach(arm, [at.x - pad[0], at.y - pad[1], at.z - pad[2]], s.upper, s.fore, local(sign, -1, -0.2), true, 1);
      for (const [k, to] of [solve.Q[arm], solve.Q[arm + 1], palm].entries()) { const q = turns.subarray((arm + k) * 4, (arm + k) * 4 + 4); qslerp(q, q, to, weight); }
    }
    skin.write(turns, hip, f.solved.collar, [0, 0], flat ? [0.1, 0.1] : [0.8, 0.8]);
    return skin;
  }

  draw(f: Figure, hip: number[], pose: StagedCourier['pose'], rack: number) {
    const { greeting, shieldPhase } = pose;
    const wave = greeting?.wave ?? 0, look = greeting?.look ?? 0;
    const guard = shieldPhase === undefined ? 0 : ease(0, 0.13, shieldPhase) * ease(0.86, 0.54, shieldPhase);
    const reach = pose.animation === 'rack-grab' ? ease(0, 0.19, rack) * ease(0.35, 0.21, rack) : 0;
    const weight = wave + guard + reach;
    if (!weight && !look) return;
    const { solve, s, skin, turns } = this;
    const frame = qaxis([], 0, 1, 0, f.intent.yaw);
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    turns.set(f.drawn);
    const head = turns.subarray(B.head * 4, B.head * 4 + 4);
    qmul(head, head, qaxis([], 1, 0, 0, 0.45 * look + 0.3 * guard + 0.16 * reach));
    if (weight) {
      const arm = B.arm[1], shoulder = f.skin.place[s.joints.indexOf(bodies[arm])];
      const sweep = Math.sin((greeting?.exchange ?? 0) * 9);
      const offset = guard ? local(0.1, 0.12, 0.22) : reach ? local(0.02, -0.02, 0.34) : local(-0.2 + 0.04 * sweep, 0.19, 0.09);
      solve.at[arm] = shoulder.map((x, k) => x + hip[k] - f.skin.hip[k]);
      solve.reach(arm, solve.at[arm].map((x, k) => x + offset[k]), s.upper, s.fore, local(-1, -1, 0.25), true, 1);
      const palm = solve.Q[B.hand[1]];
      qmul(palm, frame, qaxis([], 0, 0, 1, guard ? Math.PI / 2 : reach ? 0 : Math.PI + 0.31 * sweep));
      qmul(palm, palm, qaxis([], 0, 1, 0, -Math.PI / 2));
      for (let b = arm; b <= B.hand[1]; b++) {
        const q = turns.subarray(b * 4, b * 4 + 4);
        qslerp(q, q, solve.Q[b], weight);
      }
    }
    skin.write(turns, hip, f.solved.collar, [0, 0], [0.24, 0.24 * (1 - wave) + 0.5 * reach]);
    return skin;
  }
}
