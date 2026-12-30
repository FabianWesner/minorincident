import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Matrix4 } from 'three';
import { loadCivilianSource } from '../../../src/render/assets/civilianSource';
import { prepareCivilianGeometry, prepareCivilianRig } from '../../../src/render/npc/prepareCivilianGeometry';
import { civilianPoseAtlas, civilianPoseNames } from '../../../src/render/characters/motion/civilianPoses';
import { framesPerClip } from '../../../src/render/characters/crowdClipNames';
import { CrowdLocomotion } from '../../../src/render/characters/CrowdLocomotion';
import { CrowdFootwork } from '../../../src/render/characters/CrowdFootwork';
import { CrowdPosePalette } from '../../../src/render/characters/CrowdPosePalette';
import { GaitPhase } from '../../../src/render/characters/GaitPhase';

// The L1 technician walked to the hand-over with both feet 0.2 to 0.45 m behind his hips whenever pictures came slowly.
test('a walker keeps his feet under him at 60, 15 and 10 pictures a second', async () => {
  const model = await loadCivilianSource('npc.lab-tech-a', 'lod1', async (url: string) => {
    const b = readFileSync(`public${url}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  });
  prepareCivilianRig(model, 'npc.lab-tech-a');
  const baked = await prepareCivilianGeometry(model, 'npc.lab-tech-a');
  const clip = civilianPoseAtlas(baked, model, 'npc.lab-tech-a'),
    joints = ['hip', 'footL', 'footR'].map(name => clip.parts.indexOf(name)),
    speed = 1.6;
  const trailing = (ticks: number) => {
    const footwork = new CrowdFootwork(),
      walk = new CrowdLocomotion(model, clip, footwork),
      poses = new CrowdPosePalette(clip, 1),
      gait = new GaitPhase(),
      instance = new Matrix4(),
      part = new Matrix4();
    let sum = 0,
      count = 0;
    for (let tick = 0; tick < 360; tick += ticks) {
      const way = (speed * tick) / 60;
      footwork.begin(tick / 60);
      const phase = gait.sample(75, way, 'npc-walk', baked.strideScale, speed);
      instance.makeTranslation(way, 0, 0);
      const frame = civilianPoseNames.indexOf('npc-walk') * framesPerClip + phase * (framesPerClip - 1),
        blend = poses.sample(75, 'npc-walk', frame, tick / 60);
      const pose = Object.assign(walk.presentation, {
        ...{ frame, blend, clip: 'npc-walk', phase, instance, speed },
        ...{ scale: baked.strideScale, travel: { x: speed, z: 0 }, time: tick / 60, near: true, procedural: true },
      });
      const row = walk.present(75, poses, pose);
      const [hip, left, right] = joints.map(j => poses.part(row, ...blend, j, part).elements[12]);
      if (tick < 60) continue;
      sum += (left + right) / 2 - hip;
      count++;
    }
    return sum / count;
  };
  for (const ticks of [1, 4, 6]) expect(trailing(ticks), `${60 / ticks} pictures a second`).toBeGreaterThan(-0.05);
}, 60_000);
