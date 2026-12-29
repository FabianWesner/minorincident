import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import paths from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { loadCivilianSource } from '../../../src/render/assets/civilianSource';
import { framesPerClip } from '../../../src/render/characters/crowdClipNames';
import { CrowdGunAim } from '../../../src/render/characters/GunAim';
import { civilianPoseAtlas, civilianPoseNames } from '../../../src/render/characters/motion/civilianPoses';
import { fitForearms } from '../../../src/render/npc/fitForearms';
import { prepareCivilianRig } from '../../../src/render/npc/prepareCivilianGeometry';
import { washPose } from '../../../src/levels/L2/views/EngineWash';
test('both gloves touch the nozzle across the sweep in all three firefighter meshes', async () => {
  const id = 'npc.firefighter-alive';
  for (const lod of ['lod0', 'lod1', 'lod2'] as const) {
    const model = await loadCivilianSource(id, lod, async url => Uint8Array.from(readFileSync('public' + url)).buffer);
    prepareCivilianRig(model, id);
    const path = (paths as Record<string, string>)[id + ':' + lod];
    const baked = decodeCivilianBake(Uint8Array.from(gunzipSync(readFileSync('public' + path))).buffer);
    fitForearms(baked);
    const clip = civilianPoseAtlas(baked, model, id);
    const { parts } = clip;
    const aim = new CrowdGunAim(model, parts);
    for (const side of ['L', 'R'] as const) {
      const hand = parts.indexOf('hand' + side);
      const verts = baked.geometry.attributes.position,
        joints = baked.geometry.attributes._parts;
      const inv = new Matrix4().fromArray(clip.binds!, 16 * hand);
      const points = [];
      for (let j = 0; j < verts.count; j++)
        if (joints.getX(j) === hand) points.push(new Vector3().fromBufferAttribute(verts, j).applyMatrix4(inv));
      for (const t of [0, 1.69, 3.8, 5.07]) {
        const start = (civilianPoseNames.indexOf('ff-pry') * framesPerClip + 7) * parts.length * 16;
        const row = new Float32Array(clip.matrices.slice(start, start + parts.length * 16));
        const { pose, coupling, direction } = washPose(t, 0);
        const world = new Matrix4().makeRotationY(pose.yaw).setPosition(pose.x, 0, pose.z);
        const wrist = pose.bracedWrists![side].clone().applyMatrix4(world.clone().invert());
        aim.hold(row, 1, undefined, wrist, side);
        const matrix = world.multiply(new Matrix4().fromArray(row, hand * 16));
        let nearest = Infinity;
        for (const point of points) {
          const delta = point.clone().applyMatrix4(matrix).sub(coupling);
          const along = delta.dot(direction);
          if (along >= 0 && along < 0.44) nearest = Math.min(nearest, delta.addScaledVector(direction, -along).length());
        }
        // The barrel radius is 68 mm and its rear collar is 84 mm.
        expect(nearest, lod + ' ' + side + ' at ' + t).toBeLessThan(0.09);
      }
    }
  }
});
