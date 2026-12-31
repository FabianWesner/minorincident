import { BufferAttribute, DynamicDrawUsage, type BufferGeometry, type NodeMaterial, type Object3D } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { cutMode, type InstancedGroup } from '../InstancedGroup';
import { placementShadow, seeThroughKeep } from '../SeeThrough';

/** Extra geometry (reveals, rubble and decals) uses the same screen noise, depth
 * and fade as the placement shader. The mode is per vertex, since one decal
 * draw can contain hits on several buildings and on the ground. */
export function damageMaterial<T extends NodeMaterial>(material: T): T {
  const mode = attribute('_occluder', 'float');
  material.maskNode = seeThroughKeep(mode);
  material.maskShadowNode = placementShadow(mode);
  return material;
}

export function damageModes(geometry: BufferGeometry): BufferAttribute {
  const modes = new BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('_occluder', modes);
  return modes;
}

/** A replacement has left the LOD lists. Follow its original placement after
 * occlusion selection, including stationary frames and both ends of a fade. */
export class DamageCutaway {
  private mode = -1;
  private roofHidden = false;
  private interiorHidden = false;
  private readonly modes: BufferAttribute;

  constructor(
    geometry: BufferGeometry,
    private readonly batches: InstancedGroup[],
  ) {
    this.modes = damageModes(geometry);
  }

  update(placement: Object3D): void {
    const mode = cutMode(placement),
      data = placement.userData;
    const roof = !!data.roofHidden,
      interior = data.interiorsVisible === false;
    const layoutChanged = roof !== this.roofHidden || interior !== this.interiorHidden;
    if (mode === this.mode && !layoutChanged) return;
    this.mode = mode;
    this.roofHidden = roof;
    this.interiorHidden = interior;
    this.modes.array.fill(mode);
    this.modes.needsUpdate = true;
    for (const batch of this.batches) {
      // Part-owned models use a local identity reference under a moving root.
      // Keep that transform and tint independent from the LOD reference.
      const ref = batch.references[0];
      if (ref !== placement) {
        const { occluder, lensOccluder, wholeOccluder, wholeFade, onePiece, roofHidden, interiorsVisible } = data;
        Object.assign(ref.userData, { occluder, lensOccluder, wholeOccluder, wholeFade, onePiece, roofHidden, interiorsVisible });
      }
      if (layoutChanged) batch.update();
      else batch.refreshCutaway(ref);
    }
  }
}
