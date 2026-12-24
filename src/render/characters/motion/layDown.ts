import { Quaternion, Vector3 } from 'three';
import { ease } from './pose';
import { buried, contact, hair, sides, type RoadBody } from './roadBody';

/** What still counts as lying (m): the trunk and a foot. */
const trunkGap = 0.025,
  limbGap = 0.045;
/** How high a stiff pack may prop the seat up, by the length of the spine. */
const pack = 0.5;
const up = new Vector3(0, 1, 0),
  none = new Quaternion();

/** Lays the pose a body holds on the road: the trunk flat, the neck giving way to the hair, the limbs joint by joint. False if it
 * lies already. */
export function layDown(body: RoadBody, always = false): boolean {
  const { rig, hip, trunk, group, skull, lowest, setDown } = body;
  if (!always && lowest(trunk) < trunkGap && ['footL', 'footR'].every(name => lowest(group(new RegExp('^' + name))) < limbGap)) return false;
  tipSpine(body);
  setDown();
  const front = new Vector3(1, 0, 0).applyQuaternion(rig.facing('torso')),
    flat = hip.quaternion.clone(),
    held = skull.quaternion.clone();
  layHead(body);
  layLimbs(body, front);
  rollOff(body, front, flat, held);
  return true;
}

/** Seat and shoulders both rest: tip the spine until neither end hangs in the air. */
function tipSpine(body: RoadBody): void {
  const { hip, chest, seat, waist, lowest, swing, reach, setDown } = body;
  let room = 0.35 + Math.max(0, Math.abs(Math.asin(reach('hip', 'torso').normalize().y)) - 0.35);
  for (let round = 0; round < 3; round++) {
    setDown();
    const [a, b] = [lowest(seat), lowest(chest)];
    if (Math.abs(a - b) < 0.01 || !Number.isFinite(a + b)) break;
    const spine = reach('hip', 'torso').setY(0).normalize(),
      about = new Vector3(-spine.z, 0, spine.x),
      start = hip.quaternion.clone(),
      bent = waist.quaternion.clone();
    let best = Infinity,
      angle = 0,
      straight = 0;
    const tilt = (by: number) => {
      hip.quaternion.copy(start);
      swing('hip', about, by);
      return lowest(seat) - lowest(chest);
    };
    // A back bent double over the seat gives way as well.
    for (const unbend of [0, 0.5, 1]) {
      if (best < 0.06) break;
      waist.quaternion.copy(bent).slerp(none, unbend);
      let from = -room,
        to = room;
      const rising = tilt(to) > tilt(from);
      for (let i = 0; i < 7; i++) {
        const middle = (from + to) / 2;
        if (tilt(middle) > 0 === rising) to = middle;
        else from = middle;
      }
      const by = Math.abs(to) < Math.abs(from) ? to : from,
        miss = Math.abs(tilt(by)) + 0.03 * unbend;
      if (miss < best) [best, angle, straight] = [miss, by, unbend];
    }
    room -= Math.abs(angle);
    waist.quaternion.copy(bent).slerp(none, straight);
    tilt(angle);
  }
}

/** The neck gives way until the hair lies on the road. A big knot goes beside the head: the face turns away from it. */
function layHead(body: RoadBody): void {
  const { rig, hip, head, skull, lowest, swing, free } = body;
  const upright = skull.quaternion.clone();
  let least = Infinity,
    settled = upright;
  if (lowest(head) < -hair || lowest(head) > trunkGap)
    for (const roll of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]) {
      if (0.015 * roll * roll >= least) break;
      skull.quaternion.copy(upright);
      hip.updateMatrixWorld(true);
      const neck = up.clone().applyQuaternion(rig.facing('head'));
      swing('head', neck, roll);
      const about = new Vector3(-neck.z, 0, neck.x);
      if (about.lengthSq() < 1e-6) continue;
      about.normalize();
      const deep = lowest(head) < -hair;
      for (let nod = 0; nod <= (deep ? 1.01 : 0.61); nod += 0.1) {
        if (nod) swing('head', about, deep ? 0.1 : -0.1);
        const low = lowest(head),
          cost = 2 * Math.max(0, -hair - low) + 0.6 * Math.max(0, low - contact) + 0.015 * roll * roll + 0.03 * nod * nod;
        if (cost < least) [least, settled] = [cost, skull.quaternion.clone()];
        if (deep ? low >= -hair : low <= contact) break;
      }
    }
  skull.quaternion.copy(settled);
  hip.updateMatrixWorld(true);
  free('head', head, hair);
}

