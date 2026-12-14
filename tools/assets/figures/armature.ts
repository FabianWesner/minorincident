import { Bone, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { type Point, type Sculpt } from '../../../src/render/props/Sculpt';
import { fingerJoints } from './hands';
import { person, sides, type RigPoints } from './people';

/** Rest coordinates in asset metres. Bake all articulated colour islands into one draw. */
export class Figure {
  readonly points: RigPoints = {};
  private bones: Record<string, Bone> = {};
  private group = new Group();
  joint(name: string, parent: string, p: Point) {
    const bone = (this.bones[name] = new Bone());
    bone.name = name;
    this.points[name] = p;
    bone.position.fromArray(p);
    if (parent) bone.position.sub(new Vector3().fromArray(this.points[parent]));
    (this.bones[parent] ?? this.group).add(bone);
    return bone;
  }
  finish(s: Sculpt) {
    const names = Object.keys(this.bones);
    const geometry = s.geometry();
    const weights = new Float32Array(s.bones.length * 4);
    const indices = new Uint16Array(weights.length);
    for (let i = 0; i < s.bones.length; i++) {
      const index = names.indexOf(s.bones[i]);
      if (index < 0) throw new Error('Missing joint ' + s.bones[i]);
      indices[i * 4] = index;
      weights[i * 4] = 1;
    }
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
    const material = new MeshBasicMaterial({ vertexColors: true });
    material.name = 'tex_vertexColor';
    const body = new SkinnedMesh(geometry, material);
    body.name = 'skin_body';
    body.castShadow = body.receiveShadow = true;
    body.frustumCulled = false;
    this.group.add(body);
    this.group.updateMatrixWorld(true);
    body.bind(new Skeleton(Object.values(this.bones)));
    return this.group;
  }
}

/** Keep the production spine/helper names, hand sockets and leg lengths for
 * clip retargeting, contact solvers and transport. */
export function courier(female: boolean, low: boolean, segments = low ? 10 : 16, casual = false) {
  const f = new Figure();
  const add = f.joint.bind(f);
  add('root', '', [0, 0, 0]);
  add('hip', 'root', [0, 0.621, 0]);
  add('torso', 'hip', [0, 0.676, 0]);
  add('spine', 'torso', [0, 0.766, 0]);
  add('chest', 'spine', [0, 0.855, 0]);
  add('backpackSocket', 'chest', [-0.105, 0.928, 0]);
  add('neck', 'chest', [0, 0.959, 0]);
  add('head', 'neck', [0.017, 1.043, 0]);
  add('mouth', 'head', [0.158, 1.099, 0]);
  for (const [side, k] of sides) {
    const limb = (name: string, parent: string, x: number, y: number, z: number) =>
      add(name + side, parent === 'head' || parent === 'chest' || parent === 'hip' ? parent : parent + side, [x, y, k * z]);
    limb('clavicle', 'chest', 0.007, 0.918, 0.048);
    limb('arm', 'clavicle', 0.007, 0.932, female ? 0.147 : 0.161);
    limb('elbow', 'arm', 0.065, 0.758, 0.225);
    limb('foreArm', 'arm', 0.065, 0.758, 0.225);
    limb('foreArmTwist', 'foreArm', 0.092, 0.669, 0.259);
    limb('hand', 'foreArm', 0.114, 0.596, 0.287);
    fingerJoints(f.points, side, k, add);
    limb('weaponSocket', 'hand', 0.141, 0.562, 0.287);
    limb('leg', 'hip', 0.007, 0.576, 0.094);
    limb('shin', 'leg', 0.036, 0.322, 0.119);
    limb('knee', 'leg', 0.036, 0.322, 0.119);
    limb('foot', 'shin', 0.043, 0.104, 0.144);
    limb('toe', 'foot', 0.122, 0.031, 0.144);
    limb('eye', 'head', 0.181, 1.194, 0.085);
    limb('iris', 'eye', 0.198, 1.194, 0.085);
    limb('smile', 'head', 0.193, 1.098, 0);
    limb('brow', 'head', 0.178, 1.266, 0.085);
  }
  if (female) {
    add('pony1', 'head', [-0.195, 1.319, 0]);
    add('pony2', 'pony1', [-0.277, 1.331, 0]);
    add('pony3', 'pony2', [-0.37, 1.275, 0]);
  }
  return f.finish(person(f.points, 'courier', female, segments, casual));
}
