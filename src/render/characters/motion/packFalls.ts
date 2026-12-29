import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease } from './pose';
import { puppet } from './slightAlpha';
import { figure, turn, type Body, type Shape } from './turnoutPoses';

/**
 * Falls of a man with a deep box on his back (`limpFalls: 'pack'`). The shared lying pose arches him over the box with
 * his legs folded under. Here he lies back over it with heels and hands on the road, rolls over its edge or lies on his
 * flank, legs and arms out on the ground. Runs last, on rows that `settleLimpFalls` has laid down.
 */
const last = framesPerClip - 1;
export const contact = 0.004;
const Y = new Vector3(0, 1, 0);
const about = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis, angle);

export function settlePackFalls(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[]): void {
  const sprawled = clip.limpFalls === 'sprawled';
  const rig = puppet(clip, clip.matrices as Float32Array),
    body = figure(rig, clip.parts, jointPoints(clip, geometry));
  const slumped = sprawled ? slump(body, 1.45, 0, 0.32, 0.5) : slump(body, 1.15, 0, 0.32, 0.5),
    rolled = sprawled ? slump(body, 1.3, 0.5, 0.1, 0.75, [0.35, 1.5]) : slump(body, 1.3, 0.95, -0.3, 0.2),
    flank = lieOnFlank(body),
    fainted = sprawled ? slump(body, 1.35, -0.3, -0.45, 0.4, [1.5, 0.45]) : slumped;
  const ends: Record<string, Shape> = { die: rolled, 'death-back': slumped, 'death-side': flank, knockdown: slumped, flung: slumped };
  if (sprawled) {
    ends['death-back'] = slump(body, 1.42, 0, 0.55, 0.7, [2.2, 1.75]);
    // Thick trousers leave no room for legs folded under him: he drops on his back, one arm thrown out, and rises from there.
    ends['infection-collapse'] = fainted;
  }
  for (const name of [
    'die',
    'death-back',
    'death-side',
    'death-crumple',
    'knockdown',
    'flung',
    'get-up',
    'infection-collapse',
    'infection-rise',
  ]) {
    const start = names.indexOf(name) * framesPerClip,
      end = ends[name];
    if (start < 0) continue;
    rig.load(start + last);
    if (name === 'death-crumple') lieFaceDown(body);
    const still = body.shape();
    for (let f = 0; f <= last; f++) {
      const t = f / last;
      rig.load(start + f);
      if (end) body.blend(end, name === 'infection-collapse' ? ease(0.08, 0.6, t) : ease(0.12, sprawled ? 0.8 : 0.72, t));
      else if (name === 'get-up' || (sprawled && name === 'infection-rise')) body.blend(name === 'get-up' ? slumped : fainted, 1 - ease(0.02, 0.4, t));
      else if (name === 'death-crumple') body.blend(still, ease(0.14, 0.6, t));
      // Once he is down he lies still.
      else if (name === 'infection-collapse') body.blend(still, ease(0.26, 0.5, t));
      rig.store(start + f);
    }
    if (end || name === 'death-crumple') rig.soften(start, sprawled && name === 'death-crumple' ? 2.4 : 1.4);
    for (let f = 0; f <= last; f++) {
      rig.load(start + f);
      const low = lowest(body),
        lying = end || name === 'death-crumple' ? ease(0.4, 0.75, f / last) : 0;
      rig.nodes.get('hip')!.position.y -= low < contact ? low - contact : (low - contact) * lying;
      rig.store(start + f);
    }
  }
}

/** Surface points of every joint, in the joint's own frame. */
export function jointPoints(clip: CrowdClip, geometry: BufferGeometry): number[][] {
  const { position } = geometry.attributes,
    packed = geometry.getAttribute('_parts'),
    parts = packed ?? geometry.getAttribute('_part_index'),
    vein = geometry.getAttribute('_vein');
  const points: number[][] = clip.parts.map(() => []),
    binds = clip.parts.map((_, i) => new Matrix4().fromArray(clip.binds!, i * 16)),
    p = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if ((packed ? packed.getW(i) : (vein?.getX(i) ?? 0)) >= 1024) continue;
    const part = parts.getX(i);
    if (part === clip.looseCloth) continue;
    points[part].push(...p.fromBufferAttribute(position, i).applyMatrix4(binds[part]).toArray());
  }
  return points;
}

export const lowest = (body: Body, names: Iterable<string> = body.rig.nodes.keys()) => Math.min(...[...names].map(body.lowest));

