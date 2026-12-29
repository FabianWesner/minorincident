import { expect, test } from 'vitest';
import { carton } from '../../../src/render/actions/carriedProps';
import { character } from '../../../tools/filmmotion/core/characters';
import { Figure } from '../../../tools/filmmotion/core/figure';
import { ease, qaxis, qrot } from '../../../tools/filmmotion/core/math';
import { buildSkeleton } from '../../../tools/filmmotion/core/skeleton';
import { World } from '../../../tools/filmmotion/core/world';

// A minimal standing rig, in metres. No dependency on the external film pack.
function standing(yaw: number) {
  const joints: string[] = [], parents: number[] = [], bind: number[][] = [];
  function bone(name: string, parent: string, x: number, y: number, z = 0) {
    parents.push(joints.indexOf(parent));
    joints.push(name);
    bind.push([x, y, z]);
  }
  bone('root', '', 0, 0);
  bone('hip', 'root', 0, 0.69);
  bone('torso', 'hip', 0, 0.75);
  bone('chest', 'torso', 0, 0.92);
  bone('neck', 'chest', 0, 1.05);
  bone('head', 'neck', 0, 1.1);
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1, x = sign * 0.102, leg = sign * 0.064;
    bone('arm' + side, 'chest', x, 0.99);
    bone('foreArm' + side, 'arm' + side, x, 0.82);
    bone('hand' + side, 'foreArm' + side, x, 0.685);
    bone('middle' + side, 'hand' + side, x, 0.61);
    bone('weaponSocket' + side, 'hand' + side, x, 0.622);
    bone('leg' + side, 'hip', leg, 0.665);
    bone('shin' + side, 'leg' + side, leg, 0.44);
    bone('foot' + side, 'shin' + side, leg, 0.104);
    bone('toe' + side, 'foot' + side, leg, 0.04, 0.122);
  }
  const s = buildSkeleton(joints, parents, bind, { position: [], index: [], weight: [] }, 60);
  const f = new Figure(s, character({ persona: 'warm' }), new World());
  for (let b = 0; b < 16; b++) f.drawn.set(qaxis([], 0, 1, 0, yaw), b * 4);
  f.skin.write(f.drawn, [2, 0.69, -1], f.solved.collar, [0, 0], [0, 0]);
  return f;
}

test('palms meet the taped sides, elbows stay behind and the exchange eases in and out', () => {
  const box = carton();
  box.computeBoundingBox();
  const width = box.boundingBox!.max.x;
  for (const yaw of [0, 1.3, -2.8]) {
    const f = standing(yaw), load = f.carried;
    const previous: number[][] = [];
    for (let tick = 0; tick <= 120; tick++) {
      const weight = ease(0, 26, tick) * ease(120, 87, tick);
      const offer = ease(0, 26, tick) * ease(54, 26, tick) + ease(60, 87, tick) * ease(114, 87, tick);
      const skin = load.carton(f.skin.hip, width, weight, offer);
      for (const [i, side] of ['L', 'R'].entries()) {
        const j = f.s.joints.indexOf('hand' + side), wrist = skin.place[j];
        if (previous[i]) expect(Math.hypot(...wrist.map((v, k) => v - previous[i][k]))).toBeLessThanOrEqual(0.03);
        previous[i] = wrist.slice();
        if (weight !== 1) continue;
        const sign = i ? -1 : 1;
        const target = qrot([], load.cartonTurn, [sign * width, -0.024, -0.013]);
        const palm = qrot([], skin.world[j], [-sign * 0.017, -0.063, 0]);
        expect(Math.hypot(...wrist.map((v, k) => v + palm[k] - target[k] - load.cartonAt[k]))).toBeLessThanOrEqual(0.015);
        const elbow = skin.place[f.s.joints.indexOf('foreArm' + side)];
        expect((wrist[0] - elbow[0]) * Math.sin(yaw) + (wrist[2] - elbow[2]) * Math.cos(yaw)).toBeGreaterThan(0);
      }
    }
  }
  box.dispose();
});
