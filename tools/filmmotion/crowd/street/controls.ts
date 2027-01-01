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

  hold(hip: number[], frame: Vec, floor: number, centre: Vec, radius: number) {
    const { solve, s, skin, turns } = this, { at, Q } = solve;
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    at[B.hip] = hip;
    Q[B.hip] = Array.from(frame);
    for (const b of [B.belly, B.chest, B.head]) {
      qmul(Q[b], frame, qaxis([], 1, 0, 0, b === B.head ? 0.04 : 0.34));
      solve.put(b);
    }
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, leg = B.leg[i];
      solve.put(leg);
      const offset = local(side * (s.hipSide + s.inner), s.ankle - floor, s.thigh + s.rear);
      solve.reach(leg, hip.map((x, k) => x + offset[k]), s.thigh, s.shin, local(side * 0.3, 0.5, 1), false, 1);
      Q[B.foot[i]] = Array.from(frame);
    }
    this.grips(hip.map((x, k) => x + centre[k]), frame, radius);
    Q.forEach((q, b) => turns.set(q, b * 4));
    skin.write(turns, hip, solve.collar, [0, 0], [1, 1]);
    return skin;
  }

  /** Standing behind a mounted gun: her legs go as her own steps have them (`drawn`, the 16 turns of her walk), and only from the
   * waist up she leans to the handles, which come and go with the gun. `centre` is in the world. */
  man(walk: Skinning, drawn: Vec, hip: number[], frame: Vec, lean: number, centre: number[], radius: number) {
    const { solve, skin, turns } = this, { at, Q } = solve;
    turns.set(drawn);
    at[B.hip] = hip;
    Q[B.hip] = Array.from(turns.subarray(0, 4));
    for (const b of [B.belly, B.chest, B.head]) {
      qmul(Q[b], frame, qaxis([], 1, 0, 0, b === B.head ? lean * 0.3 : b === B.belly ? lean * 0.6 : lean));
      solve.put(b);
    }
    this.grips(centre, frame, radius);
    for (const b of [B.belly, B.chest, B.head, ...B.arm.flatMap(a => [a, a + 1, a + 2])]) turns.set(Q[b], b * 4);
    skin.write(turns, hip, solve.collar, [0, 0], [1, 1]);
    this.s.joints.forEach((n, j) => { if (n.startsWith('toe')) for (let k = j * 4; k < j * 4 + 4; k++) skin.local[k] = walk.local[k]; });
    return skin;
  }

  private grips(centre: number[], frame: Vec, radius: number) {
    const { solve, s } = this, { Q } = solve;
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, arm = B.arm[i];
      solve.put(arm);
      const up = local(0, 1, 0), back = local(0, 0, -1);
      const palm = qbasis(Q[B.hand[i]], cross([], back, up), back, up);
      const pad = qrot([], palm, s.grip[i]), rim = local(side * radius, 0, 0);
      const wrist = centre.map((x, k) => x + rim[k] - pad[k]);
      solve.reach(arm, wrist, s.upper, s.fore, local(side * 0.65, -1, -0.5), true, 1);
    }
  }
}