/** Face a joint in world space, then tip its limb about a level axis until it rests on the road. */
export function drop(body: Body, chain: string[], facing: Quaternion): void {
  const { rig } = body,
    root = rig.nodes.get(chain[0])!,
    end = chain[chain.length - 1],
    parent = rig.facing(root.parent === rig.nodes.get('hip') ? 'hip' : 'torso').invert();
  const place = (q: Quaternion) => {
    root.quaternion.copy(parent).multiply(q);
    body.refresh();
  };
  place(facing);
  const axis = rig.at(end).sub(rig.at(chain[0])).cross(Y).normalize();
  let best = Infinity,
    angle = 0;
  for (let i = -24; i <= 24; i++) {
    const a = i * 0.045;
    place(about(axis, a).multiply(facing));
    // The hand or boot comes down even when the shoulder or hip already touches.
    const miss =
      Math.abs(lowest(body, chain) - contact) + 0.3 * Math.max(0, Math.min(body.lowest(end), rig.at(end).y) - contact) + 0.02 * Math.abs(a);
    if (miss < best) {
      best = miss;
      angle = a;
    }
  }
  place(about(axis, angle).multiply(facing));
}

export const chain = (kind: 'arm' | 'leg', side: string) =>
  (kind === 'arm' ? ['arm', 'foreArm', 'hand'] : ['leg', 'shin', 'foot']).map(n => n + side);

function setDown(body: Body, facing: Quaternion): void {
  const hip = body.rig.nodes.get('hip')!;
  hip.quaternion.copy(facing);
  hip.position.set(0, 0.5, 0);
  body.refresh();
  hip.position.y -= lowest(body, ['hip', 'torso']) - contact;
  body.refresh();
}

/** Thrown back over the box, seat and heels down. `roll` turns him over its left edge, `arms` lifts each arm away from his side (rad). */
function slump(body: Body, tilt: number, roll: number, look: number, spread: number, arms = [0.6, 0.25]): Shape {
  const { rig } = body;
  rig.rest();
  setDown(body, turn(0, 0, tilt).multiply(about(Y, roll)));
  const head = rig.nodes.get('head')!;
  for (let nod = 0.25; nod > -0.9; nod -= 0.05) {
    head.quaternion.copy(turn(look * 0.8, look, nod));
    body.refresh();
    if (body.lowest('head') > contact) break;
  }
  for (const [i, side] of ['L', 'R'].entries()) {
    const k = i ? 1 : -1,
      open = i ? spread : 0.3;
    // Heels down, toes up and fallen outwards.
    drop(
      body,
      chain('leg', side),
      about(Y, -k * open)
        .multiply(turn(0, 0, 1.45))
        .multiply(about(Y, -k * (0.45 + 0.4 * i))),
    );
    rig.nodes.get('foot' + side)!.quaternion.copy(turn(0, 0, -0.25));
    drop(body, chain('arm', side), rig.facing('torso').multiply(turn(-k * arms[i], 0, i ? -0.5 : 0.1)));
  }
  return body.shape();
}

/** Chest and face on the road under the box, all four limbs down beside him. */
function lieFaceDown(body: Body): void {
  const { rig } = body;
  rig.nodes.get('hip')!.position.y -= lowest(body, ['hip', 'torso', 'head']) - contact;
  body.refresh();
  for (const [i, side] of ['L', 'R'].entries()) {
    const k = i ? 1 : -1;
    drop(body, chain('arm', side), rig.facing('torso').multiply(turn(-k * (i ? 0.5 : 0.9), 0, -0.6)));
    drop(body, chain('leg', side), rig.facing('hip').multiply(turn(-k * 0.15, 0, -0.1)));
    rig.nodes.get('foot' + side)!.quaternion.copy(turn(0, 0, -0.5));
    body.refresh();
  }
}

/** On his right flank, the box behind him, the upper leg drawn forward. */
function lieOnFlank(body: Body): Shape {
  const { rig } = body;
  rig.rest();
  setDown(body, turn(0, 0, 1.5).multiply(about(Y, 1.35)));
  rig.nodes.get('head')!.quaternion.copy(turn(0.2, 0.1, -0.3));
  body.refresh();
  drop(body, chain('leg', 'R'), rig.facing('hip').multiply(turn(0, 0, 0.12)));
  drop(body, chain('leg', 'L'), rig.facing('hip').multiply(turn(0, 0, 0.75)));
  drop(body, chain('arm', 'R'), rig.facing('torso').multiply(turn(0, 0, 0.9)));
  drop(body, chain('arm', 'L'), rig.facing('torso').multiply(turn(0.3, 0, 0.5)));
  return body.shape();
}
