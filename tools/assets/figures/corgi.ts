import { Quaternion, Vector3 } from 'three';
import { Figure } from './armature';
import { sides } from './people';
import { Sculpt } from '../../../src/render/props/Sculpt';

const marmalade = '#ee8027',
  biscuit = '#ffb543',
  cream = '#fff0ce',
  coffee = '#331c29',
  teal = '#087577';
function face(s: Sculpt) {
  s.joint = 'head';
  s.profile(
    marmalade,
    [0.39, 0.589, 0],
    [
      [-0.198, 0.072, 0.1, 0.023],
      [-0.152, 0.17, 0.19],
      [-0.09, 0.204, 0.245],
      [0.01, 0.215, 0.249],
      [0.107, 0.19, 0.207],
      [0.165, 0.125, 0.157],
      [0.191, 0.052, 0.072],
    ],
    16,
  );
  s.egg(cream, [0.532, 0.512, 0], [0.122, 0.074, 0.166]);
  s.egg(coffee, [0.64, 0.5, 0], [0.082, 0.025, 0.108]);
  s.joint = 'jaw';
  s.egg(cream, [0.604, 0.464, 0], [0.112, 0.047, 0.123], 12);
  s.egg(coffee, [0.63, 0.485, 0], [0.096, 0.022, 0.109], 12);
  s.egg('#e47277', [0.665, 0.49, 0], [0.056, 0.017, 0.072], 10);
  s.joint = 'head';
  for (const [side, k] of sides) {
    s.joint = 'head';
    const ear = 'ear' + side;
    s.egg(cream, [0.505, 0.504, k * 0.131], [0.11, 0.082, 0.089], 10);
    s.egg(cream, [0.631, 0.55, k * 0.057], [0.105, 0.065, 0.089], 12);
    s.rod('#fff6de', [0.673, 0.514, 0.081 * k], [0.676, 0.475, 0.078 * k], 0.016, 0.005, 7);
    s.egg('#713430', [0.692, 0.536, 0.091 * k], [0.008, 0.006, 0.008], 6);
    s.egg('#713430', [0.683, 0.545, 0.109 * k], [0.006, 0.005, 0.006], 6);
    s.joint = 'brow' + side;
    s.egg(biscuit, [0.556, 0.677, k * 0.122], [0.018, 0.017, 0.034], 8);
    s.egg('#f39864', [0.539, 0.55, k * 0.175], [0.019, 0.017, 0.03], 8);
    s.joint = 'eye' + side;
    s.egg(coffee, [0.575, 0.611, k * 0.109], [0.031, 0.044, 0.038], 12);
    s.egg('#fffcdf', [0.599, 0.629, k * 0.115], [0.014, 0.014, 0.013], 8);
    s.joint = ear;
    s.profile(
      marmalade,
      [0.34, 0.671, k * 0.144],
      [
        [0, 0.101, 0.104],
        [0.049, 0.1, 0.121, -0.003, k * 0.017],
        [0.099, 0.086, 0.12, -0.009, k * 0.04],
        [0.222, 0.054, 0.076, -0.027, k * 0.097],
        [0.291, 0.029, 0.033, -0.044, k * 0.129],
        [0.304, 0.017, 0.019, -0.045, k * 0.137],
        [0.31, 0, 0, -0.045, k * 0.14],
      ],
      10,
    );
    s.profile(
      '#ec7c74',
      [0.413, 0.728, k * 0.196],
      [
        [0, 0.015, 0.063],
        [0.052, 0.018, 0.075, -0.003, k * 0.016],
        [0.139, 0.013, 0.044, -0.043, k * 0.047],
        [0.188, 0.01, 0.017, -0.071, k * 0.067],
        [0.205, 0, 0, -0.083, k * 0.07],
      ],
      9,
    );
  }
  s.joint = 'head';
  s.egg(cream, [0.579, 0.632, 0], [0.043, 0.129, 0.051], 12, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.38));
  s.egg(coffee, [0.722, 0.585, 0], [0.037, 0.034, 0.055], 12);
  s.egg('#9a7761', [0.747, 0.601, 0.013], [0.009, 0.007, 0.016], 6);
  s.joint = 'tongue';
  s.egg('#fa626c', [0.717, 0.449, 0], [0.026, 0.062, 0.047], 10);
  s.rod('#b93e58', [0.74, 0.477, 0], [0.741, 0.43, 0], 0.004);
}

