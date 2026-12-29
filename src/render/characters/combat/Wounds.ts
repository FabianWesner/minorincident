import { cutParent } from './ChangedBody';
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
import { heroineStandingHeight } from '../../npc/figureHeight';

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
    else this.body(e.body, clip, bone, true);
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
    this.seam(cut.part, figureScaleOf(clip, matrixScaleY(matrix)));
    for (const mark of body.wounds) {
      this.patch(body, mark.zone, clip, bone, mark.type, mark.heightM, cut);
    }
  }
  // The nail batch is independent of the wound/gore budget.
  private sites(body: BodyState, clip: CrowdClip, bone: (index: number) => Matrix4) {
    if (!body.lodged?.sites || this.tick - body.lodged.tick >= 66) return;
    for (const site of body.lodged.sites) this.patch(body, site.zone, clip, bone, 'metal', site.heightM);
  }
  private body(body: BodyState, clip: CrowdClip, bone: (index: number) => Matrix4, still = false) {
    // A figure with its own raw ends (not the neckCut heads) needs no disc while it is drawn live.
    const ownEnds = clip.stumpCaps === 'folded' && !clip.neckCut;
    const missing = ownEnds && !still ? [] : body.missing;
    const figure = clip.parts.length ? figureScaleOf(clip, matrixScaleY(bone(0))) : 1;
    this.sites(body, clip, bone);
    if (this.mesh.count >= this.cap) return;
    for (const root of missing) {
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
      // Lying still, such a figure loses its whole hem or knee, so the disc moves up to the cloth that is left.
      point.addScaledVector(direction, ownEnds && /^(foreArm|shin)/.test(root) ? -0.05 : -0.008);
      const torso = clip.parts.indexOf('torso');
      const parent = root.startsWith('arm') ? torso : other;
      if (parent >= 0) {
        basis.setFromRotationMatrix(joint.extractRotation(bone(parent)));
        direction.applyQuaternion(q.copy(basis).invert());
      } else basis.identity();
      this.seam(root, figure);
    }
    if (body.lodged && !body.lodged.sites)
      this.patch(body, body.lodged.zone, clip, bone, 'metal', body.wounds.find(w => w.zone === body.lodged!.zone)?.heightM);
    for (const mark of body.wounds) this.patch(body, mark.zone, clip, bone, mark.type, mark.heightM);
  }
  private seam(part: BodyPart, figure: number) {
    const radius = part.startsWith('hand') ? 0.046 : part.startsWith('foreArm') ? 0.061 : part.startsWith('leg') ? 0.097 : 0.081;
    if (!direction.lengthSq()) direction.copy(up);
    q.setFromUnitVectors(up, direction).premultiply(basis);
    this.write(0xffffff, radius * figure, radius * 0.48 * figure, radius * 0.91 * figure, 'section');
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
    const side = zone.endsWith('L') ? -1 : 1;
    const base = baseAnchor(zone, height);
    if (cut && (base === 'torso' || !cut.includes.includes(base))) return;
    if (base !== 'torso' && isMissing(body, base)) return;
    const anchor = woundAnchor(clip, zone, height);
    const i = clip.parts.indexOf(anchor);
    if (i < 0) return;
    const m = bone(i);
    m.decompose(point, q, scale);
    const figure = figureScaleOf(clip, scale.y);
    const bounds = clip.woundFrame?.parts[anchor];
    const partMax = bounds
      ? Math.max(
          (bounds.max[0] - bounds.min[0]) * Math.abs(scale.x),
          (bounds.max[1] - bounds.min[1]) * Math.abs(scale.y),
          (bounds.max[2] - bounds.min[2]) * Math.abs(scale.z),
        )
      : Infinity;
    const stamp = (tint: number, x: number, y: number, z: number, limit: number, kind?: 'section' | 'metal') => {
      const world = Math.max(x * 1.635, y * 2, z * 1.665),
        cap = partMax * limit,
        fit = world > cap ? cap / world : 1;
      this.write(tint, x * fit, y * fit, z * fit, kind);
    };
    const radius = zone === 'torso' ? 0.142 : zone === 'head' ? 0.118 : 0.065;
    const y = zone === 'torso' ? Math.min(0.34, Math.max(0.04, height - 1)) : zone === 'head' ? 0.081 : -0.115;
    if (zone === 'head' && clip.neckCut) point.set(clip.neckCut.x + 0.17, clip.neckCut.y + 0.16, 0).applyMatrix4(m);
    else if (bounds) {
      const [minX, minY, minZ] = bounds.min,
        [maxX, maxY, maxZ] = bounds.max;
      const centreZ = (minZ + maxZ) / 2;
      if (zone === 'torso') {
        const t = Math.min(1, Math.max(0, (height - 0.81) / (1.5 - 0.81)));
        point.set(maxX - (maxX - minX) * 0.02, minY + (maxY - minY) * (0.12 + 0.76 * t), centreZ + side * (maxZ - minZ) * 0.04);
      } else if (zone === 'head') {
        const t = Math.min(1, Math.max(0, (height - 1.5) / 0.3));
        point.set(maxX - (maxX - minX) * 0.03, minY + (maxY - minY) * (0.25 + 0.5 * t), centreZ + side * (maxZ - minZ) * 0.04);
      } else point.set(maxX - (maxX - minX) * 0.04, minY + (maxY - minY) * 0.5, centreZ + side * (maxZ - minZ) * 0.18);
      point.applyMatrix4(m);
    } else point.set(radius, y, side * 0.024).applyMatrix4(m);
    if (type === 'metal') {
      // Sites are saved per zone. Use the wound stamp so a fresh pin on a leg
      // does not bring back nails from a previous volley on the torso.
      const wound = body.wounds.find(w => w.zone === zone && w.type === 'bullet');
      const age = this.tick - Math.min(wound?.tick ?? Infinity, body.lodged!.tick);
      const fade = Math.min(1, (66 - age) / 24);
      if (fade <= 0) return;
      // Small nails keep their thin steel gauge and grow only up to the
      // heroine's proportions, so even the Mega shows small fasteners.
      const nail = Math.min(1, Math.max(0.35, figure));
      if (!body.lodged?.sites)
        stamp(0x87959e, 0.044 * fade * figure, 0.006 * fade * figure, 0.006 * fade * figure, 0.6, 'metal');
      else {
        direction.set(-1, 0, 0).applyQuaternion(q);
        point.addScaledVector(direction, 0.018 * nail);
        this.nails.draw(point, direction, 0.099 * nail * fade, fade, false, nail);
        if (age >= 2) {
          point.add(scale.set(0, -0.035 * nail, -0.022 * nail).applyQuaternion(q));
          this.nails.draw(point, direction, 0.076 * nail * fade, fade, false, nail);
        }
        if (age >= 4) {
          point.add(scale.set(0, 0.067 * nail, 0.053 * nail).applyQuaternion(q));
          this.nails.draw(point, direction, 0.086 * nail * fade, fade, false, nail);
        }
      }
    } else if (type === 'cut') {
      q.multiply(slant.setFromAxisAngle(axis, side * 0.82));
      stamp(0x972332, 0.024 * figure, 0.083 * figure, 0.013 * figure, 0.7);
    } else {
      const size = (type === 'bullet' ? 0.024 : zone === 'head' ? 0.032 : 0.052) * figure;
      stamp(type === 'burn' ? 0x302525 : type === 'blunt' ? 0x75233e : 0x972332, 0.017 * figure, size * 1.23, size * 0.81, 0.65);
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
    const figure = Math.min(2.5, Math.max(0.4, Math.hypot(bone.elements[4], bone.elements[5], bone.elements[6])));
    const size = (blade ? 0.034 : family === 'rifle' || family === 'pistol' ? 0.042 : 0.066) * figure;

    if (blade) q.multiply(slant.setFromAxisAngle(axis, side * (family === 'slash' ? 1.15 : 0.4)));
    this.write(family === 'blunt' ? 0x75233e : family === 'blast' ? 0x392c28 : 0x972332, size, blade ? 0.1 * figure : size, size);
  }
  dispose() {
    this.nails.dispose();
    this.section.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
function baseAnchor(zone: HitZone, height: number) {
  const side = zone.endsWith('L') ? -1 : 1;
  if (zone.startsWith('leg') && height < 0.42) return side < 0 ? 'shinL' : 'shinR';
  if (zone.startsWith('arm') && height < 1.07) return side < 0 ? 'foreArmL' : 'foreArmR';
  return zone;
}
/** The clip joint that owns the wound patch for a hit zone and height on this figure. */
export function woundAnchor(clip: CrowdClip, zone: HitZone, height: number): string {
  let anchor: string = baseAnchor(zone, height);
  // Animal rigs keep the humanoid joint names as empty aliases; their skinned surface lives on the real limb joints.
  if (clip.parts.includes('legFL')) {
    anchor = animalLimb(clip, anchor);
    if (anchor === 'torso' && clip.woundFrame?.parts.body) anchor = 'body';
  } else if (clip.woundFrame && !clip.woundFrame.parts[anchor]) {
    // Long sleeves/trousers and bird wings can leave a joint without a dominant surface; stamp the segment that owns the mesh.
    const sideName = anchor.slice(-1);
    const parent = anchor.startsWith('foreArm')
      ? 'arm' + sideName
      : anchor.startsWith('hand')
        ? 'foreArm' + sideName
        : anchor.startsWith('shin')
          ? 'leg' + sideName
          : undefined;
    const wing = sideName === 'L' ? 'wingL' : 'wingR';
    if (parent && clip.woundFrame.parts[parent]) anchor = parent;
    else if (clip.woundFrame.parts[wing]) anchor = wing;
    else if ((anchor === 'torso' || anchor === 'head') && clip.woundFrame.parts.body) anchor = 'body';
  }
  return anchor;
}
const axis = new Vector3(1, 0, 0),
  slant = new Quaternion();
const animalAnchor: Readonly<Record<string, string>> = {
  armL: 'legFL',
  armR: 'legFR',
  foreArmL: 'legFL',
  foreArmR: 'legFR',
  handL: 'pawFL',
  handR: 'pawFR',
  legL: 'legBL',
  legR: 'legBR',
  shinL: 'legBL',
  shinR: 'legBR',
};
/** Share of the figure's height that the skin of an animal's joint must span to carry a wound. */
const leastSkin = 0.03;
/** The joint of an animal's leg that owns the skin there: the leg itself, else the shank or the paw below it. On one or two stray
 * vertices the patch would shrink to nothing. */
function animalLimb({ woundFrame }: CrowdClip, anchor: string): string {
  const leg = animalAnchor[anchor];
  if (!leg || !woundFrame) return leg ?? anchor;
  const chain = [leg, (leg.includes('F') ? 'foreArm' : 'shin') + leg.slice(-1), leg.replace('leg', 'paw')];
  const skinned = (part: string) => {
    const bounds = woundFrame.parts[part];
    return !!bounds && bounds.max.some((v, axis) => v - bounds.min[axis] >= leastSkin * woundFrame.height);
  };
  return chain.find(skinned) ?? leg;
}
function matrixScaleY(m: Matrix4) {
  return Math.hypot(m.elements[4], m.elements[5], m.elements[6]);
}
/** World standing height relative to the heroine, so wounds and cut caps keep one proportion on every figure. */
function figureScaleOf(clip: CrowdClip, scaleY: number) {
  const localHeight = clip.woundFrame?.height ?? heroineStandingHeight;
  return Math.min(2.6, Math.max(0.35, (localHeight * Math.abs(scaleY)) / heroineStandingHeight));
}
function anchor({ zone, side }: Impact) {
  return zone === 'leg' || zone === 'arm' ? (`${zone}${side < 0 ? 'L' : 'R'}` as const) : zone;
}
