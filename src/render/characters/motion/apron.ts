import { Matrix4, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease } from './pose';
import { skirtSolver } from './skirtCloth';

/** In the hip's axes, metres of the model. */
const forward = new Vector3(1.25, 0.35, 0);
/** Half bent, the thighs lie lower than the cloth between belly and shin: there it sinks onto them. */
const sink = 2.4;

/**
 * The depot clerk's apron hangs by a small share on her unused backpack socket (assets/skin.depot-clerk/drape.py).
 * Bent far over both thighs, the socket goes forward and spreads the cloth over the lap; in a step it stays at the chest.
 */
export function layLap(clip: CrowdClip, matrices: Float32Array, names: readonly string[]): void {
  const at = (name: string) => clip.parts.indexOf(name) * 16;
  const [hip, legL, legR, socket] = ['hip', 'legL', 'legR', 'backpackSocket'].map(at);
  if (socket < 0) return;
  const size = clip.parts.length * 16,
    pelvis = new Matrix4(),
    inverse = new Matrix4(),
    thigh = new Matrix4(),
    down = new Vector3(),
    push = new Vector3();
  for (let frame = 0; frame < matrices.length / size; frame++) {
    // On all fours and getting up the thighs are bent just as far, but the cloth hangs.
    if (/crawl|get-up/.test(names[Math.floor(frame / framesPerClip)] ?? 'crawl')) continue;
    const base = frame * size;
    inverse.copy(pelvis.fromArray(matrices, base + hip)).invert();
    let bend = Infinity;
    for (const leg of [legL, legR]) {
      down.set(0, -1, 0).transformDirection(thigh.fromArray(matrices, base + leg).premultiply(inverse));
      bend = Math.min(bend, Math.atan2(down.x, -down.y));
    }
    const share = ease(0.7, 1.15, bend);
    if (!share) continue;
    push.copy(forward);
    push.y -= sink * (1 - share);
    push.multiplyScalar(share).applyMatrix4(pelvis);
    for (let axis = 0; axis < 3; axis++) matrices[base + socket + 12 + axis] += push.getComponent(axis) - matrices[base + hip + 12 + axis];
  }
}

/** Mrs Alvarez's apron (assets/skin.mrs-alvarez/figure.py): the waist it hinges at, and two heights of its front with the
 * sockets' share there. The share grows towards the hem, so a socket can fold the hem down and leave the cloth above it on the lap. */
const waist = new Vector3(0.145, 0.712, 0),
  upper = { at: new Vector3(0.173, 0.624, 0), share: 0.14 },
  hem = { at: new Vector3(0.18, 0.4234, 0), share: 0.5 };
/** Height of her hip joints and how far the cloth keeps from the axis of a thigh. */
const thighTop = 0.624,
  clear = 0.12,
  /** How far the hem stands out from the waist, as an angle. */
  flare = 0.15,
  /** Cloth keeps this far from the middle of a bent knee, and hangs this far below it. */
  knee = { room: 0.145, drop: 0.13 };

/** Either half of the front is held a hand's breadth beside her middle. */
const beside = 0.1;

const shinJoint = new Vector3(),
  shinWay = new Vector3();
/** Where the hem hangs, in the world, when the cloth falls over this knee. */
function hangOverKnee(matrices: Float32Array, shin: number, front: Vector3, unit: number, out: Vector3): void {
  shinJoint.fromArray(matrices, shin + 12);
  // A shin that slants forward pushes the hem ahead of it.
  shinWay.set(-matrices[shin + 4], -matrices[shin + 5], -matrices[shin + 6]).normalize();
  out.copy(shinJoint).addScaledVector(front, (Math.max(0, shinWay.dot(front)) * knee.drop + knee.room) * unit);
  out.y = Math.max(0.03, shinJoint.y - knee.drop * unit);
}

/** How far either place keeps from the axis of the thigh. */
const room = [0.112, 0.132];
const hipJoint = new Vector3(),
  axis = new Vector3();

