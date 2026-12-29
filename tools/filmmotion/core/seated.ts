// A physical seat supports the pelvis, the floor supports both soles and
// the knees determine where the relaxed hands come to rest.
import { qaxis, qmul, qrot, type Vec } from './math';
import { Solved } from './pose';
import { B, type Skeleton } from './skeleton';
import { Skinning } from './skinning';

export class Seated {
  private readonly solve: Solved;
  private readonly skin: Skinning;
  private readonly turns = new Float64Array(64);

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
  }

  get support() { return this.s.radius[B.leg[0]] - this.s.hipDrop; }

  sit(seat: Vec, frame: Vec, height: number) {
    const { solve: t, s, skin, turns } = this, { Q, at } = t;
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    const point = (p: Vec, v: Vec) => [p[0] + v[0], p[1] + v[1], p[2] + v[2]];
    at[B.hip] = point(seat, local(0, this.support, 0));
    Q[B.hip] = Array.from(frame);
    for (const b of [B.belly, B.chest]) {
      qmul(Q[b], frame, qaxis(Q[b], 1, 0, 0, 0.21));
      t.put(b);
    }
    qmul(Q[B.head], frame, qaxis(Q[B.head], 1, 0, 0, 0.1));
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, leg = B.leg[i], arm = B.arm[i];
      t.put(leg);
      const ankle = point(seat, local(side * (s.hipSide + s.inner), s.ankle - height, s.thigh + s.rear));
      t.reach(leg, ankle, s.thigh, s.shin, local(side * 0.24, 1, 1), false, 1);
      Q[B.foot[i]] = Array.from(frame);
      t.put(B.shin[i]);
      t.put(arm);
      const knee = at[B.shin[i]], wrist = point(knee, local(0, s.radius[B.shin[i]] + 0.017, s.grip[i][1]));
      t.reach(arm, wrist, s.upper, s.fore, local(side * 0.4, -0.5, -1), true, 1);
      // Fingers forward over the knees, palm pads facing down.
      const palm = Q[B.hand[i]];
      qmul(palm, frame, qaxis(palm, 0, 0, 1, side * Math.PI / 2));
      qmul(palm, palm, qaxis([], 1, 0, 0, -Math.PI / 2));
    }
    Q.forEach((q, b) => turns.set(q, b * 4));
    skin.write(turns, at[B.hip], t.collar, [0, 0], [0.2, 0.2]);
    return skin;
  }
}
