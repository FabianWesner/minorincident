import { Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { chain, contact, drop, jointPoints, lowest } from './packFalls';
import { ease } from './pose';
import { puppet } from './slightAlpha';
import { figure, turn, type Body, type Shape } from './turnoutPoses';

const last = framesPerClip - 1;
type Row = readonly [clip: (typeof alphaCrowdClips)[number], from: number, to: number];
/** Share of the clip over which he comes to rest: the back lands first, head and limbs follow. */
const landings: readonly Row[] = [
  ['die', 0.4, 0.75],
  ['death-back', 0.4, 0.75],
  ['death-side', 0.4, 0.75],
  ['death-crumple', 0.4, 0.7],
  ['infection-collapse', 0.4, 0.7],
  ['knockdown', 0.5, 1],
  ['flung', 0.55, 1],
];
/** Rises that begin in the lying pose, and when he has left it. */
const rises: readonly Row[] = [
  ['get-up', 0.02, 0.34],
  ['infection-rise', 0.02, 0.4],
];

/** Falls of a deep-chested body with a low, forward head (`slackCollapse: 'crumple'`). The shared lying pose holds his head
 * and heels in the air over the round back. Here they come down to the road. Runs last, on rows that `groundFalls` has set down. */
export function settleBroadFalls(clip: CrowdClip, geometry: BufferGeometry): void {
  if (!clip.binds || clip.frames !== alphaCrowdClips.length * framesPerClip) return;
  const rig = puppet(clip, clip.matrices as Float32Array),
    body = figure(rig, clip.parts, jointPoints(clip, geometry));
  for (const row of [...landings, ...rises]) {
    const [name, from, to] = row,
      falling = landings.includes(row),
      start = alphaCrowdClips.indexOf(name) * framesPerClip;
    rig.load(start + (falling ? last : 0));
    const rest = lieDown(body),
      folds = name === 'death-crumple' || name === 'infection-collapse';
    for (let f = 0; f <= last; f++) {
      const t = f / last,
        w = falling ? ease(from, to, t) : 1 - ease(from, to, t);
      rig.load(start + f);
      // His thighs are too thick to fold against the belly: the legs slide out while he sits down.
      if (folds) slideOut(body, rest, ease(0.02, 0.3, t));
      body.blend(rest, w);
      const low = lowest(body);
      if (folds || w) rig.nodes.get('hip')!.position.y -= low < contact ? low - contact : (low - contact) * (folds ? 1 : w);
      rig.store(start + f);
    }
  }
}

function slideOut(body: Body, to: Shape, weight: number): void {
  for (const [name, joint] of body.rig.nodes) if (/^(leg|shin|foot)/.test(name)) joint.quaternion.slerp(to.get(name)!.q, weight);
  body.refresh();
}

/** Farthest the neck tips back (rad) and sinks (m): beyond that the open underside of the jaw shows. */
const neck = { nod: 0.4, sink: 0.12 };
/** From the pose on the rig: the neck gives way towards the road, then arms and legs. */
function lieDown(body: Body): Shape {
  const { rig } = body,
    head = rig.nodes.get('head')!,
    set = head.quaternion.clone();
  rig.nodes.get('hip')!.position.y -= lowest(body, ['hip', 'torso']) - contact;
  body.refresh();
  for (let nod = 0; nod <= neck.nod; nod += 0.05) {
    head.quaternion.copy(set).premultiply(turn(0, 0, nod));
    body.refresh();
    if (body.lowest('head') < 0.02) break;
  }
  const sink = Math.min(neck.sink, Math.max(0, body.lowest('head') - 0.02));
  head.position.add(new Vector3(0, -sink, 0).applyQuaternion(rig.facing('torso').invert()));
  body.refresh();
  for (const side of ['L', 'R']) for (const kind of ['leg', 'arm'] as const) drop(body, chain(kind, side), rig.facing(kind + side));
  return body.shape();
}