const across = new Vector3();
/** Where the hem hangs, in the world, below the place where the cloth lies on the thigh: clear of the knee, at its own length. */
function hangFromThigh(
  matrices: Float32Array,
  shin: number,
  front: Vector3,
  unit: number,
  length: number,
  [upper, hem]: readonly Vector3[],
  out: Vector3,
): Vector3 {
  across.set(-front.z, 0, front.x);
  const ahead = Math.min(hem.dot(front), shinJoint.fromArray(matrices, shin + 12).dot(front) + knee.room * unit) - upper.dot(front);
  out
    .copy(upper)
    .addScaledVector(across, hem.dot(across) - upper.dot(across))
    .addScaledVector(front, ahead);
  out.y -= Math.sqrt(Math.max(0, length ** 2 - ahead ** 2));
  return out;
}

/**
 * An apron whose front hangs, on either side, on that thigh and by a small share on a socket she never uses: the backpack's for the
 * right half, the left weapon's for the left one; down the middle one half passes into the other. The thigh alone would fold the sheet
 * into the belly, so its socket is set to what is missing: each half turns about the waist, lies over its own thigh, and falls over
 * the knee when she leans over it. So a knee that comes up alone lifts its half and never comes through. CrowdLocomotion lays it
 * again once strikes and planted feet have moved the legs.
 */
