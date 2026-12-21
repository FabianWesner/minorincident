import type { LoosePart } from '../../../sim/combat/BodyDamage';
import type { PartSurface } from './PartSurface';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdClip } from '../../assets/crowd';
import { isMissing, type BodyPart, type BodyState, type HitZone } from '../../../sim/body/bodyState';
import { Color, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { attribute, mix, texture, vec3 } from 'three/tsl';
import { NailBatch } from './Nails';
import { cutTexture, woundShape } from './CutSurface';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import type { CharacterRig } from '../rig';
import type { Impact } from './Impact';

const limit = 64;
const point = new Vector3(),
  up = new Vector3(0, 1, 0),
  direction = new Vector3(),
  basis = new Quaternion(),
  q = new Quaternion(),
  scale = new Vector3(),
  joint = new Matrix4(),
  color = new Color();

/** Compact faceted patches intersect the outer clothing at a local joint. One shared draw. */
export class Wounds {
  private readonly nails = new NailBatch();
  private tick = 0;
  readonly mesh = new InstancedMesh(woundShape(limit), new MeshBasicNodeMaterial(), limit);
  private readonly section = cutTexture();
  private readonly marks = new Map<number, Impact>();
  private cap = limit;
  private amber = false;
  private focus?: { x: number; z: number };
  constructor() {
    this.mesh.add(this.nails.mesh);
    this.mesh.name = 'combat-wounds';
    this.mesh.material.colorNode = mix(vec3(1), texture(this.section).rgb, attribute('cutSurface', 'float'));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, color);
  }
  clear() {
    this.marks.clear();
  }
  clearMark(id: number) {
    this.marks.delete(id);
  }
  mark(id: number, hit: Impact) {
    if (this.marks.size >= 256) this.marks.delete(this.marks.keys().next().value!);
    this.marks.set(id, hit);
  }
  begin(high: boolean, enabled: boolean, amber: boolean, focus?: { x: number; z: number }, tick = 0) {
    this.nails.mesh.count = 0;
    this.tick = tick;
    this.focus = focus;
    this.mesh.count = 0;
    this.cap = enabled ? (high ? limit : 16) : 0;
    this.amber = amber;
  }
  /** The courier only ever gets the wound patch of her latest hit; she is not severable and never gets a body seam cap. */
  courier(rig: CharacterRig) {
    const hit = this.marks.get(1);
    if (!hit || !this.cap) return;
    const node = rig[anchor(hit)];
    node.updateWorldMatrix(true, false);
    this.place(hit, node.matrixWorld);
  }
  crowd(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4) {
    if (this.mesh.count >= this.cap && !e.body?.lodged?.sites) return;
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
    if (!e.body) return;
    if (this.focus && (matrix.elements[12] - this.focus.x) ** 2 + (matrix.elements[14] - this.focus.z) ** 2 > 18 ** 2) return;
    const bone = (i: number) => joint.fromArray(clip.matrices, (frame * clip.parts.length + i) * 16).premultiply(matrix);
    if (this.mesh.count >= this.cap / 2) this.sites(e.body, clip, bone);
    else this.body(e.body, clip, bone);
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
    direction.copy(surface.cutNormal);
    point.copy(surface.cutPoint).addScaledVector(direction, -0.015).applyMatrix4(matrix);
    basis.setFromRotationMatrix(surface.clip.neckCut ? joint.extractRotation(matrix) : matrix);
    this.seam(cut.part);
    for (const mark of body.wounds) {
      this.patch(body, mark.zone, clip, bone, mark.type, mark.heightM, cut);
    }
  }
  // The nail batch is independent of the wound/gore budget.
  private sites(body: BodyState, clip: CrowdClip, bone: (index: number) => Matrix4) {
    if (!body.lodged?.sites || this.tick - body.lodged.tick >= 66) return;
    for (const site of body.lodged.sites) this.patch(body, site.zone, clip, bone, 'metal', site.heightM);
  }
  private body(body: BodyState, clip: CrowdClip, bone: (index: number) => Matrix4) {
    this.sites(body, clip, bone);
    if (this.mesh.count >= this.cap) return;
    for (const root of body.missing) {
      if (this.mesh.count >= this.cap) return;
      const i = clip.parts.indexOf(root);
      if (i < 0) continue;
      if (root === 'head' && clip.neckCut) point.set(clip.neckCut.x, clip.neckCut.y, 0).applyMatrix4(bone(i));
      else point.setFromMatrixPosition(bone(i));
      // foldCuts collapses the missing joint. Read the direction from the surviving chain.
      const other = clip.parts.indexOf(cutParent(root));
      if (other >= 0) direction.setFromMatrixPosition(bone(other)).sub(point).negate().normalize();
      else direction.copy(up);
      // Seat the edge just inside the adjoining sleeve or collar, and carry the
      // texture round with the parent when the body rolls.
      point.addScaledVector(direction, -0.008);
      const torso = clip.parts.indexOf('torso');
      const parent = root.startsWith('arm') ? torso : other;
      if (parent >= 0) {
        basis.setFromRotationMatrix(joint.extractRotation(bone(parent)));
        direction.applyQuaternion(q.copy(basis).invert());
      } else basis.identity();
      this.seam(root);
    }
    if (body.lodged && !body.lodged.sites)
      this.patch(body, body.lodged.zone, clip, bone, 'metal', body.wounds.find(w => w.zone === body.lodged!.zone)?.heightM);
    for (const mark of body.wounds) this.patch(body, mark.zone, clip, bone, mark.type, mark.heightM);
  }
  private seam(part: BodyPart) {
    const radius = part.startsWith('hand') ? 0.046 : part.startsWith('foreArm') ? 0.061 : part.startsWith('leg') ? 0.097 : 0.081;
    if (!direction.lengthSq()) direction.copy(up);
    q.setFromUnitVectors(up, direction).premultiply(basis);
    this.write(0xffffff, radius, radius * 0.48, radius * 0.91, 'section');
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
    if (this.mesh.count >= this.cap && !(type === 'metal' && body.lodged?.sites)) return;
    if (zone !== 'torso' && isMissing(body, zone)) return;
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
    if (zone === 'head' && clip.neckCut) point.set(clip.neckCut.x + 0.17, clip.neckCut.y + 0.16, 0).applyMatrix4(m);
    else point.set(radius, y, side * 0.024).applyMatrix4(m);
    if (type === 'metal') {
      // Sites are saved per zone. Use the wound stamp so a fresh pin on a leg
      // does not bring back nails from a previous volley on the torso.
      const wound = body.wounds.find(w => w.zone === zone && w.type === 'bullet');
      const age = this.tick - Math.min(wound?.tick ?? Infinity, body.lodged!.tick);
      const fade = Math.min(1, (66 - age) / 24);
      if (fade <= 0) return;
      if (!body.lodged?.sites) this.write(0x87959e, 0.044 * fade, 0.006 * fade, 0.006 * fade, 'metal');
      else {
        direction.set(-1, 0, 0).applyQuaternion(q);
        point.addScaledVector(direction, 0.018);
        this.nails.draw(point, direction, 0.099 * fade, fade);
        if (age >= 2) {
          point.add(scale.set(0, -0.035, -0.022).applyQuaternion(q));
          this.nails.draw(point, direction, 0.076 * fade, fade);
        }
        if (age >= 4) {
          point.add(scale.set(0, 0.067, 0.053).applyQuaternion(q));
          this.nails.draw(point, direction, 0.086 * fade, fade);
        }
      }
    } else if (type === 'cut') {
      q.multiply(slant.setFromAxisAngle(axis, side * 0.82));
      this.write(0x972332, 0.024, 0.083, 0.013);
    } else {
      const size = type === 'bullet' ? 0.024 : zone === 'head' ? 0.032 : 0.052;
      this.write(type === 'burn' ? 0x302525 : type === 'blunt' ? 0x75233e : 0x972332, 0.017, size * 1.23, size * 0.81);
    }
  }
  private write(tint: number, x: number, y: number, z: number, kind?: 'section' | 'metal') {
    const i = this.mesh.count++;
    const surface = this.mesh.geometry.attributes.cutSurface;
    surface.setX(i, kind === 'section' && !this.amber ? 1 : 0);
    surface.needsUpdate = true;
    this.mesh.setMatrixAt(i, joint.compose(point, q, scale.set(x, y, z)));
    this.mesh.setColorAt(i, color.setHex(this.amber && kind !== 'metal' ? 0xef9b38 : tint));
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
    this.nails.dispose();
    this.section.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
const axis = new Vector3(1, 0, 0),
  slant = new Quaternion();
function cutParent(part: BodyPart) {
  const side = part.slice(-1);
  if (part.startsWith('foreArm')) return 'arm' + side;
  if (part.startsWith('hand')) return 'foreArm' + side;
  if (part.startsWith('shin')) return 'leg' + side;
  if (part.startsWith('arm')) return side === 'L' ? 'armR' : 'armL';
  return 'torso';
}
function anchor({ zone, side }: Impact) {
  return zone === 'leg' || zone === 'arm' ? (`${zone}${side < 0 ? 'L' : 'R'}` as const) : zone;
}
