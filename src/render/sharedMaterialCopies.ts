import type { PaletteMaterial } from './PaletteMaterial';
import type { MaterialCopies } from './levelView';

/** One material copy per source material and key, kept for the owner's lifetime: every model of an object (prewarmed
 * LODs, LOD swaps, checkpoint restores) draws the same copies, so none rebuilds its graphs during play. `dispose`
 * releases each copy exactly once. */
export class SharedMaterialCopies {
  private readonly copies = new Map<PaletteMaterial, Map<string, PaletteMaterial>>();
  readonly get: MaterialCopies = (source, key, make) => {
    let byKey = this.copies.get(source);
    if (!byKey) this.copies.set(source, (byKey = new Map()));
    let copy = byKey.get(key);
    if (!copy) byKey.set(key, (copy = make(source)));
    return copy;
  };
  dispose(): void {
    for (const byKey of this.copies.values()) for (const copy of byKey.values()) copy.dispose();
    this.copies.clear();
  }
}