function layLeg(body: RoadBody, side: string, front: Vector3): void {
  const { rig, hip, group, lowest, swing, level, free, drop, reach } = body;
  const part = (names: string) => group(new RegExp('^(' + names + ')' + side + '$'));
  const [thigh, shin, foot] = ['leg', 'shin', 'foot'].map(name => name + side),
    opposite = side === 'L' ? 'R' : 'L',
    prone = ease(0.3, 0.8, -front.y);
  const lay = (straight: boolean) => {
    if (straight) for (const name of [thigh, shin]) rig.nodes.get(name)!.quaternion.slerp(none, 0.85);
    hip.updateMatrixWorld(true);
    // On the side, the upper leg slides off the lower one, forwards.
    const apart = reach('foot' + opposite, foot);
    if (rig.at(thigh).y > rig.at('leg' + opposite).y + 0.04 && Math.hypot(apart.x, apart.z) < 0.2) {
      const line = reach(thigh, foot);
      swing(thigh, up, Math.sign(line.z * front.x - line.x * front.z) * 0.35);
    }
    // Face down, the instep lies on the road, not the toes.
    if (prone) {
      const toes = new Vector3(1, 0, 0).applyQuaternion(rig.facing(foot)),
        line = reach(shin, foot).normalize(),
        about = toes.clone().cross(line);
      if (about.lengthSq() > 0.01) swing(foot, about.normalize(), Math.min(0.9, toes.angleTo(line)) * prone);
    }
    free(thigh, part('leg'), buried);
    level(thigh, reach(thigh, foot), part('leg|shin|foot|toes'), part('shin|foot|toes'), 1.2);
    level(shin, reach(shin, foot), part('shin|foot|toes'), part('foot|toes'), 1.2);
    level(foot, new Vector3(1, 0, 0).applyQuaternion(rig.facing(foot)), part('foot|toes'), part('foot|toes'), 0.6);
    return settle();
  };
  const settle = () => ({
    gap: Math.abs(lowest(part('foot|toes')) - contact) + Math.max(0, -lowest(part('shin|foot|toes'))) + 2 * Math.max(0, -buried - lowest(part('leg'))),
    pose: rig.pose([thigh, shin, foot]),
  });
  // A leg folded under the body cannot come to rest as it is: stretch it out.
  const posed = settle();
  let best = lay(false);
  if (best.gap > limbGap) {
    rig.blend(posed.pose, 1);
    const stretched = lay(true);
    if (stretched.gap < best.gap) best = stretched;
    if (posed.gap < best.gap) best = posed;
    rig.blend(best.pose, 1);
  }
  if (best.gap > limbGap)
    for (const joint of [thigh, shin]) drop(joint, part('leg|shin|foot|toes'), part('foot|toes'));
}

function layArm(body: RoadBody, side: string): void {
  const { group, lowest, level, free, reach } = body;
  const part = (names: string) => group(new RegExp('^(' + names + ')' + side + '$'));
  const [arm, foreArm, hand] = ['arm', 'foreArm', 'hand'].map(name => name + side),
    whole = part('arm|foreArm|hand');
  level(arm, reach(arm, hand), whole, whole, 1);
  if (lowest(whole) < -buried) {
    // The arm he lies on comes out from under him, but not all the way round for a finger's breadth.
    free(arm, whole, buried, 0.07);
    level(arm, reach(arm, hand), whole, whole, 0.6);
  }
  level(foreArm, reach(foreArm, hand), part('foreArm|hand'), part('hand'), 1);
}

function layLimbs(body: RoadBody, front: Vector3): void {
  for (const side of sides) {
    layLeg(body, side, front);
    layArm(body, side);
  }
}

/** A shoulder too thick to lie on, or a stiff pack that holds hips and head up: he rolls off it. `flat` and `held` are hip and
 * head as they were before the limbs came down. */
function rollOff(body: RoadBody, front: Vector3, flat: Quaternion, held: Quaternion): void {
  const { rig, hip, joints, seat, shoulders, skull, lowest, ground, swing, reach, setDown } = body;
  const propped = lowest(seat) > pack * reach('hip', 'head').length();
  if (!propped && lowest(shoulders) >= -buried - 0.005) return;
  const spine = reach('hip', 'torso').normalize(),
    stiff = rig.pose(joints.filter(joint => /^(torso|arm|foreArm|hand|leg|shin|foot)/.test(joint)));
  const cost = () => -ground(hair) + (propped ? (rig.at('hip').y + rig.at('head').y) / 2 : 0);
  let lowness = cost(),
    rolled = { pose: rig.pose(joints), at: hip.position.clone() };
  for (const angle of propped ? [0.8, -0.8, 1.1, -1.1, 1.4, -1.4, 1.7, -1.7] : [0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1]) {
    rig.blend(stiff, 1);
    hip.quaternion.copy(flat);
    swing('hip', spine, angle);
    if (propped) tipSpine(body);
    setDown();
    skull.quaternion.copy(held);
    layHead(body);
    layLimbs(body, front);
    const now = cost() + 0.004 * Math.abs(angle);
    if (now > lowness - 0.002) continue;
    lowness = now;
    rolled = { pose: rig.pose(joints), at: hip.position.clone() };
  }
  rig.blend(rolled.pose, 1);
  hip.position.copy(rolled.at);
  hip.updateMatrixWorld(true);
}
