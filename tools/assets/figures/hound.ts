import { Quaternion, Vector3 } from 'three';
import { Figure } from './armature';
import { sides } from './people';
import { Sculpt } from '../../../src/render/props/Sculpt';

const milk = '#fff3d4',
  liver = '#543331',
  ink = '#2c1f2c';

/** The neighbourhood dog walkers have a taller, long-eared hound. Its elbow,
 * knee and paw helpers retain the joint chain used by ground contacts. */
export function hound(color: string | undefined, segments = 10) {
  const coat = color === 'black' ? '#3d3341' : color === 'cream' ? '#edc07c' : '#b86838';
  const ears = color === 'black' ? ink : color === 'cream' ? '#d68d4d' : liver;
  const f = new Figure();
  const add = f.joint.bind(f);
  add('root', '', [0, 0, 0]);
  add('hip', 'root', [-0.34, 0.52, 0]);
  add('torso', 'hip', [0, 0.56, 0]);
  add('body', 'torso', [0, 0.56, 0]);
  add('neck', 'body', [0.3, 0.62, 0]);
  add('head', 'neck', [0.46, 0.74, 0]);
  add('jaw', 'head', [0.64, 0.66, 0]);
  add('tail', 'body', [-0.46, 0.6, 0]);
  const s = new Sculpt(segments);
  s.joint = 'body';
  s.egg(coat, [-0.034, 0.52, 0], [0.481, 0.196, 0.188]);
  s.egg(milk, [0.254, 0.49, 0], [0.16, 0.192, 0.174]);
  s.egg(ears, [-0.042, 0.641, 0], [0.282, 0.103, 0.156]);
  s.joint = 'neck';
  s.rod(coat, [0.243, 0.484, 0], [0.42, 0.714, 0], 0.168, 0.131);
  s.rod('#ca2d3f', [0.294, 0.569, 0], [0.354, 0.638, 0], 0.166, 0.16);
  s.egg('#ffc55f', [0.443, 0.501, 0], [0.025, 0.049, 0.044]);
  s.joint = 'tail';
  s.rod(coat, [-0.401, 0.54, 0], [-0.586, 0.748, 0], 0.066, 0.048);
  s.rod(milk, [-0.586, 0.746, 0], [-0.592, 0.873, 0], 0.051, 0.026);
  s.egg(milk, [-0.592, 0.873, 0], [0.028, 0.026, 0.028]);
  s.joint = 'head';
  s.egg(coat, [0.457, 0.747, 0], [0.182, 0.182, 0.192], 14);
  s.egg(milk, [0.592, 0.696, 0], [0.159, 0.104, 0.143]);
  s.egg(milk, [0.593, 0.799, 0], [0.051, 0.089, 0.036]);
  s.egg(ink, [0.74, 0.734, 0], [0.041, 0.044, 0.068]);
  s.joint = 'jaw';
  s.egg(ink, [0.638, 0.625, 0], [0.093, 0.049, 0.092]);
  s.egg('#ff7463', [0.698, 0.584, 0], [0.041, 0.052, 0.052]);
  for (const [side, k] of sides) {
    s.joint = 'head';
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.21);
    s.egg(ears, [0.377, 0.734, k * 0.176], [0.105, 0.175, 0.043], 10, turn);
    s.egg(milk, [0.546, 0.846, k * 0.102], [0.026, 0.018, 0.037]);
    s.egg(ink, [0.593, 0.785, k * 0.098], [0.031, 0.044, 0.034]);
    s.egg(milk, [0.617, 0.799, k * 0.106], [0.011, 0.012, 0.011], 6);
    for (const front of [true, false]) {
      const a = (front ? 'arm' : 'leg') + side,
        b = (front ? 'legF' : 'legB') + side;
      const joint = (front ? 'foreArm' : 'shin') + side,
        foot = (front ? 'hand' : 'foot') + side;
      add(a, front ? 'torso' : 'hip', [front ? 0.26 : -0.32, 0.5, k * 0.12]);
      add(b, a, f.points[a]);
      add(joint, b, front ? [0.275, 0.3, k * 0.125] : [-0.2, 0.31, k * 0.14]);
      add(foot, joint, front ? [0.3, 0.07, k * 0.125] : [-0.36, 0.065, k * 0.14]);
      add((front ? 'pawF' : 'pawB') + side, foot, f.points[foot]);
      s.joint = b;
      s.egg(coat, f.points[b], [0.115, 0.131, 0.085]);
      s.rod(coat, f.points[b], f.points[joint], 0.091, 0.057);
      s.joint = joint;
      s.egg(coat, f.points[joint], [0.062, 0.062, 0.061]);
      s.rod(milk, f.points[joint], f.points[foot], 0.057, 0.039);
      s.joint = foot;
      const [x, , z] = f.points[foot];
      s.egg(milk, [x + 0.026, 0.058, z], [0.089, 0.059, 0.063]);
      for (let j = -1; j < 2; j++) s.egg(milk, [x + 0.091, 0.036, z + j * 0.035], [0.033, 0.032, 0.026], 6);
    }
  }
  return f.finish(s);
}
