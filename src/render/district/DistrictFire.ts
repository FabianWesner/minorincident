import { assetView } from '../../assets/viewTraits';
import type { Foliage } from '../Foliage';
import type { DistrictParts, LodBatch } from './DistrictBuild';

type FireState = { readonly id: string; readonly state: string };

/** Mirror only the fire states used by the grass and instance buffers. */
export class DistrictFire {
  constructor(
    private parts: DistrictParts,
    private foliage: Foliage,
    private dirtyEntries: Set<LodBatch>,
  ) {}
  reset() {
    this.fieldStates = this.treeStates = undefined;
  }
  // The fire systems keep large lists of *intact* objects too. Repartition
  // only on a real id/state change. Compare values, since saves can restore
  // an earlier state on the same tick and the simulation mutates in place.
  private fieldStates?: Map<string, string>;
  private treeStates?: Map<string, string>;
  private fireChanged(previous: ReadonlyMap<string, string> | undefined, items: readonly FireState[]): boolean {
    return !previous || previous.size !== items.length || items.some(item => previous.get(item.id) !== item.state);
  }
  /** Collapse and darken crop instances as their field cells burn. */
  syncFieldFire(cells: readonly FireState[]): void {
    if (!this.fireChanged(this.fieldStates, cells)) return;
    const states = (this.fieldStates = new Map(cells.map(cell => [cell.id, cell.state])));
    for (const grass of this.parts.grass) grass.syncFire(states);
    for (const entry of this.parts.lodBatches)
      if (assetView(entry.id)?.lod === 'crop') {
        let changed = false;
        for (const ref of entry.refs) {
          const state = states.get(ref.userData.placementId as string) ?? 'intact';
          if (ref.userData.fieldFireState === state) continue;
          ref.userData.fieldFireState = state;
          ref.userData.fieldOriginalHeight ??= ref.scale.y;
          ref.scale.y = ref.userData.fieldOriginalHeight * (state === 'scorched' ? 0.12 : state === 'burning' ? 0.65 : 1);
          ref.userData.tint = state === 'scorched' ? '#29231c' : state === 'burning' ? '#9c6030' : '#ffffff';
          ref.updateMatrix();
          changed = true;
        }
        if (changed) {
          for (const batch of [entry.hero, entry.near, entry.far]) if (batch.references.length) batch.update();
          this.dirtyEntries.add(entry);
        }
      }
  }
  syncVegetationFire(objects: readonly FireState[]): void {
    if (!this.fireChanged(this.treeStates, objects)) return;
    const states = (this.treeStates = new Map(objects.map(o => [o.id, o.state])));
    this.foliage.syncFire(states);
    for (const entry of this.parts.lodBatches) {
      let changed = false;
      for (const ref of entry.refs) {
        const state = states.get(ref.userData.placementId as string);
        if (!state || ref.userData.vegetationFireState === state) continue;
        ref.userData.vegetationFireState = state;
        ref.userData.tint = state === 'charred' ? '#27231f' : state === 'burning' ? '#a36035' : '#ffffff';
        changed = true;
      }
      if (changed) for (const batch of [entry.hero, entry.near, entry.far]) if (batch.references.length) batch.update();
    }
  }
}