export function panelSolver(clip: CrowdClip): ((matrices: Float32Array, base: number) => void) | undefined {
  const at = (name: string) => clip.parts.indexOf(name) * 16;
  const hip = at('hip');
  if (at('backpackSocket') < 0 || at('weaponSocketL') < 0 || !clip.binds) return undefined;
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part),
    hipBind = bind(hip),
    /** The drawn figure is fitted to her standing height. */
    unit = new Vector3().setFromMatrixPosition(bind(at('legL')).invert()).y / thighTop,
    halves = (['R', 'L'] as const).map(side => {
      const socket = at(side === 'R' ? 'backpackSocket' : 'weaponSocketL'),
        z = side === 'R' ? beside : -beside;
      return {
        leg: at('leg' + side),
        shin: at('shin' + side),
        socket,
        legBind: bind(at('leg' + side)),
        kneeRest: bind(at('shin' + side)).invert().elements[14],
        seat: bind(socket).invert(),
        rests: [upper.at, hem.at].map(v => v.clone().setZ(z).multiplyScalar(unit)),
      };
    }),
    body = new Matrix4(),
    inverse = new Matrix4(),
    thigh = new Matrix4(),
    sheet = new Matrix4(),
    part = new Matrix4(),
    [down, front, joint, fallen] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    [x, y, z, origin] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    goals = [new Vector3(), new Vector3()];
  return (matrices, base) => {
    body.fromArray(matrices, base + hip).multiply(hipBind);
    inverse.copy(body).invert();
    const size = Math.hypot(body.elements[0], body.elements[1], body.elements[2]),
      // On her back it sinks onto her, on her front the road holds it against her.
      facing = body.elements[1] / size,
      upright = ease(0.35, 0.7, body.elements[5] / size);
    front.set(body.elements[0], 0, body.elements[2]).normalize();
    for (const { leg, shin, socket, legBind, kneeRest, seat, rests } of halves) {
      thigh.fromArray(matrices, base + leg).multiply(legBind);
      down.set(0, -1, 0).transformDirection(part.multiplyMatrices(inverse, thigh));
      const raised = Math.atan2(down.x, -down.y),
        // The hem flares: over a level thigh, and on her back, the sheet would stand up by that much.
        flat = flare * Math.max(ease(0.75, 1.3, raised), ease(0.3, 0.8, facing) * (0.95 - 0.25 * ease(0.4, 0.9, raised))),
        // Seated, the hem sinks over the knee. On all fours nothing is a lap: the cloth hangs, gathered so its hem clears the road.
        lap = ease(0.75, 1.1, raised) * (1 - ease(0.3, 0.7, -facing)),
        turn = Math.min(1.95, Math.max(-0.05, raised)) - flat - 0.15 * lap,
        // Crouched, the knees come up to her chest: the cloth lies close on the thighs and ends at the knees, or it would stand out like a board.
        tucked = ease(1.66, 2.25, raised),
        cos = Math.cos(turn),
        sin = Math.sin(turn),
        fall = (0.03 * ease(0.4, 0.9, facing) + 0.05 * ease(0.4, 0.9, -facing)) * (1 - ease(0.5, 1, turn)),
        lift =
          (Math.max(0, clear + 0.05 * ease(1.25, 1.6, raised) - waist.x * cos - (waist.y - thighTop) * sin) +
            0.014 * ease(0.4, 0.8, raised) -
            0.022 * ease(1.1, 1.35, raised) -
            fall) *
          unit;
      sheet
        .makeTranslation(waist.x * unit + cos * lift, waist.y * unit + sin * lift, 0)
        .multiply(part.makeRotationZ(turn))
        .multiply(
          part.makeScale(
            1,
            1 -
              0.12 * ease(0.8, 1.5, turn) -
              0.1 * ease(1.45, 2, raised) -
              0.15 * lap -
              0.05 * tucked -
              0.28 * ease(0.3, 0.7, -facing) * ease(0.6, 1.1, turn),
            1 + 0.04 * ease(0.3, 0.8, turn),
          ),
        )
        .multiply(part.makeTranslation(-waist.x * unit, -waist.y * unit, 0))
        .premultiply(body);
      for (const [i, goal] of goals.entries()) goal.copy(rests[i]).applyMatrix4(sheet);
      // Knees that part take their halves with them.
      const aside = joint.setFromMatrixPosition(part.fromArray(matrices, base + shin).premultiply(inverse)).z - kneeRest;
      z.setFromMatrixColumn(body, 2).multiplyScalar(
        ease(0.2, 0.6, raised) * Math.sign(rests[0].z) * Math.min(0.12 * unit, Math.max(-0.04 * unit, aside * Math.sign(rests[0].z))),
      );
      goals[0].addScaledVector(z, 0.45);
      goals[1].add(z);
      // Seated, it lies on her thigh with its whole weight: a blanket goes over it.
      const seated = lap * ease(0.6, 0.9, body.elements[5] / size) * ease(0.3, 0.1, -facing) * unit * size;
      goals[0].y -= 0.0 * seated;
      // Its hem sinks over the edge of the knee and does not reach out past it.
      goals[1].addScaledVector(front, 0.0 * seated).y -= 0.04 * seated;
      // On her feet, the cloth falls from the raised thigh: its hem hangs just clear of the knee instead of standing out like a board.
      const hangs = upright * ease(0.2, 0.5, raised) * ease(1.35, 1.0, raised);
      if (hangs)
        goals[1].lerp(hangFromThigh(matrices, base + shin, front, unit * size, rests[0].distanceTo(rests[1]) * size, goals, fallen), hangs);
      // Leaning over a bent knee, with her feet under her, the cloth falls over it.
      const over = ease(0.55, 1.0, raised) * ease(0.12, 0.42, -facing) * upright;
      if (over) {
        hangOverKnee(matrices, base + shin, front, unit * size, fallen);
        goals[1].lerp(fallen, over);
      }
      // Whatever the pose, neither place sinks into the thigh. On her side the hem is flung past the knee: held there as well,
      // or the knee comes through above it.
      const held = ease(0.15, 0.4, raised) * (1 - over);
      const aslant = (1 - upright) * ease(0.7, 0.4, Math.abs(facing));
      if (held) {
        hipJoint.fromArray(matrices, base + leg + 12);
        axis.fromArray(matrices, base + shin + 12).sub(hipJoint);
        x.setFromMatrixColumn(sheet, 0).normalize();
        for (const [i, goal] of goals.entries()) {
          joint.subVectors(goal, hipJoint);
          const along = joint.dot(axis) / axis.lengthSq(),
            short = (room[i] + 0.025 * aslant) * unit * size - joint.addScaledVector(axis, -Math.min(1, Math.max(0, along))).dot(x);
          if (short > 0) goal.addScaledVector(x, short * held * Math.max(aslant, ease(1.15, 0.95, along)));
        }
      }
      // There the lower half lies on the road.
      for (const goal of goals) goal.y += Math.max(0, 0.09 - goal.y) * aslant;
      // The cloth faces away from the line between them, wherever that has gone. Over a raised
      // thigh it lies flat: its round front would hang down beside the knee in points.
      const thick = x.setFromMatrixColumn(sheet, 0).length();
      x.subVectors(goals[0], goals[1])
        .cross(z.setFromMatrixColumn(sheet, 2))
        .setLength(thick * (1 - 0.55 * ease(0.3, 1, raised)));
      // The socket's place for either point, then the sheet through both.
      for (const [i, { share }] of [upper, hem].entries())
        goals[i].addScaledVector(joint.copy(rests[i]).applyMatrix4(thigh), share - 1).divideScalar(share);
      x.addScaledVector(joint.setFromMatrixColumn(thigh, 0), hem.share - 1).divideScalar(hem.share);
      z.setFromMatrixColumn(sheet, 2)
        .addScaledVector(joint.setFromMatrixColumn(thigh, 2), hem.share - 1)
        .divideScalar(hem.share);
      y.subVectors(goals[0], goals[1])
        .addScaledVector(x, rests[1].x - rests[0].x)
        .divideScalar(rests[0].y - rests[1].y);
      origin.copy(goals[1]).addScaledVector(x, -rests[1].x).addScaledVector(y, -rests[1].y).addScaledVector(z, -rests[1].z);
      sheet
        .makeBasis(x, y, z)
        .setPosition(origin)
        .multiply(seat)
        .toArray(matrices, base + socket);
    }
  };
}

