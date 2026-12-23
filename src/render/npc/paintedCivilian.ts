import { fitResident } from '../characters/complexions';
import { Vector3, type Group, type Material, type SkinnedMesh, type BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three';
import type { PreparedCivilian } from './prepareCivilianGeometry';
import { roleCap } from '../assets/crowdParts';
import { packSkin } from '../characters/skinnedCrowd';
import { assetView } from '../../assets/viewTraits';
import { gripReach } from './civilianGrip';

export function crowdGeometry(baked: PreparedCivilian, g: BufferGeometry, joint: (i: number) => string, roleOf: (i: number) => number) {
  const { parts, binds } = baked.clip;
  const count = g.getAttribute('position').count;
  const sourceUV = g.getAttribute('uv');
  const uv = new Float32BufferAttribute(new Float32Array(count * 2), 2);
  const flags = new Float32Array(count * 4);
  const joints = new Map(parts.map((part, i) => [part, i]));
  for (let i = 0; i < count; i++) {
    uv.setXY(i, sourceUV?.getX(i) ?? 0.5, sourceUV?.getY(i) ?? 0.5);
    const name = joint(i);
    // Facial weights join the private animation palette in civilianPoseAtlas.
    flags[i * 4] = joints.get(name) ?? joints.get('head')!;
    const role = roleOf(i);
    flags[i * 4 + 1] = role === 2 || role === -21 ? 0 : role;
    flags[i * 4 + 3] = role === -21 ? 4 : roleCap(role); // hair accessories disappear under headwear
    flags[i * 4 + 2] = role === 2 ? 1 : 0;
  }
  g.setAttribute('_parts', new Float32BufferAttribute(flags, 4));
  g.setAttribute('_skin', new Float32BufferAttribute(new Float32Array(flags.length), 4));
  // The head reuses the crowd's alternate bind stream when a fitted
  // accessory replaces the hair. Ease the crown under its brim.
  const covered = g.getAttribute('position').clone();
  const brow = new Matrix4().fromArray(binds!, parts.indexOf('head') * 16).invert().elements[13] + 0.19;
  for (let i = 0; i < covered.count; i++) {
    if (joint(i) !== 'head' || (roleOf(i) !== -1 && roleOf(i) !== -26)) continue;
    const rise = covered.getY(i) - brow;
    if (rise > 0) covered.setY(i, brow + rise * 0.46);
  }
  g.setAttribute('_gripPosition', covered);
  g.setAttribute('uv', uv);
  g.userData.crowdBinds = Array.from(binds!);
  baked.geometry.dispose();
  baked.geometry = g;
  g.userData.vertexSkin = true;
  baked.doubleSided = false;
  baked.texture = undefined;
}

/** The exported skeleton order is depth first. Map by name to the order in
 * the clip palette before passing the geometry to the instanced renderer. */
export function bindNeighbor(baked: PreparedCivilian, scene: Group, campaignModel: string) {
  const body = scene.getObjectByName('skin_body') as SkinnedMesh;
  fitResident(body, campaignModel);
  const g = body.geometry;
  const joints = g.getAttribute('skinIndex');
  const roles = g.getAttribute('_role');
  // The unmasked brow arcs in portrait.ts share the head. Tag them before
  // removing the separate spectacle mask so the frames stay on the nose.
  const headOrigin = body.skeleton.getBoneByName('head')!.getWorldPosition(new Vector3());
  const position = g.getAttribute('position');
  const weights = g.getAttribute('skinWeight');
  const names = body.skeleton.bones.map(b => b.name);
  // Names the joint a cut takes each point along with. Such a figure brings all four joints of a point.
  const owners = g.getAttribute('_crowd_part');
  g.deleteAttribute('skinIndex').deleteAttribute('skinWeight').deleteAttribute('_role').deleteAttribute('_crowd_part');
  crowdGeometry(
    baked,
    g,
    i => names[owners ? owners.getX(i) : joints.getX(i)],
    i => {
      const role = roles.getX(i);
      if (role === 0 && names[joints.getX(i)] === 'head') {
        // Bounds of the two portrait brow arcs, including the outer tips.
        const x = position.getX(i) - headOrigin.x;
        const y = position.getY(i) - headOrigin.y;
        const side = Math.abs(position.getZ(i) - headOrigin.z);
        if (x >= 0.14 && x <= 0.197 && y >= 0.18 && y <= 0.221 && side >= 0.043 && side <= 0.136) return -27;
      }
      return role === -6 ? 0 : role;
    },
  );
  {
    // When the crown is replaced, tuck the original blond locks into
    // the skull. Leave the beard and the low hairline behind the ears.
    const head = body.skeleton.getBoneByName('head')!.getWorldPosition(new Vector3());
    const alternate = g.getAttribute('_gripPosition');
    for (let i = 0; i < roles.count; i++) {
      if (roles.getX(i) !== -5 || names[joints.getX(i)] !== 'head') continue;
      const x = alternate.getX(i) - head.x,
        y = alternate.getY(i) - head.y,
        z = alternate.getZ(i) - head.z;
      const front = x > 0 && y > 0.067;
      alternate.setXYZ(i, head.x + x * (front ? 0.78 : 0.97), head.y + 0.105 + (y - 0.105) * 0.8, head.z + z * (front ? 0.86 : 0.983));
    }
  }
  // Blender sorts each pair by weight. Translate the second joint from
  // skeleton order into the palette read by skinnedCrowdMatrix.
  const skin = g.getAttribute('_skin');
  const parts = names.map(name => baked.clip.parts.indexOf(name));
  if (owners) {
    const four = (from: (i: number, c: number) => number) => Float32Array.from({ length: skin.count * 4 }, (_, k) => from(k >> 2, k & 3));
    const packed = packSkin(
      four((i, c) => parts[joints.getComponent(i, c)]),
      four((i, c) => weights.getComponent(i, c)),
      skin.count,
      Float32Array.from({ length: skin.count }, (_, i) => parts[owners.getX(i)]),
    );
    (skin.array as Float32Array).set(packed.skin);
  } else for (let i = 0; i < skin.count; i++) {
    if (weights.getY(i)) skin.setXY(i, parts[joints.getY(i)], weights.getY(i));
  }
  // The rig's own hand measured the grip; a cane that is always carried has to meet the palm that is drawn.
  if (assetView(campaignModel)?.authoredCane === 'hold') {
    const hand = names.indexOf('handR'),
      wrist = new Matrix4().fromArray(baked.clip.binds!, baked.clip.parts.indexOf('handR') * 16),
      alternate = g.getAttribute('_gripPosition'),
      point = new Vector3(),
      palm: number[] = [];
    for (const i of g.index!.array)
      if ((owners ?? joints).getX(i) === hand && roles.getX(i) > -100) palm.push(...point.fromBufferAttribute(alternate, i).applyMatrix4(wrist).toArray());
    baked.gripTriangles = new Float32Array(palm);
    baked.gripReach = gripReach(baked.gripTriangles);
  }
  (body.material as Material).dispose();
  body.skeleton.dispose();
}
