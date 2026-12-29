import { MeshBasicMaterial, type Object3D, type SkinnedMesh } from 'three';
import type { SurvivorVariant } from '../../data/survivor';
import type { AssetRegistry } from '../assets/registry';

/** The Blender exporter can reorder triangles. Rebuild cumulative ranges from
 * the first tier on which each island appears. A single skin and draw call
 * cover the body, hair, straps, arm pads and all four upgrades. */
export function arrangeOutfit(body: SkinnedMesh) {
  const g = body.geometry,
    index = g.getIndex()!,
    roles = g.getAttribute('_role');
  const tiers: number[][] = [[], [], [], [], []];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    const tier = roles.getX(a);
    if (!tiers[tier] || tier !== roles.getX(b) || tier !== roles.getX(c)) throw new Error('Invalid outfit island');
    tiers[tier].push(a, b, c);
  }
  let end = 0;
  body.userData.outfitCounts = tiers.map(t => {
    index.array.set(t, end);
    end += t.length;
    return end;
  });
  // The face shader needs the existing role stream to exclude masks and helmets.
  g.setDrawRange(0, tiers[0].length);
}

export interface TierGear {
  mesh: SkinnedMesh;
  end: readonly number[];
  eyeActive?: boolean;
  field?: TierGear;
  sleeves?: ReturnType<typeof sleeves>;
}

/** One cumulative index range per tier, including the base outfit.
 * The delivery uniform and the fallback body have no upgrade islands. */
export function tierGearOf(root: Object3D): TierGear | undefined {
  const mesh = root.getObjectByName('skin_body') as SkinnedMesh | undefined;
  const end = mesh?.userData.outfitCounts as number[] | undefined;
  const field = root.getObjectByName('field_sleeves') as SkinnedMesh | undefined;
  return mesh && end ? { mesh, end, field: field && { mesh: field, end: field.userData.outfitCounts } } : undefined;
}

/** Draw just the original rig from the elbows down in an eye-level camera. Keep the same
 * joint weights, clothes, upgrade islands and hand sockets. Repack the index
 * in place only on a view transition, before drawing any part of the skin. */
function sleeves(gear: TierGear, oneHanded: boolean) {
  const { skeleton, geometry } = gear.mesh;
  const joints = geometry.getAttribute('skinIndex');
  const arm = skeleton.bones.map(b => {
    for (let node: Object3D | null = b; node; node = node.parent)
      if (node.name === 'foreArmR' || (!oneHanded && node.name === 'foreArmL')) return true;
    return false;
  });
  const body = geometry.index!.array.slice();
  const hands = body.slice();
  let src = 0, dest = 0;
  const limits = gear.end.map(end => {
    for (; src < end; src += 3) {
      if (!arm[joints.getX(body[src])]) continue;
      hands[dest++] = body[src];
      hands[dest++] = body[src + 1];
      hands[dest++] = body[src + 2];
    }
    return dest;
  });
  return { body, hands, limits, active: false, oneHanded };
}

export function displayTier(gear: TierGear | undefined, tier: number, eyeView = false, oneHanded = false): void {
  if (!gear) return;
  gear.eyeActive = eyeView;
  if (gear.field) {
    gear.mesh.visible = !eyeView;
    gear.field.mesh.visible = eyeView;
    if (eyeView) return displayTier(gear.field, tier, true, oneHanded);
  }
  if (eyeView && gear.sleeves?.oneHanded !== oneHanded) {
    if (gear.sleeves) gear.mesh.geometry.index!.array.set(gear.sleeves.body);
    gear.sleeves = sleeves(gear, oneHanded);
  }
  const { mesh, sleeves: range } = gear;
  if (range && eyeView !== range.active) {
    const index = mesh.geometry.index!;
    index.array.set(eyeView ? range.hands : range.body);
    index.needsUpdate = true;
    range.active = eyeView;
  }
  const limits = range?.active ? range.limits : gear.end;
  mesh.geometry.setDrawRange(0, limits[Math.max(0, Math.min(tier, limits.length - 1))]);
}

/** Skins whose forearms and fingers hold up close to a camera at her eyes. */
export const fieldSleeves = { female: 'survivor-female', male: 'survivor-male' } as const;

export async function loadSurvivor(registry: AssetRegistry, variant: SurvivorVariant, low: boolean, delivery: boolean, sleeveSkin?: string) {
  const id = variant === 'female' ? 'courier.trellis' : 'courier-male.trellis';
  const lod = low ? 'lod1' : 'lod0';
  const path = registry.has('skin.' + id) && registry.definition('skin.' + id).skinAlbedo?.[lod];
  if (!path) {
    const fallback = delivery ? (variant === 'female' ? 'courier' : 'courier-male') : 'survivor-' + variant;
    const scene = await registry.loadSkin(fallback, lod);
    if (!delivery) {
      scene.getObjectByName('root')!.userData.fieldVariant = variant;
      arrangeOutfit(scene.getObjectByName('skin_body') as SkinnedMesh);
    }
    return scene;
  }
  const [scene, map] = await Promise.all([registry.loadSkin(id, lod), registry.skinAlbedo(path)]);
  const body = scene.getObjectByName('skin_body') as SkinnedMesh;
  (body.material as MeshBasicMaterial).dispose();
  body.material = new MeshBasicMaterial({ name: 'tex_baseColor', map });
  scene.getObjectByName('root')!.userData.faceElevation = 0.29;
  arrangeOutfit(body);
  if (sleeveSkin) {
    // The field uniform has separate fingers and a cuff. Bind only this
    // mesh to the courier so the weapon and fingers share one pose.
    const uniform = await registry.loadSkin(sleeveSkin, 'lod0');
    const arms = uniform.getObjectByName('skin_body') as SkinnedMesh;
    const { skinIndex, color, _role } = arms.geometry.attributes;
    const sleeve = arms.skeleton.bones.map(b => /^(foreArm|arm)[RL]$/.test(b.name));
    // Keep the cuff shading and tier armour. Continue teal up the exposed
    // forearm, leaving the hand and articulated fingers skin-coloured.
    for (let i = 0; i < color.count; i++) {
      if (_role.getX(i) || !sleeve[skinIndex.getX(i)] || color.getX(i) <= color.getY(i)) continue;
      const shade = color.getX(i);
      color.setXYZ(i, 0.012 * shade, 0.26 * shade, 0.29 * shade);
    }
    arrangeOutfit(arms);
    arms.name = 'field_sleeves';
    arms.bind(body.skeleton, body.bindMatrix);
    arms.visible = false;
    body.parent!.add(arms);
  }
  return scene;
}
