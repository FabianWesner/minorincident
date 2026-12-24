// Does a body jump when its detail level changes? Fits every crowd figure at all three levels and compares where the joints and the
// outermost points of every part stand, row by row of the pose atlas:
//   npx tsx tools/figurebench/lodPose.ts [--out <json>] [figure id…]
// Lengths in centimetres, the larger of lod1 and lod2 against lod0. Exits with 1 over the limits below.
import { writeFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import bakes from '../../src/assets/civilianBakes.json' with { type: 'json' };
import { alphaCrowdClips, civilianClips, framesPerClip } from '../../src/render/characters/crowdClipNames';
import { deliveredFigure } from '../build/deliveredFigure';

/** `rest`: hands, feet and head of a body that lies. `fall`: any joint in a fall or a rise. `move`: any joint in any other clip. */
const limits = { rest: 3, fall: 8, move: 8 };
type Kind = keyof typeof limits;
const lying = ['die', 'knockdown', 'flung', 'death-back', 'death-side', 'death-crumple', 'infection-collapse'];
const moving = [...lying, 'get-up', 'infection-stagger', 'infection-rise'];
const args = process.argv.slice(2),
  at = args.indexOf('--out'),
  out = at < 0 ? undefined : args.splice(at, 2)[1];
const ids = [...new Set(Object.keys(bakes).map(key => key.split(':')[0]))].filter(id => !args.length || args.includes(id));
type Fitted = ReturnType<typeof deliveredFigure>;

/** Outermost points of every part in the rest pose. */
function tips({ geometry, clip }: Fitted): Vector3[][] {
  const { position, _parts: parts } = geometry.attributes;
  const boxes = clip.parts.map(() => Array.from({ length: 6 }, () => ({ reach: -Infinity, i: -1 })));
  for (let i = 0; i < position.count; i++) {
    if (parts.getW(i) >= 1024) continue;
    const own = boxes[parts.getX(i)];
    for (let axis = 0; axis < 3; axis++)
      for (const side of [0, 1]) {
        const reach = position.getComponent(i, axis) * (side ? 1 : -1),
          slot = own[2 * axis + side];
        if (reach > slot.reach) Object.assign(slot, { reach, i });
      }
  }
  return boxes.map(own => own.filter(p => p.i >= 0).map(p => new Vector3().fromBufferAttribute(position, p.i)));
}

const result: Record<string, Record<string, Record<string, number | string>>> = {};
const worst: Record<Kind, { cm: number; where: string }> = { rest: { cm: 0, where: '' }, fall: { cm: 0, where: '' }, move: { cm: 0, where: '' } };
const over: Record<Kind, number> = { rest: 0, fall: 0, move: 0 };
for (const id of ids) {
  const near = deliveredFigure(id, 'lod0'),
    points = tips(near),
    names = near.clip.frames === civilianClips.length * framesPerClip ? civilianClips : alphaCrowdClips;
  const a = new Matrix4(),
    b = new Matrix4(),
    p = new Vector3(),
    q = new Vector3();
  for (const lod of ['lod1', 'lod2']) {
    const far = deliveredFigure(id, lod, near),
      { parts } = near.clip;
    let bindGap = 0;
    parts.forEach((part, j) => {
      const other = far.clip.parts.indexOf(part);
      if (other < 0) bindGap = Infinity;
      for (let k = 0; k < 16; k++) bindGap = Math.max(bindGap, Math.abs(near.clip.binds![16 * j + k] - far.clip.binds![16 * other + k]));
    });
    if (bindGap > 1e-4) console.log(`${id} ${lod}: rest joints differ by ${bindGap.toFixed(4)}`);
    for (let c = 0; c < near.clip.frames / framesPerClip; c++) {
      const clip = names[c];
      for (let f = 0; f < framesPerClip; f++) {
        const gap = { rest: 0, any: 0, part: '', restPart: '' };
        parts.forEach((part, j) => {
          const k = far.clip.parts.indexOf(part);
          if (k < 0 || /Socket|root/.test(part)) return;
          const row = (c * framesPerClip + f) * 16;
          a.fromArray(near.clip.matrices, row * parts.length + 16 * j);
          b.fromArray(far.clip.matrices, row * far.clip.parts.length + 16 * k);
          let d = p.setFromMatrixPosition(a).distanceTo(q.setFromMatrixPosition(b));
          a.multiply(new Matrix4().fromArray(near.clip.binds!, 16 * j));
          b.multiply(new Matrix4().fromArray(far.clip.binds!, 16 * k));
          for (const v of points[j]) d = Math.max(d, p.copy(v).applyMatrix4(a).distanceTo(q.copy(v).applyMatrix4(b)));
          if (100 * d > gap.any) [gap.any, gap.part] = [100 * d, part];
          if (/^(hand|foot|head|paw)/.test(part) && 100 * d > gap.rest) [gap.rest, gap.restPart] = [100 * d, part];
        });
        const note = (kind: Kind, cm: number, part: string) => {
          const own = ((result[id] ??= {})[`${lod} ${clip}`] ??= {});
          if (cm > ((own[kind] as number) ?? -1)) Object.assign(own, { [kind]: Math.round(10 * cm) / 10, [kind + 'At']: `${part} frame ${f}` });
          if (cm > worst[kind].cm) worst[kind] = { cm, where: `${id} ${lod} ${clip} ${part} frame ${f}` };
        };
        note(moving.includes(clip) ? 'fall' : 'move', gap.any, gap.part);
        if (f === framesPerClip - 1 && lying.includes(clip)) note('rest', gap.rest, gap.restPart);
      }
    }
    far.geometry.dispose();
  }
  near.geometry.dispose();
  const own = Object.entries(result[id]);
  const line = (Object.keys(limits) as Kind[]).map(kind => {
    const [clip, row] = own.filter(([, r]) => kind in r).reduce((x, y) => ((y[1][kind] as number) > (x[1][kind] as number) ? y : x));
    over[kind] += own.filter(([, r]) => (r[kind] as number) > limits[kind]).length;
    return `${kind} ${row[kind]} (${clip}, ${row[kind + 'At']})`;
  });
  console.log(`${id.padEnd(26)} ${line.join('  ')}`);
}
if (out) writeFileSync(out, JSON.stringify(result));
for (const kind of Object.keys(limits) as Kind[])
  console.log(`${kind}: largest ${worst[kind].cm.toFixed(1)} cm (${worst[kind].where}), ${over[kind]} clips over ${limits[kind]} cm`);
if ((Object.keys(limits) as Kind[]).some(kind => over[kind])) process.exitCode = 1;
