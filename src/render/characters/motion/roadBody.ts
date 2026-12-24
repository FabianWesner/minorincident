import { Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { partLows } from '../fallGround';
import { puppet } from './slightAlpha';

/** Height (m) of a resting surface. */
export const contact = 0.004;
/** How deep (m) thick hair flattens under a lying head. */
export const hair = 0.022;
/** The same for the cloth of a skirt or an apron, which the thighs carry, and for the upper arm under a body on its side. */
const lap = 0.026;
/** How deep cloth may lie in the road. */
const hem = 0.02;
/** How deep a knee or an elbow may go while the hand or foot beyond it comes down. */
export const buried = 0.02;
export const sides = ['L', 'R'];
/** Directions a trapped joint may turn about. */
const ways = [-1, 0, 1].flatMap(x => [-1, 0, 1].flatMap(y => [-1, 0, 1].flatMap(z => (x || y || z ? [new Vector3(x, y, z).normalize()] : []))));

/** Lays a skirt or an apron over the legs of one row, which starts at `base` (motion/apron.ts). */
export type ClothLayer = (matrices: Float32Array, base: number) => void;
type Measured = ReturnType<typeof measuredBody>;
/** One body on the road for roadRest.ts: how high its parts lie in the row at hand, and how its joints turn towards or out of it. */
export type RoadBody = Measured & ReturnType<typeof jointTurns> & ReturnType<typeof limbTurns>;

export function roadBody(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, cloth?: ClothLayer): RoadBody {
  const measured = measuredBody(clip, matrices, geometry, cloth),
    turns = jointTurns(measured);
  return { ...measured, ...turns, ...limbTurns(measured, turns) };
}

function measuredBody(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, cloth?: ClothLayer) {
  const rig = puppet(clip, matrices),
    lows = partLows({ ...clip, matrices }, geometry),
    hip = rig.nodes.get('hip')!,
    group = (test: RegExp) => clip.parts.flatMap((name, i) => (test.test(name) ? [i] : [])),
    trunk = group(/^(hip|torso)$/),
    head = group(/^(head|jaw|grove)/),
    soft = group(/^(leg[LR]|arm[LR])$/),
    apron = cloth ? clip.parts.indexOf('backpackSocket') : -1;
  let frame = 0;
  const store = () => {
    rig.store(frame);
    cloth?.(matrices, frame * clip.parts.length * 16);
  };
  const lowest = (parts: readonly number[]) => {
    store();
    const all = lows(frame, parts);
    return parts.reduce((low, part) => Math.min(low, all[part]), Infinity);
  };
  /** Lowest point of the whole body, with the hair pressed in by `press`. */
  const ground = (press: number) => {
    store();
    return lows(frame).reduce((low, y, part) => (part === apron ? low : Math.min(low, head.includes(part) ? y + press : soft.includes(part) ? y + (press * lap) / hair : y)), Infinity);
  };
  /** The cloth under a lying body flattens against it. */
  const flatten = () => {
    if (apron < 0) return;
    // Its upper edge hangs on the body, so the joint has to give more than the hem.
    for (let pass = 0; pass < 4; pass++) {
      const deep = -hem - lows(frame, [apron])[apron];
      if (!(deep > 0.002 && deep < 0.2)) return;
      matrices[(frame * clip.parts.length + apron) * 16 + 13] += deep;
    }
  };
  const reach = (from: string, to: string) => rig.at(to).sub(rig.at(from));
  const setDown = () => {
    hip.position.y -= lowest(trunk) - contact;
    hip.updateMatrixWorld(true);
  };

  /** How far (rad) the steeper thigh points down. */
  const steepest = () => Math.max(...sides.map(side => Math.asin(-reach('leg' + side, 'shin' + side).normalize().y)));

  return {
    rig,
    hip,
    waist: rig.nodes.get('torso')!,
    skull: rig.nodes.get('head')!,
    joints: [...rig.nodes.keys()],
    trunk,
    chest: group(/^torso$/),
    seat: group(/^hip$/),
    head,
    shoulders: group(/^arm[LR]$/),
    group,
    /** The row that is measured and stored. */
    at: (row: number) => {
      frame = row;
    },
    store,
    lowest,
    ground,
    /** The lowest point of every part. */
    depths: () => {
      store();
      return lows(frame);
    },
    flatten,
    reach,
    setDown,
    steepest,
  };
}

function jointTurns({ rig, hip, lowest }: Measured) {
  const spin = new Quaternion(),
    parent = new Quaternion(),
    axis = new Vector3(),
    unused = new Vector3();
  /** Turn a joint about a world axis. */
  const swing = (joint: string, about: Vector3, angle: number) => {
    const node = rig.nodes.get(joint)!;
    if (node.parent) node.parent.matrixWorld.decompose(unused, parent, axis);
    else parent.identity();
    spin.setFromAxisAngle(about, angle).multiply(parent);
    node.quaternion.premultiply(spin.premultiply(parent.invert()));
    hip.updateMatrixWorld(true);
  };
  /** Turn a joint by the least angle that costs least, whichever way that is. */
  const turnBest = (joint: string, cost: () => number, effort = 0.01) => {
    const node = rig.nodes.get(joint)!,
      start = node.quaternion.clone(),
      best = start.clone();
    let least = cost() - 0.002;
    for (const about of ways)
      for (let angle = 0.15; angle <= 1.51; angle += 0.15) {
        node.quaternion.copy(start);
        swing(joint, about, angle);
        const now = cost() + effort * angle;
        if (now >= least) continue;
        least = now;
        best.copy(node.quaternion);
      }
    node.quaternion.copy(best);
    hip.updateMatrixWorld(true);
  };
  const under = (parts: readonly number[], depth: number) => Math.max(0, -depth - lowest(parts));
  /** Get `parts` out of the road. */
  const free = (joint: string, parts: readonly number[], depth: number, effort?: number) => {
    if (under(parts, depth)) turnBest(joint, () => under(parts, depth), effort);
  };
  /** Bring `end` down to the road and keep `parts` out of it. */
  const drop = (joint: string, parts: readonly number[], end: readonly number[]) =>
    turnBest(joint, () => Math.max(0, lowest(end) - contact) + 2 * under(parts, buried));
  return { swing, free, drop };
}

function limbTurns({ rig, group, lowest, reach, depths }: Measured, { swing }: ReturnType<typeof jointTurns>) {
  /** Tip a limb about the level axis across `along` by the smallest angle that brings `end` down to the road, or `parts` out of it.
   * What cannot get out, like an arm under the body, stays as high as it gets. */
  const level = (joint: string, along: Vector3, parts: readonly number[], end: readonly number[], most: number, depth?: number) => {
    const about = new Vector3(-along.z, 0, along.x);
    if (about.lengthSq() < 1e-6 || !Number.isFinite(lowest(parts) + lowest(end))) return;
    about.normalize();
    const node = rig.nodes.get(joint)!,
      start = node.quaternion.clone(),
      raise = lowest(parts) < -(depth ?? buried);
    if (depth !== undefined && !raise) return;
    const at = (angle: number) => {
      node.quaternion.copy(start);
      swing(joint, about, raise ? angle : -angle);
      return raise ? -(depth ?? contact) - lowest(parts) : Math.min(lowest(end), lowest(parts) + buried) - contact;
    };
    let a = 0,
      b = most,
      miss = at(0),
      nearest = 0;
    for (let step = 1; step <= 8 && miss > 0; step++) {
      const angle = (most * step) / 8,
        left = at(angle);
      if (left < miss) {
        miss = left;
        nearest = angle;
      }
      if (left <= 0) {
        b = angle;
        break;
      }
      a = angle;
    }
    if (miss <= 0 && nearest)
      for (let i = 0; i < 6; i++) {
        const middle = (a + b) / 2;
        if (at(middle) > 0) a = middle;
        else b = middle;
        nearest = b;
      }
    at(nearest);
  };
  const limbs = sides.flatMap(side =>
    [
      ['leg', 'shin', 'foot'],
      ['arm', 'foreArm', 'hand'],
    ].map(names => ({ names: names.map(name => name + side), parts: names.map(name => group(new RegExp('^(' + name + (name === 'foot' ? '|toes' : '') + ')' + side + '$'))) })),
  );
  /** What the trunk would press into the road on its way down bends away from it. */
  const clear = () => {
    const low = depths(),
      deep = limbs.filter(({ parts: [, middle, end] }) => [...middle, ...end].some(part => low[part] < -buried));
    for (const { names, parts } of deep) {
      const [, middle, end] = parts,
        lower = [...middle, ...end];
      level(names[0], reach(names[0], names[2]), lower, end, 0.6, buried);
      level(names[1], reach(names[1], names[2]), lower, end, 0.6, buried);
      level(names[2], new Vector3(1, 0, 0).applyQuaternion(rig.facing(names[2])), end, end, 0.8, buried);
    }
  };
  return { limbs, level, clear };
}
