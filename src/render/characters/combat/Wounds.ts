import type { LoosePart } from '../../../sim/combat/BodyDamage';
import type { PartSurface } from './PartSurface';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdClip } from '../../assets/crowd';
import { isMissing, type BodyState, type HitZone } from '../../../sim/body/bodyState';
import { Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import type { CharacterRig } from '../rig';
import type { Impact } from './Impact';

const limit = 64;
const point = new Vector3(),
  q = new Quaternion(),
  scale = new Vector3(),
  joint = new Matrix4(),
  color = new Color();

/** Compact faceted patches intersect the outer clothing at a local joint. One shared draw. */
export class Wounds {
  readonly mesh = new InstancedMesh(new IcosahedronGeometry(1), new MeshBasicNodeMaterial(), limit);
  private readonly marks = new Map<number, Impact>();
  private cap = limit;
  private amber = false;
  private focus?: { x: number; z: number };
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
  begin(high: boolean, enabled: boolean, amber: boolean, focus?: { x: number; z: number }) {
    this.focus = focus;
    this.mesh.count = 0;
    this.cap = enabled ? (high ? limit : 16) : 0;
    this.amber = amber;
  }
  courier(rig: CharacterRig) {
    const hit = this.marks.get(1);
    if (!hit || !this.cap) return;
    const node = rig[anchor(hit)];
    node.updateWorldMatrix(true, false);
    this.place(hit, node.matrixWorld);
  }
  crowd(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4) {
    if (this.mesh.count >= this.cap) return;
    if (e.body) {
      this.body(e.body, poses.clip, i => poses.part(frame, ...blend, i, joint).premultiply(transform));
      return;
    }
    const hit = this.marks.get(e.id);
    if (!hit || this.mesh.count >= this.cap) return;
    const i = poses.clip.parts.indexOf(anchor(hit));
    if (i >= 0) this.place(hit, poses.part(frame, ...blend, i, joint).premultiply(transform));
  }
  frozen(e: EntitySnapshot, clip: CrowdClip, frame: number, matrix: Matrix4) {
    // Leave room for the active fight even when the static pages contain a whole level of bodies.
    if (!e.body || this.mesh.count >= this.cap / 2) return;
    if (this.focus && (matrix.elements[12] - this.focus.x) ** 2 + (matrix.elements[14] - this.focus.z) ** 2 > 18 ** 2) return;
    this.body(e.body, clip, i => joint.fromArray(clip.matrices, (frame * clip.parts.length + i) * 16).premultiply(matrix));
  }
  /** A detached piece uses frame zero, recentered around its own bounds in PartSurface. */
  fragment(body: BodyState, cut: LoosePart, surface: PartSurface, matrix: Matrix4) {
    const { clip, centre } = surface;
    if (this.mesh.count >= this.cap) return;
    const bone = (index: number) => {
      joint.fromArray(clip.matrices, index * 16);
      joint.elements[12] -= centre.x;
      joint.elements[13] -= centre.y;
      joint.elements[14] -= centre.z;
      return joint.premultiply(matrix);
    };
    const i = clip.parts.indexOf(cut.part);
    if (i < 0) return;
    point.copy(surface.cutPoint).applyMatrix4(matrix);
    q.identity();
    const size = cut.part === 'head' ? 0.083 : cut.part.startsWith('hand') ? 0.048 : 0.072;
    this.write(0x712131, size, size, size);
    for (const mark of body.wounds) {
      this.patch(body, mark.zone, clip, bone, mark.type, mark.heightM, cut);
    }
  }
  private body(body: BodyState, clip: CrowdClip, bone: (index: number) => Matrix4) {
    for (const root of body.missing) {
      if (this.mesh.count >= this.cap) return;
      const i = clip.parts.indexOf(root);
      if (i < 0) continue;
      const size = root === 'head' ? 0.083 : root.startsWith('hand') ? 0.048 : 0.072;
      point.setFromMatrixPosition(bone(i));
      q.identity();
      this.write(0x712131, size, size, size);
    }
    if (body.lodged) this.patch(body, body.lodged.zone, clip, bone, 'metal', body.wounds.find(w => w.zone === body.lodged!.zone)?.heightM);
    for (const mark of body.wounds) this.patch(body, mark.zone, clip, bone, mark.type, mark.heightM);
  }
  private patch(
    body: BodyState,
    zone: HitZone,
    clip: CrowdClip,
    bone: (index: number) => Matrix4,
    type: string,
    height = 1.16,
    cut?: LoosePart,
  ) {
    if (this.mesh.count >= this.cap || (zone !== 'torso' && isMissing(body, zone))) return;
    const leg = zone.startsWith('leg'),
      arm = zone.startsWith('arm'),
      side = zone.endsWith('L') ? -1 : 1;
    const anchor =
      leg && height < 0.42 ? (side < 0 ? 'shinL' : 'shinR') : arm && height < 1.07 ? (side < 0 ? 'foreArmL' : 'foreArmR') : zone;
    if (cut && (anchor === 'torso' || !cut.includes.includes(anchor))) return;
    if (anchor !== 'torso' && isMissing(body, anchor)) return;
    const i = clip.parts.indexOf(anchor);
    if (i < 0) return;
    const m = bone(i);
    m.decompose(point, q, scale);
    const radius = zone === 'torso' ? 0.142 : zone === 'head' ? 0.118 : 0.065;
    const y = zone === 'torso' ? Math.min(0.34, Math.max(0.04, height - 1)) : zone === 'head' ? 0.081 : -0.115;
    point.set(radius, y, side * 0.024).applyMatrix4(m);
    if (type === 'metal') this.write(0x969da0, 0.115, 0.012, 0.012, true);
    else if (type === 'cut') {
      q.multiply(slant.setFromAxisAngle(axis, side * 0.82));
      this.write(0x972332, 0.041, 0.099, 0.028);
    } else {
      const size = type === 'bullet' ? 0.038 : 0.065;
      this.write(type === 'burn' ? 0x302525 : type === 'blunt' ? 0x75233e : 0x972332, size, size, size);
    }
  }
  private write(tint: number, x: number, y: number, z: number, metal = false) {
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, joint.compose(point, q, scale.set(x, y, z)));
    this.mesh.setColorAt(i, color.setHex(this.amber && !metal ? 0xef9b38 : tint));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  private place(hit: Impact, bone: Matrix4) {
    const { family, zone, side } = hit;
    const blade = family === 'chop' || family === 'slash';
    const torso = zone === 'torso',
      head = zone === 'head';
    const radius = torso ? 0.145 : head ? 0.14 : 0.069;
    bone.decompose(point, q, scale);
    point.set(-hit.forward * radius, head ? 0.09 : torso ? 0.14 : -0.1, -hit.lateral * radius).applyMatrix4(bone);
    const size = blade ? 0.034 : family === 'rifle' || family === 'pistol' ? 0.042 : 0.066;

    if (blade) q.multiply(slant.setFromAxisAngle(axis, side * (family === 'slash' ? 1.15 : 0.4)));
    this.write(family === 'blunt' ? 0x75233e : family === 'blast' ? 0x392c28 : 0x972332, size, blade ? 0.1 : size, size);
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
const axis = new Vector3(1, 0, 0),
  slant = new Quaternion();
function anchor({ zone, side }: Impact) {
  return zone === 'leg' || zone === 'arm' ? (`${zone}${side < 0 ? 'L' : 'R'}` as const) : zone;
}