/** The same for every row of an atlas. */
export function layPanel(clip: CrowdClip, matrices: Float32Array): void {
  const lay = panelSolver(clip);
  if (lay) for (let base = 0; base < matrices.length; base += clip.parts.length * 16) lay(matrices, base);
}

/** How far, in metres, the cloth's joint sinks when both thighs lie level. */
const sag = 0.34;

/**
 * A skirt whose front hangs by a small share on the unused backpack socket (assets/skin.civilian-woman-a/sculpt.py).
 * The socket rides between the thighs and sinks as the thighs turn their fronts up, so the cloth lies on her lap and on her legs
 * instead of standing over them like a shell.
 */
export function sinkSkirt(clip: CrowdClip, matrices: Float32Array): void {
  const skirt = skirtJoints(clip);
  if (skirt) for (let base = 0; base < matrices.length; base += clip.parts.length * 16) hangSkirt(skirt, matrices, base);
}

/** Whatever hangs over the legs of this figure, for passes that move the legs of a row afterwards. */
export function clothLayer(clip: CrowdClip, traits?: { hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall'; lapApron?: boolean }) {
  if (traits?.lapApron) return panelSolver(clip);
  const skirt = traits?.hangingSkirt && skirtJoints(clip);
  return skirt ? (matrices: Float32Array, base: number) => hangSkirt(skirt, matrices, base) : undefined;
}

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

/** What a clip has to know of its figure's skirt: its front lies over the knees, and falls over them when she sits. */
export function skirtDrape(traits: { hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall' } | undefined): boolean | 'kneeFall' {
  return traits?.hangingSkirt === 'kneeFall' ? 'kneeFall' : traits?.hangingSkirt === 'draped';
}

/**
 * A skirt front that runs from the waist over each knee and falls straight below it. The thighs and shins bear it with the socket, so
 * the socket is set to what they leave out of that sheet at both knees; between the knees the cloth spans from one to the other.
 */
function drapeSolver(clip: CrowdClip): (matrices: Float32Array, base: number) => void {
  const at = (name: string) => clip.parts.indexOf(name) * 16;
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part),
    hip = at('hip'),
    socket = at('backpackSocket'),
    hipBind = bind(hip),
    seat = bind(socket).invert(),
    unit = new Vector3().setFromMatrixPosition(bind(at('legL')).invert()).y / drape.hip,
    scaled = (v: Vector3) => v.clone().multiplyScalar(unit),
    waist = scaled(drape.waist),
    sides = ['L', 'R'].map((side, i) => ({
      parts: ['leg', 'shin'].map(name => at(name + side)),
      binds: ['leg', 'shin'].map(name => bind(at(name + side))),
      skin: [new Matrix4(), new Matrix4()],
      point: scaled(drape.at.point).multiply(new Vector3(1, 1, i ? 1 : -1)),
      /** Where the socket has to take that point. */
      goal: new Vector3(),
      /** From the waist to the top of this knee, and the turn that takes the cloth there. */
      knee: new Vector3(),
      turn: 0,
      /** How far the thigh is raised; seated, where the socket has to take the cloth at the knee and at the hem. */
      thigh: 0,
      bend: new Vector3(),
      hem: new Vector3(),
    })),
    falls = clip.drapedSkirt === 'kneeFall',
    hemPoint = scaled(drape.hem.point),
    ahead = new Vector3(),
    lapped = new Matrix4(),
    rest = scaled(drape.at.point).sub(waist),
    restTurn = Math.atan2(rest.x, -rest.y),
    body = new Matrix4(),
    inverse = new Matrix4(),
    sheet = new Matrix4(),
    down = new Vector3(),
    borne = new Vector3(),
    held = new Vector3(),
    /** The edge of the cloth hangs this much further from the waist than the point over the knee. */
    hemLength = 1.3,
    [x, y, z, origin] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  return (matrices, base) => {
    body.fromArray(matrices, base + hip).multiply(hipBind);
    inverse.copy(body).invert();
    const size = Math.hypot(body.elements[0], body.elements[1], body.elements[2]),
      facing = body.elements[1] / size,
      upright = ease(0, 0.4, body.elements[5] / size),
      back = ease(0.05, 0.55, facing),
      aside = (1 - upright) * ease(0.85, 0.5, Math.abs(facing)),
      // On her back it sinks onto her, on her front the road holds it against her.
      flat = ease(0.4, 0.9, Math.abs(facing)),
      low = restTurn - 0.4 * Math.max(flat, back),
      high = restTurn + 2.5,
      sunk = 0.075 * Math.max(flat, back),
      // Leaning forward takes the waist down in front, and the cloth would reach for her shoes: its fullness takes that up.
      gathered = 0.55 * Math.min(0.3, Math.max(0, -facing)) * upright * (1 - ease(0.35, 0.7, -facing));
    for (const { parts, binds, skin } of sides)
      skin.forEach((m, i) =>
        m
          .fromArray(matrices, base + parts[i])
          .multiply(binds[i])
          .premultiply(inverse),
      );
    for (const side of sides) {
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
        .multiplyScalar(unit)
        .sub(waist)
        .setZ(0);
      side.thigh = thigh;
      side.turn = Math.max(low, Math.min(high, Math.atan2(knee.x, -knee.y)));
    }
    // Lying on her side the lower thigh carries what the upper one holds up.
    const most = Math.max(sides[0].turn, sides[1].turn),
      // On one knee the cloth is held back by the other thigh.
      across = ease(0.9, 1.6, Math.abs(sides[0].turn - sides[1].turn)) * upright,
      { leg, other, shin, socket: share } = drape.at;
    let turns = 0,
      lap = 0;
    for (const [i, { skin, point, goal, knee, ...side }] of sides.entries()) {
      const turn = side.turn + 0.75 * (most - side.turn) * aside - 0.12 * across * ease(1.4, 1.9, side.turn),
        lifted = ease(0.9, 1.5, turn) * (1 - back) * upright,
        // Over a level thigh it bunches up instead of standing out past the knee, and on all fours it gathers on the road.
        long =
          rest.length() *
          (1 -
            lifted * Math.max(0.16 * ease(2.3, 1.8, turn), 0.32 * across) -
            0.24 * ease(0.3, 0.8, -facing) * ease(0.5, 1.1, turn - restTurn) -
            0.35 * back * ease(0.3, 0.7, turn - restTurn) -
            0.16 * aside -
            gathered),
        over = Math.max(0, long - knee.length()) * lifted;
      turns += (turn - restTurn) / 2;
      // On her back a draped skirt sinks between the thighs; one that falls over the knees rounds over them.
      lap += (lifted + (falls ? drape.sinks : 1.5) * back) / 2;
      goal.set(Math.sin(turn), -Math.cos(turn), 0).multiplyScalar(long - over);
      goal.addScaledVector(down.set(0, -1, 0).transformDirection(inverse), over).add(waist);
      // Its edge lies on the road, not under it: she kneels on what is left over.
      const low = borne
        .copy(goal)
        .lerp(waist, 1 - hemLength)
        .applyMatrix4(body).y;
      if (low < 0.03) goal.addScaledVector(down, (low - 0.03) / hemLength);
      goal.z = borne.copy(point).applyMatrix4(skin[0]).z;
      goal.addScaledVector(borne, -leg);
      goal.addScaledVector(borne.copy(point).applyMatrix4(skin[1]), -shin);
      goal.addScaledVector(borne.copy(point).applyMatrix4(sides[1 - i].skin[0]), -other).divideScalar(share);
    }
    const [left, right] = sides;
    // On her lap the middle sinks between the thighs.
    x.set(Math.cos(turns), Math.sin(turns), 0).multiplyScalar(1 - 1.8 * lap);
    z.subVectors(right.goal, left.goal).divideScalar(2 * right.point.z);
    y.addVectors(left.goal, right.goal)
      .multiplyScalar(-0.5)
      .add(waist)
      .addScaledVector(x, right.point.x - waist.x)
      .divideScalar(waist.y - right.point.y);
    origin.copy(waist).addScaledVector(x, -waist.x).addScaledVector(y, -waist.y);
    sheet.makeBasis(x, y, z).setPosition(origin);
    const seated = falls ? ease(0.9, 1.3, Math.min(left.thigh, right.thigh)) * upright * (1 - back) * (1 - ease(0.3, 0.7, -facing)) : 0;
    if (seated) {
      fallOverKnees();
      for (let i = 0; i < 16; i++) sheet.elements[i] += (lapped.elements[i] - sheet.elements[i]) * seated;
    }
    sheet
      .premultiply(body)
      .multiply(seat)
      .toArray(matrices, base + socket);
  };

  /** Seated the sheet is held at two places over either leg, on the knee and at the hem below it, and no longer at the waist. */
  function fallOverKnees(): void {
    const { above, past } = drape.seated;
    down.set(0, -1, 0).transformDirection(inverse).setZ(0).normalize();
    ahead.set(-down.y, down.x, 0);
    for (const [i, { skin, point, thigh, bend, hem }] of sides.entries()) {
      bend
        .set(
          (drape.thigh + past) * Math.sin(thigh) + above * Math.cos(thigh),
          drape.hip - (drape.thigh + past) * Math.cos(thigh) + above * Math.sin(thigh),
          0,
        )
        .multiplyScalar(unit);
      hem
        .copy(bend)
        .addScaledVector(ahead, drape.seated.ahead * unit)
        .addScaledVector(down, drape.seated.below * unit);
      bend.z = hem.z = borne.copy(point).applyMatrix4(skin[0]).z;
      bear(bend, point, drape.at, i);
      bear(hem, borne.copy(hemPoint).setZ(point.z), drape.hem, i);
    }
    const [left, right] = sides,
      { point } = right,
      rise = point.y - hemPoint.y;
    x.copy(ahead).multiplyScalar(0.3).addScaledVector(down, 0.6);
    z.subVectors(right.bend, left.bend)
      .add(right.hem)
      .sub(left.hem)
      .divideScalar(4 * point.z);
    y.addVectors(left.bend, right.bend)
      .sub(left.hem)
      .sub(right.hem)
      .multiplyScalar(0.5)
      .addScaledVector(x, hemPoint.x - point.x)
      .divideScalar(rise);
    origin.addVectors(left.bend, right.bend).multiplyScalar(0.5).addScaledVector(x, -point.x).addScaledVector(y, -point.y);
    lapped.makeBasis(x, y, z).setPosition(origin);
  }

  /** Turn a goal for the cloth into one for the socket: take off what thighs and shin bear of that point. */
  function bear(goal: Vector3, point: Vector3, share: typeof drape.hem, i: number): void {
    const { skin } = sides[i];
    goal.addScaledVector(held.copy(point).applyMatrix4(skin[0]), -share.leg);
    goal.addScaledVector(held.copy(point).applyMatrix4(skin[1]), -share.shin);
    goal.addScaledVector(held.copy(point).applyMatrix4(sides[1 - i].skin[0]), -share.other).divideScalar(share.socket);
  }
}

/** The joint that names all cloth of a skirt that bears no weight (`hangingSkirt: 'loose'`). */
export function looseClothJoint(
  traits: { hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall' } | undefined,
  parts: readonly string[],
): number | undefined {
  return traits?.hangingSkirt === 'loose' ? parts.indexOf('backpackSocket') : undefined;
}

export type SkirtJoints = { hip: number; legL: number; legR: number; socket: number; rest: Matrix4; seatL: Matrix4; seatR: Matrix4; loose: boolean; drape?: (matrices: Float32Array, base: number) => void; cloth?: (matrices: Float32Array, base: number) => void };
export function skirtJoints(clip: CrowdClip): SkirtJoints | undefined {
  const [hip, legL, legR, socket] = ['hip', 'legL', 'legR', 'backpackSocket'].map(name => clip.parts.indexOf(name) * 16);
  if (socket < 0 || !clip.binds) return undefined;
  const rest = new Matrix4().fromArray(clip.binds, socket).invert(),
    seat = (leg: number) => new Matrix4().fromArray(clip.binds!, leg).multiply(rest);
  return { hip, legL, legR, socket, rest, seatL: seat(legL), seatR: seat(legR), loose: clip.looseCloth !== undefined, drape: clip.drapedSkirt ? drapeSolver(clip) : undefined, cloth: skirtSolver(clip) };
}

/** How steeply the joint of a loose skirt leans, and how far ahead of her middle the front hem hangs, in metres. */
const behind = { fall: 1.7, lift: 1, front: 0.24 };
const middle = new Matrix4(),
  other = new Matrix4();
/** Lay the cloth's joint between the thighs of one pose row. */
export function hangSkirt(skirt: SkirtJoints, matrices: Float32Array, base = 0): void {
  if (skirt.drape) skirt.drape(matrices, base);
  else hangBetween(skirt, matrices, base);
  skirt.cloth?.(matrices, base);
}
function hangBetween({ hip, legL, legR, socket, rest, seatL, seatR, loose }: SkirtJoints, matrices: Float32Array, base: number): void {
  // Height of each thigh's forward axis.
  const up = (matrices[base + legL + 1] + matrices[base + legR + 1]) / 2;
  middle.fromArray(matrices, base + legL).multiply(seatL);
  other.fromArray(matrices, base + legR).multiply(seatR);
  for (let i = 0; i < 16; i++) middle.elements[i] = (middle.elements[i] + other.elements[i]) / 2;
  middle.elements[13] -= sag * ease(0.25, 0.95, up);
  // Face down, the front lies between her and the road.
  middle.elements[13] += 0.4 * ease(0.45, 0.9, -up);
  // The joint leans about the front hem: on all fours the back of a loose skirt falls over her seat and thighs, under a lap it stays up.
  if (loose) {
    const bowed = -matrices[base + hip + 1],
      fours = ease(0.45, 0.85, bowed) * (1 - ease(0.3, 0.6, -up)) * (1 - ease(0.35, 0.65, up)),
      lean = behind.fall * fours - behind.lift * ease(0.25, 0.95, up) * (1 - ease(0.05, 0.35, bowed));
    if (lean) for (let i = 0; i < 16; i += 4) middle.elements[i + 1] += lean * (rest.elements[i] - (i === 12 ? behind.front : 0));
  }
  middle.toArray(matrices, base + socket);
}
