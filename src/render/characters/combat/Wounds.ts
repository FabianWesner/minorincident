import { Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import type { CharacterRig } from '../rig';
import type { Impact } from './Impact';

const limit = 64;
const point = new Vector3(), q = new Quaternion(), scale = new Vector3(), joint = new Matrix4(), color = new Color();

/** Compact faceted patches intersect the outer clothing at a local joint. One shared draw. */
export class Wounds {
  readonly mesh = new InstancedMesh(new IcosahedronGeometry(1), new MeshBasicNodeMaterial(), limit);
  private readonly marks = new Map<number, Impact>();
  private cap = limit;
  private amber = false;
  constructor() {
    this.mesh.name = 'combat-wounds';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, color);
  }
  clear() {
    this.marks.clear();
  }
  mark(id: number, hit: Impact) {
    if (this.marks.size >= 256) this.marks.delete(this.marks.keys().next().value!);
    this.marks.set(id, hit);
  }
  begin(high: boolean, enabled: boolean, amber: boolean) {
    this.mesh.count = 0;
    this.cap = enabled ? high ? limit : 16 : 0;
    this.amber = amber;
  }
  courier(rig: CharacterRig) {
    const hit = this.marks.get(1);
    if (!hit || !this.cap) return;
    const node = rig[anchor(hit)];
    node.updateWorldMatrix(true, false);
    this.place(hit, node.matrixWorld);
  }
  crowd(id: number, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4) {
    const hit = this.marks.get(id);
    if (!hit || this.mesh.count >= this.cap) return;
    const i = poses.clip.parts.indexOf(anchor(hit));
    if (i >= 0) this.place(hit, poses.part(frame, ...blend, i, joint).premultiply(transform));
  }
  private place(hit: Impact, bone: Matrix4) {
    const { family, zone, side } = hit;
    const blade = family === 'chop' || family === 'slash';
    const torso = zone === 'torso', head = zone === 'head';
    const radius = torso ? 0.145 : head ? 0.14 : 0.069;
    bone.decompose(point, q, scale);
    point.set(-hit.forward * radius, head ? 0.09 : torso ? 0.14 : -0.1, -hit.lateral * radius).applyMatrix4(bone);
    const size = blade ? 0.034 : family === 'rifle' || family === 'pistol' ? 0.042 : 0.066;
    scale.set(size, blade ? 0.1 : size, size);
    if (blade) q.multiply(slant.setFromAxisAngle(axis, side * (family === 'slash' ? 1.15 : 0.4)));
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, joint.compose(point, q, scale));
    this.mesh.setColorAt(i, color.setHex(this.amber ? 0xef9b38 : family === 'blunt' ? 0x75233e : family === 'blast' ? 0x392c28 : 0x972332));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
const axis = new Vector3(1, 0, 0), slant = new Quaternion();
function anchor({ zone, side }: Impact) {
  return zone === 'leg' || zone === 'arm' ? (`${zone}${side < 0 ? 'L' : 'R'}` as const) : zone;
}
