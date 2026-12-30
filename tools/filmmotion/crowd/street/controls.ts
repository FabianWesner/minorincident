import { cross, qaxis, qbasis, qmul, qrot, type Vec } from '../../core/math';
import { Solved } from '../../core/pose';
import { B, type Skeleton } from '../../core/skeleton';
import { Skinning } from '../../core/skinning';

/** Both hands on vertical handles, or at nine and three on a wheel.
 * Targets are expressed at the rig's own size about the supported hip. */
export class Controls {
  private readonly solve: Solved;
  private readonly skin: Skinning;
  private readonly turns = new Float64Array(64);

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
  }

  hold(hip: number[], frame: Vec, floor: number, centre: Vec, radius: number, standing: boolean) {
    const { solve, s, skin, turns } = this, { at, Q } = solve;
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    at[B.hip] = hip;
    Q[B.hip] = Array.from(frame);
    for (const b of [B.belly, B.chest, B.head]) {
      qmul(Q[b], frame, qaxis([], 1, 0, 0, b === B.head ? 0.04 : standing ? 0.26 : 0.34));
      solve.put(b);
    }
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, leg = B.leg[i], arm = B.arm[i];
      solve.put(leg);
      const offset = local(side * (s.hipSide + s.inner), s.ankle - floor, standing ? side * 0.14 : s.thigh + s.rear);
      solve.reach(leg, hip.map((x, k) => x + offset[k]), s.thigh, s.shin, local(side * 0.3, 0.5, 1), false, 1);
      Q[B.foot[i]] = Array.from(frame);
      solve.put(arm);
      const up = local(0, 1, 0), back = local(0, 0, -1);
      const palm = qbasis(Q[B.hand[i]], cross([], back, up), back, up);
      const pad = qrot([], palm, s.grip[i]), rim = local(side * radius, 0, 0);
      const wrist = hip.map((x, k) => x + centre[k] + rim[k] - pad[k]);
      solve.reach(arm, wrist, s.upper, s.fore, local(side * 0.65, -1, -0.5), true, 1);
    }
    Q.forEach((q, b) => turns.set(q, b * 4));
    skin.write(turns, hip, solve.collar, [0, 0], [1, 1]);
    return skin;
  }
}