function saddlebags(s: Sculpt) {
  s.joint = 'body';
  for (const x of [-0.362, 0.021]) s.egg('#693c31', [x, 0.44, 0], [0.057, 0.247, 0.298], 12);
  s.joint = 'packSocket';
  s.box(teal, [-0.175, 0.649, 0], [0.379, 0.095, 0.403], 0.035);
  s.box('#23a099', [-0.17, 0.716, 0], [0.188, 0.077, 0.084], 0.026);
  for (const [, k] of sides) {
    s.box('#064750', [-0.168, 0.497, k * 0.286], [0.468, 0.329, 0.184], 0.042);
    s.box(teal, [-0.17, 0.5, k * 0.307], [0.448, 0.303, 0.174], 0.041);
    s.box('#159897', [-0.17, 0.587, k * 0.32], [0.45, 0.161, 0.193], 0.034);
    s.box('#90482d', [-0.17, 0.467, k * 0.416], [0.073, 0.115, 0.023], 0.011);
    s.box('#ffc14c', [-0.17, 0.494, k * 0.429], [0.093, 0.063, 0.023], 0.009);
    s.box('#674338', [-0.17, 0.493, k * 0.443], [0.057, 0.027, 0.009]);
    s.box(cream, [-0.17, 0.6, k * 0.418], [0.127, 0.041, 0.016]);
    s.box(cream, [-0.17, 0.6, k * 0.419], [0.041, 0.121, 0.016]);
  }
}

export function companion(segments = 14, medical = true) {
  const rig = new Figure();
  const add = rig.joint.bind(rig);
  add('root', '', [0, 0, 0]);
  add('body', 'root', [-0.12, 0.4, 0]);
  add('packSocket', 'body', [-0.179, 0.576, 0]);
  add('head', 'body', [0.312, 0.539, 0]);
  add('tail', 'body', [-0.578, 0.48, 0]);
  add('jaw', 'head', [0.535, 0.49, 0]);
  add('tongue', 'jaw', [0.696, 0.498, 0]).userData.corgiTongueJoint = true;
  const s = new Sculpt(segments);
  s.joint = 'body';
  s.egg(marmalade, [-0.112, 0.408, 0], [0.549, 0.248, 0.276], 16);
  s.egg(cream, [0.226, 0.387, 0], [0.245, 0.23, 0.253]);
  s.egg(cream, [-0.131, 0.301, 0], [0.389, 0.166, 0.225]);
  s.egg('#d82431', [0.316, 0.484, 0], [0.215, 0.129, 0.259]);
  s.egg('#ffb122', [0.515, 0.356, 0], [0.052, 0.053, 0.052], 10);
  for (const [side, k] of sides) {
    add('ear' + side, 'head', [0.34, 0.671, k * 0.144]);
    add('brow' + side, 'head', [0.556, 0.677, k * 0.122]);
    add('eye' + side, 'head', [0.575, 0.611, k * 0.109]);
    for (const [end, x] of [
      ['F', 0.253],
      ['B', -0.459],
    ] as const) {
      s.joint = 'leg' + end + side;
      const z = 0.16 * k;
      add(s.joint, 'body', [x, 0.321, z]);
      const knee = (end === 'F' ? 'foreArm' : 'shin') + side;
      add(knee, s.joint, [x + (end === 'F' ? -0.019 : 0.033), 0.194, z]);
      const paw = 'paw' + end + side;
      add(paw, knee, [x, 0.079, z]);
      s.egg(end === 'F' ? cream : marmalade, [x, 0.258, z], [0.126, 0.188, 0.113]);
      s.joint = knee;
      s.egg(cream, [x, 0.131, z], [0.087, 0.121, 0.082]);
      s.joint = paw;
      s.egg(cream, [x + 0.03, 0.064, z], [0.124, 0.066, 0.091]);
      for (let j = -1; j < 2; j++) s.egg('#ffeedb', [x + 0.113, 0.042, z + j * 0.047], [0.054, 0.042, 0.042], 7);
    }
  }
  s.joint = 'tail';
  s.egg(marmalade, [-0.689, 0.582, 0], [0.12, 0.16, 0.105], 12, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.64));
  s.egg(cream, [-0.755, 0.685, 0], [0.099, 0.104, 0.091]);
  if (medical) saddlebags(s);
  face(s);
  return rig.finish(s);
}
