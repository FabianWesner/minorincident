import type { Object3D } from 'three';
import type { EntitySnapshot } from '../../sim/world/types';
/** Level view creation, staged loading, district preparation and story state lifecycle. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { isLevelId } from '../../sim/level/levelRegistry';
import type { LevelView, LevelViewHost, LevelViewRegistry, LevelViews, LevelViewDiagnostics } from '../levelView';
import { groundTide } from '../GroundTide';
export class LevelSceneViews {
  list: LevelView[] = [];
  prepared: object | null = null;
  preparation: Promise<void> | null = null;
  constructor(
    private readonly world: SimWorld,
    private readonly registry: LevelViewRegistry,
    private readonly host: LevelViewHost,
    private readonly generation: () => number,
  ) {}
  /** The level views of the scenario and the loaded mission (each factory keeps its own guard). */
  private levelViewsFor(): LevelViews[] {
    const ids = [this.world.scenario, this.world.systems.missions?.def.id].filter((id, i, all) => all.indexOf(id) === i);
    return ids.flatMap(id => (isLevelId(id) && this.registry[id] ? [this.registry[id]!] : []));
  }
  /** The active level's interaction models, if it supplies the declared view seam. */
  interactionObjectFactory() {
    return this.levelViewsFor().find(views => views.interactionObjectFactory)?.interactionObjectFactory;
  }
  /** Entity-keyed, unlike the other slots: a damage model follows the level-owned state the vehicle carries
   * (L9's durability floor), so Scene Lab fixtures without a scenario still show it. Seam levels: levelViewSeams. */
  vehicleDamageModel(entity: EntitySnapshot, model: Object3D) {
    for (const views of Object.values(this.registry)) {
      const damage = views?.vehicleDamageModel?.(entity, model);
      if (damage) return damage;
    }
    return undefined;
  }
  /** Create the level views of one stage and add them to the scene, in registry order. */
  async add(stage: 'setup' | 'early' | 'actors'): Promise<void> {
    const host = this.host;
    const created = this.levelViewsFor().flatMap(views => views.create?.(host, stage) ?? []);
    for (const view of created) {
      await view.load?.();
      if (view.object) this.host.scene.add(view.object);
      this.list.push(view);
    }
  }
  /** Prepare the district around a point once per key (again after a quality change), cancelled with the view generation. */
  prepareAround(key: object, target: { x: number; z: number }, radius: number): void {
    if (this.prepared === key || !this.host.districts()) return;
    this.prepared = key;
    const district = this.host.districts()!,
      generation = this.generation(),
      quality = this.host.quality();
    this.preparation = district.prepare(target, () => generation !== this.generation() || quality !== this.host.quality(), radius);
    this.preparation.catch(error => {
      if (generation === this.generation()) console.error(error);
    });
  }
  /** Every active level view's own QA observations, in view order. */
  diagnostics(): LevelViewDiagnostics[] {
    return this.list.flatMap(view => (view.diagnostics ? [view.diagnostics()] : []));
  }
  /** Story-beat sync of the level views (bay shutter, ending); the frame resets the ground tide, panorama and overview first. */
  story(): void {
    groundTide.radius.value = -1;
    groundTide.cinematic.value = 0;
    const districts = this.host.districts();
    if (districts) districts.overview = false;
    const lighting = this.host.lighting();
    if (lighting) lighting.panorama = false;
    for (const view of this.list) view.story?.();
  }
  fieldLights(): ReturnType<typeof import('../LightField').footprint> | undefined {
    let fallback: ReturnType<typeof import('../LightField').footprint> | undefined;
    for (const view of this.list) fallback = view.fieldLights?.() || fallback;
    return fallback;
  }
  dispose(): void {
    for (const view of this.list) {
      view.object?.removeFromParent();
      view.dispose();
    }
    this.list = [];
  }
}
