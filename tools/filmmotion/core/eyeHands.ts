import type { Figure } from './figure';
import { cross, qaxis, qbasis, qrot, unit } from './math';
import { Solved } from './pose';
import { B, bodies, type Skeleton } from './skeleton';
import { Skinning } from './skinning';

/** Keep the relaxed guard in the lower part of the lens. During a strike
 * the ordinary full-body action takes over, including its weapon socket. */
export class EyeHands {
  private readonly solve: Solved;
  private readonly skin: Skinning;
  private readonly turns = new Float64Array(64);

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
  }

  draw(f: Figure, hip: number[], heading: number, pitch: number) {
    const { solve, s, skin, turns } = this;
    const frame = qaxis([], 0, 1, 0, Math.PI / 2 - heading);
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    const bat = f.weapon;
    const axis = unit(local(-0.49, 0.81, 0.32));
    const drop = Math.sin(pitch - 0.25) * 0.32;
    turns.set(f.drawn);
    for (const i of [0, 1]) {
      const arm = B.arm[i], sign = i ? -1 : 1;
      const shoulder = f.skin.place[s.joints.indexOf(bodies[arm])];
      const palm = solve.Q[B.hand[i]];
      const grip = bat ? local(-0.103, 0.396 - drop, 0.39) : local(sign * 0.205, 0.276 - drop, 0.37);
      if (bat) {
        const z = axis.map(v => -sign * v);
        const x = unit(cross([], local(0, -0.3, -1), z));
        qbasis(palm, x, cross([], z, x), z);
        if (!i) for (let k = 0; k < 3; k++) grip[k] += axis[k] * (bat.second ?? 0) * bat.scale * f.sheet.tool;
      } else qbasis(palm, local(1, 0, 0), local(0, 0, -1), local(0, 1, 0));
      const pad = qrot([], palm, s.grip[i]);
      const wrist = hip.map((v, k) => v + grip[k] - pad[k]);
      for (let k = 0; k < 3; k++) solve.at[arm][k] = shoulder[k] + hip[k] - f.skin.hip[k];
      solve.reach(arm, wrist, s.upper, s.fore, local(sign, -1, -0.3), true, 1);
      for (const b of [arm, arm + 1, arm + 2]) turns.set(solve.Q[b], b * 4);
    }
    skin.write(turns, hip, f.solved.collar, [0, 0], bat ? [1, 1] : [0.35, 0.35]);
    return skin;
  }
}
