import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Matrix4, Texture, Vector3, type Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../../src/assets/types';
import { bindNeighbor } from '../../../src/render/npc/paintedCivilian';
import { crowdSkinName } from '../../../src/render/crowdModels';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { loadCivilianSource } from '../../../src/render/assets/civilianSource';
import { prepareCivilianGeometry, prepareCivilianRig } from '../../../src/render/npc/prepareCivilianGeometry';
import { civilianPoseAtlas, civilianPoseNames, nearestSitRow, sitRowLifts } from '../../../src/render/characters/motion/civilianPoses';
import { framesPerClip } from '../../../src/render/characters/crowdClipNames';
import { seatSpecs, sitHipHeight } from '../../../src/sim/district/seats';
import { canonicalScale } from '../../../src/content/districts/canonicalScale';

// Coordinator 12-17: seated people's feet hung ~8 cm above the ground on the canonical 0.7 benches / 0.8 lawn chairs. Every
// sitter on a real seat takes the seated row solved for that seat height: hip on the seat, lowest foot vertex within 2 cm of
// where it stands in `idle` (the ground), for every crowd civilian body.
const models = ['npc.civilian-man-a', 'npc.civilian-man-b', 'npc.civilian-woman-a', 'npc.civilian-woman-b', 'npc.civilian-elderly'];

async function body(id: string): Promise<Group> {
  const root = await loadCivilianSource(id, 'lod1', async url => {
    const bytes = readFileSync(`public${url}`);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  });
  return cloneSkeleton(root) as Group;
}

/** The fitted crowd surface (`skin.<model>`), as CivilianBatch binds it; images are not decoded in Node. */
async function skin(id: string): Promise<Group | undefined> {
  const def = manifest.find(a => a.id === 'skin.' + crowdSkinName(id)) as AssetDef | undefined;
  const path = def?.lods?.lod1 ?? def?.glb;
  if (!path) return undefined;
  const bytes = readFileSync(path);
  const loader = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => new Texture() }));
  const parsed = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  parsed.scene.traverse(node => {
    const index = parsed.parser.associations.get(node)?.nodes;
    if (index !== undefined) node.name = parsed.parser.json.nodes[index].name ?? node.name;
  });
  return parsed.scene;
}

test('seated feet stand on the ground at every authored seat height, for every civilian body', async () => {
  const seats = Object.entries(seatSpecs).map(([id, spec]) => ({ id, lift: spec.top * canonicalScale(id) + 0.12 - sitHipHeight }));
  const errors: string[] = [];
  let tested = 0;
  for (const id of models) {
    const model = await body(id);
    prepareCivilianRig(model, id);
    const baked = await prepareCivilianGeometry(model, id);
    const surface = await skin(id);
    if (surface) bindNeighbor(baked, surface, id);
    if (!baked.geometry.userData.vertexSkin) continue;
    tested++;
    const clip = civilianPoseAtlas(baked, model, id);
    const parts = clip.parts,
      binds = clip.binds!;
    const pos = baked.geometry.getAttribute('position'),
      part = baked.geometry.getAttribute('_parts');
    const feet = new Set(['footL', 'footR', 'toesL', 'toesR', 'shinL', 'shinR'].map(n => parts.indexOf(n)).filter(i => i >= 0));
    const inverse = parts.map((_, i) => new Matrix4().fromArray(binds, 16 * i)); // `binds` holds the inverse bind matrices
    const low = (row: number) => {
      const base = row * framesPerClip * parts.length;
      let min = Infinity;
      const v = new Vector3(),
        m = new Matrix4();
      for (let i = 0; i < pos.count; i++) {
        const j = part.getX(i);
        if (!feet.has(j)) continue;
        m.fromArray(clip.matrices, (base + j) * 16).multiply(inverse[j]);
        min = Math.min(min, v.fromBufferAttribute(pos, i).applyMatrix4(m).y);
      }
      return min;
    };
    const hip = (row: number) => clip.matrices[(row * framesPerClip * parts.length + parts.indexOf('hip')) * 16 + 13];
    const ground = low(civilianPoseNames.indexOf('idle')),
      seatedHip = hip(civilianPoseNames.indexOf('npc-sit'));
    for (const seat of [...seats, ...sitRowLifts.map(lift => ({ id: 'grid', lift }))]) {
      const row = civilianPoseNames.indexOf(`npc-sit@${nearestSitRow(seat.lift)}` as never);
      // The renderer lifts the root by seat.lift + (sitHipHeight - seated hip): the hip lands on the seat.
      const feet = seat.lift + sitHipHeight - seatedHip + low(row);
      const gap = feet - ground;
      if (Math.abs(gap) > 0.02)
        errors.push(`${id} ${seat.id} lift ${seat.lift.toFixed(3)}: feet ${(gap * 100).toFixed(1)} cm off the ground`);
    }
  }
  expect(tested, 'fitted civilian bodies measured').toBe(models.length);
  expect(errors).toEqual([]);
}, 240_000);

test('both boots stay planted throughout the heave and the directing gesture', async () => {
  const id = 'npc.firefighter-alive';
  const model = await body(id);
  prepareCivilianRig(model, id);
  const baked = await prepareCivilianGeometry(model, id);
  bindNeighbor(baked, (await skin(id))!, id);
  const clip = civilianPoseAtlas(baked, model, id);
  const { position, _parts } = baked.geometry.attributes;
  const point = new Vector3();
  for (const name of ['ff-pry', 'npc-stand-back'] as const) {
    for (const side of ['footL', 'footR']) {
      const joint = clip.parts.indexOf(side);
      const inverse = new Matrix4().fromArray(clip.binds!, joint * 16);
      for (let frame = 0; frame < framesPerClip; frame++) {
        const row = civilianPoseNames.indexOf(name) * framesPerClip + frame;
        const matrix = new Matrix4().fromArray(clip.matrices, (row * clip.parts.length + joint) * 16).multiply(inverse);
        let bottom = Infinity;
        for (let i = 0; i < position.count; i++) {
          if (_parts.getX(i) === joint) bottom = Math.min(bottom, point.fromBufferAttribute(position, i).applyMatrix4(matrix).y);
        }
        expect(Math.abs(bottom), name + ' ' + side).toBeLessThan(0.015);
      }
    }
  }
});
