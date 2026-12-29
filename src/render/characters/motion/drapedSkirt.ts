import { Matrix4, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { ease } from './pose';

/** The Grove woman's skirt (assets/skin.civilian-adult-f/figure.py), in her standing metres: her hip joint, the waist the cloth turns
 * about, the length of a thigh and how far cloth keeps from its axis. `at` is the cloth over a knee, in front at either side of the
 * middle, with what each joint bears of it (skirt_weights there). */
const drape = {
  hip: 0.72,
  waist: new Vector3(0.14, 0.712, 0),
  thigh: 0.39,
  clear: 0.135,
  at: { point: new Vector3(0.195, 0.4, 0.09), leg: 0.46, other: 0.079, shin: 0.1, socket: 0.361 },
  /** The hem below that point, for a skirt that falls over the knees (`hangingSkirt: 'kneeFall'`, assets/skin.civilian-woman-a/figure.py). */
  hem: { point: new Vector3(0.232, 0.306, 0.09), leg: 0.312, other: 0.088, shin: 0.24, socket: 0.36 },
  /** On her back the middle of that skirt keeps its curve (0): sunk between the thighs, its corners stood up like a tent. */
  sinks: 0,
  /** Seated: height of the cloth over the axis of the thigh at the knee, how far past the joint it bends, and from there to the hem. */
  seated: { above: 0.072, past: 0.02, ahead: 0.055, below: 0.085 },
};

const [ahead, down, borne, held, x, y, z, origin] = Array.from({ length: 8 }, () => new Vector3());
/** The edge of the cloth hangs this much further from the waist than the point over the knee. */
const hemLength = 1.3;

/** How a body lies or stands, as far as its skirt cares. */
interface Bearing {
  facing: number;
  upright: number;
  back: number;
  aside: number;
  /** Least and greatest turn of the cloth about the waist, how far it sinks onto her and how much of its length is gathered. */
  low: number;
  high: number;
  sunk: number;
  gathered: number;
}

function skirtSides(clip: CrowdClip, unit: number) {
  const at = (name: string) => clip.parts.indexOf(name) * 16,
    bind = (part: number) => new Matrix4().fromArray(clip.binds!, part);
  return ['L', 'R'].map((side, i) => ({
    parts: ['leg', 'shin'].map(name => at(name + side)),
    binds: ['leg', 'shin'].map(name => bind(at(name + side))),
    skin: [new Matrix4(), new Matrix4()],
    point: drape.at.point.clone().multiplyScalar(unit).multiply(new Vector3(1, 1, i ? 1 : -1)),
    /** Where the socket has to take that point. */
    goal: new Vector3(),
    /** From the waist to the top of this knee, and the turn that takes the cloth there. */
    knee: new Vector3(),
    turn: 0,
    /** How far the thigh is raised; seated, where the socket has to take the cloth at the knee and at the hem. */
    thigh: 0,
    bend: new Vector3(),
    hem: new Vector3(),
  }));
}

/**
 * A skirt front that runs from the waist over each knee and falls straight below it. The thighs and shins bear it with the socket, so
 * the socket is set to what they leave out of that sheet at both knees; between the knees the cloth spans from one to the other.
 */
export class DrapedSkirt {
  private readonly hip: number;
  private readonly socket: number;
  private readonly hipBind: Matrix4;
  private readonly seat: Matrix4;
  private readonly unit: number;
  private readonly waist: Vector3;
  private readonly rest: Vector3;
  private readonly restTurn: number;
  private readonly hemPoint: Vector3;
  private readonly falls: boolean;
  private readonly sides: ReturnType<typeof skirtSides>;
  private readonly body = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly sheet = new Matrix4();
  private readonly lapped = new Matrix4();

  constructor(clip: CrowdClip) {
    const at = (name: string) => clip.parts.indexOf(name) * 16,
      bind = (part: number) => new Matrix4().fromArray(clip.binds!, part);
    this.hip = at('hip');
    this.socket = at('backpackSocket');
    this.hipBind = bind(this.hip);
    this.seat = bind(this.socket).invert();
    this.unit = new Vector3().setFromMatrixPosition(bind(at('legL')).invert()).y / drape.hip;
    const scaled = (v: Vector3) => v.clone().multiplyScalar(this.unit);
    this.waist = scaled(drape.waist);
    this.rest = scaled(drape.at.point).sub(this.waist);
    this.restTurn = Math.atan2(this.rest.x, -this.rest.y);
    this.hemPoint = scaled(drape.hem.point);
    this.falls = clip.drapedSkirt === 'kneeFall';
    this.sides = skirtSides(clip, this.unit);
  }

  /** Sets the socket of one pose row. */
  lay(matrices: Float32Array, base: number): void {
    const bearing = this.bearing(matrices, base),
      { upright, back, facing } = bearing;
    for (const { parts, binds, skin } of this.sides)
      skin.forEach((m, i) =>
        m
          .fromArray(matrices, base + parts[i])
          .multiply(binds[i])
          .premultiply(this.inverse),
      );
    this.findKnees(bearing);
    const { turns, lap } = this.hangGoals(bearing);
    const [left, right] = this.sides;
    // On her lap the middle sinks between the thighs.
    x.set(Math.cos(turns), Math.sin(turns), 0).multiplyScalar(1 - 1.8 * lap);
    z.subVectors(right.goal, left.goal).divideScalar(2 * right.point.z);
    y.addVectors(left.goal, right.goal)
      .multiplyScalar(-0.5)
      .add(this.waist)
      .addScaledVector(x, right.point.x - this.waist.x)
      .divideScalar(this.waist.y - right.point.y);
    origin.copy(this.waist).addScaledVector(x, -this.waist.x).addScaledVector(y, -this.waist.y);
    this.sheet.makeBasis(x, y, z).setPosition(origin);
    const seated = this.falls ? ease(0.9, 1.3, Math.min(left.thigh, right.thigh)) * upright * (1 - back) * (1 - ease(0.3, 0.7, -facing)) : 0;
    if (seated) {
      this.fallOverKnees();
      for (let i = 0; i < 16; i++) this.sheet.elements[i] += (this.lapped.elements[i] - this.sheet.elements[i]) * seated;
    }
    this.sheet
      .premultiply(this.body)
      .multiply(this.seat)
      .toArray(matrices, base + this.socket);
  }

  private bearing(matrices: Float32Array, base: number): Bearing {
    this.body.fromArray(matrices, base + this.hip).multiply(this.hipBind);
    this.inverse.copy(this.body).invert();
    const size = Math.hypot(this.body.elements[0], this.body.elements[1], this.body.elements[2]),
      facing = this.body.elements[1] / size,
      upright = ease(0, 0.4, this.body.elements[5] / size),
      back = ease(0.05, 0.55, facing),
      aside = (1 - upright) * ease(0.85, 0.5, Math.abs(facing)),
      // On her back it sinks onto her, on her front the road holds it against her.
      flat = ease(0.4, 0.9, Math.abs(facing)),
      low = this.restTurn - 0.4 * Math.max(flat, back),
      high = this.restTurn + 2.5,
      sunk = 0.075 * Math.max(flat, back),
      // Leaning forward takes the waist down in front, and the cloth would reach for her shoes: its fullness takes that up.
      gathered = 0.55 * Math.min(0.3, Math.max(0, -facing)) * upright * (1 - ease(0.35, 0.7, -facing));
    return { facing, upright, back, aside, low, high, sunk, gathered };
  }

  /** From the waist to the top of each knee. */
  private findKnees({ low, high, sunk, aside }: Bearing): void {
    for (const side of this.sides) {
      const { skin, knee } = side;
      down.set(0, -1, 0).transformDirection(skin[0]);
      const thigh = Math.atan2(down.x, -down.y);
      // Over a knee still bent as she falls the cloth keeps its room.
      const clear = drape.clear - sunk * (1 - ease(0.5, 1.0, thigh)) + 0.045 * aside;
      knee
        .set(
          drape.thigh * Math.sin(thigh) + clear * Math.cos(thigh),
          drape.hip - drape.thigh * Math.cos(thigh) + clear * Math.sin(thigh),
          0,
        )
        .multiplyScalar(this.unit)
        .sub(this.waist)
        .setZ(0);
      side.thigh = thigh;
      side.turn = Math.max(low, Math.min(high, Math.atan2(knee.x, -knee.y)));
    }
  }

  /** Where the socket has to take the cloth over each knee; returns the mean turn of the sheet and how much of a lap she makes. */
  private hangGoals({ upright, back, aside, facing, gathered }: Bearing): { turns: number; lap: number } {
    // Lying on her side the lower thigh carries what the upper one holds up.
    const most = Math.max(this.sides[0].turn, this.sides[1].turn),
      // On one knee the cloth is held back by the other thigh.
      across = ease(0.9, 1.6, Math.abs(this.sides[0].turn - this.sides[1].turn)) * upright,
      { leg, other, shin, socket: share } = drape.at;
    let turns = 0,
      lap = 0;
    for (const [i, { skin, point, goal, knee, ...side }] of this.sides.entries()) {
      const turn = side.turn + 0.75 * (most - side.turn) * aside - 0.12 * across * ease(1.4, 1.9, side.turn),
        lifted = ease(0.9, 1.5, turn) * (1 - back) * upright,
        // Over a level thigh it bunches up instead of standing out past the knee, and on all fours it gathers on the road.
        long =
          this.rest.length() *
          (1 -
            lifted * Math.max(0.16 * ease(2.3, 1.8, turn), 0.32 * across) -
            0.24 * ease(0.3, 0.8, -facing) * ease(0.5, 1.1, turn - this.restTurn) -
            0.35 * back * ease(0.3, 0.7, turn - this.restTurn) -
            0.16 * aside -
            gathered),
        over = Math.max(0, long - knee.length()) * lifted;
      turns += (turn - this.restTurn) / 2;
      // On her back a draped skirt sinks between the thighs; one that falls over the knees rounds over them.
      lap += (lifted + (this.falls ? drape.sinks : 1.5) * back) / 2;
      goal.set(Math.sin(turn), -Math.cos(turn), 0).multiplyScalar(long - over);
      // The knee brought forward on all fours presses against the cloth.
      goal.addScaledVector(borne.set(Math.cos(turn), Math.sin(turn), 0), 0.025 * ease(0.3, 0.8, -facing) * this.unit);
      goal.addScaledVector(down.set(0, -1, 0).transformDirection(this.inverse), over).add(this.waist);
      // Its edge lies on the road, not under it: she kneels on what is left over.
      const low = borne
        .copy(goal)
        .lerp(this.waist, 1 - hemLength)
        .applyMatrix4(this.body).y;
      if (low < 0.03) goal.addScaledVector(down, (low - 0.03) / hemLength);
      goal.z = borne.copy(point).applyMatrix4(skin[0]).z;
      goal.addScaledVector(borne, -leg);
      goal.addScaledVector(borne.copy(point).applyMatrix4(skin[1]), -shin);
      goal.addScaledVector(borne.copy(point).applyMatrix4(this.sides[1 - i].skin[0]), -other).divideScalar(share);
    }
    return { turns, lap };
  }

  /** Seated the sheet is held at two places over either leg, on the knee and at the hem below it, and no longer at the waist. */
  private fallOverKnees(): void {
    const { above, past } = drape.seated;
    down.set(0, -1, 0).transformDirection(this.inverse).setZ(0).normalize();
    ahead.set(-down.y, down.x, 0);
    for (const [i, { skin, point, thigh, bend, hem }] of this.sides.entries()) {
      bend
        .set(
          (drape.thigh + past) * Math.sin(thigh) + above * Math.cos(thigh),
          drape.hip - (drape.thigh + past) * Math.cos(thigh) + above * Math.sin(thigh),
          0,
        )
        .multiplyScalar(this.unit);
      hem
        .copy(bend)
        .addScaledVector(ahead, drape.seated.ahead * this.unit)
        .addScaledVector(down, drape.seated.below * this.unit);
      bend.z = hem.z = borne.copy(point).applyMatrix4(skin[0]).z;
      this.bear(bend, point, drape.at, i);
      this.bear(hem, borne.copy(this.hemPoint).setZ(point.z), drape.hem, i);
    }
    const [left, right] = this.sides,
      { point } = right,
      rise = point.y - this.hemPoint.y;
    x.copy(ahead).multiplyScalar(0.3).addScaledVector(down, 0.6);
    z.subVectors(right.bend, left.bend)
      .add(right.hem)
      .sub(left.hem)
      .divideScalar(4 * point.z);
    y.addVectors(left.bend, right.bend)
      .sub(left.hem)
      .sub(right.hem)
      .multiplyScalar(0.5)
      .addScaledVector(x, this.hemPoint.x - point.x)
      .divideScalar(rise);
    origin.addVectors(left.bend, right.bend).multiplyScalar(0.5).addScaledVector(x, -point.x).addScaledVector(y, -point.y);
    this.lapped.makeBasis(x, y, z).setPosition(origin);
  }

  /** Turn a goal for the cloth into one for the socket: take off what thighs and shin bear of that point. */
  private bear(goal: Vector3, point: Vector3, share: typeof drape.hem, i: number): void {
    const { skin } = this.sides[i];
    goal.addScaledVector(held.copy(point).applyMatrix4(skin[0]), -share.leg);
    goal.addScaledVector(held.copy(point).applyMatrix4(skin[1]), -share.shin);
    goal.addScaledVector(held.copy(point).applyMatrix4(this.sides[1 - i].skin[0]), -share.other).divideScalar(share.socket);
  }
}
