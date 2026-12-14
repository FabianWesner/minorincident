import { Matrix4, Quaternion, Vector3 } from 'three';
import type { PreparedCivilian } from '../../../src/render/npc/prepareCivilianGeometry';
import { type RigPoints, person, sides } from './people';
import { crowdGeometry } from '../../../src/render/npc/paintedCivilian';
import type { Sculpt } from '../../../src/render/props/Sculpt';

import { campaignCostumes } from '../../../src/render/characters/costumes';

/** A second expression under the same animation and identity. The material
 * reveals the sculpted snarl at the same time as the existing eye signal. */
function snarl(s: Sculpt, rig: RigPoints) {
  const x = rig.head[0],
    y = rig.head[1] + 0.135;
  s.joint = 'head';
  s.tint = -20;
  s.egg('#522433', [x + 0.184, y - 0.103, 0], [0.021, 0.047, 0.084], 10);
  s.egg('#241b29', [x + 0.192, y - 0.102, 0], [0.02, 0.042, 0.072], 10);
  for (let i = -2; i < 3; i++) {
    s.box('#ffedbf', [x + 0.211 - 0.002 * i * i, y - 0.084 - i * i * 0.002, i * 0.022], [0.012, 0.015 + (i === 1 ? 0.014 : 0), 0.019]);
  }
  s.tint = -24;
  s.egg('#572536', [x + 0.193, y - 0.137, 0], [0.014, 0.017, 0.062], 10);
  for (let i = -1; i <= 1; i++) s.box('#ebd59d', [x + 0.21 - 0.002 * i * i, y - 0.122 - 0.003 * i * i, 0.024 * i], [0.012, 0.013, 0.018]);
  s.tint = -20;
  for (const [, k] of sides) {
    s.rod('#402532', [x + 0.219, y + 0.021, k * 0.032], [x + 0.148, y + 0.061, k * 0.153], 0.015, 0.022);
    s.rod('#684353', [x + 0.185, y - 0.047, k * 0.07], [x + 0.142, y - 0.066, k * 0.141], 0.008, 0.003);
    s.rod('#563243', [x + 0.162, y - 0.059, k * 0.114], [x + 0.155, y - 0.083, k * 0.118], 0.005, 0.002);
    // A hollow under each orbit frames the glowing eye in silhouette.
    s.egg(
      '#453144',
      [x + 0.165, y - 0.005, 0.087 * k],
      [0.022, 0.069, 0.067],
      10,
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.42 * k),
    );
    s.joint = 'head';
  }
}

/** Adapt the new cast to each imported clip's own standing bind pose, including
 * asymmetric hand positions. Only replace this batch's private geometry, after
 * the ordinary asset cache has retained its copy for other levels. */
export function dressNeighbor(baked: PreparedCivilian, model: string, lod: string) {
  const costume = campaignCostumes[model];
  if (!costume) return;
  const { parts, binds } = baked.clip;
  const points: RigPoints = {};
  for (let i = 0; i < parts.length; i++) {
    const pose = new Matrix4().fromArray(binds!, i * 16).invert();
    points[parts[i]] = new Vector3().setFromMatrixPosition(pose).toArray();
  }
  const s = person(points, ...costume, lod === 'lod2' ? 6 : lod === 'lod1' ? 9 : 13);
  snarl(s, points);
  const g = s.geometry();
  crowdGeometry(
    baked,
    g,
    i => s.bones[i],
    i => s.paint[i],
  );
}
