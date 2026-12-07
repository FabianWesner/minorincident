/** Retained vehicle models by entity and LOD/shell key. Views own activation and resource disposal. */
export class VehicleLodStore<K, V> extends Map<number, Map<K, V>> {
  variants(id: number): Map<K, V> {
    let variants = this.get(id);
    if (!variants) {
      variants = new Map<K, V>();
      this.set(id, variants);
    }
    return variants;
  }
}
