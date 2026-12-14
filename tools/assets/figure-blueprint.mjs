// Cross sections and clip pivots for the Blender figure sources.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { courier } from './figures/armature.ts';
import { companion } from './figures/corgi.ts';
import { hound } from './figures/hound.ts';
import { featureOf, features } from '../../src/render/characters/residentFace.ts';
import { dressNeighbor } from './figures/neighbors.ts';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData.ts';

const paths = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8'));
const out = '.cache/assets/figures/';
mkdirSync(out, { recursive: true });
const write = (id, lod, g, bones, indices, roles = []) => {
  const packed = {
    id,
    lod,
    bones,
    indices,
    roles,
    points: Array.from(g.attributes.position.array),
    colors: Array.from(g.attributes.color.array),
    faces: Array.from(g.index.array),
  };
  if (packed.points.length !== indices.length * 3) throw new Error('incomplete skin ' + id);
  writeFileSync(out + id + '.lod' + lod + '.json', JSON.stringify(packed));
};
function joint(name, parent, position) {
  return { name, parent, point: position.toArray() };
}
// Non-instanced montage actors borrow joint centres from the matching build.
// The costumes, proportions and meshes are fitted in their own scripts.
const endingRigs = {
  'inf.construction-worker': 'inf.firefighter',
  'inf.baseball-cap': 'inf.delivery-driver',
  'inf.college-student': 'inf.cashier',
  'inf.skater': 'inf.jogger',
  'inf.teen-skater': 'inf.jogger',
  'inf.sprinter': 'inf.jogger',
};
for (const id of process.argv.slice(2))
  {
    const lod = 0;
    const npc = id === 'brother' ? 'npc.civilian-kid' : id === 'paramedic' ? 'npc.civilian-woman-b' : 'npc.' + id;
    const rigId = endingRigs[id] ?? id.replace(/^inf\.dog\.(black|cream)$/, 'inf.dog');
    if (paths[rigId + ':lod' + lod + ':infected']) {
      // Zoo rigs already contain the complete jaw and paw contact chains.
      // Bring the rest pivots into Blender without any source triangles.
      const buf = gunzipSync(readFileSync('public' + paths[rigId + ':lod' + lod + ':infected']));
      const { clip, rig } = decodeCivilianBake(new Uint8Array(buf).buffer);
      const bones = clip.parts.map((name, i) => {
        const parent = rig.getObjectByName(name)?.parent?.name;
        return joint(
          name,
          clip.parts.includes(parent) ? parent : null,
          new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds, 16 * i).invert()),
        );
      });
      // Crowd contacts use their original pivots. These six cinematic
      // costumes instead need enough shin length to fold all the way down.
      if (endingRigs[id])
        for (const side of ['L', 'R']) {
          const at = name => bones.find(b => b.name === name + side).point;
          const ankle = at('foot');
          ankle[1] = Math.min(ankle[1], 0.106);
          const mid = new Vector3().fromArray(at('leg')).lerp(new Vector3().fromArray(ankle), 0.52);
          mid.x += 0.021;
          mid.toArray(at('shin'));
        }
      writeFileSync(
        out + id + '.lod' + lod + '.json',
        JSON.stringify({ id, lod, bones, indices: [], roles: [], points: [], colors: [], faces: [] }),
      );
    } else if (paths[npc + ':lod' + lod]) {
      const buf = gunzipSync(readFileSync('public' + paths[npc + ':lod' + lod]));
      const b = decodeCivilianBake(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      dressNeighbor(b, npc, 'lod' + lod);
      const { geometry: g, clip, rig } = b,
        marks = g.attributes._parts;
      const bones = clip.parts.map((name, i) => {
        const parent = rig.getObjectByName(name)?.parent?.name;
        return joint(
          name,
          clip.parts.includes(parent) ? parent : null,
          new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds, 16 * i).invert()),
        );
      });
      const head = new Vector3().fromArray(bones.find(b => b.name === 'head').point);
      const start = bones.length;
      for (const { name, x, y } of features) bones.push(joint(name, 'head', head.clone().add(new Vector3(x, y, 0))));
      const role = i => (marks.getW(i) === 4 ? -21 : marks.getZ(i) === 1 ? 2 : marks.getY(i));
      const list = key => Array.from({ length: marks.count }, (_, i) => key(i));
      write(
        id,
        lod,
        g,
        bones,
        list(i => {
          const feature = featureOf(role(i));
          return feature < 0 ? marks.getX(i) : start + feature;
        }),
        list(role),
      );
    } else {
      const actor =
        id === 'corgi' || id === 'companion'
          ? companion([14, 11, 8][lod], id === 'corgi')
          : id.startsWith('hound-')
            ? hound(id.slice(6), [11, 9, 7][lod])
            : courier(!id.endsWith('-male'), lod > 0, [16, 12, 9][lod], id.startsWith('survivor-'));
      const body = actor.getObjectByName('skin_body'),
        g = body.geometry;
      const bones = body.skeleton.bones.map(b => joint(b.name, b.parent.isBone ? b.parent.name : null, b.getWorldPosition(new Vector3())));
      write(
        id,
        lod,
        g,
        bones,
        Array.from({ length: g.attributes.skinIndex.count }, (_, i) => g.attributes.skinIndex.getX(i)),
      );
    }
  }
