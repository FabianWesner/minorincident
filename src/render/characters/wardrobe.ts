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
  g.deleteAttribute('_role');
  g.setDrawRange(0, tiers[0].length);
}

export interface TierGear {
  mesh: SkinnedMesh;
  end: readonly number[];
  sleeves?: ReturnType<typeof sleeves>;
}

/** One cumulative index range per tier, including the base outfit.
 * The delivery uniform and the fallback body have no upgrade islands. */
export function tierGearOf(root: Object3D): TierGear | undefined {
  const mesh = root.getObjectByName('skin_body') as SkinnedMesh | undefined;
  const end = mesh?.userData.outfitCounts as number[] | undefined;
  return mesh && end ? { mesh, end } : undefined;
}

/** Draw just the original rig from the elbows down in an eye-level camera. Keep the same
 * joint weights, clothes, upgrade islands and hand sockets. Repack the index
 * in place only on a view transition, before drawing any part of the skin. */
function sleeves(gear: TierGear) {
  const { skeleton, geometry } = gear.mesh;
  const joints = geometry.getAttribute('skinIndex');
  const arm = skeleton.bones.map(b => {
    for (let node: Object3D | null = b; node; node = node.parent)
      if (node.name === 'foreArmL' || node.name === 'foreArmR') return true;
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
  return { body, hands, limits, active: false };
}

export function displayTier(gear: TierGear | undefined, tier: number, eyeView = false) {
  if (!gear) return;
  if (eyeView) gear.sleeves ??= sleeves(gear);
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

export async function loadSurvivor(registry: AssetRegistry, variant: SurvivorVariant, low: boolean, delivery: boolean) {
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
  return scene;
}
