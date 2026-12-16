import { type Group, type Material, type SkinnedMesh } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Materials } from '../../../render/Materials';
import { livingStencil } from '../../../render/characters/figureStencil';
import { disposeCharacter } from '../../../render/characters/rig';
import { fitCivilianHeight } from '../../../render/npc/figureHeight';
import type { AssetRegistry } from '../../../render/assets/registry';
import { livingPassenger } from '../../../render/characters/passengers';

/** The wave revisits several townspeople in different sets. Share the
 * wardrobe and buffers, give each performance its own bones. */
export class EndingCast {
  private models = new Map<string, Promise<Group>>();
  private skins: SkinnedMesh[] = [];
  private closed = false;
  constructor(
    private registry: AssetRegistry,
    private materials: Materials,
    private low: boolean,
  ) {}

  private async prepare(id: string) {
    const infected = id.startsWith('inf.');
    const skin = infected ? id : id.slice(4);
    const lod = this.low ? 'lod2' : 'lod1';
    const path = this.registry.definition('skin.' + skin).skinAlbedo?.[lod];
    const [root, map] = await Promise.all([this.registry.loadSkin(skin, lod), path && this.registry.skinAlbedo(path)]);
    if (this.closed) return root;
    const mesh = infected ? (root.getObjectByName('skin_body') as SkinnedMesh) : livingPassenger(root, id);
    if (infected) {
      fitCivilianHeight(root, id);
      mesh.geometry.deleteAttribute('_role');
    }
    (mesh.material as Material).dispose();
    if (map && !infected) {
      const uv = mesh.geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.5);
    }
    const material = map ? this.materials.fromTexture('ending:cast:' + skin, map) : this.materials.fromVertexColors('ending:cast');
    material.movingFigure.value = 1;
    material.figureRim.value = 0.14;
    material.figureFill.value = 1.32;
    material.figureFillNeutral.value = 0.78;
    material.userData.sharedPalette = true;
    livingStencil(material);
    mesh.material = material;
    return root;
  }

  async take(id: string) {
    let source = this.models.get(id);
    if (!source) {
      source = this.prepare(id);
      this.models.set(id, source);
    }
    const model = await source;
    if (this.closed) return;
    const root = clone(model) as Group;
    this.skins.push(root.getObjectByName('skin_body') as SkinnedMesh);
    return root;
  }

  dispose() {
    this.closed = true;
    for (const mesh of this.skins) mesh.skeleton.dispose();
    for (const prototype of this.models.values()) void prototype.then(disposeCharacter, () => {});
    this.models.clear();
    this.skins.length = 0;
  }
}
