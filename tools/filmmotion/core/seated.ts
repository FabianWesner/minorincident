// A physical seat supports the pelvis, the floor supports both soles and
// the knees determine where the relaxed hands come to rest.
import { mix, qaxis, qeuler, qmul, qrot, type Vec } from './math';
import { Solved } from './pose';
import { B, type Skeleton } from './skeleton';
import { Skinning } from './skinning';

/** Small movements on the seat; everything 0: it sits still. Trunk and head in radians. */
export type Stir = {
  lean: number; sway: number; turn: number; nod: number; look: number; tilt: number;
  /** The hands leave the knees for a place before the body, 0 to 1; `lift`: from the lap (0) up to the collar (1); `rub`: one along the other, -1 to 1. */
  fold: number; lift: number; rub: number;
};
export class Seated {
  private readonly hem: number;
  private readonly solve: Solved;
  private readonly skin: Skinning;
  readonly turns = new Float64Array(64);

  constructor(readonly s: Skeleton) {
    // Keep the outside of each sock inside the hanging hem.
    this.hem = s.joints.some(name => name.startsWith('skirt')) ? 0.014 : 0;
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
  }

  get support() { return this.s.radius[B.leg[0]] - this.s.hipDrop; }

  /** Pelvis and soles stay, whatever the rest does. */
  sit(seat: Vec, frame: Vec, height: number, stir?: Stir) {
    const { solve: t, s, skin, turns } = this, { Q, at } = t;
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    const point = (p: Vec, v: Vec) => [p[0] + v[0], p[1] + v[1], p[2] + v[2]];
    at[B.hip] = point(seat, local(0, this.support, 0));
    Q[B.hip] = Array.from(frame);
    for (const b of [B.belly, B.chest]) {
      const more = b === B.belly ? 0.5 : 1;
      qmul(Q[b], frame, stir ? qeuler(Q[b], stir.turn * more, 0.21 + stir.lean * more, stir.sway * more) : qaxis(Q[b], 1, 0, 0, 0.21));
      t.put(b);
    }
    qmul(Q[B.head], frame, stir ? qeuler(Q[B.head], stir.look + stir.turn, 0.1 + stir.nod, stir.tilt + 0.5 * stir.sway) : qaxis(Q[B.head], 1, 0, 0, 0.1));
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, leg = B.leg[i], arm = B.arm[i];
      t.put(leg);
      const ankle = point(seat, local(side * (s.hipSide + s.inner - this.hem), s.ankle - height, s.thigh + s.rear - this.hem));
      t.reach(leg, ankle, s.thigh, s.shin, local(side * 0.24, 1, 1), false, 1);
      Q[B.foot[i]] = Array.from(frame);
      t.put(B.shin[i]);
      t.put(arm);
      // A coat or skirt covers part of the lap. Rest on top of it, closer
      // to the kneecap, with room for the elbows beside the trunk.
      const room = Math.min(s.girth, -s.grip[i][1]);
      const knee = at[B.shin[i]], fold = stir?.fold ?? 0;
      const wrist = point(knee, local(side * room * 0.4, s.radius[B.shin[i]] + 0.017 + room, s.grip[i][1] + room));
      if (stir && fold) {
        const long = s.upper + s.fore, to = qrot([], Q[B.chest], [side * 0.05 * long, (-0.52 + 0.36 * stir.lift) * long, s.belly[2] + (0.4 - 0.1 * stir.lift + 0.035 * side * stir.rub) * long]);
        for (let k = 0; k < 3; k++) wrist[k] = mix(wrist[k], at[B.chest][k] + to[k], fold);
      }
      t.reach(arm, wrist, s.upper, s.fore, local(side * (0.4 + room / s.upper), -0.5, -1), true, 1);
      // Fingers forward over the knees, palm pads facing down.
      const palm = Q[B.hand[i]];
      qmul(palm, frame, qaxis(palm, 0, 0, 1, side * Math.PI / 2 * (1 - fold)));
      // Before the body palm meets palm.
      qmul(palm, palm, qaxis([], 1, 0, 0, -Math.PI / 2 - (stir ? 0.35 * fold * (1 + stir.lift) : 0)));
    }
    Q.forEach((q, b) => turns.set(q, b * 4));
    skin.write(turns, at[B.hip], t.collar, [0, 0], [0.2, 0.2]);
    return skin;
  }
}
